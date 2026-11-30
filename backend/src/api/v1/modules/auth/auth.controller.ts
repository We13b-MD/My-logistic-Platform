import { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { GoogleAuthService } from "./googleAuth.service";

const authService = new AuthService();
const googleAuthService = new GoogleAuthService();

export class AuthController {
  async register(req: Request, res: Response): Promise<void> {
    try {
      const { user, token } = await authService.register(req.body);
      res.status(201).json({
        status: "success",
        data: {
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
            createdAt: user.createdAt,
          },
          token,
        },
      });
    } catch (error: any) {
      res.status(400).json({
        status: "error",
        message: error.message || "Registration failed",
      });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    try {
      const { user, token } = await authService.login(req.body);
      res.status(200).json({
        status: "success",
        data: {
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
          },
          token,
        },
      });
    } catch (error: any) {
      res.status(401).json({
        status: "error",
        message: error.message || "Login failed",
      });
    }
  }

  async createStaff(req: Request, res: Response): Promise<void> {
    try {
      const tenantId = req.user?.tenantId;
      if (!tenantId) {
        res.status(401).json({ status: "error", message: "Unauthorized" });
        return;
      }

      const { email, password } = req.body;
      const { user } = await authService.register({
        email,
        password,
        role: "TENANT_SUB_ADMIN",
        tenantId,
      });

      res.status(201).json({
        status: "success",
        message: "Dispatcher account created successfully",
        data: {
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
            tenantId: user.tenantId,
            createdAt: user.createdAt,
          },
        },
      });
    } catch (error: any) {
      res.status(400).json({
        status: "error",
        message: error.message || "Failed to create dispatcher account",
      });
    }
  }

  async googleAuth(req: Request, res: Response): Promise<void> {
    try {
      const { idToken, accessToken, name, avatarUrl, requestedRole } = req.body;
      if (!idToken && !accessToken) {
        res.status(401).json({ status: "error", message: "A verified Google token is required for Google OAuth" });
        return;
      }

      const result = await googleAuthService.authenticateWithGoogle({
        idToken,
        accessToken,
        name,
        avatarUrl,
        requestedRole,
      });


      res.status(200).json({
        status: "success",
        data: {
          user: result.user,
          token: result.token,
          isNewUser: result.isNewUser,
          needsCompanyRegistration: result.needsCompanyRegistration,
          googleProfile: (result as any).googleProfile || null,
        },
      });
    } catch (error: any) {
      console.error("Google Auth Backend Exception:", error);
      res.status(401).json({
        status: "error",
        message: error.message || "Google authentication failed",
      });
    }
  }

  async requestOtp(req: Request, res: Response): Promise<void> {
    try {
      const { email } = req.body;
      const result = await authService.requestOtp(email);
      res.status(200).json({
        status: "success",
        message: `Recovery code dispatched to ${result.email}`,
        data: result,
      });
    } catch (error: any) {
      const isNotFound = error.message?.includes("not registered");
      res.status(isNotFound ? 404 : 400).json({
        status: "error",
        message: error.message || "Failed to send OTP email",
      });
    }
  }

  async resetPassword(req: Request, res: Response): Promise<void> {
    try {
      const { email, otpCode, newPassword } = req.body;
      const result = await authService.resetPassword({ email, otpCode, newPassword });
      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (error: any) {
      res.status(400).json({
        status: "error",
        message: error.message || "Failed to reset password",
      });
    }
  }

  async deleteAccount(req: Request, res: Response): Promise<void> {
    try {
      const user = req.user;
      const { reason } = req.body || {};

      if (!user || !user.id) {
        res.status(401).json({ status: "error", message: "Unauthorized" });
        return;
      }

      const result = await authService.deleteAccount(user.id, user.tenantId, reason);
      res.status(200).json({
        status: "success",
        data: result,
      });
    } catch (error: any) {
      res.status(400).json({
        status: "error",
        message: error.message || "Failed to delete account",
      });
    }
  }
}


