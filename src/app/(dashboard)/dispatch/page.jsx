'use client';

import { useState, useEffect, useCallback } from 'react';
import { Check, MapPin, PackageCheck, Plus, Printer, RotateCcw, Truck, X } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function DispatchPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [orders, setOrders] = useState([]);
  const [transporters, setTransporters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [trackDoc, setTrackDoc] = useState(null);
  const [printDoc, setPrintDoc] = useState(null);
  const [printType, setPrintType] = useState('Delivery Challan');
  const [trackForm, setTrackForm] = useState({ vehicleNumber: '', driverName: '', driverContact: '', trackingNumber: '', status: '', remarks: '' });
  const [form, setForm] = useState({ salesOrderId: '', transporterId: '', vehicleNumber: '', driverName: '', driverContact: '', trackingNumber: '', items: [] });

  const load = useCallback(async () => {
    setLoading(true);
    const [dR, oR, tR] = await Promise.all([
      fetch('/api/dispatch?limit=200'),
      fetch('/api/sales/orders?limit=200'),
      fetch('/api/masters/transporters?limit=100'),
    ]);
    if (dR.ok) setRows((await dR.json()).data?.items || []);
    if (oR.ok) {
      const all = (await oR.json()).data?.items || [];
      setOrders(all.filter((o) => ['Approved', 'Reserved', 'Released', 'Partially Dispatched'].includes(o.status)));
    }
    if (tR.ok) setTransporters((await tR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onSelectOrder = (salesOrderId) => {
    const so = orders.find((o) => o._id === salesOrderId);
    setForm((f) => ({
      ...f,
      salesOrderId,
      items: (so?.items || [])
        .filter((i) => i.quantity - (i.dispatchedQty || 0) > 0)
        .map((i) => ({
          productId: i.productId,
          productSku: i.productSku,
          remaining: i.quantity - (i.dispatchedQty || 0),
          dispatchQty: i.quantity - (i.dispatchedQty || 0),
        })),
    }));
  };

  const createDispatch = async () => {
    const res = await fetch('/api/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        items: form.items.map((i) => ({ productId: i.productId, dispatchQty: Number(i.dispatchQty) })),
      }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Dispatch Requested', j.data?.dispatchNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const doAction = async (id, action) => {
    const res = await fetch(`/api/dispatch/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Dispatch Updated', `Action "${action}" completed.`); load(); }
    else showToast('error', 'Action Failed', j.error);
  };

  const openTracking = (d) => {
    setTrackDoc(d);
    setTrackForm({
      vehicleNumber: d.vehicleNumber || '',
      driverName: d.driverName || '',
      driverContact: d.driverContact || '',
      trackingNumber: d.trackingNumber || '',
      status: d.status === 'Dispatched' ? 'In Transit' : d.status,
      remarks: '',
    });
  };

  const saveTracking = async () => {
    if (!trackDoc) return;
    const res = await fetch(`/api/dispatch/${trackDoc._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trackForm),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Tracking Updated', `${trackDoc.dispatchNumber} updated.`); setTrackDoc(null); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const openPrint = (d, type) => {
    setPrintDoc(d);
    setPrintType(type);
  };

  return (
    <>
      <PageHeader title="Dispatch & Shipments" subtitle="Approve, pick, pack, print challans/picking/packing lists, track shipments, cancel, return, and confirm delivery." actions={<button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}><Plus size={16} /> New Dispatch Request</button>} />
      <DataTable
        data={rows}
        loading={loading}
        searchPlaceholder="Search dispatch, SO, or challan..."
        columns={[
          { header: 'Dispatch No', accessorKey: 'dispatchNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Challan', accessorKey: 'challanNumber', cell: ({ getValue }) => getValue() || '-' },
          { header: 'SO Ref', accessorKey: 'salesOrderNumber' },
          { header: 'Customer', id: 'cust', accessorFn: (r) => r.customerId?.name || '-' },
          { header: 'Tracking / LR', accessorKey: 'trackingNumber', cell: ({ getValue }) => getValue() || '-' },
          { header: 'Vehicle', accessorKey: 'vehicleNumber', cell: ({ getValue }) => getValue() || '-' },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Workflow',
            id: 'actions',
            cell: ({ row }) => {
              const d = row.original;
              return (
                <div className={styles.actionRow} style={{ flexWrap: 'wrap' }}>
                  <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => openPrint(d, d.challanNumber ? 'Delivery Challan' : d.packingNumber ? 'Packing List' : 'Picking List')} title="Print Document"><Printer size={12} /></button>
                  <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => openTracking(d)} title="Update Tracking"><MapPin size={12} /></button>
                  {d.status === 'Requested' && <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => doAction(d._id, 'approve')}><Check size={12} /> Approve</button>}
                  {d.status === 'Approved' && <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => doAction(d._id, 'pick')}>Pick</button>}
                  {d.status === 'Picked' && <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => doAction(d._id, 'pack')}>Pack</button>}
                  {['Approved', 'Picked', 'Packed', 'Ready to Ship'].includes(d.status) && (
                    <button className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} onClick={() => doAction(d._id, 'ship')}><Truck size={12} /> Ship</button>
                  )}
                  {['Dispatched', 'In Transit'].includes(d.status) && (
                    <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => doAction(d._id, 'deliver')}><PackageCheck size={12} /> Deliver</button>
                  )}
                  {['Requested', 'Approved', 'Picked', 'Packed', 'Ready to Ship'].includes(d.status) && (
                    <button className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => doAction(d._id, 'cancel')} title="Cancel Dispatch"><X size={12} /></button>
                  )}
                  {['Dispatched', 'In Transit', 'Delivered', 'Partially Delivered'].includes(d.status) && (
                    <button className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => doAction(d._id, 'return')} title="Mark Returned"><RotateCcw size={12} /></button>
                  )}
                </div>
              );
            },
          },
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Create Dispatch Request" wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={createDispatch}>Create Dispatch</button></>}>
        <div className={styles.formGrid3}>
          <div className={styles.field}><label className={styles.label}>Sales Order</label><select className={styles.select} value={form.salesOrderId} onChange={(e) => onSelectOrder(e.target.value)}><option value="">Select Reserved SO</option>{orders.map((o) => <option key={o._id} value={o._id}>{o.soNumber} — {o.customerId?.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Transporter</label><select className={styles.select} value={form.transporterId} onChange={(e) => setForm((f) => ({ ...f, transporterId: e.target.value }))}><option value="">Select</option>{transporters.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Vehicle Number</label><input className={styles.input} value={form.vehicleNumber} onChange={(e) => setForm((f) => ({ ...f, vehicleNumber: e.target.value }))} placeholder="MH-04-AB-1234" /></div>
          <div className={styles.field}><label className={styles.label}>Driver Name</label><input className={styles.input} value={form.driverName} onChange={(e) => setForm((f) => ({ ...f, driverName: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Driver Contact</label><input className={styles.input} value={form.driverContact} onChange={(e) => setForm((f) => ({ ...f, driverContact: e.target.value }))} placeholder="+91 98xxxxxx" /></div>
          <div className={styles.field}><label className={styles.label}>LR / Tracking Number</label><input className={styles.input} value={form.trackingNumber} onChange={(e) => setForm((f) => ({ ...f, trackingNumber: e.target.value }))} /></div>
        </div>
        {form.items.length > 0 && (
          <div className={styles.lineItemsBox}>
            <div className={styles.lineItemsHeader}><span>Dispatch Quantities (Supports Partial Dispatch)</span></div>
            {form.items.map((item, idx) => (
              <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '2fr 1fr 1fr' }}>
                <span className={styles.mono}>{item.productSku}</span>
                <span className={styles.muted}>Unshipped: {item.remaining}</span>
                <input type="number" className={styles.input} max={item.remaining} value={item.dispatchQty} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].dispatchQty = e.target.value; return { ...f, items: n }; })} />
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(trackDoc)} onClose={() => setTrackDoc(null)} title={trackDoc ? `Shipment Tracking — ${trackDoc.dispatchNumber}` : ''} footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setTrackDoc(null)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={saveTracking}>Save Tracking</button></>}>
        {trackDoc && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={styles.formGrid}>
              <div className={styles.field}><label className={styles.label}>Vehicle Number</label><input className={styles.input} value={trackForm.vehicleNumber} onChange={(e) => setTrackForm((f) => ({ ...f, vehicleNumber: e.target.value }))} /></div>
              <div className={styles.field}><label className={styles.label}>Driver Name</label><input className={styles.input} value={trackForm.driverName} onChange={(e) => setTrackForm((f) => ({ ...f, driverName: e.target.value }))} /></div>
              <div className={styles.field}><label className={styles.label}>Driver Contact</label><input className={styles.input} value={trackForm.driverContact} onChange={(e) => setTrackForm((f) => ({ ...f, driverContact: e.target.value }))} /></div>
              <div className={styles.field}><label className={styles.label}>LR / Tracking Number</label><input className={styles.input} value={trackForm.trackingNumber} onChange={(e) => setTrackForm((f) => ({ ...f, trackingNumber: e.target.value }))} /></div>
              <div className={styles.field}>
                <label className={styles.label}>Status</label>
                <select className={styles.select} value={trackForm.status} onChange={(e) => setTrackForm((f) => ({ ...f, status: e.target.value }))}>
                  <option value="">Keep Current ({trackDoc.status})</option>
                  <option value="Ready to Ship">Ready to Ship</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Returned">Returned</option>
                </select>
              </div>
              <div className={styles.field}><label className={styles.label}>Tracking Note</label><input className={styles.input} value={trackForm.remarks} onChange={(e) => setTrackForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Departed hub" /></div>
            </div>
            <div>
              <strong>Timeline</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {(trackDoc.approvalHistory || []).map((h, idx) => (
                  <li key={idx} className={styles.muted}>
                    <strong>{h.status}</strong> ({h.action}) — {h.byName || 'System'} · {h.at ? new Date(h.at).toLocaleString('en-IN') : '-'}{h.remarks ? ` · ${h.remarks}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(printDoc)} onClose={() => setPrintDoc(null)} title={printDoc ? `${printType} — ${printDoc.dispatchNumber}` : ''} wide footer={
        <>
          <select className={styles.selectInput} value={printType} onChange={(e) => setPrintType(e.target.value)} style={{ marginRight: 'auto' }}>
            <option>Picking List</option>
            <option>Packing List</option>
            <option>Delivery Challan</option>
          </select>
          <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setPrintDoc(null)}>Close</button>
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => window.print()}><Printer size={14} /> Print</button>
        </>
      }>
        {printDoc && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>{printType}</h2>
                <div className={styles.muted}>
                  {printType === 'Delivery Challan' ? `Challan No: ${printDoc.challanNumber || 'Pending'}` : printType === 'Packing List' ? `Packing No: ${printDoc.packingNumber || 'Pending'}` : `Picking No: ${printDoc.pickingNumber || 'Pending'}`}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div><strong>Dispatch:</strong> {printDoc.dispatchNumber}</div>
                <div><strong>SO Ref:</strong> {printDoc.salesOrderNumber}</div>
                <div><strong>Date:</strong> {printDoc.dispatchDate ? new Date(printDoc.dispatchDate).toLocaleDateString('en-IN') : '-'}</div>
              </div>
            </div>
            <div className={styles.formGrid3}>
              <div><div className={styles.muted}>Customer</div><strong>{printDoc.customerId?.name || '-'}</strong></div>
              <div><div className={styles.muted}>Transporter</div><strong>{printDoc.transporterName || '-'}</strong></div>
              <div><div className={styles.muted}>Vehicle / Driver</div><strong>{printDoc.vehicleNumber || '-'} {printDoc.driverName ? `· ${printDoc.driverName}` : ''} {printDoc.driverContact ? `(${printDoc.driverContact})` : ''}</strong></div>
            </div>
            <table className={styles.table}>
              <thead><tr><th>SKU</th><th>Product</th><th>Batch</th><th>Dispatch Qty</th><th>Picked</th><th>Packed</th></tr></thead>
              <tbody>
                {(printDoc.items || []).map((i, idx) => (
                  <tr key={idx}>
                    <td className={styles.mono}>{i.productSku}</td>
                    <td>{i.productName}</td>
                    <td>{i.batchNumber || '-'}</td>
                    <td>{i.dispatchQty}</td>
                    <td>{i.pickedQty || 0}</td>
                    <td>{i.packedQty || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </>
  );
}
