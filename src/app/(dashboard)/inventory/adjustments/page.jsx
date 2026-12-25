'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Upload } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import ImportModal from '@/components/modals/ImportModal';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function StockAdjustmentsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [form, setForm] = useState({ warehouseId: '', type: 'Manual Adjustment', reason: '', productId: '', direction: 'IN', quantity: 10, unitCost: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    const [aR, wR, pR] = await Promise.all([
      fetch('/api/inventory/adjustments'),
      fetch('/api/masters/warehouses?limit=100'),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (aR.ok) setRows((await aR.json()).data?.items || []);
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    if (pR.ok) setProducts((await pR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const res = await fetch('/api/inventory/adjustments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        warehouseId: form.warehouseId,
        type: form.type,
        reason: form.reason,
        postImmediately: true,
        items: [{ productId: form.productId, direction: form.direction, quantity: Number(form.quantity), unitCost: Number(form.unitCost || 0), reason: form.reason }],
      }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Adjustment Posted', j.data?.adjustmentNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  return (
    <>
      <PageHeader
        title="Stock Adjustments"
        subtitle="Record or bulk-import opening stock, manual corrections, damage write-offs, and expiry write-offs."
        actions={
          <>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setImportOpen(true)}><Upload size={15} /> Import CSV / Excel</button>
            <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}><Plus size={16} /> New Adjustment</button>
          </>
        }
      />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} entity="opening-stock" onImported={load} />
      <DataTable
        data={rows}
        loading={loading}
        columns={[
          { header: 'Adjustment No', accessorKey: 'adjustmentNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Type', accessorKey: 'type' },
          { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
          { header: 'Items', id: 'items', accessorFn: (r) => (r.items || []).length },
          { header: 'Reason', accessorKey: 'reason' },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
        ]}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Post Stock Adjustment" footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={save}>Post to Ledger</button></>}>
        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>Warehouse</label><select className={styles.select} value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}><option value="">Select</option>{warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Adjustment Type</label><select className={styles.select} value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>{['Opening Stock', 'Manual Adjustment', 'Damage Write-Off', 'Expiry Write-Off'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Product</label><select className={styles.select} value={form.productId} onChange={(e) => { const p = products.find((x) => x._id === e.target.value); setForm((f) => ({ ...f, productId: e.target.value, unitCost: p?.purchasePrice || 0 })); }}><option value="">Select</option>{products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Direction</label><select className={styles.select} value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value }))}><option value="IN">IN (Add)</option><option value="OUT">OUT (Deduct)</option><option value="DAMAGE">DAMAGE (Move to Damaged)</option><option value="EXPIRED">EXPIRED (Move to Expired)</option></select></div>
          <div className={styles.field}><label className={styles.label}>Quantity</label><input type="number" className={styles.input} value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Unit Cost (₹)</label><input type="number" className={styles.input} value={form.unitCost} onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))} /></div>
          <div className={`${styles.field} ${styles.formFull}`}><label className={styles.label}>Reason</label><input className={styles.input} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Cycle count correction" /></div>
        </div>
      </Modal>
    </>
  );
}
