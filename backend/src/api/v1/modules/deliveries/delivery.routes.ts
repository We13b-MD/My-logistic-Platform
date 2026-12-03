import { Router } from 'express';
import { DeliveryController } from './delivery.controller';
import { authenticate, authorize } from '../../middlewares/auth.middleware'
import { validateCreateDelivery, validateUpdateStatus, validateRecordDeliveryPayment } from './delivery.validation';
import { generalApiLimiter } from '../../middlewares/rateLimiter.middleware';
import { checkTenantSubscription } from '../../middlewares/subscription.middleware';

const deliveryRouter = Router();
const deliveryController = new DeliveryController();


// Create a delivery restricted to active subscriptions/valid trial
deliveryRouter.post(
    '/',
    authenticate,
    checkTenantSubscription,
    authorize(['CUSTOMER', 'TENANT_SUPER_ADMIN', 'TENANT_SUB_ADMIN']),
    generalApiLimiter,
    validateCreateDelivery,
    (req, res) => deliveryController.create(req, res)
);


// Get available unassigned deliveries for online drivers to claim (must precede /:id)
deliveryRouter.get(
    '/available',
    authenticate,
    authorize(['DRIVER']),
    generalApiLimiter,
    (req, res) => deliveryController.getAvailable(req, res)
);

// Claim/accept an unassigned delivery by driver
deliveryRouter.post(
    '/:id/claim',
    authenticate,
    authorize(['DRIVER']),
    generalApiLimiter,
    (req, res) => deliveryController.claim(req, res)
);

// Dispatcher-led assignment: Admin/Dispatcher assigns a delivery to a specific driver
deliveryRouter.post(
    '/:id/assign',
    authenticate,
    authorize(['TENANT_SUPER_ADMIN', 'TENANT_SUB_ADMIN']),
    generalApiLimiter,
    (req, res) => deliveryController.assignDriver(req, res)
);

// Get delivery by id (Accessible by customer, driver, and admin of the same tenant)
deliveryRouter.get(
    '/:id',
    authenticate,
    generalApiLimiter,
    (req, res) => deliveryController.getById(req, res)
);

// List deliveries (Accessible by customer, driver, and admin of the same tenant)
deliveryRouter.get(
    '/',
    authenticate,
    generalApiLimiter,
    (req, res) => deliveryController.list(req, res)
);

// Update delivery status (Drivers for their assigned deliveries, or Tenant Admins/Dispatchers)
deliveryRouter.patch(
    '/:id/status',
    authenticate,
    authorize(['DRIVER', 'TENANT_SUPER_ADMIN', 'TENANT_SUB_ADMIN']),
    generalApiLimiter,
    validateUpdateStatus,
    (req, res) => deliveryController.updateStatus(req, res)
);

// Upload POD photo & signature base64 strings to R2 / local fallback
deliveryRouter.post(
    '/upload-pod',
    authenticate,
    authorize(['DRIVER', 'TENANT_SUPER_ADMIN', 'TENANT_SUB_ADMIN']),
    generalApiLimiter,
    (req, res) => deliveryController.uploadPOD(req, res)
);

// Record a deposit / balance payment or confirm bank transfer alert
deliveryRouter.post(
    '/:id/payments',
    authenticate,
    authorize(['DRIVER', 'TENANT_SUPER_ADMIN', 'TENANT_SUB_ADMIN']),
    generalApiLimiter,
    validateRecordDeliveryPayment,
    (req, res) => deliveryController.recordPayment(req, res)
);

// List payment installments for a delivery
deliveryRouter.get(
    '/:id/payments',
    authenticate,
    generalApiLimiter,
    (req, res) => deliveryController.getPayments(req, res)
);

export { deliveryRouter }




/** update  delivery status (State machine transitions validated at service level ) */