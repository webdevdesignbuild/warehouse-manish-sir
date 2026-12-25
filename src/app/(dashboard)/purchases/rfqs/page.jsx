'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Award, Plus, Trash2 } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function RfqsPage() {
  const { showToast } = useToast();
  const [rfqs, setRfqs] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const [tab, setTab] = useState('rfqs');
  const [compareRfqId, setCompareRfqId] = useState('');
  const [loading, setLoading] = useState(true);
  const [rfqOpen, setRfqOpen] = useState(false);
  const [qOpen, setQOpen] = useState(false);
  const [rfqForm, setRfqForm] = useState({
    warehouseId: '',
    vendorIds: [],
    closingDate: '',
    remarks: '',
    items: [{ productId: '', quantity: 50 }],
  });
  const [qForm, setQForm] = useState({
    rfqId: '',
    vendorId: '',
    deliveryLeadTimeDays: 7,
    additionalCharges: 0,
    items: [{ productId: '', quotedQty: 50, unitPrice: 0, taxPercent: 18 }],
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [r1, r2, r3, r4, r5] = await Promise.all([
      fetch('/api/purchases/rfqs'),
      fetch('/api/purchases/quotations'),
      fetch('/api/masters/warehouses?limit=100'),
      fetch('/api/vendors?limit=100'),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (r1.ok) {
      const list = (await r1.json()).data?.items || [];
      setRfqs(list);
      if (!compareRfqId && list.length > 0) setCompareRfqId(list[0]._id);
    }
    if (r2.ok) setQuotes((await r2.json()).data?.items || []);
    if (r3.ok) setWarehouses((await r3.json()).data?.items || []);
    if (r4.ok) setVendors((await r4.json()).data?.items || []);
    if (r5.ok) setProducts((await r5.json()).data?.items || []);
    setLoading(false);
  }, [compareRfqId]);

  useEffect(() => { load(); }, [load]);

  const toggleVendor = (vid) => {
    setRfqForm((f) => ({
      ...f,
      vendorIds: f.vendorIds.includes(vid) ? f.vendorIds.filter((x) => x !== vid) : [...f.vendorIds, vid],
    }));
  };

  const createRfq = async () => {
    const validItems = rfqForm.items.filter((i) => i.productId).map((i) => ({ productId: i.productId, quantity: Number(i.quantity) }));
    const res = await fetch('/api/purchases/rfqs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        warehouseId: rfqForm.warehouseId,
        vendorIds: rfqForm.vendorIds,
        closingDate: rfqForm.closingDate || null,
        remarks: rfqForm.remarks,
        items: validItems,
      }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'RFQ Created', j.data?.rfqNumber); setRfqOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const createQuote = async () => {
    const validItems = qForm.items.filter((i) => i.productId).map((i) => ({
      productId: i.productId,
      quotedQty: Number(i.quotedQty),
      unitPrice: Number(i.unitPrice),
      taxPercent: Number(i.taxPercent || 0),
    }));
    const res = await fetch('/api/purchases/quotations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rfqId: qForm.rfqId,
        vendorId: qForm.vendorId,
        deliveryLeadTimeDays: Number(qForm.deliveryLeadTimeDays),
        additionalCharges: Number(qForm.additionalCharges || 0),
        items: validItems,
      }),
    });
    const j = await res.json();
    if (res.ok) { showToast('success', 'Quotation Recorded', j.data?.quotationNumber); setQOpen(false); load(); }
    else showToast('error', 'Failed', j.error);
  };

  const awardQuote = async (quoteId) => {
    const res = await fetch(`/api/purchases/quotations/${quoteId}/award`, { method: 'POST' });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Quote Awarded', `Draft PO ${j.data?.po?.poNumber} created.`);
      load();
    } else {
      showToast('error', 'Award Failed', j.error);
    }
  };

  const filteredQuotes = useMemo(() => {
    const list = compareRfqId ? quotes.filter((q) => String(q.rfqId?._id || q.rfqId) === String(compareRfqId)) : quotes;
    return [...list].sort((a, b) => (a.grandTotal || 0) - (b.grandTotal || 0));
  }, [quotes, compareRfqId]);

  const lowestTotal = filteredQuotes.length > 0 ? filteredQuotes[0].grandTotal : null;

  return (
    <>
      <PageHeader
        title="RFQs & Vendor Quotations"
        subtitle="Issue multi-item RFQs, record supplier quotes, compare prices side by side, and award directly to PO."
        actions={
          <>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setQOpen(true)}><Plus size={15} /> Record Quote</button>
            <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setRfqOpen(true)}><Plus size={15} /> New RFQ</button>
          </>
        }
      />

      <div className={styles.tabs}>
        <button className={`${styles.tabBtn} ${tab === 'rfqs' ? styles.tabBtnActive : ''}`} onClick={() => setTab('rfqs')}>RFQs ({rfqs.length})</button>
        <button className={`${styles.tabBtn} ${tab === 'quotes' ? styles.tabBtnActive : ''}`} onClick={() => setTab('quotes')}>Quotation Comparison ({quotes.length})</button>
      </div>

      {tab === 'rfqs' ? (
        <DataTable
          data={rfqs}
          loading={loading}
          columns={[
            { header: 'RFQ No', accessorKey: 'rfqNumber', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
            { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.name || '-' },
            { header: 'Vendors', id: 'vendors', accessorFn: (r) => (r.vendorIds || []).map((v) => v.name || v.code).join(', ') || '-' },
            { header: 'Items', id: 'items', accessorFn: (r) => (r.items || []).length },
            { header: 'Closing Date', accessorKey: 'closingDate', cell: ({ getValue }) => getValue() ? new Date(getValue()).toLocaleDateString('en-IN') : '-' },
            { header: 'Status', accessorKey: 'status', cell: ({ getValue }) => <StatusBadge status={getValue()} /> },
            {
              header: 'Compare',
              id: 'cmp',
              cell: ({ row }) => (
                <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => { setCompareRfqId(row.original._id); setTab('quotes'); }}>
                  Compare Quotes
                </button>
              ),
            },
          ]}
        />
      ) : (
        <div className={styles.tableCard}>
          <div className={styles.toolbar} style={{ padding: 14 }}>
            <select className={styles.selectInput} value={compareRfqId} onChange={(e) => setCompareRfqId(e.target.value)} style={{ minWidth: 240 }}>
              <option value="">All RFQs</option>
              {rfqs.map((r) => <option key={r._id} value={r._id}>{r.rfqNumber} — {r.status}</option>)}
            </select>
            <span className={styles.muted}>{filteredQuotes.length} quotes (sorted lowest total first)</span>
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Quote No</th>
                  <th>RFQ</th>
                  <th>Vendor</th>
                  <th>Lead Time</th>
                  <th>Subtotal</th>
                  <th>Tax</th>
                  <th>Extra Charges</th>
                  <th>Grand Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuotes.length === 0 ? (
                  <tr><td colSpan={10} style={{ textAlign: 'center', padding: 24 }} className={styles.muted}>No quotations recorded for this selection.</td></tr>
                ) : (
                  filteredQuotes.map((q) => {
                    const isBest = lowestTotal !== null && q.grandTotal === lowestTotal && filteredQuotes.length > 1;
                    return (
                      <tr key={q._id}>
                        <td className={styles.mono}>{q.quotationNumber}</td>
                        <td>{q.rfqId?.rfqNumber || '-'}</td>
                        <td><strong>{q.vendorId?.name || '-'}</strong></td>
                        <td>{q.deliveryLeadTimeDays} days</td>
                        <td>{formatCurrency(q.subtotal)}</td>
                        <td>{formatCurrency(q.taxAmount)}</td>
                        <td>{formatCurrency(q.additionalCharges || 0)}</td>
                        <td>
                          <strong>{formatCurrency(q.grandTotal)}</strong>
                          {isBest && <span style={{ marginLeft: 6 }}><StatusBadge status="L1 Best" tone="success" /></span>}
                        </td>
                        <td><StatusBadge status={q.status} /></td>
                        <td>
                          {q.status !== 'Awarded' && q.status !== 'Rejected' ? (
                            <button className={`${styles.btn} ${styles.btnSuccess} ${styles.btnSm}`} onClick={() => awardQuote(q._id)}>
                              <Award size={12} /> Award → PO
                            </button>
                          ) : (
                            <span className={styles.muted}>{q.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={rfqOpen} onClose={() => setRfqOpen(false)} title="Create RFQ" wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setRfqOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={createRfq}>Create RFQ</button></>}>
        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>Warehouse</label><select className={styles.select} value={rfqForm.warehouseId} onChange={(e) => setRfqForm((f) => ({ ...f, warehouseId: e.target.value }))}><option value="">Select</option>{warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Closing Date</label><input type="date" className={styles.input} value={rfqForm.closingDate} onChange={(e) => setRfqForm((f) => ({ ...f, closingDate: e.target.value }))} /></div>
          <div className={`${styles.field} ${styles.formFull}`}>
            <label className={styles.label}>Invite Vendors</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {vendors.map((v) => (
                <label key={v._id} className={styles.checkboxRow} style={{ padding: '4px 8px' }}>
                  <input type="checkbox" checked={rfqForm.vendorIds.includes(v._id)} onChange={() => toggleVendor(v._id)} />
                  <span>{v.name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className={styles.lineItemsBox}>
          <div className={styles.lineItemsHeader}>
            <span>RFQ Products</span>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setRfqForm((f) => ({ ...f, items: [...f.items, { productId: '', quantity: 50 }] }))}><Plus size={12} /> Add Line</button>
          </div>
          {rfqForm.items.map((item, idx) => (
            <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '2fr 1fr auto' }}>
              <select className={styles.select} value={item.productId} onChange={(e) => setRfqForm((f) => { const n = [...f.items]; n[idx].productId = e.target.value; return { ...f, items: n }; })}><option value="">Select Product</option>{products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}</select>
              <input type="number" className={styles.input} placeholder="Qty" value={item.quantity} onChange={(e) => setRfqForm((f) => { const n = [...f.items]; n[idx].quantity = e.target.value; return { ...f, items: n }; })} />
              <button type="button" className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => setRfqForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
        <div className={styles.field}><label className={styles.label}>Remarks</label><textarea className={styles.textarea} value={rfqForm.remarks} onChange={(e) => setRfqForm((f) => ({ ...f, remarks: e.target.value }))} /></div>
      </Modal>

      <Modal open={qOpen} onClose={() => setQOpen(false)} title="Record Vendor Quotation" wide footer={<><button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setQOpen(false)}>Cancel</button><button className={`${styles.btn} ${styles.btnPrimary}`} onClick={createQuote}>Save Quotation</button></>}>
        <div className={styles.formGrid}>
          <div className={styles.field}><label className={styles.label}>RFQ</label><select className={styles.select} value={qForm.rfqId} onChange={(e) => {
            const rfq = rfqs.find((r) => r._id === e.target.value);
            setQForm((f) => ({
              ...f,
              rfqId: e.target.value,
              items: (rfq?.items || []).length > 0
                ? rfq.items.map((i) => ({ productId: i.productId, quotedQty: i.quantity, unitPrice: 0, taxPercent: 18 }))
                : f.items,
            }));
          }}><option value="">Select</option>{rfqs.map((r) => <option key={r._id} value={r._id}>{r.rfqNumber}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Vendor</label><select className={styles.select} value={qForm.vendorId} onChange={(e) => setQForm((f) => ({ ...f, vendorId: e.target.value }))}><option value="">Select</option>{vendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}</select></div>
          <div className={styles.field}><label className={styles.label}>Lead Time (Days)</label><input type="number" className={styles.input} value={qForm.deliveryLeadTimeDays} onChange={(e) => setQForm((f) => ({ ...f, deliveryLeadTimeDays: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Freight / Extra Charges (₹)</label><input type="number" className={styles.input} value={qForm.additionalCharges} onChange={(e) => setQForm((f) => ({ ...f, additionalCharges: e.target.value }))} /></div>
        </div>
        <div className={styles.lineItemsBox}>
          <div className={styles.lineItemsHeader}>
            <span>Quoted Lines</span>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setQForm((f) => ({ ...f, items: [...f.items, { productId: '', quotedQty: 10, unitPrice: 0, taxPercent: 18 }] }))}><Plus size={12} /> Add Line</button>
          </div>
          {qForm.items.map((item, idx) => (
            <div key={idx} className={styles.lineItemRow} style={{ gridTemplateColumns: '2fr 0.8fr 1fr 0.7fr auto' }}>
              <select className={styles.select} value={item.productId} onChange={(e) => setQForm((f) => { const n = [...f.items]; n[idx].productId = e.target.value; return { ...f, items: n }; })}><option value="">Product</option>{products.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}</select>
              <input type="number" className={styles.input} placeholder="Qty" value={item.quotedQty} onChange={(e) => setQForm((f) => { const n = [...f.items]; n[idx].quotedQty = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Unit ₹" value={item.unitPrice} onChange={(e) => setQForm((f) => { const n = [...f.items]; n[idx].unitPrice = e.target.value; return { ...f, items: n }; })} />
              <input type="number" className={styles.input} placeholder="Tax%" value={item.taxPercent} onChange={(e) => setQForm((f) => { const n = [...f.items]; n[idx].taxPercent = e.target.value; return { ...f, items: n }; })} />
              <button type="button" className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => setQForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}
