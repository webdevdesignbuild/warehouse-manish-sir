import { connectDB, toObjectId } from '@/lib/mongodb';
import { cacheGet, cacheSet, cacheDeletePrefix } from '@/lib/cache';
import Product from '@/models/Product';
import Vendor from '@/models/Vendor';
import Customer from '@/models/Customer';
import Warehouse from '@/models/Warehouse';
import Inventory from '@/models/Inventory';
import StockLedger from '@/models/StockLedger';
import PurchaseOrder from '@/models/PurchaseOrder';
import GoodsReceiptNote from '@/models/GoodsReceiptNote';
import PurchaseRequisition from '@/models/PurchaseRequisition';
import PurchaseInvoice from '@/models/PurchaseInvoice';
import SalesOrder from '@/models/SalesOrder';
import DispatchOrder from '@/models/DispatchOrder';
import StockTransfer from '@/models/StockTransfer';
import AuditLog from '@/models/AuditLog';
import { DEFAULT_COMPANY_ID } from '@/lib/constants';

const DASHBOARD_CACHE_MS = 15_000;

export function invalidateDashboardCache() {
  cacheDeletePrefix('dashboard:');
}

export async function getDashboardAnalytics({ companyId = DEFAULT_COMPANY_ID, warehouseId = null, days = 30, forceRefresh = false } = {}) {
  const cacheKey = `dashboard:${companyId}:${warehouseId || 'all'}:${days}`;
  if (!forceRefresh) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  await connectDB();

  const whMatch = warehouseId ? { warehouseId: toObjectId(warehouseId) } : {};
  const since = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const [
    totalProducts,
    totalVendors,
    totalCustomers,
    totalWarehouses,
    pendingPRs,
    pendingPOs,
    pendingPOApprovals,
    pendingGRNs,
    pendingSOs,
    pendingSOApprovals,
    pendingDispatches,
    pendingDispatchApprovals,
    pendingTransferApprovals,
    inTransitTransfers,
    poPeriodAgg,
    soPeriodAgg,
    grnPeriodAgg,
    dispatchPeriodAgg,
    payablesAgg,
    inventoryFacetAgg,
    movementSeriesAgg,
    purchaseTrendAgg,
    salesTrendAgg,
    dispatchStatusAgg,
    vendorSpendAgg,
    recentPOs,
    recentGRNs,
    recentSOs,
    recentMovements,
    recentDispatches,
    recentActivities,
    expiringSoon,
    warehousesList,
    activeProducts,
  ] = await Promise.all([
    Product.countDocuments({ companyId, status: 'Active' }),
    Vendor.countDocuments({ companyId, status: 'Active' }),
    Customer.countDocuments({ companyId, status: 'Active' }),
    Warehouse.countDocuments({ companyId, status: 'Active' }),
    PurchaseRequisition.countDocuments({ companyId, ...whMatch, status: { $in: ['Submitted', 'Pending Approval'] } }),
    PurchaseOrder.countDocuments({ companyId, ...whMatch, status: { $in: ['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Released', 'Partially Received'] } }),
    PurchaseOrder.countDocuments({ companyId, ...whMatch, status: { $in: ['Submitted', 'Pending Approval'] } }),
    GoodsReceiptNote.countDocuments({ companyId, ...whMatch, status: 'Draft' }),
    SalesOrder.countDocuments({ companyId, ...whMatch, status: { $in: ['Draft', 'Submitted', 'Pending Approval', 'Reserved', 'Released', 'Partially Dispatched'] } }),
    SalesOrder.countDocuments({ companyId, ...whMatch, status: { $in: ['Submitted', 'Pending Approval'] } }),
    DispatchOrder.countDocuments({ companyId, ...whMatch, status: { $in: ['Requested', 'Approved', 'Picking', 'Picked', 'Packing', 'Packed', 'Ready to Ship'] } }),
    DispatchOrder.countDocuments({ companyId, ...whMatch, status: 'Requested' }),
    StockTransfer.countDocuments({ companyId, status: 'Submitted' }),
    StockTransfer.countDocuments({ companyId, status: 'In Transit' }),
    PurchaseOrder.aggregate([
      { $match: { companyId, ...whMatch, status: { $ne: 'Cancelled' } } },
      {
        $facet: {
          mtd: [{ $match: { poDate: { $gte: startOfMonth } } }, { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }],
          today: [{ $match: { poDate: { $gte: startOfToday } } }, { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }],
        },
      },
    ]),
    SalesOrder.aggregate([
      { $match: { companyId, ...whMatch, status: { $ne: 'Cancelled' } } },
      {
        $facet: {
          mtd: [{ $match: { orderDate: { $gte: startOfMonth } } }, { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }],
          today: [{ $match: { orderDate: { $gte: startOfToday } } }, { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }],
        },
      },
    ]),
    GoodsReceiptNote.aggregate([
      { $match: { companyId, ...whMatch, status: 'Posted' } },
      {
        $facet: {
          mtd: [{ $match: { grnDate: { $gte: startOfMonth } } }, { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$totalValue' } } }],
          today: [{ $match: { grnDate: { $gte: startOfToday } } }, { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$totalValue' } } }],
        },
      },
    ]),
    DispatchOrder.aggregate([
      { $match: { companyId, ...whMatch, status: { $in: ['Dispatched', 'In Transit', 'Delivered', 'Partially Delivered'] } } },
      {
        $facet: {
          mtd: [{ $match: { dispatchDate: { $gte: startOfMonth } } }, { $group: { _id: null, count: { $sum: 1 } } }],
          today: [{ $match: { dispatchDate: { $gte: startOfToday } } }, { $group: { _id: null, count: { $sum: 1 } } }],
        },
      },
    ]),
    PurchaseInvoice.aggregate([
      { $match: { companyId } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalInvoiced: { $sum: '$totalAmount' },
                totalPaid: { $sum: '$paidAmount' },
              },
            },
          ],
          paidMTD: [
            { $match: { updatedAt: { $gte: startOfMonth } } },
            { $group: { _id: null, paid: { $sum: '$paidAmount' } } },
          ],
          overdue: [
            { $match: { paymentStatus: { $in: ['Unpaid', 'Partial', 'Overdue'] }, dueDate: { $ne: null, $lt: startOfToday } } },
            { $group: { _id: null, amount: { $sum: { $subtract: ['$totalAmount', '$paidAmount'] } }, count: { $sum: 1 } } },
          ],
        },
      },
    ]),
    // Combined $facet cuts 4 separate Inventory aggregations down to 1 single Atlas round-trip
    Inventory.aggregate([
      { $match: { companyId } },
      {
        $facet: {
          totals: [
            ...(warehouseId ? [{ $match: whMatch }] : []),
            {
              $group: {
                _id: null,
                totalQty: { $sum: '$onHandQty' },
                availableQty: { $sum: '$availableQty' },
                reservedQty: { $sum: '$reservedQty' },
                damagedQty: { $sum: '$damagedQty' },
                inTransitQty: { $sum: '$inTransitQty' },
                totalValue: { $sum: '$totalValue' },
              },
            },
          ],
          byWarehouse: [
            {
              $group: {
                _id: '$warehouseId',
                totalQty: { $sum: '$onHandQty' },
                totalValue: { $sum: '$totalValue' },
              },
            },
            { $lookup: { from: 'warehouses', localField: '_id', foreignField: '_id', as: 'wh' } },
            { $unwind: { path: '$wh', preserveNullAndEmptyArrays: true } },
            {
              $project: {
                name: { $ifNull: ['$wh.name', 'Unknown'] },
                code: { $ifNull: ['$wh.code', ''] },
                totalQty: { $round: ['$totalQty', 2] },
                totalValue: { $round: ['$totalValue', 2] },
                capacity: { $ifNull: ['$wh.totalCapacitySqFt', 10000] },
              },
            },
            { $sort: { totalValue: -1 } },
          ],
          byProduct: [
            ...(warehouseId ? [{ $match: whMatch }] : []),
            {
              $group: {
                _id: '$productId',
                onHandQty: { $sum: '$onHandQty' },
                availableQty: { $sum: '$availableQty' },
                totalValue: { $sum: '$totalValue' },
              },
            },
          ],
          topProducts: [
            ...(warehouseId ? [{ $match: whMatch }] : []),
            {
              $group: {
                _id: '$productId',
                onHandQty: { $sum: '$onHandQty' },
                availableQty: { $sum: '$availableQty' },
                totalValue: { $sum: '$totalValue' },
              },
            },
            { $sort: { onHandQty: -1 } },
            { $limit: 10 },
            { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
            { $unwind: '$product' },
            {
              $project: {
                sku: '$product.sku',
                name: '$product.name',
                reorderLevel: '$product.reorderLevel',
                onHandQty: { $round: ['$onHandQty', 2] },
                availableQty: { $round: ['$availableQty', 2] },
                totalValue: { $round: ['$totalValue', 2] },
              },
            },
          ],
        },
      },
    ]),
    StockLedger.aggregate([
      { $match: { companyId, ...whMatch, transactionDate: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
          inward: { $sum: '$qtyIn' },
          outward: { $sum: '$qtyOut' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    PurchaseOrder.aggregate([
      { $match: { companyId, ...whMatch, poDate: { $gte: sixMonthsAgo }, status: { $ne: 'Cancelled' } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$poDate' } }, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    SalesOrder.aggregate([
      { $match: { companyId, ...whMatch, orderDate: { $gte: sixMonthsAgo }, status: { $ne: 'Cancelled' } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$orderDate' } }, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    DispatchOrder.aggregate([
      { $match: { companyId, ...whMatch } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    PurchaseOrder.aggregate([
      { $match: { companyId, ...whMatch, status: { $ne: 'Cancelled' } } },
      { $group: { _id: '$vendorId', total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 8 },
      { $lookup: { from: 'vendors', localField: '_id', foreignField: '_id', as: 'vendor' } },
      { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$vendor.name', 'Unknown'] }, total: { $round: ['$total', 2] }, count: 1 } },
    ]),
    PurchaseOrder.find({ companyId, ...whMatch }).select('poNumber vendorId grandTotal status createdAt').populate('vendorId', 'name').sort({ createdAt: -1 }).limit(6).lean(),
    GoodsReceiptNote.find({ companyId, ...whMatch }).select('grnNumber poNumber vendorId totalAcceptedQty status createdAt').populate('vendorId', 'name').sort({ createdAt: -1 }).limit(6).lean(),
    SalesOrder.find({ companyId, ...whMatch }).select('soNumber customerId grandTotal status createdAt').populate('customerId', 'name').sort({ createdAt: -1 }).limit(6).lean(),
    StockLedger.find({ companyId, ...whMatch }).select('transactionType productId warehouseId qtyIn qtyOut referenceDocNumber createdAt').populate('productId', 'sku name').populate('warehouseId', 'code name').sort({ createdAt: -1 }).limit(8).lean(),
    DispatchOrder.find({ companyId, ...whMatch }).select('dispatchNumber customerId salesOrderNumber status createdAt').populate('customerId', 'name').sort({ createdAt: -1 }).limit(6).lean(),
    AuditLog.find({ companyId }).select('userName module action description createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    Inventory.find({
      companyId,
      ...whMatch,
      expiryDate: { $ne: null, $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
      onHandQty: { $gt: 0 },
    })
      .select('productId warehouseId batchNumber expiryDate onHandQty')
      .populate('productId', 'sku name')
      .populate('warehouseId', 'code name')
      .sort({ expiryDate: 1 })
      .limit(8)
      .lean(),
    Warehouse.find({ companyId, status: 'Active' }).select('code name').sort({ name: 1 }).lean(),
    Product.find({ companyId, status: 'Active' }).select('sku name reorderLevel minStock').lean(),
  ]);

  const facet = inventoryFacetAgg[0] || { totals: [], byWarehouse: [], byProduct: [], topProducts: [] };
  const invMap = new Map((facet.byProduct || []).map((r) => [String(r._id), r]));
  const lowStockProducts = activeProducts
    .map((p) => {
      const inv = invMap.get(String(p._id));
      return {
        _id: String(p._id),
        sku: p.sku,
        name: p.name,
        reorderLevel: p.reorderLevel || 0,
        minStock: p.minStock || 0,
        availableQty: inv?.availableQty || 0,
        onHandQty: inv?.onHandQty || 0,
      };
    })
    .filter((p) => p.reorderLevel > 0 && p.availableQty <= p.reorderLevel)
    .sort((a, b) => a.availableQty - b.availableQty);

  const stockTotals = facet.totals[0] || {
    totalQty: 0,
    availableQty: 0,
    reservedQty: 0,
    damagedQty: 0,
    inTransitQty: 0,
    totalValue: 0,
  };

  const poMTD = poPeriodAgg[0]?.mtd?.[0] || { total: 0, count: 0 };
  const poToday = poPeriodAgg[0]?.today?.[0] || { total: 0, count: 0 };
  const soMTD = soPeriodAgg[0]?.mtd?.[0] || { total: 0, count: 0 };
  const soToday = soPeriodAgg[0]?.today?.[0] || { total: 0, count: 0 };
  const grnMTD = grnPeriodAgg[0]?.mtd?.[0] || { count: 0, value: 0 };
  const grnToday = grnPeriodAgg[0]?.today?.[0] || { count: 0, value: 0 };
  const dispMTD = dispatchPeriodAgg[0]?.mtd?.[0] || { count: 0 };
  const dispToday = dispatchPeriodAgg[0]?.today?.[0] || { count: 0 };
  const payTotals = payablesAgg[0]?.totals?.[0] || { totalInvoiced: 0, totalPaid: 0 };
  const payPaidMTD = payablesAgg[0]?.paidMTD?.[0]?.paid || 0;
  const payOverdue = payablesAgg[0]?.overdue?.[0] || { amount: 0, count: 0 };
  const payablesOutstanding = Math.max(0, Number(((payTotals.totalInvoiced || 0) - (payTotals.totalPaid || 0)).toFixed(2)));
  const totalPendingApprovals = pendingPRs + pendingPOApprovals + pendingSOApprovals + pendingDispatchApprovals + pendingTransferApprovals;

  const result = {
    generatedAt: new Date().toISOString(),
    kpis: {
      totalProducts,
      totalVendors,
      totalCustomers,
      totalWarehouses,
      totalStockValue: Number((stockTotals.totalValue || 0).toFixed(2)),
      totalStockQty: Number((stockTotals.totalQty || 0).toFixed(2)),
      availableQty: Number((stockTotals.availableQty || 0).toFixed(2)),
      reservedQty: Number((stockTotals.reservedQty || 0).toFixed(2)),
      damagedQty: Number((stockTotals.damagedQty || 0).toFixed(2)),
      inTransitQty: Number((stockTotals.inTransitQty || 0).toFixed(2)),
      lowStockCount: lowStockProducts.length,
      pendingPRs,
      pendingPOs,
      pendingPOApprovals,
      pendingGRNs,
      pendingSOs,
      pendingSOApprovals,
      pendingDispatches,
      pendingDispatchApprovals,
      pendingTransferApprovals,
      totalPendingApprovals,
      inTransitTransfers,
      purchasesMTD: Number((poMTD.total || 0).toFixed(2)),
      purchasesToday: Number((poToday.total || 0).toFixed(2)),
      purchaseCountMTD: poMTD.count || 0,
      salesMTD: Number((soMTD.total || 0).toFixed(2)),
      salesToday: Number((soToday.total || 0).toFixed(2)),
      salesCountMTD: soMTD.count || 0,
      grnsMTD: grnMTD.count || 0,
      grnsToday: grnToday.count || 0,
      grnValueMTD: Number((grnMTD.value || 0).toFixed(2)),
      dispatchesMTD: dispMTD.count || 0,
      dispatchesToday: dispToday.count || 0,
      payablesOutstanding,
      payablesPaidMTD: Number((payPaidMTD || 0).toFixed(2)),
      payablesOverdue: Number((payOverdue.amount || 0).toFixed(2)),
      payablesOverdueCount: payOverdue.count || 0,
    },
    charts: {
      stockByWarehouse: facet.byWarehouse || [],
      topProducts: facet.topProducts || [],
      movementSeries: movementSeriesAgg.map((m) => ({
        date: m._id,
        inward: Number((m.inward || 0).toFixed(2)),
        outward: Number((m.outward || 0).toFixed(2)),
      })),
      purchaseTrend: purchaseTrendAgg.map((p) => ({
        month: p._id,
        total: Number((p.total || 0).toFixed(2)),
        count: p.count,
      })),
      salesTrend: salesTrendAgg.map((s) => ({
        month: s._id,
        total: Number((s.total || 0).toFixed(2)),
        count: s.count,
      })),
      dispatchStatus: dispatchStatusAgg.map((d) => ({
        name: d._id || 'Unknown',
        value: d.count,
      })),
      vendorSpend: vendorSpendAgg,
      lowStockAnalysis: lowStockProducts.slice(0, 8),
    },
    widgets: {
      lowStockAlerts: lowStockProducts.slice(0, 8),
      expiringSoon: expiringSoon.map((e) => ({
        _id: String(e._id),
        sku: e.productId?.sku || '',
        name: e.productId?.name || '',
        warehouse: e.warehouseId?.code || '',
        batchNumber: e.batchNumber || '',
        expiryDate: e.expiryDate,
        onHandQty: e.onHandQty,
      })),
      recentPOs: JSON.parse(JSON.stringify(recentPOs)),
      recentGRNs: JSON.parse(JSON.stringify(recentGRNs)),
      recentSOs: JSON.parse(JSON.stringify(recentSOs)),
      recentMovements: JSON.parse(JSON.stringify(recentMovements)),
      recentDispatches: JSON.parse(JSON.stringify(recentDispatches)),
      recentActivities: JSON.parse(JSON.stringify(recentActivities)),
    },
    warehouses: warehousesList.map((w) => ({ _id: String(w._id), code: w.code, name: w.name })),
  };

  cacheSet(cacheKey, result, DASHBOARD_CACHE_MS);
  return result;
}
