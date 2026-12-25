import { connectDB } from '@/lib/mongodb';
import VendorProduct from '@/models/VendorProduct';
import { requirePermission } from '@/lib/auth';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET(request) {
  try {
    const user = await requirePermission('vendors:read');
    await connectDB();
    const { searchParams } = new URL(request.url);
    const filter = { companyId: user.companyId };
    if (searchParams.get('vendorId')) filter.vendorId = searchParams.get('vendorId');
    if (searchParams.get('productId')) filter.productId = searchParams.get('productId');

    const items = await VendorProduct.find(filter)
      .populate('vendorId', 'code name')
      .populate('productId', 'sku name')
      .sort({ createdAt: -1 })
      .lean();
    return ok({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const user = await requirePermission('vendors:create');
    const body = await request.json();
    if (!body.vendorId || !body.productId || body.purchasePrice === undefined) {
      return fail('Vendor, product, and purchase price are required.', 400);
    }
    await connectDB();
    const doc = await VendorProduct.findOneAndUpdate(
      { companyId: user.companyId, vendorId: body.vendorId, productId: body.productId },
      {
        $set: {
          vendorSku: body.vendorSku || '',
          purchasePrice: Number(body.purchasePrice),
          moq: Number(body.moq || 1),
          leadTimeDays: Number(body.leadTimeDays || 7),
          priceValidFrom: body.priceValidFrom || null,
          priceValidTo: body.priceValidTo || null,
          isPreferred: Boolean(body.isPreferred),
          status: body.status || 'Active',
        },
      },
      { upsert: true, new: true }
    );
    return ok(doc, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request) {
  try {
    const user = await requirePermission('vendors:delete');
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return fail('Mapping ID is required.', 400);
    await connectDB();
    await VendorProduct.findOneAndDelete({ _id: id, companyId: user.companyId });
    return ok({ deleted: true, id });
  } catch (err) {
    return handleApiError(err);
  }
}
