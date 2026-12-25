'use client';

import { useState, useEffect, useCallback } from 'react';
import { Check, ClipboardCheck } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function PickingListsPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);
  const [items, setItems] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/warehouses/picking');
    if (res.ok) setRows((await res.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openPick = (pk) => {
    setActive(pk);
    setItems((pk.items || []).map((i) => ({ ...i, pickedQty: i.pickedQty || i.requiredQty })));
  };

  const confirm = async () => {
    if (!active) return;
    const res = await fetch(`/api/warehouses/picking/${active._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: items.map((i) => ({ productId: i.productId, pickedQty: Number(i.pickedQty) })) }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Picking Confirmed', `${j.data?.pickingNumber} marked ${j.data?.status}.`);
      setActive(null);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  return (
    <>
      <PageHeader title="Picking Lists" subtitle="Warehouse picking tasks auto-generated when Dispatch Orders are approved. Confirm full or short picks." />
      <DataTable
        data={rows}
        loading={loading}
        columns={[
          { header: 'Picking No', accessorKey: 'pickingNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'SO Ref', accessorKey: 'salesOrderNumber' },
          { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.code || '-' },
          { header: 'Items', id: 'items', accessorFn: (r) => (r.items || []).length },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Action',
            id: 'act',
            cell: ({ row }) =>
              row.original.status !== 'Picked' && row.original.status !== 'Short Picked' ? (
                <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => openPick(row.original)}>
                  <ClipboardCheck size={12} /> Confirm Pick
                </button>
              ) : (
                <span className={styles.muted}>{row.original.status}</span>
              ),
          },
        ]}
      />

      <Modal open={Boolean(active)} onClose={() => setActive(null)} title={active ? `Confirm Picking — ${active.pickingNumber}` : ''} wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setActive(null)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={confirm}><Check size={14} /> Confirm Pick</button></>}>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th>SKU</th><th>Product</th><th>Location</th><th>Batch</th><th>Required</th><th>Picked Qty</th></tr></thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx}>
                  <td className={styles.mono}>{item.productSku}</td>
                  <td>{item.productName}</td>
                  <td>{item.locationCode || 'Any'}</td>
                  <td>{item.batchNumber || '-'}</td>
                  <td>{item.requiredQty}</td>
                  <td><input type="number" className={styles.input} style={{ width: 90 }} max={item.requiredQty} value={item.pickedQty} onChange={(e) => setItems((arr) => { const n = [...arr]; n[idx] = { ...n[idx], pickedQty: e.target.value }; return n; })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </>
  );
}
