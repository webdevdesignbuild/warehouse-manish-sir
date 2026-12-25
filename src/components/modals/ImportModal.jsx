'use client';

import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import Modal from '@/components/modals/Modal';
import { useToast } from '@/components/common/WmsToastContext';
import { IMPORT_TEMPLATES } from '@/lib/constants/importTemplates';
import styles from '@/components/layout/wms.module.css';

export default function ImportModal({ open, onClose, entity, extraParams = {}, onImported }) {
  const { showToast } = useToast();
  const fileRef = useRef(null);
  const template = IMPORT_TEMPLATES[entity];
  const [rows, setRows] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState('upsert');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const reset = () => {
    setRows([]);
    setHeaders([]);
    setFileName('');
    setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleClose = () => {
    reset();
    onClose?.();
  };

  const downloadTemplate = (format) => {
    if (!template) return;
    const sampleRow = {};
    for (const c of template.columns) {
      sampleRow[c.key] = c.sample;
    }
    const ws = XLSX.utils.json_to_sheet([sampleRow]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    if (format === 'csv') {
      XLSX.writeFile(wb, `${entity}-template.csv`, { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, `${entity}-template.xlsx`);
    }
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) {
        showToast('error', 'Empty File', 'No worksheet found in uploaded file.');
        return;
      }
      const parsed = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
      if (parsed.length === 0) {
        showToast('error', 'Empty Sheet', 'No data rows found below headers.');
        return;
      }
      setFileName(file.name);
      setHeaders(Object.keys(parsed[0]));
      setRows(parsed);
    } catch {
      showToast('error', 'Parse Failed', 'Could not read file. Use CSV, XLSX, or XLS format.');
    }
  };

  const runImport = async () => {
    if (rows.length === 0) return;
    setImporting(true);
    setResult(null);
    try {
      const res = await fetch(`/api/import/${entity}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows, mode, ...extraParams }),
      });
      const j = await res.json();
      if (!res.ok) {
        showToast('error', 'Import Failed', j.error || 'Server rejected import.');
      } else {
        setResult(j.data);
        showToast(
          j.data.failed > 0 ? 'warning' : 'success',
          'Import Complete',
          `${j.data.created} created, ${j.data.updated} updated, ${j.data.failed} failed.`
        );
        if (j.data.created > 0 || j.data.updated > 0) {
          onImported?.();
        }
      }
    } catch {
      showToast('error', 'Network Error', 'Failed to reach import API.');
    } finally {
      setImporting(false);
    }
  };

  const requiredCols = (template?.columns || []).filter((c) => c.required).map((c) => c.key);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={`Import ${template?.label || entity}`}
      wide
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={handleClose}>
            Close
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={rows.length === 0 || importing}
            onClick={runImport}
          >
            <Upload size={14} /> {importing ? 'Importing...' : `Import ${rows.length} Row${rows.length === 1 ? '' : 's'}`}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <div className={styles.card} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>1. Download Template</div>
            <div className={styles.muted}>
              Required columns: <strong>{requiredCols.join(', ') || '-'}</strong>
            </div>
          </div>
          <div className={styles.actionRow}>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => downloadTemplate('csv')}>
              <Download size={13} /> Sample CSV
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`} onClick={() => downloadTemplate('xlsx')}>
              <FileSpreadsheet size={13} /> Sample Excel
            </button>
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.field}>
            <label className={styles.label}>2. Upload CSV / Excel File (.csv, .xlsx, .xls)</label>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className={styles.input} onChange={handleFile} />
            {fileName && <span className={styles.muted}>{fileName} — {rows.length} rows detected</span>}
          </div>
          <div className={styles.field}>
            <label className={styles.label}>Duplicate Handling Mode</label>
            <select className={styles.select} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="upsert">Upsert (Create new & update existing)</option>
              <option value="create">Create Only (Skip existing)</option>
            </select>
          </div>
        </div>

        {rows.length > 0 && (
          <div>
            <div className={styles.muted} style={{ marginBottom: 6 }}>
              Preview (showing first {Math.min(rows.length, 8)} of {rows.length} rows)
            </div>
            <div className={styles.tableScroll} style={{ maxHeight: 240 }}>
              <table className={styles.table}>
                <thead>
                  <tr>{headers.slice(0, 10).map((h) => <th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.slice(0, 8).map((r, i) => (
                    <tr key={i}>
                      {headers.slice(0, 10).map((h) => <td key={h}>{String(r[h] ?? '')}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {result && (
          <div className={styles.card} style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              <span><strong>Total:</strong> {result.total}</span>
              <span style={{ color: 'var(--system-green)' }}><strong>Created:</strong> {result.created}</span>
              <span style={{ color: 'var(--brand-primary, #3E51A4)' }}><strong>Updated:</strong> {result.updated}</span>
              <span className={styles.muted}><strong>Skipped:</strong> {result.skipped}</span>
              <span style={{ color: result.failed > 0 ? 'var(--system-red)' : 'inherit' }}><strong>Failed:</strong> {result.failed}</span>
            </div>
            {result.errors?.length > 0 && (
              <div style={{ maxHeight: 160, overflowY: 'auto', fontSize: 12 }}>
                {result.errors.map((err, idx) => (
                  <div key={idx} style={{ color: 'var(--system-red)', padding: '2px 0' }}>
                    Row {err.row}: {err.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
