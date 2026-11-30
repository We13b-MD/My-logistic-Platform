import { Router } from "express";
import { AuthController } from "./auth.controller";
import { validateRegister, validateLogin, validateCreateStaff } from "./auth.validator";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import {
  loginLimiter,
  registerLimiter,
  passwordResetLimiter,
  generalApiLimiter,
} from "../../middlewares/rateLimiter.middleware";

const authRouter = Router();
const authController = new AuthController();

authRouter.post("/register", registerLimiter, validateRegister, (req, res) => authController.register(req, res));
authRouter.post("/login", loginLimiter, validateLogin, (req, res) => authController.login(req, res));
authRouter.post("/google", loginLimiter, (req, res) => authController.googleAuth(req, res));
authRouter.post("/request-otp", passwordResetLimiter, (req, res) => authController.requestOtp(req, res));
authRouter.post("/reset-password", passwordResetLimiter, (req, res) => authController.resetPassword(req, res));
authRouter.delete("/delete-account", authenticate, generalApiLimiter, (req, res) => authController.deleteAccount(req, res));

// Protected route: Tenant Super Admin creates Dispatchers (TENANT_SUB_ADMIN) inside their own company
authRouter.post(
  "/staff",
  authenticate,
  authorize(["TENANT_SUPER_ADMIN"]),
  generalApiLimiter,
  validateCreateStaff,
  (req, res) => authController.createStaff(req, res)
);


// Protected profile route to test authentication middleware
authRouter.get("/profile", authenticate, (req, res) => {
  res.status(200).json({
    status: "success",
    message: "You have accessed a protected route!",
    user: req.user,
  });
});

// Admin-only test route to verify role authorization middleware
authRouter.get("/admin-only", authenticate, authorize(["TENANT_SUPER_ADMIN"]), (req, res) => {
  res.status(200).json({
    status: "success",
    message: "Welcome Super Admin! You have access to this route.",
  });
});

export { authRouter };
