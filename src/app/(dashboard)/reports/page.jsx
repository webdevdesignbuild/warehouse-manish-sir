'use client';

import { useState, useEffect, useCallback } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

const REPORT_TYPES = [
  { id: 'current-stock', label: 'Current Stock Report', group: 'Inventory' },
  { id: 'stock-valuation', label: 'Stock Valuation Report', group: 'Inventory' },
  { id: 'low-stock', label: 'Low Stock Alert Report', group: 'Inventory' },
  { id: 'stock-ledger', label: 'Stock Ledger Report', group: 'Inventory' },
  { id: 'purchase-register', label: 'Purchase Order Register', group: 'Purchase' },
  { id: 'grn-register', label: 'GRN Register', group: 'Purchase' },
  { id: 'purchase-invoices', label: 'Purchase Invoice Report', group: 'Purchase' },
  { id: 'purchase-returns', label: 'Purchase Return Register', group: 'Purchase' },
  { id: 'vendor-ledger', label: 'Vendor Outstanding & Ledger', group: 'Vendor' },
  { id: 'vendor-performance', label: 'Vendor Performance Report', group: 'Vendor' },
  { id: 'sales-register', label: 'Sales Order Register', group: 'Sales' },
  { id: 'sales-returns', label: 'Sales Return Register', group: 'Sales' },
  { id: 'stock-transfers', label: 'Stock Transfer Report', group: 'Warehouse' },
  { id: 'dispatch-register', label: 'Dispatch Register', group: 'Dispatch' },
  { id: 'audit-trail', label: 'Audit Trail Report', group: 'Security' },
];

export default function ReportsPage() {
  const { showToast } = useToast();
  const [selected, setSelected] = useState('current-stock');
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (warehouseId) params.set('warehouseId', warehouseId);
    const [rR, wR] = await Promise.all([
      fetch(`/api/reports/${selected}?${params}`),
      fetch('/api/masters/warehouses?limit=100'),
    ]);
    if (rR.ok) setRows((await rR.json()).data?.rows || []);
    else showToast('error', 'Failed', 'Could not load report.');
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    setLoading(false);
  }, [selected, warehouseId, showToast]);

  useEffect(() => { load(); }, [load]);

  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];

  const exportUrl = (format) => {
    const params = new URLSearchParams({ format });
    if (warehouseId) params.set('warehouseId', warehouseId);
    return `/api/reports/${selected}?${params}`;
  };

  return (
    <>
      <PageHeader
        title="Reports & Exports"
        subtitle="Live MongoDB-backed operational reports with instant CSV and Excel (.xlsx) export."
        actions={
          <>
            <a href={exportUrl('csv')} className={`${styles.btn} ${styles.btnSecondary}`}>
              <Download size={15} /> Export CSV
            </a>
            <a href={exportUrl('xlsx')} className={`${styles.btn} ${styles.btnPrimary}`}>
              <FileSpreadsheet size={15} /> Export Excel
            </a>
          </>
        }
      />

      <div className={styles.card}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarGroup}>
            <select className={styles.selectInput} value={selected} onChange={(e) => setSelected(e.target.value)} style={{ minWidth: 260 }}>
              {REPORT_TYPES.map((r) => (
                <option key={r.id} value={r.id}>[{r.group}] {r.label}</option>
              ))}
            </select>
            <select className={styles.selectInput} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">All Warehouses</option>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.code} — {w.name}</option>)}
            </select>
          </div>
          <span className={styles.muted}>{rows.length} rows</span>
        </div>
      </div>

      <div className={styles.tableCard}>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={Math.max(cols.length, 1)} style={{ padding: 28, textAlign: 'center' }}>Loading live report...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={Math.max(cols.length, 1)} style={{ padding: 28, textAlign: 'center' }} className={styles.muted}>No data available for this report.</td></tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i}>
                    {cols.map((c) => <td key={c}>{String(r[c] ?? '-')}</td>)}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
