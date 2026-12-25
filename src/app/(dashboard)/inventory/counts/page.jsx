'use client';

import { useState, useEffect, useCallback } from 'react';
import { Check, ClipboardList, Plus } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function StockCountsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [countModal, setCountModal] = useState(null);
  const [countItems, setCountItems] = useState([]);
  const [form, setForm] = useState({ warehouseId: '', scope: 'Full Warehouse', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const [cR, wR] = await Promise.all([fetch('/api/inventory/counts'), fetch('/api/masters/warehouses?limit=100')]);
    if (cR.ok) setRows((await cR.json()).data?.items || []);
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const startCount = async () => {
    const res = await fetch('/api/inventory/counts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Count Started', j.data?.countNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const openEntry = async (id) => {
    const res = await fetch(`/api/inventory/counts/${id}`);
    if (res.ok) {
      const sc = (await res.json()).data;
      setCountModal(sc);
      setCountItems((sc.items || []).map((i) => ({
        productId: i.productId?._id || i.productId,
        sku: i.productId?.sku || '',
        productName: i.productName || i.productId?.name || '',
        locationId: i.locationId?._id || i.locationId || null,
        locationCode: i.locationId?.code || 'General',
        batchNumber: i.batchNumber || '',
        systemQty: i.systemQty || 0,
        physicalQty: i.physicalQty ?? i.systemQty ?? 0,
        remarks: i.remarks || '',
      })));
    }
  };

  const saveCounts = async () => {
    if (!countModal) return;
    const res = await fetch(`/api/inventory/counts/${countModal._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Pending Approval',
        items: countItems.map((i) => ({
          productId: i.productId,
          locationId: i.locationId,
          batchNumber: i.batchNumber,
          physicalQty: Number(i.physicalQty),
          remarks: i.remarks,
        })),
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Counts Saved', 'Physical quantities recorded and ready for reconciliation.');
      setCountModal(null);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  const reconcile = async (id) => {
    const res = await fetch(`/api/inventory/counts/${id}/reconcile`, { method: 'POST' });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Reconciled', 'Variances posted to ledger.'); load(); }
    else showToast('error', 'Failed', j.error);
  };

  return (
    <>
      <PageHeader title="Physical Stock Counts" subtitle="Run warehouse cycle counts, enter verified physical quantities, and reconcile variances into the stock ledger." actions={<button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}><Plus size={16} /> Start Count Session</button>} />
      <DataTable
        data={rows}
        loading={loading}
        columns={[
          { header: 'Count No', accessorKey: 'countNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
          { header: 'Scope', accessorKey: 'scope' },
          { header: 'Lines', id: 'lines', accessorFn: (r) => (r.items || []).length },
          { header: 'Variances', id: 'vars', accessorFn: (r) => (r.items || []).filter((i) => Math.abs((i.physicalQty || 0) - (i.systemQty || 0)) > 0.001).length },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Action',
            id: 'act',
            cell: ({ row }) =>
              row.original.status !== 'Reconciled' ? (
                <div className={styles.actionRow}>
                  <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => openEntry(row.original._id)}><ClipboardList size={12} /> Enter Counts</button>
                  <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => reconcile(row.original._id)}><Check size={12} /> Reconcile</button>
                </div>
              ) : (
                <span className={styles.muted}>Done</span>
              ),
          },
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Start Physical Stock Count" footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={startCount}>Create Session</button></>}>
        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>Warehouse</label><select className={styles.select} value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}><option value="">Select</option>{warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Scope</label><input className={styles.input} value={form.scope} onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))} /></div>
          <div className={`${styles.field} ${styles.formFull}`}><label className={styles.label}>Notes</label><textarea className={styles.textarea} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
        </div>
      </Modal>

      <Modal open={Boolean(countModal)} onClose={() => setCountModal(null)} title={countModal ? `Enter Physical Counts — ${countModal.countNumber}` : ''} wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setCountModal(null)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={saveCounts}>Save Counts</button></>}>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th>Product</th><th>Location</th><th>Batch</th><th>System Qty</th><th>Physical Qty</th><th>Variance</th><th>Remarks</th></tr></thead>
            <tbody>
              {countItems.map((item, idx) => {
                const variance = Number((Number(item.physicalQty || 0) - Number(item.systemQty || 0)).toFixed(4));
                return (
                  <tr key={idx}>
                    <td><div className={styles.mono}>{item.sku}</div><div className={styles.muted}>{item.productName}</div></td>
                    <td>{item.locationCode}</td>
                    <td>{item.batchNumber || '-'}</td>
                    <td>{item.systemQty}</td>
                    <td>
                      <input type="number" className={styles.input} style={{ width: 90 }} value={item.physicalQty} onChange={(e) => setCountItems((arr) => { const n = [...arr]; n[idx] = { ...n[idx], physicalQty: e.target.value }; return n; })} />
                    </td>
                    <td>
                      <strong style={{ color: variance === 0 ? 'inherit' : variance > 0 ? 'var(--system-green)' : 'var(--system-red)' }}>
                        {variance > 0 ? `+${variance}` : variance}
                      </strong>
                    </td>
                    <td>
                      <input className={styles.input} style={{ minWidth: 140 }} value={item.remarks} placeholder="Note" onChange={(e) => setCountItems((arr) => { const n = [...arr]; n[idx] = { ...n[idx], remarks: e.target.value }; return n; })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Modal>
    </>
  );
}
