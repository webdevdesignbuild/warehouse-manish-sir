import { connectDB } from '@/lib/mongodb';
import DispatchOrder from '@/models/DispatchOrder';
import PickingList from '@/models/PickingList';
import WarehouseLocation from '@/models/WarehouseLocation';
import { requirePermission } from '@/lib/auth';
import { shipDispatchOrder, confirmDelivery } from '@/services/dispatch.service';
import { generateDocumentNumber } from '@/services/numbering.service';
import { getClientIp } from '@/lib/auth/rateLimiter';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { action, remarks = '' } = body;
    const ip = getClientIp(request);

    if (action === 'ship') {
      const user = await requirePermission('dispatch:update');
      return ok(await shipDispatchOrder(id, user, ip));
    }
    if (action === 'deliver') {
      const user = await requirePermission('dispatch:update');
      return ok(await confirmDelivery(id, body, user, ip));
    }

    const user = await requirePermission(action === 'approve' ? 'dispatch:approve' : 'dispatch:update');
    await connectDB();
    const dispatch = await DispatchOrder.findById(id);
    if (!dispatch) return fail('Dispatch order not found', 404);

    if (action === 'approve') {
      dispatch.status = 'Approved';
      if (!dispatch.pickingNumber) {
        dispatch.pickingNumber = await generateDocumentNumber('PK', { companyId: user.companyId });
      }
      const existingPick = await PickingList.findOne({ dispatchOrderId: dispatch._id }).lean();
      if (!existingPick) {
        const pickItems = [];
        for (const item of dispatch.items) {
          let locCode = '';
          if (item.locationId) {
            const loc = await WarehouseLocation.findById(item.locationId).select('code').lean();
            locCode = loc?.code || '';
          }
          pickItems.push({
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            locationId: item.locationId || null,
            locationCode: locCode,
            batchNumber: item.batchNumber || '',
            requiredQty: item.dispatchQty,
            pickedQty: 0,
            shortPickQty: 0,
            status: 'Pending',
          });
        }
        await PickingList.create({
          companyId: user.companyId,
          pickingNumber: dispatch.pickingNumber,
          salesOrderId: dispatch.salesOrderId,
          salesOrderNumber: dispatch.salesOrderNumber,
          dispatchOrderId: dispatch._id,
          warehouseId: dispatch.warehouseId,
          items: pickItems,
          status: 'Pending',
          notes: `Auto-generated for dispatch ${dispatch.dispatchNumber}`,
        });
      }
    } else if (action === 'pick') {
      dispatch.status = 'Picked';
      dispatch.items.forEach((i) => { i.pickedQty = i.dispatchQty; });
    } else if (action === 'pack') {
      dispatch.status = 'Packed';
      if (!dispatch.packingNumber) dispatch.packingNumber = await generateDocumentNumber('PKG', { companyId: user.companyId });
      dispatch.items.forEach((i) => { i.packedQty = i.dispatchQty; });
    } else if (action === 'reject') {
      dispatch.status = 'Rejected';
    } else if (action === 'return') {
      if (!['Dispatched', 'In Transit', 'Delivered', 'Partially Delivered'].includes(dispatch.status)) {
        return fail('Only shipped or delivered dispatches can be marked Returned.', 400);
      }
      dispatch.status = 'Returned';
    } else if (action === 'cancel') {
      if (['Dispatched', 'Delivered', 'Partially Delivered'].includes(dispatch.status)) {
        return fail('Cannot cancel a dispatch after it has shipped.', 400);
      }
      dispatch.status = 'Cancelled';
    } else {
      return fail(`Unknown dispatch action: ${action}`, 400);
    }

    dispatch.approvalHistory.push({
      action: action.toUpperCase(),
      status: dispatch.status,
      by: user.id,
      byName: user.name,
      remarks,
      at: new Date(),
    });
    await dispatch.save();
    return ok(dispatch);
  } catch (err) {
    return handleApiError(err);
  }
}
