import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Attachment from '@/models/Attachment';
import { requireAuth } from '@/lib/auth';
import { readUploadedFile } from '@/lib/storage';
import { ok, fail, handleApiError } from '@/lib/utilities/api';

export async function GET(_request, { params }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    await connectDB();
    const att = await Attachment.findOne({ _id: id, companyId: user.companyId }).lean();
    if (!att) return fail('Attachment not found', 404);

    const buffer = await readUploadedFile(att.storageKey);
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': att.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${att.originalName.replace(/"/g, '')}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request, { params }) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    await connectDB();
    const att = await Attachment.findOneAndDelete({ _id: id, companyId: user.companyId }).lean();
    if (!att) return fail('Attachment not found', 404);
    return ok({ deleted: true, id });
  } catch (err) {
    return handleApiError(err);
  }
}
