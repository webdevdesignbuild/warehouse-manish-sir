import { connectDB } from '@/lib/mongodb';
import SalesQuotation from '@/models/SalesQuotation';
import SalesOrder from '@/models/SalesOrder';
import Customer from '@/models/Customer';
import Product from '@/models/Product';
import { requirePermission } from '@/lib/auth';
import { generateDocumentNumber } from '@/services/numbering.service';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError, calculateLineTotals } from '@/lib/utilities/api';

export async function POST(_request, { params }) {
  try {
    const user = await requirePermission('sales:create');
    const { id } = await params;
    await connectDB();

    const quote = await SalesQuotation.findOne({ _id: id, companyId: user.companyId });
    if (!quote) return fail('Sales quotation not found.', 404);
    if (quote.status === 'Converted') return fail('Quotation is already converted to a Sales Order.', 400);

    const customer = await Customer.findById(quote.customerId).lean();
    const enriched = [];
    for (const item of quote.items) {
      const p = await Product.findById(item.productId).lean();
      if (!p) continue;
      enriched.push({
        productId: p._id,
        productSku: p.sku,
        productName: p.name,
        uomId: p.uomId,
        quantity: item.quantity,
        reservedQty: 0,
        dispatchedQty: 0,
        backorderQty: 0,
        remainingQty: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent || 0,
        taxPercent: item.taxPercent || 0,
      });
    }
    const totals = calculateLineTotals(enriched);
    const soNumber = await generateDocumentNumber('SO', { companyId: user.companyId });
    const so = await SalesOrder.create({
      companyId: user.companyId,
      soNumber,
      customerId: quote.customerId,
      warehouseId: quote.warehouseId,
      quotationId: quote._id,
      deliveryAddress: customer?.deliveryAddress || {},
      items: totals.items,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      notes: `Converted from ${quote.quotationNumber}`,
      status: 'Draft',
      approvalHistory: [{ action: 'CONVERT_FROM_QUOTE', status: 'Draft', by: user.id, byName: user.name, remarks: quote.quotationNumber, at: new Date() }],
      createdBy: user.id,
    });

    quote.status = 'Converted';
    await quote.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'CONVERT_SALES_QUOTATION',
      module: 'sales',
      recordId: so._id,
      referenceDoc: soNumber,
      description: `Converted quotation ${quote.quotationNumber} to Sales Order ${soNumber}`,
    });

    return ok({ quotation: quote, salesOrder: so }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
