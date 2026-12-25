import { requirePermission } from '@/lib/auth';
import { getDashboardAnalytics } from '@/services/reporting.service';
import { ok, handleApiError } from '@/lib/utilities/api';

export async function GET(request) {
  try {
    const user = await requirePermission('dashboard:read');
    const { searchParams } = new URL(request.url);
    const warehouseId = searchParams.get('warehouseId') || null;
    const days = Number(searchParams.get('days') || 30);
    const forceRefresh = searchParams.get('refresh') === 'true';

    const data = await getDashboardAnalytics({
      companyId: user.companyId,
      warehouseId,
      days,
      forceRefresh,
    });
    return ok(data);
  } catch (err) {
    return handleApiError(err);
  }
}
