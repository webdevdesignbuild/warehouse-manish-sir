import { connectDB } from '@/lib/mongodb';
import PickingList from '@/models/PickingList';
import DispatchOrder from '@/models/DispatchOrder';
import { requirePermission } from '@/lib/auth';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('warehouses:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const pk = await PickingList.findOne({ _id: id, companyId: user.companyId });
    if (!pk) return fail('Picking list not found.', 404);

    let allFull = true;
    for (const item of pk.items) {
      const match = (body.items || []).find((u) => String(u.productId) === String(item.productId));
      const picked = match ? Math.max(0, Number(match.pickedQty)) : item.requiredQty;
      item.pickedQty = Math.min(picked, item.requiredQty);
      item.shortPickQty = Math.max(0, Number((item.requiredQty - item.pickedQty).toFixed(4)));
      item.status = item.shortPickQty > 0 ? 'Short Picked' : 'Picked';
      if (item.shortPickQty > 0) allFull = false;
    }

    pk.status = allFull ? 'Picked' : 'Short Picked';
    pk.completedAt = new Date();
    if (body.notes !== undefined) pk.notes = body.notes;
    await pk.save();

    if (pk.dispatchOrderId) {
      const d = await DispatchOrder.findById(pk.dispatchOrderId);
      if (d && ['Approved', 'Picking'].includes(d.status)) {
        d.status = 'Picked';
        for (const dItem of d.items) {
          const pkItem = pk.items.find((i) => String(i.productId) === String(dItem.productId));
          if (pkItem) dItem.pickedQty = pkItem.pickedQty;
        }
        await d.save();
      }
    }

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'CONFIRM_PICKING',
      module: 'warehouses',
      recordId: pk._id,
      referenceDoc: pk.pickingNumber,
      description: `Confirmed picking list ${pk.pickingNumber} (${pk.status})`,
    });

    return ok(pk);
  } catch (err) {
    return handleApiError(err);
  }
}
