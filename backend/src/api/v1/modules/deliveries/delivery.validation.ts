import { z } from 'zod';
import { DeliveryStatus } from '@prisma/client'



//purpose for this 

/**rejects invaled payloads before theynhhit our controllers or database
 * This saves CPU  cycles and prevents SQL/data injection 
 * 
 */

export const createDeliverySchema =
    z.object({
        pickupAddress: z.string().min(5, "Pick up address should be at least 5 characters long"),
        pickupLatitude: z.number().min(-90).max(90, "Latitude must be between -90 and 90"),
        pickupLongitude: z.number().min(-180).max(180, "Longitude must be at least -180 and 180"),
        senderPhone: z.string().min(7, "Invalid sender phone number"),
        dropoffAddress: z.string().min(5, "Drop off address must be at least 5 characters long"),
        dropoffLatitude: z.number().min(-90).max(90),
        dropoffLongitude: z.number().min(-180).max(180, "Longitude must be between -180 and 180"),
        recipientName: z.string().min(2, "Recipient name must be at least 2 characters long"),
        recipientPhone: z.string().min(7, "Invalid recipient phone number"),
        recipientEmail: z.string().email("Invalid recipient email address").optional().or(z.literal("")),
        expectedDeliveryTime: z.string().optional(),
        vehicleType: z.enum(["BIKE", "CAR", "VAN", "TRUCK"]).optional(),
        paymentMode: z.enum(["PREPAID", "PART_PAYMENT", "PAY_ON_DELIVERY", "CORPORATE_CREDIT"]).optional(),
        agreedPrice: z.coerce.number().positive("Agreed fare must be greater than 0").max(100_000_000).optional(),
        depositAmount: z.coerce.number().min(0, "Deposit cannot be negative").max(100_000_000).optional(),
        depositMethod: z.enum(["BANK_TRANSFER", "CASH", "POS"]).optional(),
        depositReference: z.string().trim().max(120).optional(),
        codItemValue: z.coerce.number().min(0, "COD item value cannot be negative").max(100_000_000).optional(),
    });

export const recordDeliveryPaymentSchema = z.object({
    amount: z.coerce.number().positive("Payment amount must be greater than 0").max(100_000_000),
    method: z.enum(["BANK_TRANSFER", "CASH", "POS"]).default("BANK_TRANSFER"),
    collectedBy: z.enum(["COMPANY_DIRECT", "DRIVER"]).optional(),
    stage: z.enum(["DEPOSIT", "BALANCE", "FULL"]).optional(),
    reference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(300).optional(),
});

export const updateStatusSchema = z.object({
    status: z.nativeEnum(DeliveryStatus),
    deliveryOtp: z.string().length(6, "OTP must be exactly 6 characters").optional(),
    actualDropoffLatitude:z.number().min(-90).max(90).optional(),
    actualDropoffLongitude:z.number().min(-180).max(180).optional(),
    proofOfDeliveryPhotoUrl: z.string().optional(),
    signaturePhotoUrl: z.string().optional(),
});

export const uploadPodSchema = z.object({
    photoBase64: z.string().optional(),
    signatureBase64: z.string().optional(),
});



//middleware helper to validate request bodies

export const validateCreateDelivery = (req: any, res: any, next: any) => {
    const result = createDeliverySchema.safeParse(req.body);
    if (!result.success) {
        return res.status(400).json({ status: "error", errors: result.error.errors })
    }
    req.body = result.data;
    next()
}

export const validateUpdateStatus = (req: any, res: any, next: any) => {
    const result = updateStatusSchema.safeParse(req.body);
    if (!result.success) {
        return res.status(400).json({
            status: "error", errors: result.error.errors
        })
    }
    req.body = result.data;
    next();
}

export const validateRecordDeliveryPayment = (req: any, res: any, next: any) => {
    const result = recordDeliveryPaymentSchema.safeParse(req.body);
    if (!result.success) {
        return res.status(400).json({
            status: "error",
            message: result.error.errors[0]?.message || "Invalid payment data",
            errors: result.error.errors,
        });
    }
    req.body = result.data;
    next();
};




