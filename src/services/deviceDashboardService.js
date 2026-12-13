import api from './apiService';

export const getDeviceDashboardBatch = async (orgId) => {
    const resolvedOrgId = Number(orgId || 0);
    const params = resolvedOrgId > 0 ? { orgId: resolvedOrgId } : {};
    const response = await api.get('/api/device-dashboard/batch', { params });
    const payload = response?.data;

    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.vehicles)) return payload.vehicles;

    throw new Error('Unexpected device dashboard response format.');
};
