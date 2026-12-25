export const DEFAULT_WMS_WIDGETS = [
  {
    id: 'kpis',
    title: 'KPI Overview',
    description: 'Live metric cards across stock, orders & warehouses',
    span: 'full',
    enabled: true,
    category: 'analytics',
  },
  {
    id: 'quick-links',
    title: 'Quick Links',
    description: 'Shortcuts with live pending approvals badge',
    span: 'compact',
    enabled: true,
    category: 'analytics',
  },
  {
    id: 'movement-chart',
    title: 'Stock Inward vs Outward',
    description: 'Daily movement trend from immutable stock ledger',
    span: 'wide',
    enabled: true,
    category: 'analytics',
  },
  {
    id: 'dispatch-donut',
    title: 'Dispatch Status Distribution',
    description: 'Live breakdown of shipment pipeline',
    span: 'compact',
    enabled: true,
    category: 'dispatch',
  },
  {
    id: 'warehouse-value',
    title: 'Inventory Value by Warehouse',
    description: 'Weighted average valuation in INR',
    span: 'half',
    enabled: true,
    category: 'inventory',
  },
  {
    id: 'top-products',
    title: 'Top 10 Products by Stock Qty',
    description: 'Highest volume SKUs currently on hand',
    span: 'half',
    enabled: true,
    category: 'inventory',
  },
  {
    id: 'purchase-trend',
    title: 'Purchase Trends by Month',
    description: 'Total approved & open PO value',
    span: 'half',
    enabled: true,
    category: 'purchases',
  },
  {
    id: 'vendor-spend',
    title: 'Vendor Spend Analysis',
    description: 'Top suppliers by purchase order total',
    span: 'half',
    enabled: true,
    category: 'purchases',
  },
  {
    id: 'low-stock',
    title: 'Low Stock Alerts',
    description: 'Products at or below reorder threshold',
    span: 'half',
    enabled: true,
    category: 'alerts',
  },
  {
    id: 'recent-pos',
    title: 'Recent Purchase Orders',
    description: 'Latest vendor purchase orders and status',
    span: 'half',
    enabled: true,
    category: 'purchases',
  },
  {
    id: 'recent-movements',
    title: 'Recent Stock Movements',
    description: 'Latest inward and outward ledger postings',
    span: 'half',
    enabled: true,
    category: 'inventory',
  },
  {
    id: 'recent-dispatches',
    title: 'Recent Dispatches',
    description: 'Latest shipments and delivery status',
    span: 'half',
    enabled: true,
    category: 'dispatch',
  },
  {
    id: 'sales-trend',
    title: 'Sales Trends by Month',
    description: 'Monthly sales order value progression',
    span: 'half',
    enabled: false,
    category: 'sales',
  },
  {
    id: 'expiring-stock',
    title: 'Expiring Stock Alerts',
    description: 'Batches expiring within the next 30 days',
    span: 'half',
    enabled: false,
    category: 'alerts',
  },
  {
    id: 'recent-activity',
    title: 'Recent Audit Activity',
    description: 'Latest operational & security audit trail events',
    span: 'full',
    enabled: false,
    category: 'audit',
  },
];

export const SPAN_ORDER = ['compact', 'medium', 'half', 'wide7', 'wide', 'full'];

export const SPAN_LABELS = {
  compact: '1/3 Width (4 cols)',
  medium: '5 cols',
  half: '1/2 Width (6 cols)',
  wide7: '7 cols',
  wide: '2/3 Width (8 cols)',
  full: 'Full Width (12 cols)',
};

const VALID_SPANS = new Set(SPAN_ORDER);
const SPAN_COLS = {
  compact: 4,
  medium: 5,
  half: 6,
  wide7: 7,
  wide: 8,
  full: 12,
};

export function mergeSavedLayout(saved) {
  if (!Array.isArray(saved) || saved.length === 0) {
    return DEFAULT_WMS_WIDGETS.map((w) => ({ ...w }));
  }

  const defaultsById = new Map(DEFAULT_WMS_WIDGETS.map((w) => [w.id, w]));
  const result = [];
  const seen = new Set();

  for (const item of saved) {
    const def = defaultsById.get(item?.id);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    result.push({
      ...def,
      span: VALID_SPANS.has(item.span) ? item.span : def.span,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : def.enabled,
    });
  }

  for (const def of DEFAULT_WMS_WIDGETS) {
    if (!seen.has(def.id)) {
      result.push({ ...def });
    }
  }

  return result;
}

/**
 * 12-column Bento row packing algorithm matching ios-dashboard-UI-kit:
 * Ensures every row cleanly fills 12 columns without awkward empty vertical gaps.
 */
export function alignBentoWidgets(widgets, forceFull = false) {
  if (forceFull) {
    return widgets.map((w) => ({ ...w, effectiveCols: 12, effectiveRows: 1 }));
  }

  const output = [];
  const remaining = widgets.map((w) => ({
    ...w,
    baseCols: SPAN_COLS[w.span] || 6,
    baseRows: 1,
  }));

  let i = 0;
  while (i < remaining.length) {
    const cur = remaining[i];
    const row = [cur];
    let rowSum = cur.baseCols;
    i += 1;

    while (i < remaining.length && rowSum < 12) {
      if (rowSum + remaining[i].baseCols <= 12) {
        row.push(remaining[i]);
        rowSum += remaining[i].baseCols;
        i += 1;
      } else {
        break;
      }
    }

    if (rowSum === 12) {
      for (const item of row) {
        output.push({ ...item, effectiveCols: item.baseCols, effectiveRows: 1 });
      }
      continue;
    }

    let deficit = 12 - rowSum;
    const cols = row.map((w) => w.baseCols);
    if (row.length === 1) {
      cols[0] = 12;
    } else if (row.length === 2 && rowSum === 8) {
      cols[0] = 6;
      cols[1] = 6;
    } else {
      let ptr = 0;
      while (deficit > 0) {
        cols[ptr % cols.length] += 1;
        deficit -= 1;
        ptr += 1;
      }
    }

    row.forEach((item, idx) => {
      output.push({ ...item, effectiveCols: cols[idx], effectiveRows: 1 });
    });
  }

  return output;
}
