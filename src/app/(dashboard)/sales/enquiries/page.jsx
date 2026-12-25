'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function SalesEnquiriesPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('enquiries');
  const [enquiries, setEnquiries] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customerId: '', warehouseId: '', productId: '', quantity: 10, unitPrice: 0, notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const [eR, qR, cR, wR, pR] = await Promise.all([
      fetch('/api/sales/enquiries'),
      fetch('/api/sales/quotations'),
      fetch('/api/masters/customers?limit=200'),
      fetch('/api/masters/warehouses?limit=100'),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (eR.ok) setEnquiries((await eR.json()).data?.items || []);
    if (qR.ok) setQuotes((await qR.json()).data?.items || []);
    if (cR.ok) setCustomers((await cR.json()).data?.items || []);
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    if (pR.ok) setProducts((await pR.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const convertToSo = async (id) => {
    const res = await fetch(`/api/sales/quotations/${id}/convert`, { method: 'POST' });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Converted to SO', `Draft Sales Order ${j.data?.salesOrder?.soNumber} created.`); load(); }
    else showToast('error', 'Convert Failed', j.error);
  };

  const submit = async () => {
    const url = tab === 'enquiries' ? '/api/sales/enquiries' : '/api/sales/quotations';
    const body =
      tab === 'enquiries'
        ? { customerId: form.customerId, notes: form.notes, items: [{ productId: form.productId, quantity: Number(form.quantity), expectedPrice: Number(form.unitPrice) }] }
        : { customerId: form.customerId, warehouseId: form.warehouseId, notes: form.notes, items: [{ productId: form.productId, quantity: Number(form.quantity), unitPrice: Number(form.unitPrice), taxPercent: 18 }] };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Saved', tab === 'enquiries' ? j.data?.enquiryNumber : j.data?.quotationNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  return (
    <>
      <PageHeader title="Sales Enquiries & Quotations" subtitle="Track inbound customer enquiries and issue priced quotations." actions={<button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}><Plus size={16} /> New {tab === 'enquiries' ? 'Enquiry' : 'Quotation'}</button>} />
      <div className={styles.tabs}>
        <button className={`${styles.tabBtn} ${tab === 'enquiries' ? styles.tabBtnActive : ''}`} onClick={() => setTab('enquiries')}>Enquiries ({enquiries.length})</button>
        <button className={`${styles.tabBtn} ${tab === 'quotes' ? styles.tabBtnActive : ''}`} onClick={() => setTab('quotes')}>Quotations ({quotes.length})</button>
      </div>
      {tab === 'enquiries' ? (
        <DataTable data={enquiries} loading={loading} columns={[
          { header: 'Enquiry No', accessorKey: 'enquiryNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Customer', id: 'cust', accessorFn: (r) => r.customerId?.name || '-' },
          { header: 'Items', id: 'items', accessorFn: (r) => (r.items || []).length },
          { header: 'Notes', accessorKey: 'notes' },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
        ]} />
      ) : (
        <DataTable data={quotes} loading={loading} columns={[
          { header: 'Quotation No', accessorKey: 'quotationNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Customer', id: 'cust', accessorFn: (r) => r.customerId?.name || '-' },
          { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
          { header: 'Grand Total', accessorKey: 'grandTotal', cell: ({ getValue }) => <strong>{formatCurrency(getValue())}</strong> },
          { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Action',
            id: 'act',
            cell: ({ row }) =>
              row.original.status !== 'Converted' ? (
                <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => convertToSo(row.original._id)}>
                  Convert → SO
                </button>
              ) : (
                <span className={styles.muted}>Converted</span>
              ),
          },
        ]} />
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={`Create ${tab === 'enquiries' ? 'Sales Enquiry' : 'Sales Quotation'}`} footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={submit}>Save</button></>}>
        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>Customer</label><select className={styles.select} value={form.customerId} onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}><option value="">Select</option>{customers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          {tab === 'quotes' && <div className={styles.field}><label className={styles.label}>Warehouse</label><select className={styles.select} value={form.warehouseId} onChange={(e) => setForm((f) => ({ ...f, warehouseId: e.target.value }))}><option value="">Select</option>{warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</select></div>}
          <div className={styles.field}><label className={styles.label}>Product</label><select className={styles.select} value={form.productId} onChange={(e) => { const p = products.find((x) => x._id === e.target.value); setForm((f) => ({ ...f, productId: e.target.value, unitPrice: p?.sellingPrice || 0 })); }}><option value="">Select</option>{products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Quantity</label><input type="number" className={styles.input} value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Unit Price (₹)</label><input type="number" className={styles.input} value={form.unitPrice} onChange={(e) => setForm((f) => ({ ...f, unitPrice: e.target.value }))} /></div>
          <div className={`${styles.field} ${styles.formFull}`}><label className={styles.label}>Notes</label><textarea className={styles.textarea} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div>
        </div>
      </Modal>
    </>
  );
}
