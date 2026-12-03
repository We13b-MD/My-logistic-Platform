import { prisma } from "../../../../config/prisma"
import { CreateDeliveryDTO, IDriverAssignmentStrategy } from './delivery.types';
import { DeliveryStatus, InvoiceStatus, PaymentMode, PaymentStatus, VehicleType } from '@prisma/client';
import crypto from 'crypto';
import { deliveryQueue } from './delivery.queue';
import { sendOtpEmail } from "../../../../utils/email.util";
import { notifyDeliveryStatusChange } from "../developer/webhook.service";
import { PricingService } from "../pricing/pricing.service";

const pricingService = new PricingService();

export class NearestDriverStrategy implements IDriverAssignmentStrategy {
    async findAndAssignDriver(
        deliveryId: string,
        tenantId: string,
        pickupLat: number,
        pickupLng: number):
        Promise<string | null> {
        const latDelta = 0.1;
        const lngDelta = 0.1;

        // Atomic UPDATE + RETURNING using FOR UPDATE SKIP LOCKED.
        // This selects AND locks the nearest free driver in a single DB operation,
        // preventing two concurrent workers from assigning the same driver.
        const result = await prisma.$queryRaw<any[]>`
            UPDATE "DriverProfile"
            SET "updatedAt" = NOW()
            WHERE id = (
                SELECT dp.id
                FROM "DriverProfile" dp
                INNER JOIN "User" u ON dp."userId" = u.id
                WHERE u."tenantId" = ${tenantId}
                  AND dp."isOnline" = true
                  AND dp."isVerified" = true
                  AND dp."lastLatitude"  BETWEEN ${pickupLat - latDelta} AND ${pickupLat + latDelta}
                  AND dp."lastLongitude" BETWEEN ${pickupLng - lngDelta} AND ${pickupLng + lngDelta}
                  AND NOT EXISTS (
                      SELECT 1 FROM "Delivery" d
                      WHERE d."driverId" = dp.id
                        AND d.status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT')
                  )
                ORDER BY (
                    6371 * acos(
                        LEAST(1.0, GREATEST(-1.0,
                            cos(radians(${pickupLat})) * cos(radians(dp."lastLatitude")) *
                            cos(radians(dp."lastLongitude") - radians(${pickupLng})) +
                            sin(radians(${pickupLat})) * sin(radians(dp."lastLatitude"))
                        ))
                    )
                ) ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
            )
            RETURNING id;
        `;

        // Guard: No free driver available in the bounding box
        if (result.length === 0) {
            return null;
        }

        const assignedDriverId = result[0].id;

        // Link the driver to the delivery and mark as ASSIGNED
        await prisma.delivery.update({
            where: { id: deliveryId },
            data: {
                driverId: assignedDriverId,
                status: DeliveryStatus.ASSIGNED,
            },
        });

        // Notify merchant webhook (fire-and-forget)
        notifyDeliveryStatusChange(deliveryId);

        return assignedDriverId;
    }
}


export class DeliveryService {
    private matchingStrategy: IDriverAssignmentStrategy;

    constructor(matchingStrategy: IDriverAssignmentStrategy = new NearestDriverStrategy()) {
        this.matchingStrategy = matchingStrategy;
    }

    async create(
        senderId: string,
        tenantId: string,
        data: CreateDeliveryDTO & {
            expectedDeliveryTime?: string;
            vehicleType?: VehicleType;
            paymentMode?: PaymentMode;
            agreedPrice?: number;
            depositAmount?: number;
            depositMethod?: "BANK_TRANSFER" | "CASH" | "POS";
            depositReference?: string;
            codItemValue?: number;
        },
        actor?: { id: string; role: string; email?: string }
    ) {
        const deliveryOtp = crypto.randomInt(100000, 999999).toString();
        const cleanRecipientEmail = data.recipientEmail?.trim() || null;
        const isDispatcherOrAdmin =
            actor?.role === "TENANT_SUPER_ADMIN" || actor?.role === "TENANT_SUB_ADMIN";

        // Calculate distance and suggested fare server-side
        let distanceKm: number | null = null;
        let estimatedPrice: number | null = null;
        try {
            const quote = await pricingService.calculateDeliveryPrice({
                tenantId,
                pickupLatitude: data.pickupLatitude,
                pickupLongitude: data.pickupLongitude,
                dropoffLatitude: data.dropoffLatitude,
                dropoffLongitude: data.dropoffLongitude,
                vehicleType: (data.vehicleType as VehicleType) || VehicleType.BIKE,
            });
            distanceKm = quote.distanceKm;
            estimatedPrice = quote.totalAmount;
        } catch (err: any) {
            console.warn("[Delivery] Server-side quote calculation skipped:", err?.message || err);
        }

        // Only Dispatchers/Admins may set a negotiated/zone agreed fare; customers always use server-calculated fare
        if (isDispatcherOrAdmin && typeof data.agreedPrice === "number" && data.agreedPrice > 0) {
            estimatedPrice = Math.round(data.agreedPrice);
        }

        const totalFare = estimatedPrice || 0;
        const paymentMode: PaymentMode =
            isDispatcherOrAdmin && data.paymentMode ? data.paymentMode : PaymentMode.PAY_ON_DELIVERY;
        const codItemValue =
            isDispatcherOrAdmin && typeof data.codItemValue === "number" && data.codItemValue > 0
                ? Math.round(data.codItemValue)
                : 0;

        let initialAmountPaid = 0;
        let initialPaymentStatus: PaymentStatus = PaymentStatus.UNPAID;
        let initialPaymentStage: "FULL" | "DEPOSIT" | null = null;

        if (paymentMode === PaymentMode.PREPAID && totalFare > 0) {
            initialAmountPaid = totalFare;
            initialPaymentStatus = PaymentStatus.PAID;
            initialPaymentStage = "FULL";
        } else if (paymentMode === PaymentMode.PART_PAYMENT) {
            const rawDeposit = typeof data.depositAmount === "number" && data.depositAmount > 0 ? Math.round(data.depositAmount) : 0;
            if (rawDeposit > 0) {
                initialAmountPaid = rawDeposit;
                initialPaymentStatus = totalFare > 0 && rawDeposit >= totalFare ? PaymentStatus.PAID : PaymentStatus.PARTIALLY_PAID;
                initialPaymentStage = "DEPOSIT";
            }
        }

        // Explicit field mapping inside transaction so initial deposit payment is recorded atomically
        const delivery = await prisma.$transaction(async (tx) => {
            const created = await tx.delivery.create({
                data: {
                    tenantId,
                    senderId,
                    status: DeliveryStatus.PENDING,
                    pickupAddress: data.pickupAddress,
                    pickupLatitude: data.pickupLatitude,
                    pickupLongitude: data.pickupLongitude,
                    senderPhone: data.senderPhone,
                    dropoffAddress: data.dropoffAddress,
                    dropoffLatitude: data.dropoffLatitude,
                    dropoffLongitude: data.dropoffLongitude,
                    recipientName: data.recipientName,
                    recipientPhone: data.recipientPhone,
                    recipientEmail: cleanRecipientEmail,
                    expectedDeliveryTime: data.expectedDeliveryTime ? new Date(data.expectedDeliveryTime) : null,
                    deliveryOtp,
                    distanceKm,
                    estimatedPrice,
                    paymentMode,
                    paymentStatus: initialPaymentStatus,
                    amountPaid: initialAmountPaid,
                    driverCollectedAmount: 0,
                    codItemValue,
                },
            });

            if (initialPaymentStage && initialAmountPaid > 0) {
                await tx.deliveryPayment.create({
                    data: {
                        tenantId,
                        deliveryId: created.id,
                        amount: initialAmountPaid,
                        method: data.depositMethod || "BANK_TRANSFER",
                        collectedBy: "COMPANY_DIRECT",
                        stage: initialPaymentStage,
                        reference: data.depositReference || null,
                        notes: initialPaymentStage === "FULL" ? "Prepaid in full at booking" : "Upfront deposit recorded at booking",
                        recordedBy: actor?.email || null,
                    },
                });
            }

            return tx.delivery.findUnique({
                where: { id: created.id },
                include: {
                    payments: { orderBy: { createdAt: "desc" } },
                },
            });
        });

        const createdDelivery = delivery!;

        // Real-life OTP Email Dispatch: send OTP email to recipient or sender
        let targetEmail = cleanRecipientEmail;
        if (!targetEmail) {
            const senderUser = await prisma.user.findUnique({ where: { id: senderId }, select: { email: true } });
            if (senderUser?.email) {
                targetEmail = senderUser.email;
            }
        }

        if (targetEmail) {
            sendOtpEmail(targetEmail, deliveryOtp, "DELIVERY_HANDOFF").catch((err) => {
                console.error("Failed to send real-life delivery OTP email:", err?.message || err);
            });
        }

        // Queue the driver-matching job in Redis asynchronously without blocking the HTTP response.
        // If Redis is slow or unavailable, the delivery is still safely created and available for drivers to claim.
        deliveryQueue.add('MATCH_DRIVER', {
            deliveryId: createdDelivery.id,
            tenantId,
            pickupLatitude: data.pickupLatitude,
            pickupLongitude: data.pickupLongitude,
        }).catch((err: any) => {
            console.warn("[Queue] Redis driver matching unavailable or failed:", err?.message || err);
        });

        return createdDelivery;
    }

    async getById(deliveryId: string, tenantId: string, actor?: { id: string; role: string; email?: string }) {
        const delivery = await prisma.delivery.findUnique({
            where: { id: deliveryId },
            include: {
                sender: { select: { email: true } },
                driver: { include: { user: { select: { email: true } } } },
                payments: { orderBy: { createdAt: "desc" } },
            }
        });

        // Guard 1: delivery must exist
        if (!delivery) throw new Error("Delivery not found");

        // Guard 2: tenant isolation — a company cannot see another company's deliveries
        if (delivery.tenantId !== tenantId) throw new Error("Access Denied: Tenant Isolation Breach");

        // Guard 3: role-level ownership inside the same tenant
        if (actor?.role === "CUSTOMER") {
            const isSender = delivery.senderId === actor.id;
            const isRecipient = Boolean(
                actor.email &&
                delivery.recipientEmail &&
                delivery.recipientEmail.toLowerCase() === actor.email.toLowerCase()
            );
            if (!isSender && !isRecipient) {
                throw new Error("Access Denied: You can only view your own deliveries");
            }
        } else if (actor?.role === "DRIVER") {
            const driverProfile = await prisma.driverProfile.findUnique({
                where: { userId: actor.id },
                select: { id: true },
            });
            const isAssigned = driverProfile && delivery.driverId === driverProfile.id;
            const isOpenPending = delivery.status === DeliveryStatus.PENDING && delivery.driverId === null;
            if (!isAssigned && !isOpenPending) {
                throw new Error("Access Denied: This delivery is not assigned to you");
            }
        }

        return delivery;
    }

    async updateStatus(
        deliveryId: string,
        tenantId: string,
        newStatus: DeliveryStatus,
        providedOtp?: string,
        actualDropoffLatitude?: number,
        actualDropoffLongitude?: number,
        proofOfDeliveryPhotoUrl?: string,
        signaturePhotoUrl?: string,
        actor?: { id: string; role: string },
    ) {
        // If caller is a DRIVER, resolve their driverProfile once before the transaction
        let actorDriverProfileId: string | null = null;
        if (actor?.role === "DRIVER") {
            const profile = await prisma.driverProfile.findUnique({
                where: { userId: actor.id },
                select: { id: true },
            });
            if (!profile) {
                throw new Error("Forbidden: Driver profile not found");
            }
            actorDriverProfileId = profile.id;
        }

        // Wrap in a transaction with a conditional update to prevent TOCTOU race conditions.
        // If two requests arrive simultaneously, only one will succeed — the other gets count=0.
        const result = await prisma.$transaction(async (tx) => {
            // Step 1: Fetch delivery and run all validation guards
            const delivery = await tx.delivery.findUnique({
                where: { id: deliveryId }
            });

            if (!delivery) throw new Error('Delivery not found');
            if (delivery.tenantId !== tenantId) throw new Error('Access Denied: Tenant Isolation Breach');

            if (actor?.role === "DRIVER") {
                if (delivery.driverId !== actorDriverProfileId) {
                    throw new Error("Forbidden: You can only update deliveries assigned to you");
                }
                if (newStatus === DeliveryStatus.CANCELLED) {
                    throw new Error("Forbidden: Only dispatchers or admins can cancel a delivery");
                }
            }

            if (newStatus === DeliveryStatus.PICKED_UP) {
                if (delivery.status !== DeliveryStatus.ASSIGNED) {
                    throw new Error('Delivery must be assigned before it can be picked up');
                }
            }

            if (newStatus === DeliveryStatus.DELIVERED) {
                if (delivery.status !== DeliveryStatus.PICKED_UP && delivery.status !== DeliveryStatus.IN_TRANSIT) {
                    throw new Error('Delivery must be picked up or in transit before delivered');
                }

                // Nigerian Balance Gate: block handover if non-credit delivery still has unpaid fare balance
                const totalFare = delivery.estimatedPrice || 0;
                const balanceDue = Math.max(0, totalFare - (delivery.amountPaid || 0));
                if (delivery.paymentMode !== PaymentMode.CORPORATE_CREDIT && balanceDue > 0) {
                    throw new Error(
                        `Payment balance of ₦${Math.round(balanceDue).toLocaleString()} must be cleared (confirm bank transfer alert or record Cash/POS collection) before completing delivery.`
                    );
                }

                if (!providedOtp) throw new Error('otp is required to complete a delivery');

                // Constant-time comparison with explicit byte-length guard so timingSafeEqual never throws RangeError
                const storedBuf = Buffer.from(delivery.deliveryOtp, "utf8");
                const providedBuf = Buffer.from(providedOtp.trim(), "utf8");
                const otpMatches =
                    storedBuf.length === providedBuf.length &&
                    crypto.timingSafeEqual(storedBuf, providedBuf);
                if (!otpMatches) {
                    throw new Error('Invalid delivery otp');
                }
            }

            // Step 2: Conditional update — only succeeds if status hasn't changed since we read it.
            // This is the race condition fix: if a concurrent request already changed the status,
            // the WHERE clause won't match and count will be 0.
            const updatePayload: any = {
                status: newStatus,
                actualDropoffLatitude,
                actualDropoffLongitude,
            };

            if (proofOfDeliveryPhotoUrl) {
                updatePayload.proofOfDeliveryPhotoUrl = proofOfDeliveryPhotoUrl;
            }
            if (signaturePhotoUrl) {
                updatePayload.signaturePhotoUrl = signaturePhotoUrl;
            }

            const updated = await tx.delivery.updateMany({
                where: {
                    id: deliveryId,
                    status: delivery.status, // must still be the same status we read
                },
                data: updatePayload,
            });

            if (updated.count === 0) {
                throw new Error('Concurrent update conflict: delivery status was already changed by another request');
            }


            // Return the updated delivery record
            return await tx.delivery.findUnique({ where: { id: deliveryId } });
        });

        // Notify merchant webhook AFTER commit (fire-and-forget, never blocks dispatch)
        notifyDeliveryStatusChange(deliveryId);

        return result;
    }

    async list(
        tenantId: string,
        filters: {
            status?: DeliveryStatus;
            driverUserId?: string;
            senderId?: string;
            customerEmail?: string;
            limit?: number;
            page?: number;
        }
    ) {
        const limit = filters.limit || 10;
        const page = filters.page || 1;
        const skip = (page - 1) * limit;

        const whereClause: any = {
            tenantId,
        };

        if (filters.status) {
            whereClause.status = filters.status;
        }

        if (filters.driverUserId) {
            const driverProfile = await prisma.driverProfile.findUnique({
                where: { userId: filters.driverUserId }
            });

            if (!driverProfile) {
                throw new Error('Driver profile not found');
            }

            whereClause.driverId = driverProfile.id;
        }

        if (filters.senderId) {
            const cleanEmail = filters.customerEmail?.trim();
            if (cleanEmail) {
                whereClause.OR = [
                    { senderId: filters.senderId },
                    { recipientEmail: cleanEmail }
                ];
            } else {
                whereClause.senderId = filters.senderId;
            }
        }

        const [deliveries, total] = await Promise.all([
            prisma.delivery.findMany({
                where: whereClause,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    sender: {
                        select: { email: true }
                    },
                    driver: {
                        include: {
                            user: {
                                select: {
                                    email: true
                                }
                            }
                        }
                    },
                    payments: {
                        orderBy: { createdAt: 'desc' },
                    },
                }
            }),
            prisma.delivery.count({
                where: whereClause
            })
        ]);

        return {
            deliveries,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit)
            }
        };
    }

    /**
     * Retrieves all unassigned PENDING deliveries in the tenant for drivers to view and accept.
     */
    async getAvailable(tenantId: string) {
        return await prisma.delivery.findMany({
            where: {
                tenantId,
                status: DeliveryStatus.PENDING,
                driverId: null,
            },
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: {
                sender: { select: { email: true } },
            }
        });
    }

    /**
     * Atomically claims an unassigned PENDING delivery for an online driver.
     * Prevents race conditions using an atomic database transaction.
     */
    async claimDelivery(deliveryId: string, driverUserId: string, tenantId: string) {
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { userId: driverUserId }
        });

        if (!driverProfile) {
            throw new Error('Driver profile not found. Please complete profile onboarding.');
        }

        if (!driverProfile.isVerified) {
            throw new Error('Your driver account is pending verification by your company administrator.');
        }

        const result = await prisma.$transaction(async (tx) => {
            const delivery = await tx.delivery.findUnique({
                where: { id: deliveryId }
            });

            if (!delivery) throw new Error('Delivery not found');
            if (delivery.tenantId !== tenantId) throw new Error('Access Denied: Tenant Isolation Breach');
            if (delivery.driverId !== null || delivery.status !== DeliveryStatus.PENDING) {
                throw new Error('This shipment has already been accepted by another driver.');
            }

            return await tx.delivery.update({
                where: { id: deliveryId },
                data: {
                    driverId: driverProfile.id,
                    status: DeliveryStatus.ASSIGNED,
                },
                include: {
                    sender: { select: { email: true } },
                    driver: {
                        include: {
                            user: { select: { email: true } }
                        }
                    }
                }
            });
        });

        // Notify merchant webhook (fire-and-forget)
        notifyDeliveryStatusChange(deliveryId);

        return result;
    }

    /**
     * Dispatcher-led assignment: Allows a company admin/dispatcher to assign
     * any shipment in their tenant to a specific vetted fleet driver.
     */
    async assignDriverByDispatcher(deliveryId: string, driverId: string, tenantId: string) {
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { id: driverId },
            include: { user: true }
        });

        if (!driverProfile || driverProfile.user.tenantId !== tenantId) {
            throw new Error('Driver not found or does not belong to your company fleet.');
        }

        const result = await prisma.$transaction(async (tx) => {
            const delivery = await tx.delivery.findUnique({
                where: { id: deliveryId }
            });

            if (!delivery) throw new Error('Delivery not found');
            if (delivery.tenantId !== tenantId) throw new Error('Access Denied: Tenant Isolation Breach');

            const updatedDelivery = await tx.delivery.update({
                where: { id: deliveryId },
                data: {
                    driverId: driverProfile.id,
                    status: DeliveryStatus.ASSIGNED,
                },
                include: {
                    sender: { select: { email: true } },
                    driver: {
                        include: {
                            user: { select: { email: true } }
                        }
                    }
                }
            });

            // Tier 1: Auto-anchor initial breadcrumb so GPS trail is never empty upon assignment
            const initialLat = driverProfile.lastLatitude ?? delivery.pickupLatitude;
            const initialLng = driverProfile.lastLongitude ?? delivery.pickupLongitude;

            if (initialLat !== null && initialLng !== null) {
                await tx.locationBreadcrumb.create({
                    data: {
                        driverId: driverProfile.id,
                        deliveryId: delivery.id,
                        latitude: initialLat,
                        longitude: initialLng,
                    }
                }).catch((err) => {
                    console.warn('[Breadcrumb] Initial anchor insertion failed:', err.message);
                });
            }

            return updatedDelivery;
        });

        // Notify merchant webhook (fire-and-forget)
        notifyDeliveryStatusChange(deliveryId);

        return result;
    }

    /**
     * Record any custom deposit / balance installment (company bank alert confirmation or driver Cash/POS).
     * Automatically updates Delivery.amountPaid, paymentStatus, driverCollectedAmount, and linked Invoice.
     */
    async recordPayment(
        deliveryId: string,
        tenantId: string,
        actor: { id: string; role: string; email?: string },
        data: {
            amount: number;
            method?: "BANK_TRANSFER" | "CASH" | "POS";
            collectedBy?: "COMPANY_DIRECT" | "DRIVER";
            stage?: "DEPOSIT" | "BALANCE" | "FULL";
            reference?: string;
            notes?: string;
        }
    ) {
        let driverProfileId: string | null = null;
        const isDriver = actor.role === "DRIVER";

        if (isDriver) {
            const profile = await prisma.driverProfile.findUnique({
                where: { userId: actor.id },
                select: { id: true },
            });
            if (!profile) throw new Error("Forbidden: Driver profile not found");
            driverProfileId = profile.id;
        }

        const method = data.method || (isDriver ? "CASH" : "BANK_TRANSFER");
        if (isDriver && method === "BANK_TRANSFER") {
            throw new Error(
                "Bank transfers must be confirmed by your dispatcher/admin after checking the company bank alert. Drivers may only log Cash or POS collected on-site."
            );
        }

        const collectedBy: "COMPANY_DIRECT" | "DRIVER" = isDriver
            ? "DRIVER"
            : data.collectedBy || "COMPANY_DIRECT";

        const amount = Math.round(Number(data.amount));
        if (!amount || amount <= 0) {
            throw new Error("Payment amount must be greater than zero");
        }

        return await prisma.$transaction(async (tx) => {
            const delivery = await tx.delivery.findUnique({
                where: { id: deliveryId },
                include: { Invoice: true },
            });

            if (!delivery) throw new Error("Delivery not found");
            if (delivery.tenantId !== tenantId) throw new Error("Access Denied: Tenant Isolation Breach");

            if (isDriver && delivery.driverId !== driverProfileId) {
                throw new Error("Forbidden: You can only record collections on deliveries assigned to you");
            }

            const totalFare = delivery.estimatedPrice || 0;
            const prevPaid = delivery.amountPaid || 0;
            const newAmountPaid = prevPaid + amount;
            const newDriverCollected =
                (delivery.driverCollectedAmount || 0) + (collectedBy === "DRIVER" ? amount : 0);

            const stage =
                data.stage ||
                (prevPaid === 0 && totalFare > 0 && amount >= totalFare
                    ? "FULL"
                    : prevPaid === 0
                    ? "DEPOSIT"
                    : "BALANCE");

            const paymentStatus: PaymentStatus =
                totalFare > 0 && newAmountPaid >= totalFare
                    ? PaymentStatus.PAID
                    : newAmountPaid > 0
                    ? PaymentStatus.PARTIALLY_PAID
                    : PaymentStatus.UNPAID;

            const payment = await tx.deliveryPayment.create({
                data: {
                    tenantId,
                    deliveryId,
                    amount,
                    method,
                    collectedBy,
                    stage,
                    reference: data.reference || null,
                    notes: data.notes || null,
                    recordedBy: actor.email || null,
                    driverId: collectedBy === "DRIVER" ? driverProfileId || delivery.driverId : null,
                },
            });

            const updatedDelivery = await tx.delivery.update({
                where: { id: deliveryId },
                data: {
                    amountPaid: newAmountPaid,
                    driverCollectedAmount: newDriverCollected,
                    paymentStatus,
                },
                include: {
                    sender: { select: { email: true } },
                    driver: { include: { user: { select: { email: true } } } },
                    payments: { orderBy: { createdAt: "desc" } },
                },
            });

            if (delivery.Invoice) {
                await tx.invoice.update({
                    where: { id: delivery.Invoice.id },
                    data: {
                        status:
                            paymentStatus === PaymentStatus.PAID
                                ? InvoiceStatus.PAID
                                : paymentStatus === PaymentStatus.PARTIALLY_PAID
                                ? InvoiceStatus.PARTIALLY_PAID
                                : InvoiceStatus.UNPAID,
                    },
                });
            }

            return {
                payment,
                delivery: updatedDelivery,
                balanceDue: Math.max(0, totalFare - newAmountPaid),
            };
        });
    }

    async getPayments(deliveryId: string, tenantId: string, actor?: { id: string; role: string; email?: string }) {
        // Reuse ownership & tenant isolation checks
        await this.getById(deliveryId, tenantId, actor);
        return await prisma.deliveryPayment.findMany({
            where: { deliveryId, tenantId },
            orderBy: { createdAt: "desc" },
        });
    }
}
