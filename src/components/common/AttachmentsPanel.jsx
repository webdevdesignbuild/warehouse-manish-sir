'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function AttachmentsPanel({ moduleName, recordId, title = 'Document Attachments' }) {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/attachments?module=${encodeURIComponent(moduleName)}&recordId=${encodeURIComponent(recordId)}`);
      if (res.ok) {
        const j = await res.json();
        setItems(j.data?.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [moduleName, recordId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('module', moduleName);
      fd.append('recordId', recordId);
      const res = await fetch('/api/attachments', { method: 'POST', body: fd });
      const j = await res.json();
      if (res.ok) {
        showToast('success', 'Uploaded', `${file.name} attached.`);
        load();
      } else {
        showToast('error', 'Upload Failed', j.error || 'Could not upload file.');
      }
    } catch {
      showToast('error', 'Upload Failed', 'Network error.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleDelete = async (id) => {
    const res = await fetch(`/api/attachments/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('success', 'Removed', 'Attachment deleted.');
      load();
    } else {
      const j = await res.json().catch(() => ({}));
      showToast('error', 'Delete Failed', j.error || 'Could not delete attachment.');
    }
  };

  return (
    <div className={styles.card}>
      <div className={styles.toolbar} style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15 }}>{title}</h3>
          <span className={styles.muted}>Upload certificates, GST documents, agreements, or invoices.</span>
        </div>
        <div>
          <input ref={inputRef} type="file" onChange={handleUpload} style={{ display: 'none' }} />
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className={styles.muted} style={{ padding: 12 }}>Loading attachments...</div>
      ) : items.length === 0 ? (
        <div className={styles.muted} style={{ padding: 12 }}>No documents attached yet.</div>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>File Name</th>
                <th>Size</th>
                <th>Uploaded By</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a._id}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <FileText size={14} /> {a.originalName || a.fileName}
                    </span>
                  </td>
                  <td>{a.size ? `${(a.size / 1024).toFixed(1)} KB` : '-'}</td>
                  <td>{a.uploadedBy?.name || '-'}</td>
                  <td>{a.createdAt ? new Date(a.createdAt).toLocaleDateString('en-IN') : '-'}</td>
                  <td>
                    <div className={styles.actionRow}>
                      <a
                        href={`/api/attachments/${a._id}`}
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download size={13} /> Download
                      </a>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                        onClick={() => handleDelete(a._id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
