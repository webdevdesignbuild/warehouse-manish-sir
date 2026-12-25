'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Columns2,
  Eye,
  EyeOff,
  GripVertical,
  IndianRupee,
  Maximize2,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import { useToast } from '@/components/common/WmsToastContext';
import {
  DEFAULT_WMS_WIDGETS,
  SPAN_LABELS,
  SPAN_ORDER,
  alignBentoWidgets,
  mergeSavedLayout,
} from '@/components/dashboard/wmsWidgetRegistry';
import { formatCurrency, formatNumber } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';
import wStyles from '@/components/dashboard/wmsWidgets.module.css';

const CHART_COLORS = ['#29367D', '#4F64BF', '#30D158', '#FF9F0A', '#FF453A', '#64748B'];

export default function DashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hideValues, setHideValues] = useState(false);
  const [warehouseId, setWarehouseId] = useState('');
  const [days, setDays] = useState('30');
  const [lastRefreshed, setLastRefreshed] = useState(null);

  // Widget customization state (two-stage choreography matching ios-dashboard-UI-kit)
  const [widgets, setWidgets] = useState(DEFAULT_WMS_WIDGETS);
  const [customizing, setCustomizing] = useState(false);
  const [widgetEditActive, setWidgetEditActive] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const customizeTimerRef = useRef(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    try {
      setHideValues(localStorage.getItem('wms_hide_financials') === 'true');
    } catch {
      // ignore
    }
  }, []);

  const toggleHideValues = () => {
    setHideValues((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wms_hide_financials', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const maskCurrency = useCallback(
    (val) => (hideValues ? '₹ •••••' : formatCurrency(val || 0)),
    [hideValues]
  );

  const loadData = useCallback(async (forceRefresh = false) => {
    const cacheKey = `wms_dash_cache:${warehouseId || 'all'}:${days}`;
    let hadCache = false;
    if (!forceRefresh) {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          setData(parsed);
          if (parsed?.generatedAt) setLastRefreshed(parsed.generatedAt);
          setLoading(false);
          hadCache = true;
        }
      } catch {
        // ignore storage errors
      }
    }
    if (forceRefresh) setRefreshing(true);
    else if (!hadCache) setLoading(true);

    const params = new URLSearchParams({ days });
    if (warehouseId) params.set('warehouseId', warehouseId);
    if (forceRefresh) params.set('refresh', 'true');
    try {
      const res = await fetch(`/api/dashboard?${params}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.data);
        setLastRefreshed(json.data?.generatedAt || new Date().toISOString());
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(json.data));
        } catch {
          // ignore quota
        }
        if (forceRefresh) {
          showToast('success', 'Dashboard Refreshed', 'Live metrics updated from MongoDB.');
        }
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [warehouseId, days, showToast]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Load saved per-user widget layout from MongoDB (instant hydrate from sessionStorage)
  useEffect(() => {
    let active = true;
    try {
      const cached = sessionStorage.getItem('wms_dash_layout_cache');
      if (cached) setWidgets(mergeSavedLayout(JSON.parse(cached)));
    } catch {
      // ignore
    }
    fetch('/api/dashboard/layout')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.data?.layout) return;
        setWidgets(mergeSavedLayout(json.data.layout));
        try {
          sessionStorage.setItem('wms_dash_layout_cache', JSON.stringify(json.data.layout));
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (customizeTimerRef.current) clearTimeout(customizeTimerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistLayout = useCallback(
    (nextWidgets) => {
      const compact = nextWidgets.map(({ id, span, enabled }) => ({
        id,
        span,
        enabled,
      }));
      try {
        sessionStorage.setItem('wms_dash_layout_cache', JSON.stringify(compact));
      } catch {
        // ignore
      }
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        try {
          await fetch('/api/dashboard/layout', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ layout: compact }),
          });
        } catch {
          showToast('error', 'Save Failed', 'Could not persist dashboard layout.');
        }
      }, 250);
    },
    [showToast]
  );

  const updateWidgets = useCallback(
    (updater) => {
      setWidgets((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        persistLayout(next);
        return next;
      });
    },
    [persistLayout]
  );

  const applyCustomizeMode = useCallback((nextOpen) => {
    if (customizeTimerRef.current) {
      clearTimeout(customizeTimerRef.current);
      customizeTimerRef.current = null;
    }

    if (nextOpen) {
      setCustomizing(true);
      customizeTimerRef.current = setTimeout(() => {
        setWidgetEditActive(true);
        customizeTimerRef.current = null;
      }, 260);
    } else {
      setLibraryOpen(false);
      setWidgetEditActive(false);
      customizeTimerRef.current = setTimeout(() => {
        setCustomizing(false);
        customizeTimerRef.current = null;
      }, 220);
    }
  }, []);

  const moveWidget = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    updateWidgets((prev) => {
      const next = [...prev];
      const fromIdx = next.findIndex((w) => w.id === fromId);
      const toIdx = next.findIndex((w) => w.id === toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const stepWidget = (id, delta) => {
    updateWidgets((prev) => {
      const enabledIndices = prev
        .map((w, idx) => (w.enabled ? idx : -1))
        .filter((idx) => idx !== -1);
      const curPos = enabledIndices.findIndex((idx) => prev[idx].id === id);
      const targetPos = curPos + delta;
      if (curPos === -1 || targetPos < 0 || targetPos >= enabledIndices.length) {
        return prev;
      }
      const next = [...prev];
      const fromIdx = enabledIndices[curPos];
      const toIdx = enabledIndices[targetPos];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const cycleWidgetSpan = (id) => {
    updateWidgets((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const nextIdx = (SPAN_ORDER.indexOf(w.span) + 1) % SPAN_ORDER.length;
        return { ...w, span: SPAN_ORDER[nextIdx] };
      })
    );
  };

  const toggleWidgetEnabled = (id) => {
    updateWidgets((prev) =>
      prev.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w))
    );
  };

  const handleResetLayout = async () => {
    const defaults = DEFAULT_WMS_WIDGETS.map((w) => ({ ...w }));
    setWidgets(defaults);
    setLibraryOpen(false);
    try {
      sessionStorage.removeItem('wms_dash_layout_cache');
    } catch {
      // ignore
    }
    try {
      await fetch('/api/dashboard/layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layout: null }),
      });
      showToast('info', 'Layout Reset', 'Restored default dashboard widget layout.');
    } catch {
      showToast('error', 'Reset Failed', 'Could not reset saved layout.');
    }
  };

  const visibleWidgets = useMemo(
    () => alignBentoWidgets(widgets.filter((w) => w.enabled)),
    [widgets]
  );

  const k = data?.kpis || {};
  const c = data?.charts || {};
  const w = data?.widgets || {};

  const kpiCards = [
    {
      label: 'Total Stock Value',
      value: maskCurrency(k.totalStockValue),
      sub1: `Available: ${formatNumber(k.availableQty || 0)} units`,
      sub2: `Reserved: ${formatNumber(k.reservedQty || 0)} • In Transit: ${formatNumber(k.inTransitQty || 0)}`,
      icon: IndianRupee,
      href: '/inventory',
    },
    {
      label: 'Purchases',
      value: maskCurrency(k.purchasesMTD),
      sub1: `POs MTD: ${formatNumber(k.purchaseCountMTD || 0)} • Open: ${formatNumber(k.pendingPOs || 0)}`,
      sub2: `Today: ${maskCurrency(k.purchasesToday)}`,
      icon: ShoppingCart,
      href: '/purchases/orders',
    },
    {
      label: 'Sales Orders',
      value: maskCurrency(k.salesMTD),
      sub1: `SOs MTD: ${formatNumber(k.salesCountMTD || 0)} • Open: ${formatNumber(k.pendingSOs || 0)}`,
      sub2: `Today: ${maskCurrency(k.salesToday)}`,
      icon: ShoppingBag,
      href: '/sales/orders',
    },
    {
      label: 'Vendor Payables',
      value: maskCurrency(k.payablesOutstanding),
      sub1: `Paid MTD: ${maskCurrency(k.payablesPaidMTD)}`,
      sub2: `Overdue: ${maskCurrency(k.payablesOverdue)} (${k.payablesOverdueCount || 0})`,
      icon: Receipt,
      href: '/purchases/invoices',
    },
    {
      label: 'Goods Receipt (GRN)',
      value: formatNumber(k.grnsMTD || 0),
      sub1: `Value MTD: ${maskCurrency(k.grnValueMTD)}`,
      sub2: `Today: ${formatNumber(k.grnsToday || 0)} • Draft: ${formatNumber(k.pendingGRNs || 0)}`,
      icon: PackageCheck,
      href: '/purchases/grn',
    },
    {
      label: 'Dispatches',
      value: formatNumber(k.dispatchesMTD || 0),
      sub1: `Today: ${formatNumber(k.dispatchesToday || 0)} shipped`,
      sub2: `Queued: ${formatNumber(k.pendingDispatches || 0)} pending`,
      icon: Truck,
      href: '/dispatch',
    },
    {
      label: 'Total Stock Qty',
      value: formatNumber(k.totalStockQty || 0),
      sub1: `Damaged: ${formatNumber(k.damagedQty || 0)} units`,
      sub2: `Low Stock SKUs: ${formatNumber(k.lowStockCount || 0)}`,
      icon: Boxes,
      href: '/inventory',
    },
    {
      label: 'Pending Approvals',
      value: formatNumber(k.totalPendingApprovals || 0),
      sub1: `PR: ${k.pendingPRs || 0} • PO: ${k.pendingPOApprovals || 0} • SO: ${k.pendingSOApprovals || 0}`,
      sub2: `Transfer: ${k.pendingTransferApprovals || 0} • Dispatch: ${k.pendingDispatchApprovals || 0}`,
      icon: CheckCircle2,
      href: '/purchases/orders',
    },
    {
      label: 'In-Transit Transfers',
      value: formatNumber(k.inTransitTransfers || 0),
      sub1: 'Inter-warehouse shipments',
      sub2: `Warehouses: ${formatNumber(k.totalWarehouses || 0)} active`,
      icon: ArrowLeftRight,
      href: '/warehouses/transfers',
    },
    {
      label: 'Low Stock Alerts',
      value: formatNumber(k.lowStockCount || 0),
      sub1: 'At or below reorder level',
      sub2: `Active SKUs: ${formatNumber(k.totalProducts || 0)}`,
      icon: AlertTriangle,
      href: '/inventory',
    },
    {
      label: 'Active Vendors',
      value: formatNumber(k.totalVendors || 0),
      sub1: 'Registered suppliers',
      sub2: `Pending PRs: ${formatNumber(k.pendingPRs || 0)}`,
      icon: Building2,
      href: '/vendors',
    },
    {
      label: 'Active Customers',
      value: formatNumber(k.totalCustomers || 0),
      sub1: 'B2B customer accounts',
      sub2: `Open SOs: ${formatNumber(k.pendingSOs || 0)}`,
      icon: Users,
      href: '/masters/customers',
    },
  ];

  const quickLinks = [
    { label: 'Approvals', href: '/purchases/orders', icon: CheckCircle2, badge: k.totalPendingApprovals || 0 },
    { label: 'Purchase Orders', href: '/purchases/orders', icon: ShoppingCart },
    { label: 'Goods Receipt', href: '/purchases/grn', icon: PackageCheck },
    { label: 'Vendor Ledger', href: '/vendors', icon: Building2 },
    { label: 'Payables', href: '/purchases/invoices', icon: Receipt },
    { label: 'Transfers', href: '/warehouses/transfers', icon: ArrowLeftRight },
    { label: 'Picking Lists', href: '/warehouses/picking', icon: ClipboardList },
    { label: 'Dispatch', href: '/dispatch', icon: Truck },
    { label: 'Stock Counts', href: '/inventory/counts', icon: ClipboardCheck },
    { label: 'Sales Orders', href: '/sales/orders', icon: ShoppingBag },
    { label: 'Audit Console', href: '/audit-logs', icon: Shield },
    { label: 'Reports', href: '/reports', icon: BarChart3 },
  ];

  const renderWidgetBody = (id) => {
    switch (id) {
      case 'kpis':
        return (
          <div className={styles.kpiGrid}>
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link key={card.label} href={card.href} className={styles.kpiCard}>
                  <div className={styles.kpiTop}>
                    <span className={styles.kpiLabel}>{card.label}</span>
                    <span className={styles.kpiIcon}><Icon size={17} /></span>
                  </div>
                  <div className={styles.kpiValue}>{loading ? '—' : card.value}</div>
                  <div className={wStyles.kpiSubRow}>
                    <span>{card.sub1}</span>
                    <span>{card.sub2}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        );

      case 'quick-links':
        return (
          <div className={wStyles.quickLinksGrid}>
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.label} href={item.href} className={wStyles.quickLinkTile}>
                  {item.badge !== undefined && (
                    <span className={wStyles.quickLinkBadge} title={`${item.badge} pending approvals`}>
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                  <span className={wStyles.quickLinkIcon}><Icon size={17} /></span>
                  <span className={wStyles.quickLinkLabel}>{item.label}</span>
                </Link>
              );
            })}
          </div>
        );

      case 'movement-chart':
        return (
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer>
              <AreaChart data={c.movementSeries || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis dataKey="date" tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <YAxis tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Legend />
                <Area type="monotone" dataKey="inward" name="Inward Qty" stroke="#29367D" fill="#4F64BF" fillOpacity={0.22} strokeWidth={2} />
                <Area type="monotone" dataKey="outward" name="Outward Qty" stroke="#FF9F0A" fill="#FF9F0A" fillOpacity={0.14} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        );

      case 'dispatch-donut':
        return (
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={c.dispatchStatus || []} dataKey="value" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={3}>
                  {(c.dispatchStatus || []).map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        );

      case 'warehouse-value':
        return (
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={c.stockByWarehouse || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis dataKey="code" tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <YAxis tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(val)} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Bar dataKey="totalValue" name="Stock Value" fill="#3E51A4" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

      case 'top-products':
        return (
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={c.topProducts || []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis type="number" tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <YAxis dataKey="sku" type="category" width={92} tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Bar dataKey="onHandQty" name="On Hand" fill="#30D158" radius={[0, 8, 8, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

      case 'purchase-trend':
        return (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={c.purchaseTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis dataKey="month" tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <YAxis tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(val)} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Bar dataKey="total" name="Purchases" fill="#29367D" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

      case 'sales-trend':
        return (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={c.salesTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis dataKey="month" tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <YAxis tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(val)} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Bar dataKey="total" name="Sales" fill="#30D158" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

      case 'vendor-spend':
        return (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={c.vendorSpend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--separator-subtle)" />
                <XAxis dataKey="name" tick={{ fill: 'var(--label-secondary)', fontSize: 10 }} />
                <YAxis tick={{ fill: 'var(--label-secondary)', fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(val)} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 12 }} />
                <Bar dataKey="total" name="Total Spend" fill="#4F64BF" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

      case 'low-stock':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>SKU</th><th>Product</th><th>Available</th><th>Reorder</th></tr>
              </thead>
              <tbody>
                {(w.lowStockAlerts || []).length === 0 ? (
                  <tr><td colSpan={4} className={styles.muted}>All products are healthy above reorder levels.</td></tr>
                ) : (
                  (w.lowStockAlerts || []).map((p) => (
                    <tr key={p._id}>
                      <td className={styles.mono}>{p.sku}</td>
                      <td>{p.name}</td>
                      <td style={{ color: 'var(--system-red)', fontWeight: 700 }}>{p.availableQty}</td>
                      <td>{p.reorderLevel}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        );

      case 'expiring-stock':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>SKU</th><th>Batch</th><th>WH</th><th>Expiry</th><th>Qty</th></tr>
              </thead>
              <tbody>
                {(w.expiringSoon || []).length === 0 ? (
                  <tr><td colSpan={5} className={styles.muted}>No batches expiring in the next 30 days.</td></tr>
                ) : (
                  (w.expiringSoon || []).map((e) => (
                    <tr key={e._id}>
                      <td className={styles.mono}>{e.sku}</td>
                      <td>{e.batchNumber || '-'}</td>
                      <td>{e.warehouse}</td>
                      <td style={{ color: 'var(--system-red)', fontWeight: 600 }}>{new Date(e.expiryDate).toLocaleDateString('en-IN')}</td>
                      <td>{e.onHandQty}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        );

      case 'recent-pos':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>PO No</th><th>Vendor</th><th>Total</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(w.recentPOs || []).map((po) => (
                  <tr key={po._id}>
                    <td className={styles.mono}>{po.poNumber}</td>
                    <td>{po.vendorId?.name || '-'}</td>
                    <td>{maskCurrency(po.grandTotal)}</td>
                    <td><StatusBadge status={po.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'recent-movements':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>Type</th><th>SKU</th><th>In / Out</th><th>Ref</th></tr>
              </thead>
              <tbody>
                {(w.recentMovements || []).map((m) => (
                  <tr key={m._id}>
                    <td><StatusBadge status={m.transactionType} tone="brand" /></td>
                    <td className={styles.mono}>{m.productId?.sku || '-'}</td>
                    <td>
                      {m.qtyIn > 0 ? <span style={{ color: 'var(--system-green)', fontWeight: 700 }}>+{m.qtyIn}</span> : <span style={{ color: 'var(--system-red)', fontWeight: 700 }}>-{m.qtyOut}</span>}
                    </td>
                    <td>{m.referenceDocNumber}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'recent-dispatches':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>Dispatch</th><th>Customer</th><th>SO Ref</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(w.recentDispatches || []).map((d) => (
                  <tr key={d._id}>
                    <td className={styles.mono}>{d.dispatchNumber}</td>
                    <td>{d.customerId?.name || '-'}</td>
                    <td>{d.salesOrderNumber}</td>
                    <td><StatusBadge status={d.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'recent-activity':
        return (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>Time</th><th>User</th><th>Module</th><th>Action</th><th>Description</th></tr>
              </thead>
              <tbody>
                {(w.recentActivities || []).map((a) => (
                  <tr key={a._id}>
                    <td className={styles.muted}>{new Date(a.createdAt).toLocaleString('en-IN')}</td>
                    <td>{a.userName}</td>
                    <td>{a.module}</td>
                    <td className={styles.mono}>{a.action}</td>
                    <td>{a.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <PageHeader
        title="Executive WMS Dashboard"
        subtitle="Live MongoDB telemetry across inventory, procurement, warehouse operations, sales, and dispatch."
        actions={
          <>
            <select className={styles.selectInput} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">All Warehouses</option>
              {(data?.warehouses || []).map((wh) => (
                <option key={wh._id} value={wh._id}>{wh.code} — {wh.name}</option>
              ))}
            </select>
            <select className={styles.selectInput} value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
              <option value="365">Last 12 Months</option>
            </select>
            <button
              type="button"
              onClick={toggleHideValues}
              className={`${wStyles.iconBtnSquare} ${hideValues ? wStyles.iconBtnSquareActive : ''}`}
              title={hideValues ? 'Show financial values (₹)' : 'Hide financial values (₹)'}
              aria-label={hideValues ? 'Show financial values' : 'Hide financial values'}
              aria-pressed={hideValues}
            >
              {hideValues ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className={wStyles.iconBtnSquare}
              title="Refresh live dashboard data"
              aria-label="Refresh dashboard"
            >
              <RefreshCw size={15} className={refreshing ? wStyles.spinning : ''} />
            </button>
            <button
              type="button"
              onClick={() => applyCustomizeMode(!customizing)}
              className={`${wStyles.customizeTriggerBtn} ${customizing ? wStyles.customizeTriggerBtnActive : ''}`}
              aria-pressed={customizing}
            >
              <SlidersHorizontal size={15} />
              <span>{customizing ? 'Done Customizing' : 'Customize'}</span>
            </button>
          </>
        }
      />

      {/* Floating Two-Stage Customize Bar & Widget Library (Matches ios-dashboard-UI-kit) */}
      <div
        className={`${wStyles.floatingCustomizeWrap} ${customizing ? wStyles.floatingCustomizeWrapOpen : ''}`}
        aria-hidden={!customizing}
      >
        <div className={wStyles.floatingCustomizeStack}>
          <div className={wStyles.floatingCustomizeBar}>
            <div className={wStyles.customizeBannerText}>
              <SlidersHorizontal size={15} style={{ color: 'var(--system-blue)' }} />
              <span>Drag widgets to reorder, resize, or toggle modules.</span>
            </div>
            <div className={wStyles.customizeBannerActions}>
              <button
                type="button"
                tabIndex={customizing ? 0 : -1}
                onClick={() => setLibraryOpen((o) => !o)}
                className={wStyles.actionBtn}
              >
                <Plus size={14} />
                <span>{libraryOpen ? 'Hide Library' : 'Add Widget'}</span>
              </button>
              <button
                type="button"
                tabIndex={customizing ? 0 : -1}
                onClick={handleResetLayout}
                className={wStyles.actionBtn}
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
              <button
                type="button"
                tabIndex={customizing ? 0 : -1}
                onClick={() => applyCustomizeMode(false)}
                className={wStyles.actionBtnPrimary}
              >
                <span>Done</span>
              </button>
            </div>
          </div>

          <div
            className={`${wStyles.floatingLibraryCollapse} ${customizing && libraryOpen ? wStyles.floatingLibraryCollapseOpen : ''}`}
            aria-hidden={!(customizing && libraryOpen)}
          >
            <div className={wStyles.floatingLibraryInner}>
              <div className={wStyles.libraryPanel}>
                <div className={wStyles.libraryHeader}>
                  <span className={wStyles.widgetTitle}>Widget Library ({widgets.filter((x) => x.enabled).length}/{widgets.length} shown)</span>
                  <span className={wStyles.widgetDesc}>Click any widget to show or hide it on your dashboard</span>
                </div>
                <div className={wStyles.libraryGrid}>
                  {widgets.map((widget) => (
                    <button
                      key={widget.id}
                      type="button"
                      tabIndex={customizing && libraryOpen ? 0 : -1}
                      onClick={() => toggleWidgetEnabled(widget.id)}
                      className={`${wStyles.libraryItem} ${widget.enabled ? wStyles.libraryItemActive : ''}`}
                    >
                      <div className={wStyles.libraryItemMeta}>
                        <span className={wStyles.libraryItemName}>{widget.title}</span>
                        <span className={wStyles.libraryItemDesc}>{widget.description}</span>
                      </div>
                      <span className={`${wStyles.miniBadge} ${widget.enabled ? wStyles.badgeSuccess : wStyles.badgeNeutral}`}>
                        {widget.enabled ? 'Shown' : 'Add'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 12-Column Auto-Balanced Bento Widget Grid */}
      <div className={`${wStyles.widgetGrid} ${customizing ? wStyles.widgetGridShifted : ''}`}>
        {visibleWidgets.length === 0 ? (
          <div className={wStyles.emptyWidgets}>
            <div className={wStyles.widgetTitle}>No widgets visible</div>
            <p className={wStyles.widgetDesc}>Open Customize → Add Widget to restore modules on your dashboard.</p>
            <button type="button" className={wStyles.actionBtnPrimary} onClick={handleResetLayout}>
              <RotateCcw size={14} /> Restore Default Layout
            </button>
          </div>
        ) : (
          visibleWidgets.map((widget, visibleIdx) => {
            const cols = widget.effectiveCols || 6;
            const colClass =
              cols === 12
                ? wStyles.widgetCol12
                : cols === 8
                ? wStyles.widgetCol8
                : cols === 7
                ? wStyles.widgetCol7
                : cols === 5
                ? wStyles.widgetCol5
                : cols === 4
                ? wStyles.widgetCol4
                : cols === 3
                ? wStyles.widgetCol3
                : wStyles.widgetCol6;
            const isEditable = widgetEditActive;
            const isDragOver = dragOverId === widget.id && draggedId !== widget.id;
            const isBare = widget.id === 'kpis';

            const controls = (
              <div className={`${wStyles.widgetControls} ${isEditable ? wStyles.editRevealOpen : wStyles.editRevealClosed}`}>
                <button
                  type="button"
                  tabIndex={isEditable ? 0 : -1}
                  onClick={() => stepWidget(widget.id, -1)}
                  disabled={visibleIdx === 0}
                  className={wStyles.ctrlBtn}
                  aria-label={`Move ${widget.title} earlier`}
                  title="Move earlier"
                >
                  <ArrowLeft size={13} />
                </button>
                <button
                  type="button"
                  tabIndex={isEditable ? 0 : -1}
                  onClick={() => stepWidget(widget.id, 1)}
                  disabled={visibleIdx === visibleWidgets.length - 1}
                  className={wStyles.ctrlBtn}
                  aria-label={`Move ${widget.title} later`}
                  title="Move later"
                >
                  <ArrowRight size={13} />
                </button>
                <button
                  type="button"
                  tabIndex={isEditable ? 0 : -1}
                  onClick={() => cycleWidgetSpan(widget.id)}
                  className={wStyles.ctrlBtn}
                  aria-label={`Cycle width for ${widget.title}`}
                  title={`Width: ${SPAN_LABELS[widget.span] || widget.span} (click to resize)`}
                >
                  {widget.span === 'full' ? <Columns2 size={13} /> : <Maximize2 size={13} />}
                </button>
                <button
                  type="button"
                  tabIndex={isEditable ? 0 : -1}
                  onClick={() => toggleWidgetEnabled(widget.id)}
                  className={`${wStyles.ctrlBtn} ${wStyles.ctrlBtnDanger}`}
                  aria-label={`Hide ${widget.title}`}
                  title="Hide widget"
                >
                  <X size={13} />
                </button>
              </div>
            );

            return (
              <section
                key={widget.id}
                draggable={isEditable}
                onDragStart={() => {
                  if (!isEditable) return;
                  setDraggedId(widget.id);
                }}
                onDragOver={(e) => {
                  if (!isEditable) return;
                  e.preventDefault();
                  setDragOverId(widget.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === widget.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  if (!isEditable) return;
                  e.preventDefault();
                  moveWidget(draggedId, widget.id);
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`${wStyles.widgetCard} ${isBare ? wStyles.widgetCardBare : ''} ${colClass} ${
                  isEditable ? wStyles.widgetEditable : ''
                } ${isDragOver ? wStyles.widgetDragOver : ''}`}
              >
                {isBare ? (
                  <div className={`${wStyles.widgetEditBar} ${isEditable ? wStyles.widgetEditBarOpen : ''}`} aria-hidden={!isEditable}>
                    <div className={wStyles.widgetEditBarInner}>
                      <div className={wStyles.widgetHeader}>
                        <div className={wStyles.widgetTitleGroup}>
                          <span className={wStyles.dragGrip} aria-hidden="true">
                            <GripVertical size={15} />
                          </span>
                          <h2 className={wStyles.widgetTitle}>{widget.title}</h2>
                        </div>
                        {controls}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={wStyles.widgetHeader}>
                    <div className={wStyles.widgetTitleGroup}>
                      <span
                        className={`${wStyles.dragGrip} ${isEditable ? wStyles.editRevealOpen : wStyles.editRevealClosed}`}
                        aria-hidden="true"
                      >
                        <GripVertical size={15} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <h2 className={wStyles.widgetTitle}>{widget.title}</h2>
                        <p className={wStyles.widgetDesc}>{widget.description}</p>
                      </div>
                    </div>
                    {controls}
                  </div>
                )}

                <div className={wStyles.widgetBody}>{renderWidgetBody(widget.id)}</div>
              </section>
            );
          })
        )}
      </div>

      <footer className={wStyles.dashboardFooter}>
        <div className={wStyles.footerGroup}>
          <span>
            Last Refreshed:{' '}
            <strong>
              {lastRefreshed ? new Date(lastRefreshed).toLocaleString('en-IN') : 'Loading...'}
            </strong>
          </span>
          <button
            type="button"
            className={wStyles.footerRefreshLink}
            onClick={() => loadData(true)}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing...' : 'Refresh now'}
          </button>
        </div>
        <div className={wStyles.footerGroup}>
          {hideValues && <span>Financial values hidden (₹)</span>}
          <span>Server Cache: 15s (bypassed on manual refresh)</span>
        </div>
      </footer>
    </>
  );
}
