import * as XLSX from 'xlsx';
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Inventory from '@/models/Inventory';
import StockLedger from '@/models/StockLedger';
import Product from '@/models/Product';
import PurchaseOrder from '@/models/PurchaseOrder';
import GoodsReceiptNote from '@/models/GoodsReceiptNote';
import PurchaseInvoice from '@/models/PurchaseInvoice';
import PurchaseReturn from '@/models/PurchaseReturn';
import SalesOrder from '@/models/SalesOrder';
import SalesReturn from '@/models/SalesReturn';
import StockTransfer from '@/models/StockTransfer';
import DispatchOrder from '@/models/DispatchOrder';
import Vendor from '@/models/Vendor';
import AuditLog from '@/models/AuditLog';
import { requirePermission } from '@/lib/auth';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

async function buildReportRows(type, companyId, filters = {}) {
  await connectDB();
  const wh = filters.warehouseId ? { warehouseId: filters.warehouseId } : {};

  switch (type) {
    case 'current-stock':
    case 'warehouse-stock':
    case 'stock-valuation': {
      const docs = await Inventory.find({ companyId, ...wh })
        .populate('productId', 'sku name reorderLevel purchasePrice')
        .populate('warehouseId', 'code name')
        .populate('locationId', 'code name type')
        .sort({ updatedAt: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        SKU: d.productId?.sku || '',
        Product: d.productId?.name || '',
        Warehouse: d.warehouseId?.name || '',
        Location: d.locationId?.code || 'Unassigned',
        Batch: d.batchNumber || '-',
        OnHand: d.onHandQty || 0,
        Reserved: d.reservedQty || 0,
        Available: d.availableQty || 0,
        InTransit: d.inTransitQty || 0,
        Damaged: d.damagedQty || 0,
        UnitCost: d.weightedAvgCost || 0,
        TotalValue: d.totalValue || 0,
      }));
    }
    case 'low-stock': {
      const inv = await Inventory.aggregate([
        { $match: { companyId } },
        { $group: { _id: '$productId', onHand: { $sum: '$onHandQty' }, available: { $sum: '$availableQty' } } },
      ]);
      const map = new Map(inv.map((r) => [String(r._id), r]));
      const products = await Product.find({ companyId, status: 'Active' }).populate('uomId', 'symbol').lean();
      return products
        .map((p) => {
          const b = map.get(String(p._id)) || { onHand: 0, available: 0 };
          return {
            SKU: p.sku,
            Product: p.name,
            UOM: p.uomId?.symbol || '',
            MinStock: p.minStock || 0,
            ReorderLevel: p.reorderLevel || 0,
            OnHand: b.onHand,
            Available: b.available,
            Shortfall: Math.max(0, (p.reorderLevel || 0) - b.available),
          };
        })
        .filter((r) => r.ReorderLevel > 0 && r.Available <= r.ReorderLevel);
    }
    case 'stock-ledger': {
      const docs = await StockLedger.find({ companyId, ...wh })
        .populate('productId', 'sku name')
        .populate('warehouseId', 'code name')
        .sort({ createdAt: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        Date: new Date(d.transactionDate).toISOString().slice(0, 10),
        TxnNo: d.transactionNumber,
        Type: d.transactionType,
        Reference: d.referenceDocNumber,
        SKU: d.productId?.sku || '',
        Product: d.productId?.name || '',
        Warehouse: d.warehouseId?.code || '',
        QtyIn: d.qtyIn,
        QtyOut: d.qtyOut,
        Balance: d.balanceAfter,
        UnitCost: d.unitCost,
        Value: d.totalValue,
        By: d.createdByName,
      }));
    }
    case 'purchase-register': {
      const docs = await PurchaseOrder.find({ companyId, ...wh })
        .populate('vendorId', 'code name')
        .populate('warehouseId', 'code name')
        .sort({ poDate: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        PONumber: d.poNumber,
        Date: new Date(d.poDate).toISOString().slice(0, 10),
        Vendor: d.vendorId?.name || '',
        Warehouse: d.warehouseId?.name || '',
        Status: d.status,
        Subtotal: d.subtotal,
        Tax: d.taxTotal,
        GrandTotal: d.grandTotal,
      }));
    }
    case 'grn-register': {
      const docs = await GoodsReceiptNote.find({ companyId, ...wh })
        .populate('vendorId', 'name')
        .populate('warehouseId', 'name')
        .sort({ grnDate: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        GRNNumber: d.grnNumber,
        Date: new Date(d.grnDate).toISOString().slice(0, 10),
        PONumber: d.poNumber,
        Vendor: d.vendorId?.name || '',
        Warehouse: d.warehouseId?.name || '',
        Accepted: d.totalAcceptedQty,
        Damaged: d.totalDamagedQty,
        Rejected: d.totalRejectedQty,
        Value: d.totalValue,
        Status: d.status,
      }));
    }
    case 'purchase-invoices': {
      const docs = await PurchaseInvoice.find({ companyId }).populate('vendorId', 'name').sort({ invoiceDate: -1 }).limit(500).lean();
      return docs.map((d) => ({
        InvoiceNo: d.invoiceNumber,
        VendorRef: d.vendorInvoiceRef,
        Date: new Date(d.invoiceDate).toISOString().slice(0, 10),
        Vendor: d.vendorId?.name || '',
        Total: d.totalAmount,
        Paid: d.paidAmount,
        Balance: d.totalAmount - d.paidAmount,
        Status: d.paymentStatus,
      }));
    }
    case 'purchase-returns': {
      const docs = await PurchaseReturn.find({ companyId, ...wh }).populate('vendorId', 'name').sort({ returnDate: -1 }).limit(500).lean();
      return docs.map((d) => ({
        ReturnNo: d.returnNumber,
        Date: new Date(d.returnDate).toISOString().slice(0, 10),
        Vendor: d.vendorId?.name || '',
        Reason: d.reason,
        Total: d.totalAmount,
        Status: d.status,
      }));
    }
    case 'sales-register': {
      const docs = await SalesOrder.find({ companyId, ...wh })
        .populate('customerId', 'name')
        .populate('warehouseId', 'name')
        .sort({ orderDate: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        SONumber: d.soNumber,
        Date: new Date(d.orderDate).toISOString().slice(0, 10),
        Customer: d.customerId?.name || '',
        Warehouse: d.warehouseId?.name || '',
        Status: d.status,
        Subtotal: d.subtotal,
        Tax: d.taxTotal,
        GrandTotal: d.grandTotal,
      }));
    }
    case 'sales-returns': {
      const docs = await SalesReturn.find({ companyId, ...wh }).populate('customerId', 'name').sort({ returnDate: -1 }).limit(500).lean();
      return docs.map((d) => ({
        ReturnNo: d.returnNumber,
        Date: new Date(d.returnDate).toISOString().slice(0, 10),
        Customer: d.customerId?.name || '',
        Reason: d.reason,
        Total: d.totalAmount,
        Status: d.status,
      }));
    }
    case 'stock-transfers': {
      const docs = await StockTransfer.find({ companyId })
        .populate('sourceWarehouseId', 'name')
        .populate('destinationWarehouseId', 'name')
        .sort({ date: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        TransferNo: d.transferNumber,
        Date: new Date(d.date).toISOString().slice(0, 10),
        From: d.sourceWarehouseId?.name || '',
        To: d.destinationWarehouseId?.name || '',
        Items: (d.items || []).length,
        Status: d.status,
      }));
    }
    case 'dispatch-register': {
      const docs = await DispatchOrder.find({ companyId, ...wh })
        .populate('customerId', 'name')
        .populate('warehouseId', 'name')
        .sort({ dispatchDate: -1 })
        .limit(500)
        .lean();
      return docs.map((d) => ({
        DispatchNo: d.dispatchNumber,
        ChallanNo: d.challanNumber || '-',
        SONumber: d.salesOrderNumber,
        Date: new Date(d.dispatchDate).toISOString().slice(0, 10),
        Customer: d.customerId?.name || '',
        Warehouse: d.warehouseId?.name || '',
        Transporter: d.transporterName || '-',
        Vehicle: d.vehicleNumber || '-',
        Status: d.status,
      }));
    }
    case 'vendor-ledger': {
      const [vendors, invoices] = await Promise.all([
        Vendor.find({ companyId }).sort({ name: 1 }).lean(),
        PurchaseInvoice.find({ companyId }).lean(),
      ]);
      const invByVendor = new Map();
      for (const inv of invoices) {
        const key = String(inv.vendorId);
        const cur = invByVendor.get(key) || { invoiced: 0, paid: 0, count: 0 };
        cur.invoiced += inv.totalAmount || 0;
        cur.paid += inv.paidAmount || 0;
        cur.count += 1;
        invByVendor.set(key, cur);
      }
      return vendors.map((v) => {
        const agg = invByVendor.get(String(v._id)) || { invoiced: 0, paid: 0, count: 0 };
        const outstanding = Number(((v.openingBalance || 0) + agg.invoiced - agg.paid).toFixed(2));
        return {
          Code: v.code,
          Vendor: v.name,
          OpeningBalance: v.openingBalance || 0,
          Invoices: agg.count,
          TotalInvoiced: Number(agg.invoiced.toFixed(2)),
          TotalPaid: Number(agg.paid.toFixed(2)),
          Outstanding: outstanding,
          CreditLimit: v.creditLimit || 0,
          Status: v.status,
        };
      });
    }
    case 'vendor-performance': {
      const [vendors, pos, grns] = await Promise.all([
        Vendor.find({ companyId }).sort({ name: 1 }).lean(),
        PurchaseOrder.find({ companyId, status: { $ne: 'Cancelled' } }).lean(),
        GoodsReceiptNote.find({ companyId, status: 'Posted' }).lean(),
      ]);
      const poMap = new Map();
      for (const p of pos) {
        const k = String(p.vendorId);
        const cur = poMap.get(k) || { poCount: 0, totalSpend: 0, completed: 0 };
        cur.poCount += 1;
        cur.totalSpend += p.grandTotal || 0;
        if (['Fully Received', 'Closed'].includes(p.status)) cur.completed += 1;
        poMap.set(k, cur);
      }
      const grnMap = new Map();
      for (const g of grns) {
        const k = String(g.vendorId);
        const cur = grnMap.get(k) || { accepted: 0, damaged: 0, rejected: 0, grnCount: 0 };
        cur.accepted += g.totalAcceptedQty || 0;
        cur.damaged += g.totalDamagedQty || 0;
        cur.rejected += g.totalRejectedQty || 0;
        cur.grnCount += 1;
        grnMap.set(k, cur);
      }
      return vendors.map((v) => {
        const p = poMap.get(String(v._id)) || { poCount: 0, totalSpend: 0, completed: 0 };
        const g = grnMap.get(String(v._id)) || { accepted: 0, damaged: 0, rejected: 0, grnCount: 0 };
        const totalRecv = g.accepted + g.damaged + g.rejected;
        const rejectPct = totalRecv > 0 ? Number((((g.damaged + g.rejected) / totalRecv) * 100).toFixed(1)) : 0;
        const completionPct = p.poCount > 0 ? Number(((p.completed / p.poCount) * 100).toFixed(1)) : 0;
        return {
          Code: v.code,
          Vendor: v.name,
          Rating: `${v.rating || 4} / 5`,
          POCount: p.poCount,
          CompletionPct: `${completionPct}%`,
          TotalSpend: Number(p.totalSpend.toFixed(2)),
          GRNs: g.grnCount,
          AcceptedQty: g.accepted,
          DamagedQty: g.damaged,
          RejectedQty: g.rejected,
          RejectionRate: `${rejectPct}%`,
        };
      });
    }
    case 'audit-trail': {
      const docs = await AuditLog.find({ companyId }).sort({ createdAt: -1 }).limit(500).lean();
      return docs.map((d) => ({
        Timestamp: new Date(d.createdAt).toISOString(),
        User: d.userName,
        Module: d.module,
        Action: d.action,
        Reference: d.referenceDoc,
        Status: d.status,
        Description: d.description,
      }));
    }
    default:
      return null;
  }
}

export async function GET(request, { params }) {
  try {
    const user = await requirePermission('reports:read');
    const { type } = await params;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    const warehouseId = searchParams.get('warehouseId') || null;

    if (format !== 'json') {
      await requirePermission('reports:export');
    }

    const rows = await buildReportRows(type, user.companyId, { warehouseId });
    if (rows === null) return fail(`Unknown report type: ${type}`, 404);

    if (format === 'csv') {
      const ws = XLSX.utils.json_to_sheet(rows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${type}-${Date.now()}.csv"`,
        },
      });
    }

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, type.slice(0, 31));
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      return new NextResponse(buf, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${type}-${Date.now()}.xlsx"`,
        },
      });
    }

    return ok({ type, count: rows.length, rows });
  } catch (err) {
    return handleApiError(err);
  }
}
