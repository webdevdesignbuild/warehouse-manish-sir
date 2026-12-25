'use client';

import { useState, useEffect, useCallback } from 'react';
import { PackageCheck, Plus } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function GrnPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [pos, setPos] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [selectedPo, setSelectedPo] = useState(null);
  const [form, setForm] = useState({ poId: '', vendorInvoiceNumber: '', vehicleNumber: '', notes: '', items: [] });

  const load = useCallback(async () => {
    setLoading(true);
    const [gR, poR, lR] = await Promise.all([
      fetch('/api/purchases/grns?limit=200'),
      fetch('/api/purchases/orders?limit=200'),
      fetch('/api/masters/locations?limit=200'),
    ]);
    if (gR.ok) setRows((await gR.json()).data?.items || []);
    if (poR.ok) {
      const list = (await poR.json()).data?.items || [];
      setPos(list.filter((p) => ['Approved', 'Released', 'Partially Received'].includes(p.status)));
    }
    if (lR.ok) setLocations((await lR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onSelectPo = (poId) => {
    const po = pos.find((p) => p._id === poId);
    setSelectedPo(po || null);
    setForm((f) => ({
      ...f,
      poId,
      items: (po?.items || [])
        .filter((i) => i.quantity - (i.receivedQty || 0) > 0)
        .map((i) => {
          const rem = Math.max(0, i.quantity - (i.receivedQty || 0));
          return {
            productId: i.productId,
            productSku: i.productSku,
            productName: i.productName,
            pendingQty: rem,
            receivedQty: rem,
            acceptedQty: rem,
            damagedQty: 0,
            rejectedQty: 0,
            locationId: '',
            batchNumber: '',
            serialNumbersText: '',
          };
        }),
    }));
  };

  const createGrn = async (postImmediately = false) => {
    const res = await fetch('/api/purchases/grns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        postImmediately,
        items: form.items.map((i) => ({
          productId: i.productId,
          receivedQty: Number(i.receivedQty),
          acceptedQty: Number(i.acceptedQty),
          damagedQty: Number(i.damagedQty || 0),
          rejectedQty: Number(i.rejectedQty || 0),
          locationId: i.locationId || null,
          batchNumber: i.batchNumber || '',
          serialNumbers: (i.serialNumbersText || '').split(',').map((s) => s.trim()).filter(Boolean),
        })),
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', postImmediately ? 'GRN Posted to Stock' : 'Draft GRN Saved', j.data?.grnNumber);
      setOpen(false);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  const postExisting = async (id) => {
    const res = await fetch(`/api/purchases/grns/${id}/post`, { method: 'POST' });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'GRN Posted', 'Accepted quantities added to warehouse stock ledger.');
      load();
    } else showToast('error', 'Post Failed', j.error);
  };

  const columns = [
    { header: 'GRN No', accessorKey: 'grnNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
    { header: 'PO Ref', accessorKey: 'poNumber' },
    { header: 'Vendor', id: 'vendor', accessorFn: (r) => r.vendorId?.name || '-' },
    { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
    { header: 'Accepted', accessorKey: 'totalAcceptedQty' },
    { header: 'Damaged', accessorKey: 'totalDamagedQty' },
    { header: 'Rejected', accessorKey: 'totalRejectedQty' },
    { header: 'Value', accessorKey: 'totalValue', cell: ({ getValue }) => formatCurrency(getValue()) },
    { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
    {
      header: 'Action',
      id: 'actions',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.status === 'Draft' ? (
          <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => postExisting(row.original._id)}>
            <PackageCheck size={13} /> Post to Stock
          </button>
        ) : (
          <span className={styles.muted}>Posted</span>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Goods Receipt Notes (GRN)"
        subtitle="Receive partial or full PO deliveries. Only accepted quantities increase available inventory."
        actions={
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}>
            <Plus size={16} /> New GRN
          </button>
        }
      />

      <DataTable data={rows} columns={columns} loading={loading} searchPlaceholder="Search GRN or PO number..." />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create Goods Receipt Note (GRN)"
        wide
        footer={
          <>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => createGrn(false)}>Save Draft</button>
            <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => createGrn(true)}>Save & Post to Stock</button>
          </>
        }
      >
        <div className={styles.formGrid3}>
          <div className={styles.field}>
            <label className={styles.label}>Purchase Order <span className={styles.required}>*</span></label>
            <select className={styles.select} value={form.poId} onChange={(e) => onSelectPo(e.target.value)}>
              <option value="">Select Released PO</option>
              {pos.map((p) => <option key={p._id} value={p._id}>{p.poNumber} — {p.vendorId?.name}</option>)}
            </select>
          </div>
          <div className={styles.field}><label className={styles.label}>Vendor Invoice Ref</label><input className={styles.input} value={form.vendorInvoiceNumber} onChange={(e) => setForm((f) => ({ ...f, vendorInvoiceNumber: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Vehicle Number</label><input className={styles.input} value={form.vehicleNumber} onChange={(e) => setForm((f) => ({ ...f, vehicleNumber: e.target.value }))} /></div>
        </div>

        {selectedPo && (
          <div className={styles.lineItemsBox}>
            <div className={styles.lineItemsHeader}>
              <span>Receive Quantities (Accepted + Damaged + Rejected = Received)</span>
            </div>
            {form.items.map((item, idx) => (
              <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '1.4fr 0.6fr 0.6fr 0.6fr 0.6fr 0.9fr 0.8fr 0.9fr' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{item.productSku}</div>
                  <div className={styles.muted}>Pending: {item.pendingQty}</div>
                </div>
                <input type="number" className={styles.input} title="Received" placeholder="Recv" value={item.receivedQty} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].receivedQty = e.target.value; return { ...f, items: n }; })} />
                <input type="number" className={styles.input} title="Accepted" placeholder="Acc" value={item.acceptedQty} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].acceptedQty = e.target.value; return { ...f, items: n }; })} />
                <input type="number" className={styles.input} title="Damaged" placeholder="Dmg" value={item.damagedQty} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].damagedQty = e.target.value; return { ...f, items: n }; })} />
                <input type="number" className={styles.input} title="Rejected" placeholder="Rej" value={item.rejectedQty} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].rejectedQty = e.target.value; return { ...f, items: n }; })} />
                <select className={styles.select} value={item.locationId} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].locationId = e.target.value; return { ...f, items: n }; })}>
                  <option value="">Bin (Optional)</option>
                  {locations.filter((l) => String(l.warehouseId?._id || l.warehouseId) === String(selectedPo.warehouseId?._id || selectedPo.warehouseId)).map((l) => (
                    <option key={l._id} value={l._id}>{l.code}</option>
                  ))}
                </select>
                <input className={styles.input} placeholder="Batch #" value={item.batchNumber} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].batchNumber = e.target.value; return { ...f, items: n }; })} />
                <input className={styles.input} placeholder="Serials (a,b)" value={item.serialNumbersText || ''} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].serialNumbersText = e.target.value; return { ...f, items: n }; })} />
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
