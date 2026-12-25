'use client';

import { useState, useEffect, useCallback } from 'react';
import { IndianRupee, Plus } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function PurchaseInvoicesPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [pos, setPos] = useState([]);
  const [grns, setGrns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [payInv, setPayInv] = useState(null);
  const [payAmount, setPayAmount] = useState(0);
  const [form, setForm] = useState({
    vendorId: '',
    poId: '',
    grnId: '',
    vendorInvoiceRef: '',
    subtotal: 0,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 0,
    totalAmount: 0,
    paidAmount: 0,
    dueDate: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [r1, r2, r3, r4] = await Promise.all([
      fetch('/api/purchases/invoices'),
      fetch('/api/vendors?limit=200'),
      fetch('/api/purchases/orders?limit=200'),
      fetch('/api/purchases/grns?limit=200'),
    ]);
    if (r1.ok) setRows((await r1.json()).data?.items || []);
    if (r2.ok) setVendors((await r2.json()).data?.items || []);
    if (r3.ok) setPos((await r3.json()).data?.items || []);
    if (r4.ok) setGrns((await r4.json()).data?.items || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const recalc = (patch) => {
    setForm((f) => {
      const next = { ...f, ...patch };
      const tax = Number(next.cgstAmount || 0) + Number(next.sgstAmount || 0) + Number(next.igstAmount || 0);
      next.totalAmount = Number((Number(next.subtotal || 0) + tax).toFixed(2));
      return next;
    });
  };

  const save = async () => {
    const res = await fetch('/api/purchases/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Invoice Recorded', j.data?.invoiceNumber); setOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const recordPayment = async () => {
    if (!payInv) return;
    const res = await fetch(`/api/purchases/invoices/${payInv._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentAmount: Number(payAmount) }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Payment Recorded', `${j.data?.invoiceNumber} is now ${j.data?.paymentStatus}.`);
      setPayInv(null);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  return (
    <>
      <PageHeader
        title="Purchase Invoices"
        subtitle="Track supplier bills, GST breakup (CGST/SGST/IGST), GRN references, due dates, and payments."
        actions={<button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setOpen(true)}><Plus size={16} /> Record Invoice</button>}
      />
      <DataTable
        data={rows}
        loading={loading}
        columns={[
          { header: 'Invoice No', accessorKey: 'invoiceNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
          { header: 'Vendor Ref', accessorKey: 'vendorInvoiceRef' },
          { header: 'Vendor', id: 'vendor', accessorFn: (r) => r.vendorId?.name || '-' },
          { header: 'PO Ref', id: 'po', accessorFn: (r) => r.poId?.poNumber || '-' },
          { header: 'GRN Ref', id: 'grn', accessorFn: (r) => r.grnId?.grnNumber || '-' },
          { header: 'Tax', accessorKey: 'taxTotal', cell: ({ getValue }) => formatCurrency(getValue()) },
          { header: 'Total Amount', accessorKey: 'totalAmount', cell: ({ getValue }) => formatCurrency(getValue()) },
          { header: 'Paid', accessorKey: 'paidAmount', cell: ({ getValue }) => formatCurrency(getValue()) },
          { header: 'Balance', id: 'bal', accessorFn: (r) => Math.max(0, (r.totalAmount || 0) - (r.paidAmount || 0)), cell: ({ getValue }) => <strong>{formatCurrency(getValue())}</strong> },
          { header: 'Status', accessorKey: 'paymentStatus', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
          {
            header: 'Action',
            id: 'act',
            cell: ({ row }) => {
              const inv = row.original;
              const bal = Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0));
              return bal > 0 ? (
                <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => { setPayInv(inv); setPayAmount(bal); }}>
                  <IndianRupee size={12} /> Pay
                </button>
              ) : (
                <span className={styles.muted}>Settled</span>
              );
            },
          },
        ]}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Record Purchase Invoice" wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={save}>Save Invoice</button></>}>
        <div className={styles.formGrid3}>
          <div className={styles.field}><label className={styles.label}>Vendor</label><select className={styles.select} value={form.vendorId} onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}><option value="">Select</option>{vendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>PO Reference</label><select className={styles.select} value={form.poId} onChange={(e) => setForm((f) => ({ ...f, poId: e.target.value }))}><option value="">Optional</option>{pos.map((p) => <option key={p._id} value={p._id}>{p.poNumber}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>GRN Reference</label><select className={styles.select} value={form.grnId} onChange={(e) => setForm((f) => ({ ...f, grnId: e.target.value }))}><option value="">Optional</option>{grns.map((g) => <option key={g._id} value={g._id}>{g.grnNumber}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Vendor Invoice No</label><input className={styles.input} value={form.vendorInvoiceRef} onChange={(e) => setForm((f) => ({ ...f, vendorInvoiceRef: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Due Date</label><input type="date" className={styles.input} value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Subtotal (₹)</label><input type="number" className={styles.input} value={form.subtotal} onChange={(e) => recalc({ subtotal: Number(e.target.value) })} /></div>
          <div className={styles.field}><label className={styles.label}>CGST (₹)</label><input type="number" className={styles.input} value={form.cgstAmount} onChange={(e) => recalc({ cgstAmount: Number(e.target.value) })} /></div>
          <div className={styles.field}><label className={styles.label}>SGST (₹)</label><input type="number" className={styles.input} value={form.sgstAmount} onChange={(e) => recalc({ sgstAmount: Number(e.target.value) })} /></div>
          <div className={styles.field}><label className={styles.label}>IGST (₹)</label><input type="number" className={styles.input} value={form.igstAmount} onChange={(e) => recalc({ igstAmount: Number(e.target.value) })} /></div>
          <div className={styles.field}><label className={styles.label}>Total Amount (₹)</label><input type="number" className={styles.input} value={form.totalAmount} onChange={(e) => setForm((f) => ({ ...f, totalAmount: Number(e.target.value) }))} /></div>
          <div className={styles.field}><label className={styles.label}>Paid Amount (₹)</label><input type="number" className={styles.input} value={form.paidAmount} onChange={(e) => setForm((f) => ({ ...f, paidAmount: Number(e.target.value) }))} /></div>
        </div>
      </Modal>

      <Modal open={Boolean(payInv)} onClose={() => setPayInv(null)} title={payInv ? `Record Payment — ${payInv.invoiceNumber}` : ''} footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setPayInv(null)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={recordPayment}>Post Payment</button></>}>
        {payInv && (
          <div className={styles.formGrid}>
            <div className={styles.field}><label className={styles.label}>Remaining Balance</label><strong>{formatCurrency((payInv.totalAmount || 0) - (payInv.paidAmount || 0))}</strong></div>
            <div className={styles.field}><label className={styles.label}>Payment Amount (₹)</label><input type="number" className={styles.input} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
