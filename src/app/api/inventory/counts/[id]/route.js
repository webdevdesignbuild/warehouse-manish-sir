import { connectDB } from '@/lib/mongodb';
import StockCount from '@/models/StockCount';
import { requirePermission } from '@/lib/auth';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission('inventory:read');
    const { id } = await params;
    await connectDB();
    const sc = await StockCount.findOne({ _id: id, companyId: user.companyId })
      .populate('warehouseId', 'code name')
      .populate('items.productId', 'sku name')
      .populate('items.locationId', 'code name')
      .lean();
    if (!sc) return fail('Stock count not found.', 404);
    return ok(sc);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('inventory:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const sc = await StockCount.findOne({ _id: id, companyId: user.companyId });
    if (!sc) return fail('Stock count not found.', 404);
    if (sc.status === 'Reconciled') return fail('Cannot modify a reconciled stock count.', 400);

    if (Array.isArray(body.items)) {
      for (const upd of body.items) {
        const line = sc.items.find(
          (i) =>
            String(i.productId) === String(upd.productId) &&
            String(i.locationId || '') === String(upd.locationId || '') &&
            String(i.batchNumber || '') === String(upd.batchNumber || '')
        );
        if (!line) continue;
        line.physicalQty = Math.max(0, Number(upd.physicalQty ?? line.physicalQty));
        line.varianceQty = Number((line.physicalQty - (line.systemQty || 0)).toFixed(4));
        if (upd.remarks !== undefined) line.remarks = upd.remarks;
      }
    }

    if (body.status && ['Counting', 'Pending Approval'].includes(body.status)) {
      sc.status = body.status;
    }
    if (body.notes !== undefined) sc.notes = body.notes;
    await sc.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'UPDATE_STOCK_COUNT',
      module: 'inventory',
      recordId: sc._id,
      referenceDoc: sc.countNumber,
      description: `Updated physical counts for ${sc.countNumber}`,
    });

    return ok(sc);
  } catch (err) {
    return handleApiError(err);
  }
}
