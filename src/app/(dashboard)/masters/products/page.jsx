'use client';

import MasterCrudView from '@/components/forms/MasterCrudView';
import { formatCurrency } from '@/lib/utilities/api';

export default function ProductsPage() {
  return (
    <MasterCrudView
      title="Products"
      subtitle="Manage SKUs, categories, brands, UOMs, pricing, reorder thresholds, and tracking flags."
      endpoint="/api/masters/products"
      wideModal
      lookups={{
        categories: '/api/masters/categories',
        subcategories: '/api/masters/categories',
        brands: '/api/masters/brands',
        units: '/api/masters/units',
        taxes: '/api/masters/taxes',
      }}
      defaultValues={{
        valuationMethod: 'WEIGHTED_AVG',
        storageCondition: 'Ambient',
        minStock: 10,
        reorderLevel: 25,
        maxStock: 500,
        purchasePrice: 0,
        sellingPrice: 0,
        batchTracking: false,
        serialTracking: false,
        expiryTracking: false,
        status: 'Active',
      }}
      columns={[
        { header: 'SKU', accessorKey: 'sku', cell: ({ getValue }) => <span style={{ fontWeight: 700, fontFamily: 'var(--font-primary)' }}>{getValue()}</span> },
        { header: 'Product Name', accessorKey: 'name' },
        { header: 'Category', id: 'category', accessorFn: (r) => r.categoryId?.name || '-' },
        { header: 'Brand', id: 'brand', accessorFn: (r) => r.brandId?.name || '-' },
        { header: 'UOM', id: 'uom', accessorFn: (r) => r.uomId?.symbol || r.uomId?.name || '-' },
        { header: 'Reorder', accessorKey: 'reorderLevel' },
        { header: 'Purchase Price', accessorKey: 'purchasePrice', cell: ({ getValue }) => formatCurrency(getValue()) },
        { header: 'Selling Price', accessorKey: 'sellingPrice', cell: ({ getValue }) => formatCurrency(getValue()) },
      ]}
      fields={[
        { name: 'sku', label: 'SKU / Code', required: true, placeholder: 'SKU-1001' },
        { name: 'name', label: 'Product Name', required: true, placeholder: 'Industrial Pallet Wrap' },
        { name: 'categoryId', label: 'Category', type: 'select', lookup: 'categories', required: true },
        { name: 'subcategoryId', label: 'Subcategory', type: 'select', lookup: 'subcategories' },
        { name: 'brandId', label: 'Brand', type: 'select', lookup: 'brands' },
        { name: 'uomId', label: 'Unit of Measure', type: 'select', lookup: 'units', required: true },
        { name: 'secondaryUomId', label: 'Secondary UOM', type: 'select', lookup: 'units' },
        { name: 'taxId', label: 'Tax Category', type: 'select', lookup: 'taxes', optionLabel: (t) => `${t.name} (${t.rate}%)` },
        { name: 'hsnSacCode', label: 'HSN / SAC Code', placeholder: '3920' },
        { name: 'barcode', label: 'Barcode / EAN', placeholder: '8901234567890' },
        { name: 'storageCondition', label: 'Storage Condition', type: 'select', options: ['Ambient', 'Cool', 'Cold', 'Hazardous', 'Fragile'] },
        { name: 'minStock', label: 'Min Stock', type: 'number' },
        { name: 'reorderLevel', label: 'Reorder Level', type: 'number' },
        { name: 'maxStock', label: 'Max Stock', type: 'number' },
        { name: 'purchasePrice', label: 'Standard Purchase Price (₹)', type: 'number' },
        { name: 'sellingPrice', label: 'Standard Selling Price (₹)', type: 'number' },
        { name: 'valuationMethod', label: 'Valuation Method', type: 'select', options: ['WEIGHTED_AVG', 'FIFO'] },
        { name: 'description', label: 'Description', type: 'textarea', full: true },
        { name: 'batchTracking', label: 'Batch / Lot Tracking', type: 'checkbox' },
        { name: 'serialTracking', label: 'Serial Number Tracking', type: 'checkbox' },
        { name: 'expiryTracking', label: 'Expiry Tracking', type: 'checkbox' },
      ]}
    />
  );
}
