import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutGrid,
  MapPin,
  Package,
  PackageCheck,
  Receipt,
  RotateCcw,
  Scale,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Tags,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';

export const WMS_NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutGrid,
    defaultHref: '/dashboard',
    permission: 'dashboard:read',
    items: [
      { id: 'dashboard', label: 'Dashboard', href: '/dashboard', icon: LayoutGrid },
      { id: 'notifications', label: 'Notifications', href: '/notifications', icon: Bell },
    ],
  },
  {
    id: 'masters',
    label: 'Master Data',
    icon: Database,
    defaultHref: '/masters/products',
    permission: 'masters:read',
    items: [
      { id: 'products', label: 'Products', href: '/masters/products', icon: Package },
      { id: 'categories', label: 'Categories', href: '/masters/categories', icon: Layers },
      { id: 'brands', label: 'Brands', href: '/masters/brands', icon: Tag },
      { id: 'units', label: 'UOM & Units', href: '/masters/units', icon: Scale },
      { id: 'unit-conversions', label: 'Unit Conversions', href: '/masters/unit-conversions', icon: ArrowLeftRight },
      { id: 'customers', label: 'Customers', href: '/masters/customers', icon: Users },
      { id: 'taxes', label: 'Taxes', href: '/masters/taxes', icon: Tags },
      { id: 'payment-terms', label: 'Payment Terms', href: '/masters/payment-terms', icon: FileText },
      { id: 'transporters', label: 'Transporters', href: '/masters/transporters', icon: Truck },
      { id: 'sequences', label: 'Doc Numbering', href: '/masters/sequences', icon: ClipboardList },
    ],
  },
  {
    id: 'vendors',
    label: 'Vendors',
    icon: Building2,
    defaultHref: '/vendors',
    permission: 'vendors:read',
    items: [
      { id: 'vendor-list', label: 'Vendor Directory', href: '/vendors', icon: Building2 },
    ],
  },
  {
    id: 'purchases',
    label: 'Purchasing',
    icon: ShoppingCart,
    defaultHref: '/purchases/orders',
    permission: 'purchases:read',
    items: [
      { id: 'requisitions', label: 'Requisitions (PR)', href: '/purchases/requisitions', icon: ClipboardList },
      { id: 'rfqs', label: 'RFQs & Quotes', href: '/purchases/rfqs', icon: FileSpreadsheet },
      { id: 'orders', label: 'Purchase Orders', href: '/purchases/orders', icon: ShoppingCart },
      { id: 'grn', label: 'Goods Receipt (GRN)', href: '/purchases/grn', icon: PackageCheck },
      { id: 'invoices', label: 'Purchase Invoices', href: '/purchases/invoices', icon: Receipt },
      { id: 'returns', label: 'Purchase Returns', href: '/purchases/returns', icon: RotateCcw },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Boxes,
    defaultHref: '/inventory',
    permission: 'inventory:read',
    items: [
      { id: 'stock', label: 'Stock Balance', href: '/inventory', icon: Boxes },
      { id: 'ledger', label: 'Stock Ledger', href: '/inventory/ledger', icon: Activity },
      { id: 'adjustments', label: 'Adjustments', href: '/inventory/adjustments', icon: Scale },
      { id: 'counts', label: 'Physical Counts', href: '/inventory/counts', icon: ClipboardCheck },
    ],
  },
  {
    id: 'warehouses',
    label: 'Warehouses',
    icon: Warehouse,
    defaultHref: '/warehouses',
    permission: 'warehouses:read',
    items: [
      { id: 'warehouse-list', label: 'Warehouses', href: '/warehouses', icon: Warehouse },
      { id: 'locations', label: 'Zones, Racks & Bins', href: '/warehouses/locations', icon: MapPin },
      { id: 'transfers', label: 'Stock Transfers', href: '/warehouses/transfers', icon: ArrowLeftRight },
      { id: 'putaway', label: 'Putaway Tasks', href: '/warehouses/putaway', icon: PackageCheck },
      { id: 'picking', label: 'Picking Lists', href: '/warehouses/picking', icon: ClipboardList },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: ShoppingBag,
    defaultHref: '/sales/orders',
    permission: 'sales:read',
    items: [
      { id: 'enquiries', label: 'Enquiries & Quotes', href: '/sales/enquiries', icon: FileText },
      { id: 'orders', label: 'Sales Orders', href: '/sales/orders', icon: ShoppingBag },
      { id: 'returns', label: 'Sales Returns', href: '/sales/returns', icon: RotateCcw },
    ],
  },
  {
    id: 'dispatch',
    label: 'Dispatch',
    icon: Truck,
    defaultHref: '/dispatch',
    permission: 'dispatch:read',
    items: [
      { id: 'dispatch-list', label: 'Dispatch Orders', href: '/dispatch', icon: Truck },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    defaultHref: '/reports',
    permission: 'reports:read',
    items: [
      { id: 'reports-hub', label: 'Reports & Exports', href: '/reports', icon: BarChart3 },
      { id: 'audit-logs', label: 'Audit Logs', href: '/audit-logs', icon: Shield },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    defaultHref: '/settings/users',
    permission: 'users:read',
    items: [
      { id: 'users', label: 'Users & Access', href: '/settings/users', icon: Users },
      { id: 'roles', label: 'Roles & Permissions', href: '/settings/roles', icon: Shield },
      { id: 'profile', label: 'Account & Security', href: '/settings/profile', icon: Settings },
    ],
  },
];

export function findBreadcrumb(pathname = '/dashboard') {
  for (const group of WMS_NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`))) {
        return { group: group.label, page: item.label };
      }
    }
  }
  return { group: 'Workspace', page: 'Overview' };
}
