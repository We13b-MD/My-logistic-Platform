import apiClient from '@/utils/axios';

export const authApi = {
  // Login — works for all roles
  login: (email: string, password: string) =>
    apiClient.post('/auth/login', { email, password }),

  // Register a Driver or Customer under an existing tenant
  register: (data: {
    email: string;
    password: string;
    role: 'CUSTOMER' | 'DRIVER';
    tenantId: string;
  }) => apiClient.post('/auth/register', data),

  // Google OAuth 2.0 Login (sends verified Google token to backend)
  googleLogin: (payload: {
    accessToken?: string;
    idToken?: string;
    email?: string;
    googleId?: string;
    name?: string;
    avatarUrl?: string;
    requestedRole?: string;
  }) => apiClient.post('/auth/google', payload),

  // Request Password Reset OTP / Recovery Email
  requestPasswordReset: (email: string) =>
    apiClient.post('/auth/request-otp', { email }),

  // Complete Password Reset with OTP
  resetPassword: (payload: { email: string; otpCode: string; newPassword: string }) =>
    apiClient.post('/auth/reset-password', payload),

  // Request Account & Data Deletion (NDPR/GDPR & App Store Compliance)
  deleteAccount: (reason?: string) =>
    apiClient.delete('/auth/delete-account', { data: { reason } }),
};

