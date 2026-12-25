import { connectDB } from '@/lib/mongodb';
import VendorQuotation from '@/models/VendorQuotation';
import RFQ from '@/models/RFQ';
import Product from '@/models/Product';
import Unit from '@/models/Unit';
import Vendor from '@/models/Vendor';
import Warehouse from '@/models/Warehouse';
import PurchaseOrder from '@/models/PurchaseOrder';
import { requirePermission } from '@/lib/auth';
import { generateDocumentNumber } from '@/services/numbering.service';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError, calculateLineTotals } from '@/lib/utilities/api';

export async function POST(_request, { params }) {
  try {
    const user = await requirePermission('purchases:approve');
    const { id } = await params;
    await connectDB();

    const quote = await VendorQuotation.findOne({ _id: id, companyId: user.companyId });
    if (!quote) return fail('Vendor quotation not found.', 404);
    if (quote.status === 'Awarded') return fail('Quotation has already been awarded.', 400);

    const [rfq, vendor] = await Promise.all([
      RFQ.findOne({ _id: quote.rfqId, companyId: user.companyId }),
      Vendor.findById(quote.vendorId).lean(),
    ]);
    if (!rfq) return fail('Referenced RFQ not found.', 404);
    const warehouse = await Warehouse.findById(rfq.warehouseId).lean();

    const enriched = [];
    for (const item of quote.items) {
      const prod = await Product.findById(item.productId).lean();
      if (!prod) continue;
      const uom = await Unit.findById(prod.uomId).lean();
      enriched.push({
        productId: prod._id,
        productSku: prod.sku,
        productName: prod.name,
        uomId: prod.uomId,
        uomSymbol: uom?.symbol || '',
        quantity: item.quotedQty,
        receivedQty: 0,
        rejectedQty: 0,
        pendingQty: item.quotedQty,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent || 0,
        taxPercent: item.taxPercent || 0,
      });
    }
    if (enriched.length === 0) return fail('No valid product lines on quotation.', 400);

    const totals = calculateLineTotals(enriched);
    const poNumber = await generateDocumentNumber('PO', { companyId: user.companyId });
    const po = await PurchaseOrder.create({
      companyId: user.companyId,
      poNumber,
      vendorId: quote.vendorId,
      warehouseId: rfq.warehouseId,
      prId: rfq.prId || null,
      rfqId: rfq._id,
      quotationId: quote._id,
      billingAddress: vendor?.billingAddress || {},
      deliveryAddress: warehouse?.address || {},
      paymentTermId: vendor?.paymentTermId || null,
      items: totals.items,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      otherCharges: quote.additionalCharges || 0,
      grandTotal: Number((totals.grandTotal + (quote.additionalCharges || 0)).toFixed(2)),
      notes: `Awarded from ${rfq.rfqNumber} / ${quote.quotationNumber}`,
      status: 'Draft',
      approvalHistory: [{ action: 'CREATE_FROM_QUOTE', status: 'Draft', by: user.id, byName: user.name, remarks: quote.quotationNumber, at: new Date() }],
      createdBy: user.id,
    });

    await VendorQuotation.updateMany({ rfqId: rfq._id, _id: { $ne: quote._id } }, { $set: { status: 'Rejected' } });
    quote.status = 'Awarded';
    await quote.save();
    rfq.status = 'Awarded';
    rfq.awardedVendorId = quote.vendorId;
    await rfq.save();

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'AWARD_QUOTATION',
      module: 'purchases',
      recordId: po._id,
      referenceDoc: poNumber,
      description: `Awarded quote ${quote.quotationNumber} for ${rfq.rfqNumber} and created Draft PO ${poNumber}`,
    });

    return ok({ quotation: quote, po }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
