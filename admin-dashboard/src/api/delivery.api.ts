import apiClient from '@/utils/axios';

export const deliveryApi = {
  create: (data: object) => apiClient.post('/deliveries', data),
  list: (params?: object) => apiClient.get('/deliveries', { params }),
  getById: (id: string) => apiClient.get(`/deliveries/${id}`),
  updateStatus: (id: string, data: object) => apiClient.patch(`/deliveries/${id}/status`, data),
  uploadPOD: (data: { photoBase64?: string; signatureBase64?: string }) => apiClient.post('/deliveries/upload-pod', data),
  getDashboardMetrics: () => apiClient.get('/dashboard/metrics'),
  getAvailable: () => apiClient.get('/deliveries/available'),
  claim: (id: string) => apiClient.post(`/deliveries/${id}/claim`),
  assignDriver: (deliveryId: string, driverId: string) => apiClient.post(`/deliveries/${deliveryId}/assign`, { driverId }),
  recordPayment: (
    deliveryId: string,
    data: {
      amount: number;
      method: 'BANK_TRANSFER' | 'CASH' | 'POS';
      collectedBy?: 'COMPANY_DIRECT' | 'DRIVER';
      stage?: 'DEPOSIT' | 'BALANCE' | 'FULL';
      reference?: string;
      notes?: string;
    }
  ) => apiClient.post(`/deliveries/${deliveryId}/payments`, data),
  getPayments: (deliveryId: string) => apiClient.get(`/deliveries/${deliveryId}/payments`),
};


