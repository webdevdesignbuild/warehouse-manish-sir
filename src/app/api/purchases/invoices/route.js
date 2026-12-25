import { connectDB } from '@/lib/mongodb';
import PurchaseInvoice from '@/models/PurchaseInvoice';
import { requirePermission } from '@/lib/auth';
import { generateDocumentNumber } from '@/services/numbering.service';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET() {
  try {
    const user = await requirePermission('purchases:read');
    await connectDB();
    const items = await PurchaseInvoice.find({ companyId: user.companyId })
      .populate('vendorId', 'code name')
      .populate('poId', 'poNumber')
      .populate('grnId', 'grnNumber')
      .sort({ createdAt: -1 })
      .lean();
    return ok({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission('purchases:create');
    const body = await request.json();
    if (!body.vendorId || body.totalAmount === undefined) {
      return fail('Vendor and total amount are required.', 400);
    }
    await connectDB();
    const invoiceNumber = await generateDocumentNumber('PI', { companyId: user.companyId });
    const totalAmount = Number(body.totalAmount);
    const paidAmount = Number(body.paidAmount || 0);
    const doc = await PurchaseInvoice.create({
      companyId: user.companyId,
      invoiceNumber,
      vendorInvoiceRef: body.vendorInvoiceRef || '',
      vendorId: body.vendorId,
      poId: body.poId || null,
      grnId: body.grnId || null,
      invoiceDate: body.invoiceDate || new Date(),
      dueDate: body.dueDate || null,
      subtotal: Number(body.subtotal || totalAmount),
      cgstAmount: Number(body.cgstAmount || 0),
      sgstAmount: Number(body.sgstAmount || 0),
      igstAmount: Number(body.igstAmount || 0),
      taxTotal: Number(body.taxTotal ?? (Number(body.cgstAmount || 0) + Number(body.sgstAmount || 0) + Number(body.igstAmount || 0))),
      totalAmount,
      paidAmount,
      paymentStatus: paidAmount >= totalAmount ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid',
      notes: body.notes || '',
      createdBy: user.id,
    });
    return ok(doc, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
