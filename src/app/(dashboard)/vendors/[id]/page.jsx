'use client';

import { useState, useEffect, useCallback, use } from 'react';
import Link from 'next/link';
import { ArrowLeft, Plus, Trash2, Upload } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import AttachmentsPanel from '@/components/common/AttachmentsPanel';
import Modal from '@/components/modals/Modal';
import ImportModal from '@/components/modals/ImportModal';
import { useToast } from '@/components/common/WmsToastContext';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function VendorDetailPage({ params }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [mapForm, setMapForm] = useState({
    productId: '',
    vendorSku: '',
    purchasePrice: 0,
    moq: 1,
    leadTimeDays: 7,
    priceValidFrom: '',
    priceValidTo: '',
    isPreferred: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [vRes, pRes] = await Promise.all([
      fetch(`/api/vendors/${id}`),
      fetch('/api/masters/products?limit=200'),
    ]);
    if (vRes.ok) setData((await vRes.json()).data);
    if (pRes.ok) setCatalog((await pRes.json()).data?.items || []);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const saveMapping = async () => {
    const res = await fetch('/api/vendors/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorId: id,
        ...mapForm,
        purchasePrice: Number(mapForm.purchasePrice),
        moq: Number(mapForm.moq),
        leadTimeDays: Number(mapForm.leadTimeDays),
      }),
    });
    const j = await res.json();
    if (res.ok) {
      showToast('success', 'Mapping Saved', 'Vendor product & price list updated.');
      setMapOpen(false);
      load();
    } else showToast('error', 'Failed', j.error);
  };

  const removeMapping = async (mapId) => {
    const res = await fetch(`/api/vendors/products?id=${encodeURIComponent(mapId)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('success', 'Removed', 'Product mapping deleted.');
      load();
    }
  };

  if (loading) {
    return <div className={styles.card}>Loading vendor details...</div>;
  }
  if (!data?.vendor) {
    return (
      <div className={styles.card}>
        <p>Vendor not found.</p>
        <Link href="/vendors" className={`${styles.btn} ${styles.btnSecondary}`}>Back to Vendors</Link>
      </div>
    );
  }

  const { vendor, products = [], orders = [], invoices = [], grns = [], returns = [], ledger, performance } = data;
  const fmtAddr = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.postalCode].filter(Boolean).join(', ') || '-';

  return (
    <>
      <PageHeader
        title={`${vendor.name} (${vendor.code})`}
        subtitle={`${vendor.contactPerson || 'No contact'} · GSTIN: ${vendor.gstin || '-'} · Rating: ${vendor.rating || 4}/5`}
        actions={
          <>
            <StatusBadge status={vendor.status} />
            <Link href="/vendors" className={`${styles.btn} ${styles.btnSecondary}`}>
              <ArrowLeft size={15} /> Back
            </Link>
          </>
        }
      />

      <div className={styles.kpiGrid} style={{ marginBottom: 16 }}>
        <div className={styles.card}>
          <div className={styles.muted}>Total Spend</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{formatCurrency(performance.totalSpend)}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.muted}>Outstanding Balance</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{formatCurrency(ledger.outstandingBalance)}</div>
        </div>
        <div className={styles.card}>
          <div className={styles.muted}>PO Fulfillment Rate</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{performance.fulfillmentRatePct}%</div>
        </div>
        <div className={styles.card}>
          <div className={styles.muted}>Rejection Rate</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{performance.rejectionRatePct}%</div>
        </div>
      </div>

      <div className={styles.tabs}>
        <button className={`${styles.tabBtn} ${tab === 'overview' ? styles.tabBtnActive : ''}`} onClick={() => setTab('overview')}>Overview & Addresses</button>
        <button className={`${styles.tabBtn} ${tab === 'products' ? styles.tabBtnActive : ''}`} onClick={() => setTab('products')}>Products & Price Lists ({products.length})</button>
        <button className={`${styles.tabBtn} ${tab === 'history' ? styles.tabBtnActive : ''}`} onClick={() => setTab('history')}>Purchase History ({orders.length})</button>
        <button className={`${styles.tabBtn} ${tab === 'ledger' ? styles.tabBtnActive : ''}`} onClick={() => setTab('ledger')}>Ledger & Outstanding</button>
        <button className={`${styles.tabBtn} ${tab === 'performance' ? styles.tabBtnActive : ''}`} onClick={() => setTab('performance')}>Performance</button>
        <button className={`${styles.tabBtn} ${tab === 'attachments' ? styles.tabBtnActive : ''}`} onClick={() => setTab('attachments')}>Attachments</button>
      </div>

      {tab === 'overview' && (
        <div className={styles.formGrid}>
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Contact & Tax Profile</h3>
            <p><strong>Contact Person:</strong> {vendor.contactPerson || '-'}</p>
            <p><strong>Email:</strong> {vendor.email || '-'}</p>
            <p><strong>Phone:</strong> {vendor.phone || '-'}{vendor.altPhone ? ` / ${vendor.altPhone}` : ''}</p>
            <p><strong>GSTIN:</strong> {vendor.gstin || '-'}</p>
            <p><strong>PAN:</strong> {vendor.pan || '-'}</p>
            <p><strong>Payment Terms:</strong> {vendor.paymentTermId?.name || '-'}</p>
            <p><strong>Credit Limit:</strong> {formatCurrency(vendor.creditLimit)}</p>
          </div>
          <div className={styles.card}>
            <h3 style={{ marginTop: 0 }}>Addresses & Bank Details</h3>
            <p><strong>Billing Address:</strong> {fmtAddr(vendor.billingAddress)}</p>
            <p><strong>Shipping Address:</strong> {fmtAddr(vendor.shippingAddress)}</p>
            <p><strong>Bank:</strong> {vendor.bankDetails?.bankName || '-'}</p>
            <p><strong>Account No:</strong> {vendor.bankDetails?.accountNumber || '-'}</p>
            <p><strong>IFSC:</strong> {vendor.bankDetails?.ifscCode || '-'}</p>
            <p><strong>Notes:</strong> {vendor.notes || '-'}</p>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className={styles.tableCard}>
          <div className={styles.toolbar} style={{ padding: 14 }}>
            <span className={styles.muted}>Mapped supplier SKUs, MOQ, lead times, and price validity.</span>
            <div className={styles.actionRow}>
              <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => setImportOpen(true)}>
                <Upload size={14} /> Import Price List
              </button>
              <button className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} onClick={() => setMapOpen(true)}>
                <Plus size={14} /> Add Product Price
              </button>
            </div>
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Vendor SKU</th>
                  <th>Unit Price</th>
                  <th>MOQ</th>
                  <th>Lead Time</th>
                  <th>Validity</th>
                  <th>Preferred</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {products.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: 20 }} className={styles.muted}>No products mapped yet.</td></tr>
                ) : (
                  products.map((vp) => (
                    <tr key={vp._id}>
                      <td className={styles.mono}>{vp.productId?.sku || '-'}</td>
                      <td>{vp.productId?.name || '-'}</td>
                      <td>{vp.vendorSku || '-'}</td>
                      <td><strong>{formatCurrency(vp.purchasePrice)}</strong></td>
                      <td>{vp.moq}</td>
                      <td>{vp.leadTimeDays} days</td>
                      <td>
                        {vp.priceValidFrom ? new Date(vp.priceValidFrom).toLocaleDateString('en-IN') : 'Open'}
                        {' → '}
                        {vp.priceValidTo ? new Date(vp.priceValidTo).toLocaleDateString('en-IN') : 'Open'}
                      </td>
                      <td>{vp.isPreferred ? <StatusBadge status="Preferred" tone="success" /> : '-'}</td>
                      <td>
                        <button className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`} onClick={() => removeMapping(vp._id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className={styles.tableCard}>
            <div style={{ padding: '12px 16px', fontWeight: 600 }}>Purchase Orders ({orders.length})</div>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead><tr><th>PO Number</th><th>Date</th><th>Warehouse</th><th>Grand Total</th><th>Status</th></tr></thead>
                <tbody>
                  {orders.length === 0 ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: 16 }} className={styles.muted}>No purchase orders.</td></tr> : orders.map((o) => (
                    <tr key={o._id}>
                      <td className={styles.mono}>{o.poNumber}</td>
                      <td>{o.poDate ? new Date(o.poDate).toLocaleDateString('en-IN') : '-'}</td>
                      <td>{o.warehouseId?.name || '-'}</td>
                      <td>{formatCurrency(o.grandTotal)}</td>
                      <td><StatusBadge status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className={styles.tableCard}>
            <div style={{ padding: '12px 16px', fontWeight: 600 }}>GRNs ({grns.length}) & Purchase Returns ({returns.length})</div>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead><tr><th>GRN No</th><th>PO Ref</th><th>Accepted</th><th>Damaged</th><th>Rejected</th><th>Value</th><th>Status</th></tr></thead>
                <tbody>
                  {grns.length === 0 ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: 16 }} className={styles.muted}>No GRNs recorded.</td></tr> : grns.map((g) => (
                    <tr key={g._id}>
                      <td className={styles.mono}>{g.grnNumber}</td>
                      <td>{g.poNumber}</td>
                      <td>{g.totalAcceptedQty}</td>
                      <td>{g.totalDamagedQty}</td>
                      <td>{g.totalRejectedQty}</td>
                      <td>{formatCurrency(g.totalValue)}</td>
                      <td><StatusBadge status={g.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className={styles.tableCard}>
          <div className={styles.toolbar} style={{ padding: 14, flexWrap: 'wrap', gap: 16 }}>
            <span><strong>Opening:</strong> {formatCurrency(ledger.openingBalance)}</span>
            <span><strong>Total Invoiced:</strong> {formatCurrency(ledger.totalInvoiced)}</span>
            <span><strong>Total Paid:</strong> {formatCurrency(ledger.totalPaid)}</span>
            <span><strong>Returns Credit:</strong> {formatCurrency(ledger.totalReturns)}</span>
            <span><strong>Outstanding:</strong> {formatCurrency(ledger.outstandingBalance)}</span>
            <span><strong>Credit Used:</strong> {ledger.creditUtilizationPct}%</span>
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead><tr><th>Invoice No</th><th>Vendor Ref</th><th>PO Ref</th><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
              <tbody>
                {invoices.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: 16 }} className={styles.muted}>No invoices recorded.</td></tr>
                ) : invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td className={styles.mono}>{inv.invoiceNumber}</td>
                    <td>{inv.vendorInvoiceRef || '-'}</td>
                    <td>{inv.poId?.poNumber || '-'}</td>
                    <td>{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString('en-IN') : '-'}</td>
                    <td>{formatCurrency(inv.totalAmount)}</td>
                    <td>{formatCurrency(inv.paidAmount)}</td>
                    <td><strong>{formatCurrency((inv.totalAmount || 0) - (inv.paidAmount || 0))}</strong></td>
                    <td><StatusBadge status={inv.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'performance' && (
        <div className={styles.card}>
          <h3 style={{ marginTop: 0 }}>Vendor Performance Scorecard</h3>
          <div className={styles.formGrid3}>
            <div><div className={styles.muted}>Manual Rating</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.rating} / 5</div></div>
            <div><div className={styles.muted}>Total POs</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.poCount}</div></div>
            <div><div className={styles.muted}>Completed POs</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.completedCount} ({performance.fulfillmentRatePct}%)</div></div>
            <div><div className={styles.muted}>Posted GRNs</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.grnCount}</div></div>
            <div><div className={styles.muted}>Accepted Qty</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.acceptedQty}</div></div>
            <div><div className={styles.muted}>Damaged + Rejected Qty</div><div style={{ fontSize: 18, fontWeight: 700 }}>{performance.damagedQty + performance.rejectedQty} ({performance.rejectionRatePct}%)</div></div>
          </div>
        </div>
      )}

      {tab === 'attachments' && <AttachmentsPanel moduleName="vendor" recordId={id} title="Vendor Documents & Certificates" />}

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} entity="vendor-products" extraParams={{ vendorId: id }} onImported={load} />

      <Modal
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        title="Add / Update Vendor Product Price"
        footer={
          <>
            <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setMapOpen(false)}>Cancel</button>
            <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={saveMapping}>Save Price</button>
          </>
        }
      >
        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label className={styles.label}>Product</label>
            <select className={styles.select} value={mapForm.productId} onChange={(e) => {
              const p = catalog.find((x) => x._id === e.target.value);
              setMapForm((f) => ({ ...f, productId: e.target.value, purchasePrice: p?.purchasePrice || 0 }));
            }}>
              <option value="">Select Product</option>
              {catalog.map((p) => <option key={p._id} value={p._id}>{p.sku} — {p.name}</option>)}
            </select>
          </div>
          <div className={styles.field}><label className={styles.label}>Vendor SKU</label><input className={styles.input} value={mapForm.vendorSku} onChange={(e) => setMapForm((f) => ({ ...f, vendorSku: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Purchase Price (₹)</label><input type="number" className={styles.input} value={mapForm.purchasePrice} onChange={(e) => setMapForm((f) => ({ ...f, purchasePrice: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>MOQ</label><input type="number" className={styles.input} value={mapForm.moq} onChange={(e) => setMapForm((f) => ({ ...f, moq: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Lead Time (Days)</label><input type="number" className={styles.input} value={mapForm.leadTimeDays} onChange={(e) => setMapForm((f) => ({ ...f, leadTimeDays: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Valid From</label><input type="date" className={styles.input} value={mapForm.priceValidFrom} onChange={(e) => setMapForm((f) => ({ ...f, priceValidFrom: e.target.value }))} /></div>
          <div className={styles.field}><label className={styles.label}>Valid To</label><input type="date" className={styles.input} value={mapForm.priceValidTo} onChange={(e) => setMapForm((f) => ({ ...f, priceValidTo: e.target.value }))} /></div>
          <label className={styles.checkboxRow}>
            <input type="checkbox" checked={mapForm.isPreferred} onChange={(e) => setMapForm((f) => ({ ...f, isPreferred: e.target.checked }))} />
            <span>Preferred Vendor for this Product</span>
          </label>
        </div>
      </Modal>
    </>
  );
}
