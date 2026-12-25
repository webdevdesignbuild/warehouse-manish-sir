import { connectDB } from '@/lib/mongodb';
import PurchaseOrder from '@/models/PurchaseOrder';
import GoodsReceiptNote from '@/models/GoodsReceiptNote';
import Product from '@/models/Product';
import Unit from '@/models/Unit';
import { requirePermission } from '@/lib/auth';
import { ok, fail, handleApiError, calculateLineTotals } from '@/lib/utilities/api';
import { recordAudit } from '@/services/audit.service';

export async function GET(_request, { params }) {
  try {
    await requirePermission('purchases:read');
    const { id } = await params;
    await connectDB();

    const [po, grns] = await Promise.all([
      PurchaseOrder.findById(id)
        .populate('vendorId', 'code name email phone gstin billingAddress')
        .populate('warehouseId', 'code name address')
        .populate('paymentTermId', 'code name dueDays')
        .lean(),
      GoodsReceiptNote.find({ poId: id }).sort({ createdAt: -1 }).lean(),
    ]);
    if (!po) return fail('Purchase Order not found', 404);
    return ok({ po, grns });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('purchases:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const po = await PurchaseOrder.findOne({ _id: id, companyId: user.companyId });
    if (!po) return fail('Purchase Order not found', 404);
    if (['Partially Received', 'Fully Received', 'Closed', 'Cancelled'].includes(po.status)) {
      return fail(`Cannot amend PO in status "${po.status}".`, 400);
    }

    if (Array.isArray(body.items) && body.items.length > 0) {
      const enriched = [];
      for (const item of body.items) {
        const prod = await Product.findById(item.productId).lean();
        if (!prod) return fail(`Invalid product ID: ${item.productId}`, 400);
        const uom = await Unit.findById(item.uomId || prod.uomId).lean();
        const qty = Number(item.quantity);
        if (qty <= 0) return fail('Item quantity must be positive.', 400);
        enriched.push({
          productId: prod._id,
          productSku: prod.sku,
          productName: prod.name,
          uomId: uom?._id || prod.uomId,
          uomSymbol: uom?.symbol || '',
          quantity: qty,
          receivedQty: 0,
          rejectedQty: 0,
          pendingQty: qty,
          unitPrice: Number(item.unitPrice || 0),
          discountPercent: Number(item.discountPercent || 0),
          taxPercent: Number(item.taxPercent || 0),
        });
      }
      const totals = calculateLineTotals(enriched);
      po.items = totals.items;
      po.subtotal = totals.subtotal;
      po.discountTotal = totals.discountTotal;
      po.taxTotal = totals.taxTotal;
      if (body.freightCharges !== undefined) po.freightCharges = Number(body.freightCharges || 0);
      if (body.otherCharges !== undefined) po.otherCharges = Number(body.otherCharges || 0);
      po.grandTotal = Number((totals.grandTotal + (po.freightCharges || 0) + (po.otherCharges || 0)).toFixed(2));
    }

    if (body.expectedDeliveryDate !== undefined) po.expectedDeliveryDate = body.expectedDeliveryDate || null;
    if (body.notes !== undefined) po.notes = body.notes;
    po.revision = (po.revision || 1) + 1;
    po.approvalHistory.push({
      action: 'AMEND',
      status: po.status,
      by: user.id,
      byName: user.name,
      remarks: body.amendmentReason || `Amended to Rev ${po.revision}`,
      at: new Date(),
    });
    await po.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'AMEND_PO',
      module: 'purchases',
      recordId: po._id,
      referenceDoc: po.poNumber,
      description: `Amended PO ${po.poNumber} to Rev ${po.revision} (Total: ₹${po.grandTotal})`,
    });

    return ok(po);
  } catch (err) {
    return handleApiError(err);
  }
}
