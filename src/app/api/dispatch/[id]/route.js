import { connectDB } from '@/lib/mongodb';
import DispatchOrder from '@/models/DispatchOrder';
import { requirePermission } from '@/lib/auth';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission('dispatch:read');
    const { id } = await params;
    await connectDB();
    const doc = await DispatchOrder.findOne({ _id: id, companyId: user.companyId })
      .populate('customerId', 'code name phone email gstin billingAddress deliveryAddress')
      .populate('warehouseId', 'code name address phone gstin')
      .populate('transporterId', 'code name phone')
      .lean();
    if (!doc) return fail('Dispatch order not found.', 404);
    return ok(doc);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('dispatch:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const doc = await DispatchOrder.findOne({ _id: id, companyId: user.companyId });
    if (!doc) return fail('Dispatch order not found.', 404);

    if (body.vehicleNumber !== undefined) doc.vehicleNumber = body.vehicleNumber;
    if (body.driverName !== undefined) doc.driverName = body.driverName;
    if (body.driverContact !== undefined) doc.driverContact = body.driverContact;
    if (body.trackingNumber !== undefined) doc.trackingNumber = body.trackingNumber;
    if (body.remarks !== undefined) doc.remarks = body.remarks;
    if (body.status && ['In Transit', 'Ready to Ship', 'Returned'].includes(body.status)) {
      doc.status = body.status;
    }

    doc.approvalHistory.push({
      action: 'TRACKING_UPDATE',
      status: doc.status,
      by: user.id,
      byName: user.name,
      remarks: body.remarks || `Updated tracking: ${doc.trackingNumber || '-'} / ${doc.vehicleNumber || '-'}`,
      at: new Date(),
    });
    await doc.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'UPDATE_DISPATCH_TRACKING',
      module: 'dispatch',
      recordId: doc._id,
      referenceDoc: doc.dispatchNumber,
      description: `Updated dispatch ${doc.dispatchNumber} (${doc.status}, tracking: ${doc.trackingNumber || '-'})`,
    });

    return ok(doc);
  } catch (err) {
    return handleApiError(err);
  }
}
