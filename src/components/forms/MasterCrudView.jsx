'use client';

import { useState, useEffect, useCallback } from 'react';
import { Edit2, Plus, Power, Upload } from 'lucide-react';
import DataTable from '@/components/tables/DataTable';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import Modal from '@/components/modals/Modal';
import ImportModal from '@/components/modals/ImportModal';
import { inferImportEntity } from '@/lib/constants/importTemplates';
import { useToast } from '@/components/common/WmsToastContext';
import styles from '@/components/layout/wms.module.css';

export default function MasterCrudView({
  title,
  subtitle,
  endpoint,
  columns,
  fields,
  defaultValues = {},
  lookups = {},
  wideModal = false,
  canDeactivate = true,
  extraRowActions = null,
  importEntity = undefined,
}) {
  const { showToast } = useToast();
  const resolvedImportEntity = importEntity === undefined ? inferImportEntity(endpoint) : importEntity;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(defaultValues);
  const [saving, setSaving] = useState(false);
  const [lookupData, setLookupData] = useState({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${endpoint}?limit=200`);
      const json = await res.json();
      if (res.ok) setRows(json.data?.items || []);
      else showToast('error', 'Load Failed', json.error || 'Could not load records.');
    } catch {
      showToast('error', 'Network Error', 'Failed to reach server.');
    } finally {
      setLoading(false);
    }
  }, [endpoint, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const entries = Object.entries(lookups);
    if (entries.length === 0) return;
    Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const r = await fetch(`${url}?limit=200`);
          const j = await r.json();
          return [key, j.data?.items || []];
        } catch {
          return [key, []];
        }
      })
    ).then((pairs) => setLookupData(Object.fromEntries(pairs)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setEditing(null);
    setForm({ ...defaultValues });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    const initial = { ...defaultValues };
    for (const f of fields) {
      const raw = row[f.name];
      if (raw && typeof raw === 'object' && raw._id) {
        initial[f.name] = raw._id;
      } else if (f.name.includes('.')) {
        const [a, b] = f.name.split('.');
        initial[f.name] = row[a]?.[b] ?? '';
      } else {
        initial[f.name] = raw ?? defaultValues[f.name] ?? '';
      }
    }
    setForm(initial);
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {};
      for (const f of fields) {
        const val = form[f.name];
        if (f.name.includes('.')) {
          const [a, b] = f.name.split('.');
          payload[a] = payload[a] || {};
          payload[a][b] = val;
        } else if (f.type === 'number') {
          payload[f.name] = val === '' ? 0 : Number(val);
        } else if (f.type === 'checkbox') {
          payload[f.name] = Boolean(val);
        } else {
          payload[f.name] = val;
        }
      }
      const url = editing ? `${endpoint}/${editing._id}` : endpoint;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', 'Save Failed', json.error || 'Please check form values.');
      } else {
        showToast('success', editing ? 'Record Updated' : 'Record Created', `${title} saved successfully.`);
        setModalOpen(false);
        loadData();
      }
    } catch {
      showToast('error', 'Network Error', 'Could not save record.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (row) => {
    const next = row.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await fetch(`${endpoint}/${row._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        showToast('success', `Marked ${next}`, 'Record status updated.');
        loadData();
      } else {
        const j = await res.json();
        showToast('error', 'Failed', j.error || 'Could not update status.');
      }
    } catch {
      showToast('error', 'Error', 'Failed to update status.');
    }
  };

  const allColumns = [
    ...columns,
    {
      header: 'Status',
      accessorKey: 'status',
      cell: ({ getValue }) => <StatusBadge status={getValue() || 'Active'} />,
    },
    {
      header: 'Actions',
      id: 'actions',
      enableSorting: false,
      cell: ({ row }) => (
        <div className={styles.actionRow}>
          {extraRowActions && extraRowActions(row.original)}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
            onClick={() => openEdit(row.original)}
            title="Edit"
          >
            <Edit2 size={13} /> Edit
          </button>
          {canDeactivate && (
            <button
              type="button"
              className={`${styles.btn} ${row.original.status === 'Active' ? styles.btnDanger : styles.btnSuccess} ${styles.btnSm}`}
              onClick={() => toggleStatus(row.original)}
              title={row.original.status === 'Active' ? 'Deactivate' : 'Activate'}
            >
              <Power size={13} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {resolvedImportEntity && (
              <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setImportOpen(true)}>
                <Upload size={15} /> Import
              </button>
            )}
            <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={openCreate}>
              <Plus size={16} /> Add New
            </button>
          </>
        }
      />

      <DataTable data={rows} columns={allColumns} loading={loading} exportName={resolvedImportEntity || title} />

      {resolvedImportEntity && (
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          entity={resolvedImportEntity}
          onImported={loadData}
        />
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${title}` : `New ${title}`}
        wide={wideModal}
        footer={
          <>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="master-crud-form" className={`${styles.btn} ${styles.btnPrimary}`} disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create'}
            </button>
          </>
        }
      >
        <form id="master-crud-form" onSubmit={handleSubmit} className={wideModal ? styles.formGrid3 : styles.formGrid}>
          {fields.map((f) => {
            const opts = f.lookup ? lookupData[f.lookup] || [] : f.options || [];
            if (f.type === 'checkbox') {
              return (
                <label key={f.name} className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={Boolean(form[f.name])}
                    onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.checked }))}
                  />
                  <span>{f.label}</span>
                </label>
              );
            }
            return (
              <div key={f.name} className={`${styles.field} ${f.full ? styles.formFull : ''}`}>
                <label className={styles.label}>
                  {f.label}
                  {f.required && <span className={styles.required}>*</span>}
                </label>
                {f.type === 'select' ? (
                  <select
                    className={styles.select}
                    value={form[f.name] ?? ''}
                    required={f.required}
                    onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                  >
                    <option value="">Select {f.label}</option>
                    {opts.map((o) =>
                      typeof o === 'string' ? (
                        <option key={o} value={o}>{o}</option>
                      ) : (
                        <option key={o._id || o.value} value={o._id || o.value}>
                          {f.optionLabel ? f.optionLabel(o) : o.label || (o.code ? `${o.code} — ${o.name}` : o.name)}
                        </option>
                      )
                    )}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea
                    className={styles.textarea}
                    value={form[f.name] ?? ''}
                    onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                    placeholder={f.placeholder || ''}
                  />
                ) : (
                  <input
                    type={f.type || 'text'}
                    step={f.step || (f.type === 'number' ? 'any' : undefined)}
                    className={styles.input}
                    value={form[f.name] ?? ''}
                    required={f.required}
                    onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                    placeholder={f.placeholder || ''}
                  />
                )}
              </div>
            );
          })}
        </form>
      </Modal>
    </>
  );
}
