'use client';

import { useState } from 'react';
import { History } from 'lucide-react';
import MasterCrudView from '@/components/forms/MasterCrudView';
import Modal from '@/components/modals/Modal';
import StatusBadge from '@/components/common/StatusBadge';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function CustomersPage() {
  const [hist, setHist] = useState(null);

  const openHistory = async (row) => {
    const res = await fetch(`/api/customers/${row._id}/history`);
    if (res.ok) setHist((await res.json()).data);
  };

  return (
    <>
      <MasterCrudView
        title="Customers"
        subtitle="Manage B2B buyers, delivery addresses, GSTIN, credit limits, and order history."
        endpoint="/api/masters/customers"
        wideModal
        lookups={{ paymentTerms: '/api/masters/payment-terms' }}
        defaultValues={{ creditLimit: 500000, openingBalance: 0, status: 'Active' }}
        extraRowActions={(row) => (
          <button type="button" className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`} onClick={() => openHistory(row)}>
            <History size={13} /> History
          </button>
        )}
        columns={[
          { header: 'Code', accessorKey: 'code' },
          { header: 'Customer Name', accessorKey: 'name' },
          { header: 'Contact Person', accessorKey: 'contactPerson' },
          { header: 'Phone', accessorKey: 'phone' },
          { header: 'GSTIN', accessorKey: 'gstin' },
          { header: 'Credit Limit', accessorKey: 'creditLimit', cell: ({ getValue }) => formatCurrency(getValue()) },
        ]}
        fields={[
          { name: 'code', label: 'Customer Code', required: true, placeholder: 'CUST-001' },
          { name: 'name', label: 'Customer Name', required: true },
          { name: 'contactPerson', label: 'Contact Person' },
          { name: 'email', label: 'Email', type: 'email' },
          { name: 'phone', label: 'Phone' },
          { name: 'gstin', label: 'GSTIN / Tax ID' },
          { name: 'paymentTermId', label: 'Payment Terms', type: 'select', lookup: 'paymentTerms' },
          { name: 'creditLimit', label: 'Credit Limit (₹)', type: 'number' },
          { name: 'openingBalance', label: 'Opening Balance (₹)', type: 'number' },
          { name: 'billingAddress.line1', label: 'Billing Address', full: true },
          { name: 'billingAddress.city', label: 'City' },
          { name: 'billingAddress.state', label: 'State' },
          { name: 'deliveryAddress.line1', label: 'Delivery Address', full: true },
          { name: 'deliveryAddress.city', label: 'Delivery City' },
          { name: 'deliveryAddress.state', label: 'Delivery State' },
          { name: 'notes', label: 'Notes', type: 'textarea', full: true },
        ]}
      />

      <Modal open={Boolean(hist)} onClose={() => setHist(null)} title={hist ? `Order History — ${hist.customer?.name}` : ''} wide footer={<button className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setHist(null)}>Close</button>}>
        {hist && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={styles.formGrid3}>
              <div className={styles.card}><div className={styles.muted}>Total Orders</div><strong>{hist.summary?.totalOrders || 0}</strong></div>
              <div className={styles.card}><div className={styles.muted}>Total Order Value</div><strong>{formatCurrency(hist.summary?.totalValue || 0)}</strong></div>
              <div className={styles.card}><div className={styles.muted}>Returns</div><strong>{hist.summary?.totalReturns || 0}</strong></div>
            </div>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead><tr><th>SO Number</th><th>Date</th><th>Warehouse</th><th>Invoice Ref</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  {(hist.orders || []).length === 0 ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 16 }} className={styles.muted}>No sales orders yet.</td></tr>
                  ) : (
                    hist.orders.map((o) => (
                      <tr key={o._id}>
                        <td className={styles.mono}>{o.soNumber}</td>
                        <td>{o.orderDate ? new Date(o.orderDate).toLocaleDateString('en-IN') : '-'}</td>
                        <td>{o.warehouseId?.name || '-'}</td>
                        <td>{o.salesInvoiceRef || '-'}</td>
                        <td>{formatCurrency(o.grandTotal)}</td>
                        <td><StatusBadge status={o.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
