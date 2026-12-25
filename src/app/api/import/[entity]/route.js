import * as XLSX from 'xlsx';
import { connectDB } from '@/lib/mongodb';
import { requirePermission } from '@/lib/auth';
import Category from '@/models/Category';
import Brand from '@/models/Brand';
import Unit from '@/models/Unit';
import UnitConversion from '@/models/UnitConversion';
import Tax from '@/models/Tax';
import PaymentTerm from '@/models/PaymentTerm';
import Transporter from '@/models/Transporter';
import DocumentSequence from '@/models/DocumentSequence';
import Product from '@/models/Product';
import Vendor from '@/models/Vendor';
import VendorProduct from '@/models/VendorProduct';
import Customer from '@/models/Customer';
import Warehouse from '@/models/Warehouse';
import WarehouseLocation from '@/models/WarehouseLocation';
import StockAdjustment from '@/models/StockAdjustment';
import { generateDocumentNumber } from '@/services/numbering.service';
import { postStockAdjustment } from '@/services/warehouse.service';
import { recordAudit } from '@/services/audit.service';
import { getClientIp } from '@/lib/auth/rateLimiter';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

const PERM_MAP = {
  categories: 'masters',
  brands: 'masters',
  units: 'masters',
  'unit-conversions': 'masters',
  taxes: 'masters',
  'payment-terms': 'masters',
  transporters: 'masters',
  sequences: 'masters',
  products: 'masters',
  vendors: 'vendors',
  'vendor-products': 'vendors',
  customers: 'customers',
  warehouses: 'warehouses',
  locations: 'warehouses',
  'opening-stock': 'inventory',
};

const norm = (v) => String(v ?? '').trim();
const upper = (v) => norm(v).toUpperCase();
const num = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const bool = (v) => {
  if (typeof v === 'boolean') return v;
  const s = norm(v).toLowerCase();
  return s === 'true' || s === 'yes' || s === '1' || s === 'y';
};

async function upsertOrCreate(Model, filter, doc, mode) {
  const existing = await Model.findOne(filter).lean();
  if (existing) {
    if (mode === 'create') return 'skipped';
    await Model.updateOne({ _id: existing._id }, { $set: doc }, { runValidators: true });
    return 'updated';
  }
  await Model.create({ ...filter, ...doc });
  return 'created';
}

async function parseRowsFromRequest(request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const fd = await request.formData();
    const file = fd.get('file');
    if (!file) throw Object.assign(new Error('Please upload a CSV or Excel file.'), { statusCode: 400 });
    const buf = Buffer.from(await file.arrayBuffer());
    const wb = XLSX.read(buf, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return { rows: [], mode: 'upsert', extra: {} };
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
    return {
      rows,
      mode: String(fd.get('mode') || 'upsert'),
      extra: { vendorId: fd.get('vendorId') || '' },
    };
  }
  const body = await request.json();
  return {
    rows: Array.isArray(body.rows) ? body.rows : [],
    mode: body.mode === 'create' ? 'create' : 'upsert',
    extra: { vendorId: body.vendorId || '' },
  };
}

export async function POST(request, { params }) {
  try {
    const { entity } = await params;
    const permModule = PERM_MAP[entity];
    if (!permModule) return fail(`Unsupported import entity: ${entity}`, 404);

    const user = await requirePermission(`${permModule}:create`);
    const { rows, mode, extra } = await parseRowsFromRequest(request);
    if (!Array.isArray(rows) || rows.length === 0) {
      return fail('No rows found to import.', 400);
    }
    if (rows.length > 2000) {
      return fail('Maximum 2,000 rows per import batch.', 400);
    }

    await connectDB();
    const companyId = user.companyId;
    const summary = { total: rows.length, created: 0, updated: 0, skipped: 0, failed: 0, errors: [] };

    // Preload lookup maps for foreign-key code resolution
    const [cats, brands, units, taxes, terms, whs, locs, prods] = await Promise.all([
      Category.find({ companyId }).select('_id code name').lean(),
      Brand.find({ companyId }).select('_id code name').lean(),
      Unit.find({ companyId }).select('_id code name symbol').lean(),
      Tax.find({ companyId }).select('_id code name').lean(),
      PaymentTerm.find({ companyId }).select('_id code name').lean(),
      Warehouse.find({ companyId }).select('_id code name').lean(),
      WarehouseLocation.find({ companyId }).select('_id code name warehouseId').lean(),
      Product.find({ companyId }).select('_id sku name purchasePrice').lean(),
    ]);

    const catMap = new Map(cats.map((c) => [upper(c.code), c._id]));
    const brandMap = new Map(brands.map((b) => [upper(b.code), b._id]));
    const unitMap = new Map();
    for (const u of units) {
      unitMap.set(upper(u.code), u._id);
      unitMap.set(upper(u.symbol), u._id);
    }
    const taxMap = new Map(taxes.map((t) => [upper(t.code), t._id]));
    const termMap = new Map(terms.map((t) => [upper(t.code), t._id]));
    const whMap = new Map(whs.map((w) => [upper(w.code), w._id]));
    const prodMap = new Map(prods.map((p) => [upper(p.sku), p]));
    const locMap = new Map(locs.map((l) => [`${String(l.warehouseId)}:${upper(l.code)}`, l._id]));

    // Opening stock collects lines per warehouse and posts one adjustment per warehouse
    if (entity === 'opening-stock') {
      const grouped = new Map();
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        try {
          const whCode = upper(r.warehouseCode || r.warehouse);
          const sku = upper(r.sku || r.productSku);
          const qty = num(r.quantity, NaN);
          if (!whCode || !sku || !Number.isFinite(qty) || qty <= 0) {
            throw new Error('warehouseCode, sku, and positive quantity are required.');
          }
          const warehouseId = whMap.get(whCode);
          if (!warehouseId) throw new Error(`Unknown warehouseCode: ${whCode}`);
          const prod = prodMap.get(sku);
          if (!prod) throw new Error(`Unknown product SKU: ${sku}`);
          const locCode = upper(r.locationCode);
          const locationId = locCode ? locMap.get(`${String(warehouseId)}:${locCode}`) || null : null;
          if (locCode && !locationId) throw new Error(`Unknown locationCode "${locCode}" in ${whCode}`);
          const direction = ['IN', 'OUT', 'DAMAGE', 'EXPIRED'].includes(upper(r.direction)) ? upper(r.direction) : 'IN';
          const adjType = ['Opening Stock', 'Manual Adjustment', 'Damage Write-Off', 'Expiry Write-Off'].includes(norm(r.type))
            ? norm(r.type)
            : 'Opening Stock';

          const key = `${String(warehouseId)}:${adjType}`;
          if (!grouped.has(key)) grouped.set(key, { warehouseId, type: adjType, items: [] });
          grouped.get(key).items.push({
            productId: prod._id,
            productName: prod.name,
            locationId,
            batchNumber: upper(r.batchNumber),
            direction,
            quantity: qty,
            unitCost: num(r.unitCost, prod.purchasePrice || 0),
            reason: norm(r.reason) || `Bulk import (${adjType})`,
          });
          summary.created += 1;
        } catch (err) {
          summary.failed += 1;
          summary.errors.push({ row: i + 2, message: err.message });
        }
      }

      const ip = getClientIp(request);
      for (const group of grouped.values()) {
        const adjustmentNumber = await generateDocumentNumber('SA', { companyId });
        const adj = await StockAdjustment.create({
          companyId,
          adjustmentNumber,
          warehouseId: group.warehouseId,
          type: group.type,
          reason: `Bulk imported ${group.items.length} line(s)`,
          items: group.items,
          status: 'Draft',
          createdBy: user.id,
        });
        await postStockAdjustment(adj._id, user, ip);
      }
    } else {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        try {
          let outcome = 'skipped';
          switch (entity) {
            case 'categories': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              const parentCode = upper(r.parentCode);
              outcome = await upsertOrCreate(
                Category,
                { companyId, code },
                {
                  name,
                  parentId: parentCode ? catMap.get(parentCode) || null : null,
                  description: norm(r.description),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              if (!catMap.has(code)) {
                const created = await Category.findOne({ companyId, code }).select('_id').lean();
                if (created) catMap.set(code, created._id);
              }
              break;
            }
            case 'brands': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              outcome = await upsertOrCreate(
                Brand,
                { companyId, code },
                {
                  name,
                  manufacturer: norm(r.manufacturer),
                  description: norm(r.description),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'units': {
              const code = upper(r.code);
              const name = norm(r.name);
              const symbol = norm(r.symbol) || code.toLowerCase();
              if (!code || !name) throw new Error('code and name are required.');
              outcome = await upsertOrCreate(
                Unit,
                { companyId, code },
                {
                  name,
                  symbol,
                  category: norm(r.category) || 'Count',
                  decimalPlaces: num(r.decimalPlaces, 2),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'unit-conversions': {
              const fromId = unitMap.get(upper(r.fromUnitCode));
              const toId = unitMap.get(upper(r.toUnitCode));
              const factor = num(r.factor, NaN);
              if (!fromId || !toId || !Number.isFinite(factor) || factor <= 0) {
                throw new Error('Valid fromUnitCode, toUnitCode, and positive factor are required.');
              }
              outcome = await upsertOrCreate(
                UnitConversion,
                { companyId, fromUnitId: fromId, toUnitId: toId },
                { factor, description: norm(r.description), status: norm(r.status) || 'Active' },
                mode
              );
              break;
            }
            case 'taxes': {
              const code = upper(r.code);
              const name = norm(r.name);
              const rate = num(r.rate, NaN);
              if (!code || !name || !Number.isFinite(rate)) throw new Error('code, name, and numeric rate are required.');
              outcome = await upsertOrCreate(
                Tax,
                { companyId, code },
                {
                  name,
                  rate,
                  cgstRate: num(r.cgstRate, 0),
                  sgstRate: num(r.sgstRate, 0),
                  igstRate: num(r.igstRate, 0),
                  description: norm(r.description),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'payment-terms': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              outcome = await upsertOrCreate(
                PaymentTerm,
                { companyId, code },
                { name, dueDays: num(r.dueDays, 30), description: norm(r.description), status: norm(r.status) || 'Active' },
                mode
              );
              break;
            }
            case 'transporters': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              outcome = await upsertOrCreate(
                Transporter,
                { companyId, code },
                {
                  name,
                  contactPerson: norm(r.contactPerson),
                  phone: norm(r.phone),
                  email: norm(r.email),
                  gstin: upper(r.gstin),
                  address: norm(r.address),
                  serviceAreas: norm(r.serviceAreas),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'sequences': {
              const docType = upper(r.docType);
              const prefix = upper(r.prefix);
              const financialYear = norm(r.financialYear);
              if (!docType || !prefix || !financialYear) throw new Error('docType, prefix, and financialYear are required.');
              outcome = await upsertOrCreate(
                DocumentSequence,
                { companyId, docType, financialYear },
                {
                  prefix,
                  nextNumber: Math.max(1, num(r.nextNumber, 1)),
                  padding: Math.min(10, Math.max(3, num(r.padding, 6))),
                  separator: norm(r.separator) || '-',
                  includeFinancialYear: bool(r.includeFinancialYear),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'products': {
              const sku = upper(r.sku);
              const name = norm(r.name);
              const categoryId = catMap.get(upper(r.categoryCode));
              const uomId = unitMap.get(upper(r.uomCode));
              if (!sku || !name) throw new Error('sku and name are required.');
              if (!categoryId) throw new Error(`Unknown categoryCode: ${r.categoryCode || '(blank)'}`);
              if (!uomId) throw new Error(`Unknown uomCode: ${r.uomCode || '(blank)'}`);
              outcome = await upsertOrCreate(
                Product,
                { companyId, sku },
                {
                  name,
                  categoryId,
                  subcategoryId: r.subcategoryCode ? catMap.get(upper(r.subcategoryCode)) || null : null,
                  brandId: r.brandCode ? brandMap.get(upper(r.brandCode)) || null : null,
                  uomId,
                  secondaryUomId: r.secondaryUomCode ? unitMap.get(upper(r.secondaryUomCode)) || null : null,
                  taxId: r.taxCode ? taxMap.get(upper(r.taxCode)) || null : null,
                  hsnSacCode: norm(r.hsnSacCode),
                  barcode: norm(r.barcode),
                  minStock: num(r.minStock, 0),
                  reorderLevel: num(r.reorderLevel, 10),
                  maxStock: num(r.maxStock, 1000),
                  purchasePrice: num(r.purchasePrice, 0),
                  sellingPrice: num(r.sellingPrice, 0),
                  storageCondition: norm(r.storageCondition) || 'Ambient',
                  batchTracking: bool(r.batchTracking),
                  serialTracking: bool(r.serialTracking),
                  expiryTracking: bool(r.expiryTracking),
                  description: norm(r.description),
                  status: norm(r.status) || 'Active',
                  createdBy: user.id,
                },
                mode
              );
              break;
            }
            case 'vendors': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              const openingBalance = num(r.openingBalance, 0);
              outcome = await upsertOrCreate(
                Vendor,
                { companyId, code },
                {
                  name,
                  contactPerson: norm(r.contactPerson),
                  email: norm(r.email).toLowerCase(),
                  phone: norm(r.phone),
                  altPhone: norm(r.altPhone),
                  gstin: upper(r.gstin),
                  pan: upper(r.pan),
                  paymentTermId: r.paymentTermCode ? termMap.get(upper(r.paymentTermCode)) || null : null,
                  creditLimit: num(r.creditLimit, 0),
                  openingBalance,
                  currentBalance: openingBalance,
                  rating: Math.min(5, Math.max(1, num(r.rating, 4))),
                  billingAddress: {
                    line1: norm(r.billingLine1),
                    city: norm(r.billingCity),
                    state: norm(r.billingState),
                    postalCode: norm(r.billingPostalCode),
                    country: 'India',
                  },
                  shippingAddress: {
                    line1: norm(r.shippingLine1),
                    city: norm(r.shippingCity),
                    state: norm(r.shippingState),
                    postalCode: norm(r.shippingPostalCode),
                    country: 'India',
                  },
                  bankDetails: {
                    bankName: norm(r.bankName),
                    accountNumber: norm(r.accountNumber),
                    ifscCode: upper(r.ifscCode),
                  },
                  notes: norm(r.notes),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'customers': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              const openingBalance = num(r.openingBalance, 0);
              outcome = await upsertOrCreate(
                Customer,
                { companyId, code },
                {
                  name,
                  contactPerson: norm(r.contactPerson),
                  email: norm(r.email).toLowerCase(),
                  phone: norm(r.phone),
                  gstin: upper(r.gstin),
                  paymentTermId: r.paymentTermCode ? termMap.get(upper(r.paymentTermCode)) || null : null,
                  creditLimit: num(r.creditLimit, 0),
                  openingBalance,
                  currentBalance: openingBalance,
                  billingAddress: {
                    line1: norm(r.billingLine1),
                    city: norm(r.billingCity),
                    state: norm(r.billingState),
                    postalCode: norm(r.billingPostalCode),
                    country: 'India',
                  },
                  deliveryAddress: {
                    line1: norm(r.deliveryLine1),
                    city: norm(r.deliveryCity),
                    state: norm(r.deliveryState),
                    postalCode: norm(r.deliveryPostalCode),
                    country: 'India',
                  },
                  notes: norm(r.notes),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'warehouses': {
              const code = upper(r.code);
              const name = norm(r.name);
              if (!code || !name) throw new Error('code and name are required.');
              outcome = await upsertOrCreate(
                Warehouse,
                { companyId, code },
                {
                  name,
                  type: norm(r.type) || 'Main',
                  managerName: norm(r.managerName),
                  phone: norm(r.phone),
                  email: norm(r.email),
                  gstin: upper(r.gstin),
                  totalCapacitySqFt: num(r.totalCapacitySqFt, 10000),
                  address: {
                    line1: norm(r.addressLine1),
                    city: norm(r.city),
                    state: norm(r.state),
                    postalCode: norm(r.postalCode),
                    country: 'India',
                  },
                  allowNegativeStock: bool(r.allowNegativeStock),
                  isDefault: bool(r.isDefault),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              break;
            }
            case 'locations': {
              const whCode = upper(r.warehouseCode);
              const code = upper(r.code);
              const name = norm(r.name);
              const type = norm(r.type) || 'Bin';
              const warehouseId = whMap.get(whCode);
              if (!warehouseId) throw new Error(`Unknown warehouseCode: ${whCode || '(blank)'}`);
              if (!code || !name) throw new Error('code and name are required.');
              const parentCode = upper(r.parentCode);
              const parentId = parentCode ? locMap.get(`${String(warehouseId)}:${parentCode}`) || null : null;
              outcome = await upsertOrCreate(
                WarehouseLocation,
                { companyId, warehouseId, code },
                {
                  name,
                  type,
                  parentId,
                  zoneCode: upper(r.zoneCode),
                  rackCode: upper(r.rackCode),
                  binCode: upper(r.binCode),
                  storageCondition: norm(r.storageCondition) || 'Any',
                  maxCapacityUnits: num(r.maxCapacityUnits, 0),
                  status: norm(r.status) || 'Active',
                },
                mode
              );
              if (!locMap.has(`${String(warehouseId)}:${code}`)) {
                const created = await WarehouseLocation.findOne({ companyId, warehouseId, code }).select('_id').lean();
                if (created) locMap.set(`${String(warehouseId)}:${code}`, created._id);
              }
              break;
            }
            case 'vendor-products': {
              const vendorId = extra.vendorId;
              if (!vendorId) throw new Error('vendorId is required for vendor product import.');
              const prod = prodMap.get(upper(r.sku));
              if (!prod) throw new Error(`Unknown product SKU: ${r.sku || '(blank)'}`);
              const purchasePrice = num(r.purchasePrice, NaN);
              if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
                throw new Error('Valid non-negative purchasePrice is required.');
              }
              outcome = await upsertOrCreate(
                VendorProduct,
                { companyId, vendorId, productId: prod._id },
                {
                  vendorSku: norm(r.vendorSku),
                  purchasePrice,
                  moq: Math.max(1, num(r.moq, 1)),
                  leadTimeDays: Math.max(0, num(r.leadTimeDays, 7)),
                  priceValidFrom: norm(r.priceValidFrom) || null,
                  priceValidTo: norm(r.priceValidTo) || null,
                  isPreferred: bool(r.isPreferred),
                  status: 'Active',
                },
                mode
              );
              break;
            }
            default:
              throw new Error(`Unsupported entity: ${entity}`);
          }
          summary[outcome] += 1;
        } catch (err) {
          summary.failed += 1;
          summary.errors.push({ row: i + 2, message: err.message });
        }
      }
    }

    await recordAudit({
      companyId,
      user,
      action: `BULK_IMPORT_${entity.toUpperCase()}`,
      module: permModule,
      referenceDoc: entity,
      description: `Imported ${entity}: ${summary.created} created, ${summary.updated} updated, ${summary.skipped} skipped, ${summary.failed} failed`,
      ipAddress: getClientIp(request),
    });

    return ok(summary);
  } catch (err) {
    return handleApiError(err);
  }
}
