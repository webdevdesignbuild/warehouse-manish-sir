'use client';

import { useState, useEffect, useCallback } from 'react';
import { Check, Edit2, Eye, Plus, Send, Trash2, X } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function PurchaseOrdersPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingPo, setEditingPo] = useState(null);
  const [viewPo, setViewPo] = useState(null);
  const [amendReason, setAmendReason] = useState('');
  const [vendors, setVendors] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    vendorId: '',
    warehouseId: '',
    expectedDeliveryDate: '',
    freightCharges: 0,
    notes: '',
    items: [{ productId: '', uomId: '', quantity: 20, unitPrice: 0, discountPercent: 0, taxPercent: 18 }],
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [poR, vR, wR, pR] = await Promise.all([
      fetch('/api/purchases/orders?limit=200'),
      fetch('/api/vendors?limit=200'),
      fetch('/api/masters/warehouses?limit=100'),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (poR.ok) setRows((await poR.json()).data?.items || []);
    if (vR.ok) setVendors((await vR.json()).data?.items || []);
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    if (pR.ok) setProducts((await pR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const doAction = async (id, action) => {
    const res = await fetch(`/api/purchases/orders/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'PO Updated', `Status is now ${j.data?.status}.`);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  const openCreate = () => {
    setEditingPo(null);
    setAmendReason('');
    setForm({
      vendorId: '',
      warehouseId: '',
      expectedDeliveryDate: '',
      freightCharges: 0,
      notes: '',
      items: [{ productId: '', uomId: '', quantity: 20, unitPrice: 0, discountPercent: 0, taxPercent: 18 }],
    });
    setOpen(true);
  };

  const openAmend = (po) => {
    setEditingPo(po);
    setAmendReason('');
    setForm({
      vendorId: po.vendorId?._id || po.vendorId || '',
      warehouseId: po.warehouseId?._id || po.warehouseId || '',
      expectedDeliveryDate: po.expectedDeliveryDate ? String(po.expectedDeliveryDate).slice(0, 10) : '',
      freightCharges: po.freightCharges || 0,
      notes: po.notes || '',
      items: (po.items || []).map((i) => ({
        productId: i.productId?._id || i.productId,
        uomId: i.uomId?._id || i.uomId || '',
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent || 0,
        taxPercent: i.taxPercent || 0,
      })),
    });
    setOpen(true);
  };

  const handleSave = async (submit = false) => {
    const validItems = form.items.filter((i) => i.productId).map((i) => {
      const p = products.find((x) => x._id === i.productId);
      return {
        productId: i.productId,
        uomId: i.uomId || p?.uomId?._id || p?.uomId,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        discountPercent: Number(i.discountPercent || 0),
        taxPercent: Number(i.taxPercent || 0),
      };
    });
    if (editingPo) {
      const res = await fetch(`/api/purchases/orders/${editingPo._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedDeliveryDate: form.expectedDeliveryDate || null,
          freightCharges: Number(form.freightCharges || 0),
          notes: form.notes,
          amendmentReason: amendReason,
          items: validItems,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showToast('success', 'PO Amended', `${j.data?.poNumber} updated to Rev ${j.data?.revision}.`);
        setOpen(false);
        setEditingPo(null);
        load();
      } else showToast('error', 'Amend Failed', j.error);
      return;
    }
    const res = await fetch('/api/purchases/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, freightCharges: Number(form.freightCharges || 0), submit, items: validItems }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'PO Created', `${j.data?.poNumber} saved (${j.data?.status}).`);
      setOpen(false);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  const estSubtotal = form.items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0);

  const columns = [
    { header: 'PO Number', accessorKey: 'poNumber', cell: ({ row }) => <span className={styles.mono}>{row.original.poNumber}{row.original.revision > 1 ? ` (Rev ${row.original.revision})` : ''}</span> },
    { header: 'Date', accessorKey: 'poDate', cell: ({ getValue }) => (getValue() ? new Date(getValue()).toLocaleDateString('en-IN') : '-') },
    { header: 'Vendor', id: 'vendor', accessorFn: (r) => r.vendorId?.name || '-' },
    { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
    { header: 'Items', id: 'items', accessorFn: (r) => (r.items || []).length },
    { header: 'Grand Total', accessorKey: 'grandTotal', cell: ({ getValue }) => <strong>{formatCurrency(getValue())}</strong> },
    { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
    {
      header: 'Workflow',
      id: 'actions',
      enableSorting: false,
      cell: ({ row }) => {
        const po = row.original;
        return (
          <div className={styles.actionRow}>
            <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setViewPo(po)} title="View Details"><Eye size={12} /></button>
            {['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Released'].includes(po.status) && (
              <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => openAmend(po)} title="Amend PO"><Edit2 size={12} /> Amend</button>
            )}
            {po.status === 'Draft' && (
              <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => doAction(po._id, 'submit')}><Send size={12} /> Submit</button>
            )}
            {['Draft', 'Submitted', 'Pending Approval'].includes(po.status) && (
              <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => doAction(po._id, 'approve')}><Check size={12} /> Approve</button>
            )}
            {po.status === 'Approved' && (
              <button className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} onClick={() => doAction(po._id, 'release')}><Send size={12} /> Release</button>
            )}
            {['Draft', 'Submitted', 'Pending Approval', 'Approved'].includes(po.status) && (
              <button className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => doAction(po._id, 'cancel')}><X size={12} /></button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchase Orders (PO)"
        subtitle="Create, approve, release, and track vendor purchase orders across warehouses."
        actions={
          <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={openCreate}>
            <Plus size={16} /> New Purchase Order
          </button>
        }
      />

      <DataTable data={rows} columns={columns} loading={loading} searchPlaceholder="Search PO number..." />

      <Modal
        open={open}
        onClose={() => { setOpen(false); setEditingPo(null); }}
        title={editingPo ? `Amend Purchase Order ${editingPo.poNumber} (Rev ${(editingPo.revision || 1) + 1})` : 'Create Purchase Order'}
        wide
        footer={
          <>
            <span style={{ marginRight: 'auto', fontFamily: 'var(--font-primary)', fontWeight: 700, fontSize: 13 }}>
              Est. Subtotal: {formatCurrency(estSubtotal)}
            </span>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => { setOpen(false); setEditingPo(null); }}>Cancel</button>
            {editingPo ? (
              <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => handleSave(false)}>Save Amendment</button>
            ) : (
              <>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => handleSave(false)}>Save Draft</button>
                <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => handleSave(true)}>Submit PO</button>
              </>
            )}
          </>
        }
      >
        <div className={styles.formGrid3}>
          <div className={styles.field}>
            <label className={styles.label}>Vendor <span className={styles.required}>*</span></label>
            <select className={styles.select} value={form.vendorId} onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}>
              <option value="">Select Vendor</option>
              {vendors.map((v) => <option key={v._id} value={v._id}>{v.code} — {v.name}</option>)}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label}>Warehouse <span className={styles.required}>*</span></label>
            <select className={styles.select} value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}>
              <option value="">Select Warehouse</option>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.code} — {w.name}</option>)}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label}>Expected Delivery</label>
            <input type="date" className={styles.input} value={form.expectedDeliveryDate} onChange={(e) => setForm((f) => ({ ...f, expectedDeliveryDate: e.target.value }))} />
          </div>
        </div>

        <div className={styles.lineItemsBox}>
          <div className={styles.lineItemsHeader}>
            <span>PO Line Items</span>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
              onClick={() => setForm((f) => ({ ...f, items: [...f.items, { productId: '', uomId: '', quantity: 10, unitPrice: 0, discountPercent: 0, taxPercent: 18 }] }))}
            >
              <Plus size={12} /> Add Line
            </button>
          </div>
          {form.items.map((item, idx) => (
            <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '2fr 0.7fr 0.9fr 0.6fr 0.6fr auto' }}>
              <select
                className={styles.select}
                value={item.productId}
                onChange={(e) => {
                  const p = products.find((x) => x._id === e.target.value);
                  setForm((f) => {
                    const n = [...f.items];
                    n[idx] = { ...n[idx], productId: e.target.value, uomId: p?.uomId?._id || p?.uomId || '', unitPrice: p?.purchasePrice || 0 };
                    return { ...f, items: n };
                  });
                }}
              >
                <option value="">Product</option>
                {products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}
              </select>
              <input type="number" className={styles.input} placeholder="Qty" value={item.quantity} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].quantity = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Price" value={item.unitPrice} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].unitPrice = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Disc%" value={item.discountPercent} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].discountPercent = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Tax%" value={item.taxPercent} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].taxPercent = e.target.value; return { ...f, items: n }; })} />
              <button type="button" className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>

        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>Freight Charges (₹)</label><input type="number" className={styles.input} value={form.freightCharges} onChange={(e) => setForm((f) => ({ ...f, freightCharges: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Notes</label><input className={styles.input} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
          {editingPo && (
            <div className={`${styles.field} ${styles.formFull}`}><label className={styles.label}>Amendment Reason</label><input className={styles.input} value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="Updated quantity or negotiated unit price" /></div>
          )}
        </div>
      </Modal>

      <Modal open={Boolean(viewPo)} onClose={() => setViewPo(null)} title={viewPo ? `PO ${viewPo.poNumber} (Rev ${viewPo.revision || 1})` : ''} wide footer={<button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setViewPo(null)}>Close</button>}>
        {viewPo && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={styles.formGrid3}>
              <div><div className={styles.muted}>Vendor</div><strong>{viewPo.vendorId?.name || '-'}</strong></div>
              <div><div className={styles.muted}>Warehouse</div><strong>{viewPo.warehouseId?.name || '-'}</strong></div>
              <div><div className={styles.muted}>Status</div><StatusBadge status={viewPo.status} /></div>
            </div>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead><tr><th>SKU</th><th>Product</th><th>Qty</th><th>Received</th><th>Unit Price</th><th>Tax%</th><th>Total</th></tr></thead>
                <tbody>
                  {(viewPo.items || []).map((i, idx) => (
                    <tr key={idx}>
                      <td className={styles.mono}>{i.productSku}</td>
                      <td>{i.productName}</td>
                      <td>{i.quantity}</td>
                      <td>{i.receivedQty || 0}</td>
                      <td>{formatCurrency(i.unitPrice)}</td>
                      <td>{i.taxPercent}%</td>
                      <td>{formatCurrency(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <strong>Approval / Revision History</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {(viewPo.approvalHistory || []).map((h, idx) => (
                  <li key={idx} className={styles.muted}>
                    <strong>{h.action}</strong> → {h.status} by {h.byName || 'System'} ({h.at ? new Date(h.at).toLocaleString('en-IN') : '-'}){h.remarks ? ` — ${h.remarks}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
