import { connectDB } from '@/lib/mongodb';
import SalesOrder from '@/models/SalesOrder';
import Product from '@/models/Product';
import { requirePermission } from '@/lib/auth';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError, calculateLineTotals } from '@/lib/utilities/api';

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission('sales:read');
    const { id } = await params;
    await connectDB();
    const so = await SalesOrder.findOne({ _id: id, companyId: user.companyId })
      .populate('customerId', 'code name email phone')
      .populate('warehouseId', 'code name')
      .lean();
    if (!so) return fail('Sales order not found.', 404);
    return ok(so);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('sales:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const so = await SalesOrder.findOne({ _id: id, companyId: user.companyId });
    if (!so) return fail('Sales order not found.', 404);

    // Always allow updating salesInvoiceRef even after dispatch
    if (body.salesInvoiceRef !== undefined) {
      so.salesInvoiceRef = String(body.salesInvoiceRef || '').trim();
    }

    const amendingItems = Array.isArray(body.items) && body.items.length > 0;
    if (amendingItems) {
      if (['Partially Dispatched', 'Fully Dispatched', 'Completed', 'Cancelled'].includes(so.status)) {
        return fail(`Cannot amend order items in status "${so.status}".`, 400);
      }
      const enriched = [];
      for (const item of body.items) {
        const p = await Product.findById(item.productId).lean();
        if (!p) return fail(`Invalid product ID: ${item.productId}`, 400);
        const qty = Number(item.quantity);
        if (qty <= 0) return fail('Item quantity must be positive.', 400);
        enriched.push({
          productId: p._id,
          productSku: p.sku,
          productName: p.name,
          uomId: item.uomId || p.uomId,
          quantity: qty,
          reservedQty: 0,
          dispatchedQty: 0,
          backorderQty: 0,
          remainingQty: qty,
          unitPrice: Number(item.unitPrice ?? p.sellingPrice ?? 0),
          discountPercent: Number(item.discountPercent || 0),
          taxPercent: Number(item.taxPercent || 0),
        });
      }
      const totals = calculateLineTotals(enriched);
      so.items = totals.items;
      so.subtotal = totals.subtotal;
      so.discountTotal = totals.discountTotal;
      so.taxTotal = totals.taxTotal;
      so.grandTotal = totals.grandTotal;
      so.revision = (so.revision || 1) + 1;
    }

    if (body.requiredDeliveryDate !== undefined) so.requiredDeliveryDate = body.requiredDeliveryDate || null;
    if (body.allowBackorder !== undefined) so.allowBackorder = Boolean(body.allowBackorder);
    if (body.notes !== undefined) so.notes = body.notes;

    so.approvalHistory.push({
      action: amendingItems ? 'AMEND' : 'UPDATE',
      status: so.status,
      by: user.id,
      byName: user.name,
      remarks: body.amendmentReason || (amendingItems ? `Amended to Rev ${so.revision}` : `Updated invoice ref / notes`),
      at: new Date(),
    });
    await so.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: amendingItems ? 'AMEND_SALES_ORDER' : 'UPDATE_SALES_ORDER',
      module: 'sales',
      recordId: so._id,
      referenceDoc: so.soNumber,
      description: amendingItems ? `Amended SO ${so.soNumber} to Rev ${so.revision}` : `Updated SO ${so.soNumber}`,
    });

    return ok(so);
  } catch (err) {
    return handleApiError(err);
  }
}
