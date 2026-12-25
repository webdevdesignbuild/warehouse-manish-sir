import { connectDB } from '@/lib/mongodb';
import PurchaseInvoice from '@/models/PurchaseInvoice';
import { requirePermission } from '@/lib/auth';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('purchases:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const inv = await PurchaseInvoice.findOne({ _id: id, companyId: user.companyId });
    if (!inv) return fail('Purchase invoice not found.', 404);

    if (body.paymentAmount !== undefined) {
      const add = Number(body.paymentAmount);
      if (add <= 0) return fail('Payment amount must be positive.', 400);
      inv.paidAmount = Number(((inv.paidAmount || 0) + add).toFixed(2));
    } else if (body.paidAmount !== undefined) {
      inv.paidAmount = Math.max(0, Number(body.paidAmount));
    }

    if (body.notes !== undefined) inv.notes = body.notes;
    inv.paymentStatus = inv.paidAmount >= inv.totalAmount - 0.01 ? 'Paid' : inv.paidAmount > 0 ? 'Partial' : 'Unpaid';
    await inv.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'UPDATE_PURCHASE_INVOICE',
      module: 'purchases',
      recordId: inv._id,
      referenceDoc: inv.invoiceNumber,
      description: `Updated payment on ${inv.invoiceNumber}: paid ₹${inv.paidAmount} / ₹${inv.totalAmount} (${inv.paymentStatus})`,
    });

    return ok(inv);
  } catch (err) {
    return handleApiError(err);
  }
}
