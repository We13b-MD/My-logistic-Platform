import { Request, Response } from 'express';
import { DeliveryService } from './delivery.service';
import { uploadToCloudStorage } from '../../../../utils/upload.util';

const deliveryService = new DeliveryService();


export class DeliveryController {
    async create(req: Request, res: Response) {
        try {
            //Extract authenticated userID and tenantID from request context (set by JWT middleware)
            const senderId = req.user!.id;
            const tenantId = req.user!.tenantId;
            const delivery = await deliveryService.create(senderId, tenantId, req.body, req.user);
            return res.status(201).json({
                status: 'success',
                data: delivery
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message
            })
        }

    }

    async getById(req: Request, res: Response) {
        try {
            const tenantId = req.user!.tenantId;
            const deliveryId = req.params.id as string;

            const delivery = await deliveryService.getById(deliveryId, tenantId, req.user);
            return res.status(200).json({
                status: 'success',
                data: delivery
            })
        } catch (err: any) {
            return res.status(err.message.includes('Access Denied') ? 403 : 404).json({
                status: 'error',
                message: err.message
            })
        }
    }

    async updateStatus(req: Request, res: Response) {
        try {
            const tenantId = req.user!.tenantId;
            const deliveryId = req.params.id as string;

            const {
                status, deliveryOtp, actualDropoffLatitude, actualDropoffLongitude,
                proofOfDeliveryPhotoUrl, signaturePhotoUrl
            } = req.body;
            const updatedDelivery = await deliveryService.updateStatus(
                deliveryId,
                tenantId,
                status,
                deliveryOtp,
                actualDropoffLatitude,
                actualDropoffLongitude,
                proofOfDeliveryPhotoUrl,
                signaturePhotoUrl,
                req.user
            );
            return res.status(200).json({
                status: 'success',
                data: updatedDelivery
            })
        } catch (err: any) {
            return res.status(err.message.includes('Access Denied') || err.message.includes('Forbidden') ? 403 : 400).json({
                status: 'error',
                message: err.message
            })
        }
    }

    /**
     * Upload base64 POD photo and digital signature canvas drawing to Cloudinary (or local disk fallback).
     */
    async uploadPOD(req: Request, res: Response) {
        try {
            const { photoBase64, signatureBase64 } = req.body;
            let photoUrl: string | undefined;
            let signatureUrl: string | undefined;

            if (photoBase64) {
                photoUrl = await uploadToCloudStorage(photoBase64, 'photos');
            }

            if (signatureBase64) {
                signatureUrl = await uploadToCloudStorage(signatureBase64, 'signatures');
            }

            return res.status(200).json({
                status: 'success',
                data: {
                    proofOfDeliveryPhotoUrl: photoUrl,
                    signaturePhotoUrl: signatureUrl,
                }
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message || 'Failed to upload POD images'
            });
        }
    }



        async list(req: Request, res: Response) {
        try {
            const tenantId = (req as any).user.tenantId;
            const role = (req as any).user.role;
            const userId = (req as any).user.id;

            const { status, limit, page } = req.query;

            const validStatuses = ['PENDING', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
            const cleanStatus = typeof status === 'string' && validStatuses.includes(status.toUpperCase())
                ? status.toUpperCase() as any
                : undefined;

            const filters: any = {
                status: cleanStatus,
                limit: limit ? parseInt(limit as string) : undefined,
                page: page ? parseInt(page as string) : undefined,
            };

            // Enforce role-based boundaries:
            if (role === 'DRIVER') {
                filters.driverUserId = userId; // Let the service resolve this to driverId
            } else if (role === 'CUSTOMER') {
                filters.senderId = userId;
                filters.customerEmail = (req as any).user.email;
            }

            const result = await deliveryService.list(tenantId, filters);

            return res.status(200).json({
                status: 'success',
                data: result.deliveries,
                meta: result.meta
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message
            });
        }
    }

    /**
     * Retrieves all available unassigned PENDING deliveries for the driver's tenant.
     */
    async getAvailable(req: Request, res: Response) {
        try {
            const tenantId = (req as any).user.tenantId;
            const deliveries = await deliveryService.getAvailable(tenantId);
            return res.status(200).json({
                status: 'success',
                data: deliveries
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message || 'Failed to fetch available deliveries'
            });
        }
    }

    /**
     * Allows an authenticated driver to accept/claim an unassigned delivery.
     */
    async claim(req: Request, res: Response) {
        try {
            const tenantId = (req as any).user.tenantId;
            const driverUserId = (req as any).user.id;
            const deliveryId = req.params.id as string;

            const claimedDelivery = await deliveryService.claimDelivery(deliveryId, driverUserId, tenantId);
            return res.status(200).json({
                status: 'success',
                message: 'Delivery claimed successfully! You are now assigned to this shipment.',
                data: claimedDelivery
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message || 'Failed to claim delivery'
            });
        }
    }

    /**
     * Dispatcher-led assignment: Allows a tenant admin or dispatcher to assign
     * a shipment to a specific fleet driver.
     */
    async assignDriver(req: Request, res: Response) {
        try {
            const tenantId = (req as any).user.tenantId;
            const deliveryId = req.params.id as string;
            const { driverId } = req.body;

            if (!driverId) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Driver ID is required for assignment.'
                });
            }

            const assignedDelivery = await deliveryService.assignDriverByDispatcher(deliveryId, driverId, tenantId);
            return res.status(200).json({
                status: 'success',
                message: 'Driver assigned to delivery successfully!',
                data: assignedDelivery
            });
        } catch (err: any) {
            return res.status(400).json({
                status: 'error',
                message: err.message || 'Failed to assign driver'
            });
        }
    }

    /**
     * Record a deposit, balance transfer confirmation, or driver Cash/POS collection on a delivery.
     */
    async recordPayment(req: Request, res: Response) {
        try {
            const tenantId = req.user!.tenantId;
            const deliveryId = req.params.id as string;
            const result = await deliveryService.recordPayment(deliveryId, tenantId, req.user!, req.body);
            return res.status(201).json({
                status: 'success',
                message: 'Payment recorded successfully',
                data: result,
            });
        } catch (err: any) {
            return res.status(err.message.includes('Forbidden') || err.message.includes('Access Denied') ? 403 : 400).json({
                status: 'error',
                message: err.message || 'Failed to record payment',
            });
        }
    }

    /**
     * Retrieve installment payment history for a delivery.
     */
    async getPayments(req: Request, res: Response) {
        try {
            const tenantId = req.user!.tenantId;
            const deliveryId = req.params.id as string;
            const payments = await deliveryService.getPayments(deliveryId, tenantId, req.user);
            return res.status(200).json({
                status: 'success',
                data: payments,
            });
        } catch (err: any) {
            return res.status(err.message.includes('Access Denied') ? 403 : 404).json({
                status: 'error',
                message: err.message || 'Failed to fetch delivery payments',
            });
        }
    }
}




