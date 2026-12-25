import { connectDB } from '@/lib/mongodb';
import GoodsReceiptNote from '@/models/GoodsReceiptNote';
import PurchaseOrder from '@/models/PurchaseOrder';
import { requirePermission } from '@/lib/auth';
import { grnSchema } from '@/lib/validations';
import { generateDocumentNumber } from '@/services/numbering.service';
import { postGRN } from '@/services/purchase.service';
import { recordAudit } from '@/services/audit.service';
import { getClientIp } from '@/lib/auth/rateLimiter';
import { ok, fail, handleApiError, parsePagination, escapeRegex } from '@/lib/utilities/api';

export async function GET(request) {
  try {
    const user = await requirePermission('purchases:read');
    await connectDB();
    const { searchParams } = new URL(request.url);
    const { page, limit, skip, search } = parsePagination(searchParams);
    const filter = { companyId: user.companyId };
    if (searchParams.get('status')) filter.status = searchParams.get('status');
    if (searchParams.get('poId')) filter.poId = searchParams.get('poId');
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ grnNumber: rx }, { poNumber: rx }, { vendorInvoiceNumber: rx }];
    }

    const [items, total] = await Promise.all([
      GoodsReceiptNote.find(filter)
        .populate('vendorId', 'code name')
        .populate('warehouseId', 'code name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      GoodsReceiptNote.countDocuments(filter),
    ]);
    return ok({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission('purchases:create');
    const raw = await request.json();
    const body = grnSchema.parse(raw);

    await connectDB();
    const po = await PurchaseOrder.findById(body.poId).lean();
    if (!po) return fail('Purchase Order not found', 404);
    if (!['Approved', 'Released', 'Partially Received'].includes(po.status)) {
      return fail(`PO ${po.poNumber} must be Approved/Released to create a GRN (current: ${po.status}).`, 400);
    }

    const items = body.items.map((line) => {
      const poLine = po.items.find((p) => String(p.productId) === String(line.productId));
      return {
        productId: line.productId,
        productSku: poLine?.productSku || '',
        productName: poLine?.productName || '',
        uomId: poLine?.uomId || null,
        uomSymbol: poLine?.uomSymbol || '',
        orderedQty: poLine?.quantity || 0,
        previouslyReceivedQty: poLine?.receivedQty || 0,
        receivedQty: line.receivedQty,
        acceptedQty: line.acceptedQty,
        damagedQty: line.damagedQty || 0,
        rejectedQty: line.rejectedQty || 0,
        unitPrice: poLine?.unitPrice || 0,
        lineValue: Number(((line.acceptedQty || 0) * (poLine?.unitPrice || 0)).toFixed(2)),
        locationId: line.locationId || null,
        batchNumber: line.batchNumber || '',
        serialNumbers: line.serialNumbers || [],
        manufacturingDate: line.manufacturingDate || null,
        expiryDate: line.expiryDate || null,
        remarks: line.remarks || '',
      };
    });

    const grnNumber = await generateDocumentNumber('GRN', { companyId: user.companyId });
    const grn = await GoodsReceiptNote.create({
      companyId: user.companyId,
      grnNumber,
      poId: po._id,
      poNumber: po.poNumber,
      vendorId: po.vendorId,
      warehouseId: po.warehouseId,
      vendorInvoiceNumber: body.vendorInvoiceNumber || '',
      vendorChallanNumber: body.vendorChallanNumber || '',
      vehicleNumber: body.vehicleNumber || '',
      receivedBy: user.id,
      receivedByName: user.name,
      items,
      totalAcceptedQty: items.reduce((s, i) => s + (i.acceptedQty || 0), 0),
      totalDamagedQty: items.reduce((s, i) => s + (i.damagedQty || 0), 0),
      totalRejectedQty: items.reduce((s, i) => s + (i.rejectedQty || 0), 0),
      totalValue: Number(items.reduce((s, i) => s + (i.lineValue || 0), 0).toFixed(2)),
      status: 'Draft',
      notes: body.notes || '',
    });

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'CREATE_GRN',
      module: 'purchases',
      recordId: grn._id,
      referenceDoc: grnNumber,
      description: `Created Draft GRN ${grnNumber} against PO ${po.poNumber}`,
      ipAddress: getClientIp(request),
    });

    if (raw.postImmediately) {
      const posted = await postGRN(grn._id, user, getClientIp(request));
      return ok(posted.grn, { status: 201 });
    }

    return ok(grn, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
