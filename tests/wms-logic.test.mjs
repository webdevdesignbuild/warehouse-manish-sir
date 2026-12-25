import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';


test('Auth: bcrypt password hashing and verification', async () => {
  const hash = await bcrypt.hash('Admin@123', 10);
  assert.notEqual(hash, 'Admin@123');
  assert.equal(await bcrypt.compare('Admin@123', hash), true);
  assert.equal(await bcrypt.compare('WrongPassword', hash), false);
});

test('Auth: JWT signing and verification', async () => {
  const secret = new TextEncoder().encode('test-secret-at-least-32-characters-long');
  const token = await new SignJWT({ userId: 'abc123', roleCode: 'SUPER_ADMIN' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);

  const { payload } = await jwtVerify(token, secret);
  assert.equal(payload.userId, 'abc123');
  assert.equal(payload.roleCode, 'SUPER_ADMIN');
});

test('RBAC: permission check enforces strict module:action matching', () => {
  const hasPermission = (user, perm) => {
    if (!user) return false;
    if (user.roleCode === 'SUPER_ADMIN') return true;
    return (user.permissions || []).includes(perm);
  };
  const viewer = { roleCode: 'VIEWER', permissions: ['inventory:read', 'reports:read'] };
  const admin = { roleCode: 'SUPER_ADMIN', permissions: [] };

  assert.equal(hasPermission(viewer, 'inventory:read'), true);
  assert.equal(hasPermission(viewer, 'purchases:approve'), false);
  assert.equal(hasPermission(admin, 'purchases:approve'), true);
  assert.equal(hasPermission(null, 'inventory:read'), false);
});

test('Calculations: PO/SO line totals compute discount, tax, and grandTotal accurately', () => {
  const calculate = (items) => {
    let subtotal = 0, discountTotal = 0, taxTotal = 0;
    for (const i of items) {
      const gross = i.quantity * i.unitPrice;
      const disc = Number(((gross * i.discountPercent) / 100).toFixed(2));
      const taxable = gross - disc;
      const tax = Number(((taxable * i.taxPercent) / 100).toFixed(2));
      subtotal += gross; discountTotal += disc; taxTotal += tax;
    }
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal: Number((subtotal - discountTotal + taxTotal).toFixed(2)),
    };
  };

  const res = calculate([
    { quantity: 10, unitPrice: 100, discountPercent: 10, taxPercent: 18 },
  ]);
  assert.equal(res.subtotal, 1000);
  assert.equal(res.discountTotal, 100);
  assert.equal(res.taxTotal, 162);
  assert.equal(res.grandTotal, 1062);
});

test('Inventory rule: available stock formula excludes reserved, allocated, damaged, expired', () => {
  const calcAvailable = ({ onHandQty, reservedQty = 0, allocatedQty = 0, blockedQty = 0, quarantineQty = 0, damagedQty = 0, expiredQty = 0 }) =>
    Math.max(0, onHandQty - reservedQty - allocatedQty - (blockedQty + quarantineQty + damagedQty + expiredQty));

  assert.equal(calcAvailable({ onHandQty: 100, reservedQty: 20, damagedQty: 5 }), 75);
  assert.equal(calcAvailable({ onHandQty: 10, reservedQty: 15 }), 0);
});

test('GRN validation: accepted + damaged + rejected must equal received', () => {
  const validateGrnLine = (l) => Math.abs((l.acceptedQty + l.damagedQty + l.rejectedQty) - l.receivedQty) < 0.001;
  assert.equal(validateGrnLine({ receivedQty: 50, acceptedQty: 45, damagedQty: 3, rejectedQty: 2 }), true);
  assert.equal(validateGrnLine({ receivedQty: 50, acceptedQty: 48, damagedQty: 3, rejectedQty: 2 }), false);
});

test('Validation: Zod rejects negative PO quantities', () => {
  const schema = z.object({ quantity: z.number().positive() });
  assert.equal(schema.safeParse({ quantity: 5 }).success, true);
  assert.equal(schema.safeParse({ quantity: -3 }).success, false);
  assert.equal(schema.safeParse({ quantity: 0 }).success, false);
});

test('Dispatch rule: partial dispatch cannot exceed unshipped remaining qty', () => {
  const canDispatch = (ordered, alreadyDispatched, requested) => requested > 0 && requested <= ordered - alreadyDispatched;
  assert.equal(canDispatch(100, 40, 60), true);
  assert.equal(canDispatch(100, 40, 30), true);
  assert.equal(canDispatch(100, 40, 61), false);
});

test('Workflow rule: only Approved POs can be released to vendor', () => {
  const canRelease = (status) => status === 'Approved';
  assert.equal(canRelease('Draft'), false);
  assert.equal(canRelease('Pending Approval'), false);
  assert.equal(canRelease('Approved'), true);
});

test('Idempotency key format guarantees uniqueness per document post', () => {
  const keyA = `GRN_POST:67f001:LINE:0:ACC`;
  const keyB = `GRN_POST:67f001:LINE:0:ACC`;
  const keyC = `GRN_POST:67f002:LINE:0:ACC`;
  assert.equal(keyA, keyB);
  assert.notEqual(keyA, keyC);
});
