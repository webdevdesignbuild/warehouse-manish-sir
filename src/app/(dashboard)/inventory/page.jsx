'use client';

import { useState, useEffect, useCallback } from 'react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import { formatCurrency } from '@/lib/utilities/api';
import styles from '@/components/layout/wms.module.css';

export default function InventoryPage() {
  const [rows, setRows] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [filterMode, setFilterMode] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: '200' });
    if (warehouseId) params.set('warehouseId', warehouseId);
    if (filterMode === 'expiring') params.set('expiringSoon', 'true');
    if (filterMode === 'damaged') params.set('damagedOnly', 'true');

    const [iR, wR] = await Promise.all([
      fetch(`/api/inventory?${params}`),
      fetch('/api/masters/warehouses?limit=100'),
    ]);
    if (iR.ok) {
      let items = (await iR.json()).data?.items || [];
      if (filterMode === 'low') {
        items = items.filter((d) => (d.productId?.reorderLevel || 0) > 0 && d.availableQty <= d.productId.reorderLevel);
      }
      setRows(items);
    }
    if (wR.ok) setWarehouses((await wR.json()).data?.items || []);
    setLoading(false);
  }, [warehouseId, filterMode]);

  useEffect(() => { load(); }, [load]);

  const columns = [
    { header: 'SKU', id: 'sku', accessorFn: (r) => r.productId?.sku || '-', cell: ({ getValue }) => <span className={styles.mono}>{getValue()}</span> },
    { header: 'Product', id: 'name', accessorFn: (r) => r.productId?.name || '-' },
    { header: 'Warehouse', id: 'wh', accessorFn: (r) => r.warehouseId?.code || '-' },
    { header: 'Location', id: 'loc', accessorFn: (r) => r.locationId?.code || 'General' },
    { header: 'Batch', accessorKey: 'batchNumber', cell: ({ getValue }) => getValue() || '-' },
    { header: 'Serial', accessorKey: 'serialNumber', cell: ({ getValue }) => getValue() || '-' },
    { header: 'On Hand', accessorKey: 'onHandQty' },
    { header: 'Reserved', accessorKey: 'reservedQty' },
    { header: 'Allocated', accessorKey: 'allocatedQty' },
    {
      header: 'Available',
      accessorKey: 'availableQty',
      cell: ({ row }) => {
        const avail = row.original.availableQty || 0;
        const reorder = row.original.productId?.reorderLevel || 0;
        const low = reorder > 0 && avail <= reorder;
        return <strong style={{ color: low ? 'var(--system-red)' : 'inherit' }}>{avail}</strong>;
      },
    },
    { header: 'In Transit', accessorKey: 'inTransitQty' },
    { header: 'Damaged', accessorKey: 'damagedQty' },
    { header: 'Avg Cost', accessorKey: 'weightedAvgCost', cell: ({ getValue }) => formatCurrency(getValue()) },
    { header: 'Total Value', accessorKey: 'totalValue', cell: ({ getValue }) => <strong>{formatCurrency(getValue())}</strong> },
    {
      header: 'Health',
      id: 'health',
      accessorFn: (r) => {
        if ((r.damagedQty || 0) > 0) return 'Damaged';
        if ((r.productId?.reorderLevel || 0) > 0 && r.availableQty <= r.productId.reorderLevel) return 'Low Stock';
        return 'Healthy';
      },
      cell: ({ getValue }) => {
        const v = getValue();
        return <StatusBadge status={v} tone={v === 'Healthy' ? 'success' : v === 'Low Stock' ? 'warning' : 'danger'} />;
      },
    },
  ];

  return (
    <>
      <PageHeader title="Stock Balance" subtitle="Warehouse, location, and batch-level real-time inventory balances and valuation." />
      <DataTable
        data={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search SKU, product, or batch..."
        toolbarExtra={
          <>
            <select className={styles.selectInput} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">All Warehouses</option>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.code} — {w.name}</option>)}
            </select>
            <select className={styles.selectInput} value={filterMode} onChange={(e) => setFilterMode(e.target.value)}>
              <option value="all">All Stock</option>
              <option value="low">Low Stock</option>
              <option value="expiring">Expiring (30 days)</option>
              <option value="damaged">Damaged Stock</option>
            </select>
          </>
        }
      />
    </>
  );
}
