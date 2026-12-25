import { connectDB } from '@/lib/mongodb';
import Customer from '@/models/Customer';
import SalesOrder from '@/models/SalesOrder';
import SalesReturn from '@/models/SalesReturn';
import { requirePermission } from '@/lib/auth';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission('customers:read');
    const { id } = await params;
    await connectDB();

    const [customer, orders, returns] = await Promise.all([
      Customer.findOne({ _id: id, companyId: user.companyId }).lean(),
      SalesOrder.find({ companyId: user.companyId, customerId: id }).populate('warehouseId', 'code name').sort({ createdAt: -1 }).limit(100).lean(),
      SalesReturn.find({ companyId: user.companyId, customerId: id }).populate('salesOrderId', 'soNumber').sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    if (!customer) return fail('Customer not found.', 404);

    const totalOrders = orders.filter((o) => o.status !== 'Cancelled').length;
    const totalValue = Number(orders.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + (o.grandTotal || 0), 0).toFixed(2));
    return ok({ customer, orders, returns, summary: { totalOrders, totalValue, totalReturns: returns.length } });
  } catch (err) {
    return handleApiError(err);
  }
}
