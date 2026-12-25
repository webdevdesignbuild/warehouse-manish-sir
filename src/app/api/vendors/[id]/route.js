import { connectDB } from '@/lib/mongodb';
import Vendor from '@/models/Vendor';
import VendorProduct from '@/models/VendorProduct';
import PurchaseOrder from '@/models/PurchaseOrder';
import PurchaseInvoice from '@/models/PurchaseInvoice';
import GoodsReceiptNote from '@/models/GoodsReceiptNote';
import PurchaseReturn from '@/models/PurchaseReturn';
import { requirePermission } from '@/lib/auth';
import { ok, fail, handleApiError } from '@/lib/utilities/api';
import { recordAudit } from '@/services/audit.service';

export async function GET(_request, { params }) {
  try {
    const user = await requirePermission('vendors:read');
    const { id } = await params;
    await connectDB();

    const [vendor, products, orders, invoices, grns, returns] = await Promise.all([
      Vendor.findOne({ _id: id, companyId: user.companyId }).populate('paymentTermId', 'code name dueDays').lean(),
      VendorProduct.find({ companyId: user.companyId, vendorId: id }).populate('productId', 'sku name purchasePrice').sort({ isPreferred: -1, createdAt: -1 }).lean(),
      PurchaseOrder.find({ companyId: user.companyId, vendorId: id }).populate('warehouseId', 'code name').sort({ createdAt: -1 }).limit(100).lean(),
      PurchaseInvoice.find({ companyId: user.companyId, vendorId: id }).populate('poId', 'poNumber').sort({ createdAt: -1 }).limit(100).lean(),
      GoodsReceiptNote.find({ companyId: user.companyId, vendorId: id }).populate('warehouseId', 'code name').sort({ createdAt: -1 }).limit(100).lean(),
      PurchaseReturn.find({ companyId: user.companyId, vendorId: id }).populate('grnId', 'grnNumber').sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    if (!vendor) return fail('Vendor not found', 404);

    const totalInvoiced = invoices.reduce((s, inv) => s + (inv.totalAmount || 0), 0);
    const totalPaid = invoices.reduce((s, inv) => s + (inv.paidAmount || 0), 0);
    const totalReturns = returns.filter((r) => r.status === 'Posted').reduce((s, r) => s + (r.totalAmount || 0), 0);
    const outstandingBalance = Number(((vendor.openingBalance || 0) + totalInvoiced - totalPaid - totalReturns).toFixed(2));

    const validOrders = orders.filter((o) => o.status !== 'Cancelled');
    const completedOrders = validOrders.filter((o) => ['Fully Received', 'Closed'].includes(o.status));
    const totalSpend = validOrders.reduce((s, o) => s + (o.grandTotal || 0), 0);
    const postedGrns = grns.filter((g) => g.status === 'Posted');
    const acceptedQty = postedGrns.reduce((s, g) => s + (g.totalAcceptedQty || 0), 0);
    const damagedQty = postedGrns.reduce((s, g) => s + (g.totalDamagedQty || 0), 0);
    const rejectedQty = postedGrns.reduce((s, g) => s + (g.totalRejectedQty || 0), 0);
    const totalRecv = acceptedQty + damagedQty + rejectedQty;

    const ledger = {
      openingBalance: vendor.openingBalance || 0,
      totalInvoiced: Number(totalInvoiced.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      totalReturns: Number(totalReturns.toFixed(2)),
      outstandingBalance,
      creditUtilizationPct: vendor.creditLimit > 0 ? Number(((outstandingBalance / vendor.creditLimit) * 100).toFixed(1)) : 0,
    };

    const performance = {
      poCount: validOrders.length,
      completedCount: completedOrders.length,
      fulfillmentRatePct: validOrders.length > 0 ? Number(((completedOrders.length / validOrders.length) * 100).toFixed(1)) : 0,
      totalSpend: Number(totalSpend.toFixed(2)),
      grnCount: postedGrns.length,
      acceptedQty,
      damagedQty,
      rejectedQty,
      rejectionRatePct: totalRecv > 0 ? Number((((damagedQty + rejectedQty) / totalRecv) * 100).toFixed(1)) : 0,
      rating: vendor.rating || 4,
    };

    return ok({ vendor, products, orders, invoices, grns, returns, ledger, performance });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requirePermission('vendors:update');
    const { id } = await params;
    const body = await request.json();
    await connectDB();

    const vendor = await Vendor.findByIdAndUpdate(id, { $set: body }, { new: true, runValidators: true }).lean();
    if (!vendor) return fail('Vendor not found', 404);

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'UPDATE_VENDOR',
      module: 'vendors',
      recordId: id,
      referenceDoc: vendor.code,
      description: `Updated vendor ${vendor.name}`,
    });

    return ok(vendor);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const user = await requirePermission('vendors:delete');
    const { id } = await params;
    await connectDB();

    const vendor = await Vendor.findByIdAndUpdate(id, { $set: { status: 'Inactive' } }, { new: true }).lean();
    if (!vendor) return fail('Vendor not found', 404);

    await recordAudit({
      companyId: user.companyId,
      user,
      action: 'DEACTIVATE_VENDOR',
      module: 'vendors',
      recordId: id,
      referenceDoc: vendor.code,
      description: `Deactivated vendor ${vendor.name}`,
    });

    return ok(vendor);
  } catch (err) {
    return handleApiError(err);
  }
}
