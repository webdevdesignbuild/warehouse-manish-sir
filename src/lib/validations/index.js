import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID');
export const optionalObjectId = z.union([objectIdSchema, z.literal(''), z.null(), z.undefined()]).transform((v) => (v ? v : null));

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Invalid reset token'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const addressSchema = z
  .object({
    line1: z.string().optional().default(''),
    line2: z.string().optional().default(''),
    city: z.string().optional().default(''),
    state: z.string().optional().default(''),
    country: z.string().optional().default('India'),
    postalCode: z.string().optional().default(''),
  })
  .optional()
  .default({});

export const productSchema = z.object({
  sku: z.string().min(2, 'SKU is required').max(40),
  name: z.string().min(2, 'Product name is required').max(180),
  description: z.string().optional().default(''),
  categoryId: objectIdSchema,
  subcategoryId: optionalObjectId,
  brandId: optionalObjectId,
  uomId: objectIdSchema,
  secondaryUomId: optionalObjectId,
  hsnSacCode: z.string().optional().default(''),
  barcode: z.string().optional().default(''),
  taxId: optionalObjectId,
  minStock: z.coerce.number().min(0).default(0),
  reorderLevel: z.coerce.number().min(0).default(10),
  maxStock: z.coerce.number().min(0).default(1000),
  purchasePrice: z.coerce.number().min(0).default(0),
  sellingPrice: z.coerce.number().min(0).default(0),
  imageUrl: z.string().optional().default(''),
  batchTracking: z.boolean().optional().default(false),
  serialTracking: z.boolean().optional().default(false),
  expiryTracking: z.boolean().optional().default(false),
  valuationMethod: z.enum(['WEIGHTED_AVG', 'FIFO']).optional().default('WEIGHTED_AVG'),
  storageCondition: z.enum(['Ambient', 'Cool', 'Cold', 'Hazardous', 'Fragile']).optional().default('Ambient'),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
});

export const vendorSchema = z.object({
  code: z.string().min(2, 'Vendor code is required').max(30),
  name: z.string().min(2, 'Vendor name is required').max(180),
  contactPerson: z.string().optional().default(''),
  email: z.union([z.string().email(), z.literal('')]).optional().default(''),
  phone: z.string().optional().default(''),
  altPhone: z.string().optional().default(''),
  billingAddress: addressSchema,
  shippingAddress: addressSchema,
  gstin: z.string().optional().default(''),
  pan: z.string().optional().default(''),
  paymentTermId: optionalObjectId,
  bankDetails: z
    .object({
      bankName: z.string().optional().default(''),
      accountName: z.string().optional().default(''),
      accountNumber: z.string().optional().default(''),
      ifscCode: z.string().optional().default(''),
    })
    .optional()
    .default({}),
  creditLimit: z.coerce.number().min(0).default(0),
  openingBalance: z.coerce.number().default(0),
  rating: z.coerce.number().min(1).max(5).default(4),
  notes: z.string().optional().default(''),
  status: z.enum(['Active', 'Inactive', 'Blocked']).optional().default('Active'),
});

export const customerSchema = z.object({
  code: z.string().min(2, 'Customer code is required').max(30),
  name: z.string().min(2, 'Customer name is required').max(180),
  contactPerson: z.string().optional().default(''),
  email: z.union([z.string().email(), z.literal('')]).optional().default(''),
  phone: z.string().optional().default(''),
  billingAddress: addressSchema,
  deliveryAddress: addressSchema,
  gstin: z.string().optional().default(''),
  creditLimit: z.coerce.number().min(0).default(0),
  paymentTermId: optionalObjectId,
  openingBalance: z.coerce.number().default(0),
  notes: z.string().optional().default(''),
  status: z.enum(['Active', 'Inactive', 'Blocked']).optional().default('Active'),
});

export const warehouseSchema = z.object({
  code: z.string().min(2, 'Warehouse code is required').max(30),
  name: z.string().min(2, 'Warehouse name is required').max(150),
  type: z.enum(['Main', 'Distribution', 'Regional', 'Transit', 'Cold Storage', 'Retail']).optional().default('Main'),
  managerName: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.union([z.string().email(), z.literal('')]).optional().default(''),
  address: addressSchema,
  gstin: z.string().optional().default(''),
  totalCapacitySqFt: z.coerce.number().min(0).default(10000),
  allowNegativeStock: z.boolean().optional().default(false),
  isDefault: z.boolean().optional().default(false),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
});

export const locationSchema = z.object({
  warehouseId: objectIdSchema,
  code: z.string().min(2, 'Location code is required').max(40),
  name: z.string().min(2, 'Location name is required').max(120),
  type: z.enum(['Zone', 'Rack', 'Bin', 'Staging', 'Quarantine', 'Damaged']),
  parentId: optionalObjectId,
  zoneCode: z.string().optional().default(''),
  rackCode: z.string().optional().default(''),
  binCode: z.string().optional().default(''),
  storageCondition: z.enum(['Ambient', 'Cool', 'Cold', 'Hazardous', 'Fragile', 'Any']).optional().default('Any'),
  maxCapacityUnits: z.coerce.number().min(0).default(0),
  status: z.enum(['Active', 'Blocked', 'Inactive']).optional().default('Active'),
});

export const poSchema = z.object({
  vendorId: objectIdSchema,
  warehouseId: objectIdSchema,
  prId: optionalObjectId,
  rfqId: optionalObjectId,
  quotationId: optionalObjectId,
  expectedDeliveryDate: z.string().optional().nullable(),
  paymentTermId: optionalObjectId,
  freightCharges: z.coerce.number().min(0).default(0),
  otherCharges: z.coerce.number().min(0).default(0),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        uomId: objectIdSchema,
        quantity: z.coerce.number().positive('Quantity must be positive'),
        unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative'),
        discountPercent: z.coerce.number().min(0).max(100).default(0),
        taxPercent: z.coerce.number().min(0).max(100).default(0),
      })
    )
    .min(1, 'At least one item is required'),
});

export const grnSchema = z.object({
  poId: objectIdSchema,
  vendorInvoiceNumber: z.string().optional().default(''),
  vendorChallanNumber: z.string().optional().default(''),
  vehicleNumber: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        receivedQty: z.coerce.number().min(0),
        acceptedQty: z.coerce.number().min(0),
        damagedQty: z.coerce.number().min(0).default(0),
        rejectedQty: z.coerce.number().min(0).default(0),
        locationId: optionalObjectId,
        batchNumber: z.string().optional().default(''),
        serialNumbers: z.array(z.string()).optional().default([]),
        manufacturingDate: z.string().optional().nullable(),
        expiryDate: z.string().optional().nullable(),
        remarks: z.string().optional().default(''),
      })
    )
    .min(1, 'At least one GRN line is required'),
});

export const salesOrderSchema = z.object({
  customerId: objectIdSchema,
  warehouseId: objectIdSchema,
  quotationId: optionalObjectId,
  requiredDeliveryDate: z.string().optional().nullable(),
  allowBackorder: z.boolean().optional().default(false),
  deliveryAddress: addressSchema,
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        uomId: optionalObjectId,
        quantity: z.coerce.number().positive('Quantity must be positive'),
        unitPrice: z.coerce.number().min(0),
        discountPercent: z.coerce.number().min(0).max(100).default(0),
        taxPercent: z.coerce.number().min(0).max(100).default(0),
      })
    )
    .min(1, 'At least one item is required'),
});

export const stockTransferSchema = z.object({
  sourceWarehouseId: objectIdSchema,
  destinationWarehouseId: objectIdSchema,
  expectedDeliveryDate: z.string().optional().nullable(),
  transporterId: optionalObjectId,
  vehicleNumber: z.string().optional().default(''),
  driverName: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        sourceLocationId: optionalObjectId,
        destinationLocationId: optionalObjectId,
        batchNumber: z.string().optional().default(''),
        requestedQty: z.coerce.number().positive('Transfer quantity must be positive'),
      })
    )
    .min(1, 'At least one transfer item is required'),
});

export const stockAdjustmentSchema = z.object({
  warehouseId: objectIdSchema,
  type: z
    .enum(['Opening Stock', 'Manual Adjustment', 'Damage Write-Off', 'Expiry Write-Off', 'Reconciliation'])
    .default('Manual Adjustment'),
  reason: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        locationId: optionalObjectId,
        batchNumber: z.string().optional().default(''),
        direction: z.enum(['IN', 'OUT', 'DAMAGE', 'EXPIRED']),
        quantity: z.coerce.number().positive('Quantity must be positive'),
        unitCost: z.coerce.number().min(0).default(0),
        reason: z.string().optional().default(''),
      })
    )
    .min(1, 'At least one adjustment item is required'),
});

export const dispatchOrderSchema = z.object({
  salesOrderId: objectIdSchema,
  transporterId: optionalObjectId,
  vehicleNumber: z.string().optional().default(''),
  driverName: z.string().optional().default(''),
  driverContact: z.string().optional().default(''),
  trackingNumber: z.string().optional().default(''),
  expectedDeliveryDate: z.string().optional().nullable(),
  remarks: z.string().optional().default(''),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        locationId: optionalObjectId,
        batchNumber: z.string().optional().default(''),
        dispatchQty: z.coerce.number().positive('Dispatch quantity must be positive'),
      })
    )
    .min(1, 'At least one dispatch item is required'),
});
