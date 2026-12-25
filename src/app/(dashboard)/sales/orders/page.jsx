'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Check, Edit2, Eye, Plus, Send, Trash2, X } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function SalesOrdersPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [tab, setTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingSo, setEditingSo] = useState(null);
  const [viewSo, setViewSo] = useState(null);
  const [amendReason, setAmendReason] = useState('');
  const [form, setForm] = useState({
    customerId: '',
    warehouseId: '',
    requiredDeliveryDate: '',
    salesInvoiceRef: '',
    allowBackorder: false,
    notes: '',
    items: [{ productId: '', quantity: 5, unitPrice: 0, discountPercent: 0, taxPercent: 18 }],
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [sR, cR, wR, pR] = await Promise.all([
      fetch('/api/sales/orders?limit=200'),
      fetch('/api/masters/customers?limit=200'),
      fetch('/api/masters/warehouses?limit=100'),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (sR.ok) setRows((await sR.json()).data?.items || []);
    if (cR.ok) setCustomers((await cR.json()).data?.items || []);
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    if (pR.ok) setProducts((await pR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const backorders = useMemo(
    () => rows.filter((o) => (o.items || []).some((i) => (i.backorderQty || 0) > 0)),
    [rows]
  );

  const openCreate = () => {
    setEditingSo(null);
    setAmendReason('');
    setForm({
      customerId: '',
      warehouseId: '',
      requiredDeliveryDate: '',
      salesInvoiceRef: '',
      allowBackorder: false,
      notes: '',
      items: [{ productId: '', quantity: 5, unitPrice: 0, discountPercent: 0, taxPercent: 18 }],
    });
    setOpen(true);
  };

  const openAmend = (so) => {
    setEditingSo(so);
    setAmendReason('');
    setForm({
      customerId: so.customerId?._id || so.customerId || '',
      warehouseId: so.warehouseId?._id || so.warehouseId || '',
      requiredDeliveryDate: so.requiredDeliveryDate ? String(so.requiredDeliveryDate).slice(0, 10) : '',
      salesInvoiceRef: so.salesInvoiceRef || '',
      allowBackorder: Boolean(so.allowBackorder),
      notes: so.notes || '',
      items: (so.items || []).map((i) => ({
        productId: i.productId?._id || i.productId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discountPercent: i.discountPercent || 0,
        taxPercent: i.taxPercent || 0,
      })),
    });
    setOpen(true);
  };

  const saveOrder = async (submit = false) => {
    const validItems = form.items.filter((i) => i.productId).map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      discountPercent: Number(i.discountPercent || 0),
      taxPercent: Number(i.taxPercent || 0),
    }));

    if (editingSo) {
      const canEditItems = !['Partially Dispatched', 'Fully Dispatched', 'Completed', 'Cancelled'].includes(editingSo.status);
      const res = await fetch(`/api/sales/orders/${editingSo._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requiredDeliveryDate: form.requiredDeliveryDate || null,
          salesInvoiceRef: form.salesInvoiceRef,
          allowBackorder: form.allowBackorder,
          notes: form.notes,
          amendmentReason: amendReason,
          ...(canEditItems ? { items: validItems } : {}),
        }),
      });
      const j = await res.json();
      if (res.ok) {
        showToast('success', 'Order Amended', `${j.data?.soNumber} saved (Rev ${j.data?.revision || 1}).`);
        setOpen(false);
        setEditingSo(null);
        load();
      } else showToast('error', 'Failed', j.error);
      return;
    }

    const res = await fetch('/api/sales/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, submit, items: validItems }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Sales Order Created', j.data?.soNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const doAction = async (id, action) => {
    const res = await fetch(`/api/sales/orders/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Order Updated', action === 'reserve' ? 'Stock reserved successfully.' : action === 'cancel' ? `Cancelled (released ${j.data?.releasedQty || 0} units).` : `Order ${action}d.`);
      load();
    } else showToast('error', 'Action Failed', j.error);
  };

  const tableRows = tab === 'backorders' ? backorders : rows;

  return (
    <>
      <PageHeader title="Sales Orders (SO)" subtitle="Manage customer orders, availability checks, reservations, backorders, amendments, releases, and cancellations." actions={<button className={`${styles.btn} ${styles.btnPrimary}`} onClick={openCreate}><Plus size={16} /> New Sales Order</button>} />

      <div className={styles.tabs}>
        <button className={`${styles.tabBtn} ${tab === 'all' ? styles.tabBtnActive : ''}`} onClick={() => setTab('all')}>All Orders ({rows.length})</button>
        <button className={`${styles.tabBtn} ${tab === 'backorders' ? styles.tabBtnActive : ''}`} onClick={() => setTab('backorders')}>Backorders ({backorders.length})</button>
      </div>

      <DataTable
        data={tableRows}
        loading={loading}
        searchPlaceholder="Search SO number..."
        columns={[
          { header: 'SO Number', accessorKey: 'soNumber', cell: ({ row }) => <span className={styles.mono}>{row.original.soNumber}{row.original.revision > 1 ? ` (Rev ${row.original.revision})` : ''}</span> },
          { header: 'Customer', id: 'cust', accessorFn: (r) => r.customerId?.name || '-' },
          { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
          { header: 'Invoice Ref', accessorKey: 'salesInvoiceRef', cell: ({ getValue }) => getValue() || '-' },
          { header: 'Backorder Qty', id: 'bo', accessorFn: (r) => (r.items || []).reduce((s, i) => s + (i.backorderQty || 0), 0) },
          { header: 'Grand Total', accessorKey: 'grandTotal', cell: ({ getValue }) => <strong>{formatCurrency(getValue())}</strong> },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Workflow',
            id: 'actions',
            cell: ({ row }) => {
              const so = row.original;
              return (
                <div className={styles.actionRow}>
                  <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setViewSo(so)} title="View Details"><Eye size={12} /></button>
                  {so.status !== 'Cancelled' && (
                    <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => openAmend(so)} title="Amend / Update Invoice Ref"><Edit2 size={12} /></button>
                  )}
                  {['Draft', 'Submitted', 'Pending Approval', 'Approved'].includes(so.status) && (
                    <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => doAction(so._id, 'reserve')}>
                      <Check size={12} /> Approve & Reserve
                    </button>
                  )}
                  {so.status === 'Reserved' && (
                    <button className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} onClick={() => doAction(so._id, 'release')}>
                      <Send size={12} /> Release
                    </button>
                  )}
                  {['Draft', 'Submitted', 'Pending Approval', 'Approved', 'Reserved'].includes(so.status) && (
                    <button className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => doAction(so._id, 'cancel')}>
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            },
          },
        ]}
      />
      <Modal
        open={open}
        onClose={() => { setOpen(false); setEditingSo(null); }}
        title={editingSo ? `Amend Sales Order ${editingSo.soNumber} (Rev ${(editingSo.revision || 1) + 1})` : 'Create Sales Order'}
        wide
        footer={
          <>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => { setOpen(false); setEditingSo(null); }}>Cancel</button>
            {editingSo ? (
              <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => saveOrder(false)}>Save Changes</button>
            ) : (
              <>
                <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => saveOrder(false)}>Save Draft</button>
                <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => saveOrder(true)}>Submit Order</button>
              </>
            )}
          </>
        }
      >
        <div className={styles.formGrid3}>
          <div className={styles.field}><label className={styles.label}>Customer <span className={styles.required}>*</span></label><select className={styles.select} disabled={Boolean(editingSo)} value={form.customerId} onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}><option value="">Select</option>{customers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Warehouse <span className={styles.required}>*</span></label><select className={styles.select} disabled={Boolean(editingSo)} value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}><option value="">Select</option>{warehouses.map((w) => <option key={w._id} value={w._id}>{w.code} — {w.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Delivery Date</label><input type="date" className={styles.input} value={form.requiredDeliveryDate} onChange={(e) => setForm((f) => ({ ...f, requiredDeliveryDate: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Sales Invoice Ref</label><input className={styles.input} value={form.salesInvoiceRef} onChange={(e) => setForm((f) => ({ ...f, salesInvoiceRef: e.target.value }))} placeholder="INV-2026-001" /></div>
          <div className={styles.field}><label className={styles.label}>Notes</label><input className={styles.input} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
          {editingSo && (
            <div className={styles.field}><label className={styles.label}>Amendment Reason</label><input className={styles.input} value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="Qty or price revision" /></div>
          )}
        </div>
        <label className={styles.checkboxRow}>
          <input type="checkbox" checked={form.allowBackorder} onChange={(e) => setForm((f) => ({ ...f, allowBackorder: e.target.checked }))} />
          <span>Allow backorder if warehouse stock is insufficient</span>
        </label>
        <div className={styles.lineItemsBox}>
          <div className={styles.lineItemsHeader}>
            <span>Order Items</span>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setForm((f) => ({ ...f, items: [...f.items, { productId: '', quantity: 5, unitPrice: 0, discountPercent: 0, taxPercent: 18 }] }))}><Plus size={12} /> Add Line</button>
          </div>
          {form.items.map((item, idx) => (
            <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '2fr 0.8fr 1fr 0.7fr auto' }}>
              <select className={styles.select} value={item.productId} onChange={(e) => { const p = products.find((x) => x._id === e.target.value); setForm((f) => { const n = [...f.items]; n[idx] = { ...n[idx], productId: e.target.value, unitPrice: p?.sellingPrice || 0 }; return { ...f, items: n }; }); }}><option value="">Product</option>{products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}</select>
              <input type="number" className={styles.input} placeholder="Qty" value={item.quantity} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].quantity = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Price" value={item.unitPrice} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].unitPrice = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Tax%" value={item.taxPercent} onChange={(e) => setForm((f) => { const n = [...f.items]; n[idx].taxPercent = e.target.value; return { ...f, items: n }; })} />
              <button type="button" className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={Boolean(viewSo)} onClose={() => setViewSo(null)} title={viewSo ? `Sales Order ${viewSo.soNumber} (Rev ${viewSo.revision || 1})` : ''} wide footer={<button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setViewSo(null)}>Close</button>}>
        {viewSo && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={styles.formGrid3}>
              <div><div className={styles.muted}>Customer</div><strong>{viewSo.customerId?.name || '-'}</strong></div>
              <div><div className={styles.muted}>Invoice Ref</div><strong>{viewSo.salesInvoiceRef || '-'}</strong></div>
              <div><div className={styles.muted}>Status</div><StatusBadge status={viewSo.status} /></div>
            </div>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead><tr><th>SKU</th><th>Product</th><th>Qty</th><th>Reserved</th><th>Dispatched</th><th>Backorder</th><th>Total</th></tr></thead>
                <tbody>
                  {(viewSo.items || []).map((i, idx) => (
                    <tr key={idx}>
                      <td className={styles.mono}>{i.productSku}</td>
                      <td>{i.productName}</td>
                      <td>{i.quantity}</td>
                      <td>{i.reservedQty || 0}</td>
                      <td>{i.dispatchedQty || 0}</td>
                      <td>{i.backorderQty || 0}</td>
                      <td>{formatCurrency(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <strong>History</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {(viewSo.approvalHistory || []).map((h, idx) => (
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
