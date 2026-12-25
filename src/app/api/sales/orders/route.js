import { connectDB } from '@/lib/mongodb';
import SalesOrder from '@/models/SalesOrder';
import Product from '@/models/Product';
import Customer from '@/models/Customer';
import { requirePermission } from '@/lib/auth';
import { salesOrderSchema } from '@/lib/validations';
import { generateDocumentNumber } from '@/services/numbering.service';
import { recordAudit } from '@/services/audit.service';
import { ok, fail, handleApiError, parsePagination, escapeRegex, calculateLineTotals } from '@/lib/utilities/api';

export async function GET(request) {
  try {
    const user = await requirePermission('sales:read');
    await connectDB();
    const { searchParams } = new URL(request.url);
    const { page, limit, skip, search } = parsePagination(searchParams);
    const filter = { companyId: user.companyId };
    if (searchParams.get('status')) filter.status = searchParams.get('status');
    if (searchParams.get('customerId')) filter.customerId = searchParams.get('customerId');
    if (searchParams.get('warehouseId')) filter.warehouseId = searchParams.get('warehouseId');
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ soNumber: rx }, { notes: rx }];
    }

    const [items, total] = await Promise.all([
      SalesOrder.find(filter)
        .populate('customerId', 'code name email')
        .populate('warehouseId', 'code name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SalesOrder.countDocuments(filter),
    ]);
    return ok({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission('sales:create');
    const raw = await request.json();
    const body = salesOrderSchema.parse(raw);

    await connectDB();
    const customer = await Customer.findById(body.customerId).lean();
    if (!customer) return fail('Customer not found.', 404);

    const enriched = [];
    for (const item of body.items) {
      const p = await Product.findById(item.productId).lean();
      if (!p) return fail(`Invalid product ID: ${item.productId}`, 400);
      enriched.push({
        productId: p._id,
        productSku: p.sku,
        productName: p.name,
        uomId: item.uomId || p.uomId,
        quantity: item.quantity,
        reservedQty: 0,
        dispatchedQty: 0,
        backorderQty: 0,
        remainingQty: item.quantity,
        unitPrice: item.unitPrice > 0 ? item.unitPrice : p.sellingPrice || 0,
        discountPercent: item.discountPercent,
        taxPercent: item.taxPercent,
      });
    }

    const totals = calculateLineTotals(enriched);
    const soNumber = await generateDocumentNumber('SO', { companyId: user.companyId });
    const doc = await SalesOrder.create({
      companyId: user.companyId,
      soNumber,
      customerId: customer._id,
      warehouseId: body.warehouseId,
      quotationId: body.quotationId || null,
      requiredDeliveryDate: body.requiredDeliveryDate || null,
      deliveryAddress: body.deliveryAddress?.line1 ? body.deliveryAddress : customer.deliveryAddress || {},
      allowBackorder: body.allowBackorder,
      items: totals.items,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      salesInvoiceRef: raw.salesInvoiceRef ? String(raw.salesInvoiceRef).trim() : '',
      notes: body.notes || '',
      status: raw.submit ? 'Pending Approval' : 'Draft',
      approvalHistory: [
        { action: raw.submit ? 'SUBMIT' : 'CREATE', status: raw.submit ? 'Pending Approval' : 'Draft', by: user.id, byName: user.name, at: new Date() },
      ],
      createdBy: user.id,
    });

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'CREATE_SALES_ORDER',
      module: 'sales',
      recordId: doc._id,
      referenceDoc: soNumber,
      description: `Created Sales Order ${soNumber} for ${customer.name} (₹${totals.grandTotal})`,
    });

    return ok(doc, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
