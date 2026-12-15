import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Store, Settings } from 'lucide-react';
import API from '../../lib/api';
import { useNotify } from '../../components/Notifications';
import StatusBadge from '../../components/StatusBadge';
import { PageHeader } from '../../components/ui';
import ExportButton from '../../components/ExportButton';
import DataTable from '../../components/DataTable';
import { ListToolbar, RowActions, FormSection, Field, Notice, ListEmpty, CellStack, ACTIONS_COL } from '../../components/MasterUI';
import { shortList, emptyKind, MASTER_PAGE_SIZES } from '../../lib/masterView';
import { usePagedList } from '../../lib/usePagedList';
import { useAuth } from '../../context/AuthContext';
import Modal from '../../components/Modal';
import { errMsg } from '../../lib/format';
import { outletLabel } from '../../lib/labels';
import { findTaxColumnOverlaps, overlapMessage } from '../../lib/tax';
// Revenue Document Reference / Collection Number: never required to submit (the Maker cannot enter them; the server skips them too).
import { SYSTEM_GENERATED_KEYS } from '../../lib/dsrEntry';
import { TEMPLATE_ADJUSTMENT_SWITCHES, isAdjustmentMode, switchOn, switchAvailable, switchPatch } from '../../lib/templateAdjustments';

const DEFAULT_FIELDS = [
  { fieldKey: 'businessDate', label: 'Business Date', required: true, visible: true, order: 1 },
  { fieldKey: 'collectionNumber', label: 'Collection Number', required: false, visible: true, order: 2 },
  { fieldKey: 'revenueDocumentRef', label: 'Revenue Document', required: false, visible: true, order: 3 },
  { fieldKey: 'hasVariation', label: 'Variation', required: true, visible: true, order: 4 },
  { fieldKey: 'variationRemarks', label: 'Variation Remarks', required: false, visible: true, order: 5 },
  { fieldKey: 'finalRemarks', label: 'Final Remarks', required: false, visible: true, order: 6 },
];
// Fields whose visibility / requirement is fixed by business rules and cannot be changed in a template.
const LOCKED_FIELDS = ['businessDate', 'hasVariation', 'variationRemarks'];
// Readable name of a header field (a template can rename the label shown on the DSR; this is what the field IS).
const FIELD_NAMES = Object.fromEntries(DEFAULT_FIELDS.map((f) => [f.fieldKey, f.label]));

const EMPTY_FORM = {
  templateCode: '',
  templateName: '',
  type: 'CUSTOM',
  isDefault: false,
  status: 'ACTIVE',
  fields: DEFAULT_FIELDS,
  layout: { revenueHeads: [], taxColumns: [], collectionModes: [], showTips: false, showDiscounts: false, showExcessShort: false, showRoundingOff: false },
};

const keyOf = (label) => label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);

// Admin screen for DSR layouts. A layout only configures existing application fields and master-driven values.
// Saving a changed layout creates a new template version; DSRs keep the version they were created with.
// Copying a template brings only the modes that can still be offered (no master yet: all of them).
const selectableModes = (modes, options) => modes
  .filter((m) => !options.length || options.some((o) => o.collectionCode === m.key && o.status === 'ACTIVE'))
  .map((m) => ({ ...m }));

const TemplateManager = () => {
  const notify = useNotify();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('TEMPLATE_CREATE');
  const canUpdate = hasPermission('TEMPLATE_UPDATE');
  const canReadOutlets = hasPermission('OUTLET_READ');
  const [loadError, setLoadError] = useState('');
  // The table: server-side search (template code / name, or an outlet: finds the template it uses), status filter, sort and paging.
  const list = usePagedList('/templates', { limit: MASTER_PAGE_SIZES[0] });
  const [templates, setTemplates] = useState([]); // every template by name, for the Copy from and Assign to outlet choices
  const [outlets, setOutlets] = useState([]);
  const [heads, setHeads] = useState([]);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState(null); // template being edited, or {} for a new one
  const [modeOptions, setModeOptions] = useState([]); // the Collection Master (empty until it is loaded: modes are then typed as before)
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [assign, setAssign] = useState(null); // { outletId, templateId }
  const [assigning, setAssigning] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setLoadError('');
      // Outlets fill the "Assigned outlets" column (when the role may read them); revenue heads are only needed by the editor, so a
      // read-only user is never refused the template list because of a lookup it does not use.
      const [t, o, h, c] = await Promise.all([
        API.get('/templates', { params: { limit: 100, sort: 'templateName' } }),
        canReadOutlets ? API.get('/outlets', { params: { limit: 200 } }) : null,
        canCreate || canUpdate ? API.get('/revenue-heads', { params: { limit: 200, status: 'ACTIVE' } }) : null,
        canCreate || canUpdate ? API.get('/collection-modes/options') : null,
      ]);
      setTemplates(t.data.data.records);
      setOutlets(o ? o.data.data.records : []);
      setHeads(h ? h.data.data.records : []);
      setModeOptions(c ? c.data.data.records : []);
    } catch (err) {
      setLoadError(errMsg(err, 'Failed to load templates'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const openCreate = () => { setEditing({}); setForm(EMPTY_FORM); setFormError(''); };
  // New template pre-filled from an existing one (fields, revenue heads, tax columns, collection modes), so nothing is retyped.
  const copyFrom = (id) => {
    const src = templates.find((t) => t._id === id);
    if (!src) { setForm((f) => ({ ...EMPTY_FORM, templateCode: f.templateCode, templateName: f.templateName })); return; }
    setForm((f) => ({
      ...f,
      fields: src.fields.length ? src.fields.map((x) => ({ ...x })) : DEFAULT_FIELDS,
      layout: {
        revenueHeads: [...(src.layout?.revenueHeads || [])],
        taxColumns: (src.layout?.taxColumns || []).map((c) => ({ ...c, revenueHeads: [...c.revenueHeads] })),
        collectionModes: selectableModes(src.layout?.collectionModes || [], modeOptions),
        showTips: Boolean(src.layout?.showTips),
        showDiscounts: Boolean(src.layout?.showDiscounts),
        showExcessShort: Boolean(src.layout?.showExcessShort),
        showRoundingOff: Boolean(src.layout?.showRoundingOff),
      },
    }));
  };
  const openEdit = (t) => {
    setEditing(t);
    setForm({
      templateCode: t.templateCode, templateName: t.templateName, type: t.type, isDefault: t.isDefault, status: t.status,
      fields: t.fields.length ? t.fields : DEFAULT_FIELDS,
      layout: {
        revenueHeads: t.layout?.revenueHeads || [],
        taxColumns: t.layout?.taxColumns || [],
        collectionModes: t.layout?.collectionModes || [],
        showTips: Boolean(t.layout?.showTips),
        showDiscounts: Boolean(t.layout?.showDiscounts),
        showExcessShort: Boolean(t.layout?.showExcessShort),
        showRoundingOff: Boolean(t.layout?.showRoundingOff),
      },
    });
    setFormError('');
  };

  const setLayout = (patch) => setForm((f) => ({ ...f, layout: { ...f.layout, ...patch } }));
  const setField = (key, patch) => setForm((f) => ({ ...f, fields: f.fields.map((x) => (x.fieldKey === key ? { ...x, ...patch } : x)) }));
  const toggleHead = (code) => {
    const has = form.layout.revenueHeads.includes(code);
    setLayout({
      revenueHeads: has ? form.layout.revenueHeads.filter((c) => c !== code) : [...form.layout.revenueHeads, code],
      taxColumns: has ? form.layout.taxColumns.map((c) => ({ ...c, revenueHeads: c.revenueHeads.filter((h) => h !== code) })) : form.layout.taxColumns,
    });
  };
  const patchCol = (i, patch) => setLayout({ taxColumns: form.layout.taxColumns.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) });
  const patchMode = (i, patch) => setLayout({ collectionModes: form.layout.collectionModes.map((m, idx) => (idx === i ? { ...m, ...patch } : m)) });

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (form.layout.revenueHeads.length === 0) { setFormError('Select at least one Revenue Head.'); return; }
    if (form.layout.collectionModes.length === 0) { setFormError('Add at least one Collection Mode.'); return; }
    const overlaps = findTaxColumnOverlaps(form.layout.taxColumns);
    if (overlaps.length) { setFormError(overlapMessage(overlaps)); return; }
    const assigned = editing._id && form.status === 'INACTIVE' && editing.status !== 'INACTIVE'
      ? outlets.filter((o) => (o.templateId?._id || o.templateId) === editing._id && o.status === 'ACTIVE') : [];
    if (assigned.length) {
      // Blocked (the server refuses it too): these outlets could not start a DSR with an inactive assigned template.
      await notify.confirm({
        title: 'This template cannot be deactivated',
        message: `${assigned.length} active outlet(s) are assigned to it. Reassign them to another template first. Existing DSRs keep their own template snapshot.`,
        details: assigned.map((o) => (o.wbs ? `${o.outletCode} · ${o.wbs}` : o.outletCode)),
        alertOnly: true,
      });
      return;
    }
    setSaving(true);
    try {
      const body = {
        templateName: form.templateName, type: form.type, isDefault: form.isDefault, fields: form.fields,
        layout: {
          ...form.layout,
          collectionModes: form.layout.collectionModes.map((m) => ({ key: m.key || keyOf(m.label), label: m.label })),
          taxColumns: form.layout.taxColumns.map((c) => ({ ...c, key: c.key || keyOf(c.label) })),
        },
      };
      if (editing._id) await API.put(`/templates/${editing._id}`, { ...body, status: form.status });
      else await API.post('/templates', { ...body, templateCode: form.templateCode });
      notify.success(editing._id ? 'Template saved.' : 'Template created.');
      setEditing(null);
      load();
      list.reload();
    } catch (err) {
      setFormError(errMsg(err, 'Saving the template failed'));
    } finally {
      setSaving(false);
    }
  };

  const doAssign = async (e) => {
    e.preventDefault();
    if (assigning) return;
    setAssigning(true);
    try {
      await API.post('/templates/assign-outlet', assign);
      notify.success('Template assigned. New DSRs for this outlet will use it.');
      setAssign(null);
      load();
      list.reload();
    } catch (err) {
      notify.error(errMsg(err, 'Assignment failed'));
    } finally {
      setAssigning(false);
    }
  };

  const outletsOn = (t) => outlets.filter((o) => (o.templateId?._id || o.templateId) === t._id);

  const outletName = (o) => o.outletName || o.outletCode;
  const outletKey = (o) => (o.wbs ? `${o.outletCode} · ${o.wbs}` : o.outletCode);

  const filtered = emptyKind({ search: list.search, status: list.status }) === 'filtered';
  const clearFilters = () => { list.setSearch(''); list.setStatus(''); };
  const columns = [
    {
      header: 'Template', sortKey: 'templateName', sortLabel: 'template name', wrap: true, className: 'min-w-[13rem] pl-4 sm:pl-5',
      cell: (t) => (
        <div className="flex items-start gap-2">
          <CellStack primary={t.templateName} secondary={t.templateCode} mono />
          {t.isDefault && <span className="badge shrink-0 bg-primary-50 text-primary-800 ring-1 ring-inset ring-primary-200">Default</span>}
        </div>
      ),
    },
    { header: 'Version', sortKey: 'version', cell: (t) => <span className="tabular-nums">v{t.version}</span> },
    {
      header: 'Layout',
      cell: (t) => {
        const heads = t.layout?.revenueHeads?.length || 0;
        const modes = t.layout?.collectionModes?.length || 0;
        return (
          <>
            <div className="text-slate-800">{heads} revenue {heads === 1 ? 'head' : 'heads'}</div>
            <div className="mt-0.5 flex items-center gap-2 text-caption text-slate-500">
              {modes} collection {modes === 1 ? 'mode' : 'modes'}
              {(!heads || !modes) && <span className="badge bg-amber-50 text-amber-800" title="DSRs cannot be entered until heads and modes are configured">Incomplete</span>}
            </div>
          </>
        );
      },
    },
    {
      header: 'Assigned outlets', wrap: true, className: 'min-w-[12rem] max-w-[22rem]',
      cell: (t) => {
        const assigned = outletsOn(t);
        if (!canReadOutlets) return <span className="text-slate-400" title="Your role cannot view outlets">—</span>;
        return assigned.length
          ? <div title={assigned.map(outletKey).join(', ')}><CellStack primary={shortList(assigned.map(outletName), 2)} secondary={`${assigned.length} ${assigned.length === 1 ? 'outlet' : 'outlets'}`} /></div>
          : <span className="text-slate-500">{t.isDefault ? 'All outlets without a template' : 'Not assigned'}</span>;
      },
    },
    { header: 'Status', sortKey: 'status', cell: (t) => <StatusBadge status={t.status} /> },
    ...(canUpdate ? [{
      header: <span className="sr-only">Actions</span>,
      className: ACTIONS_COL,
      cell: (t) => <RowActions label={t.templateName} primary={{ label: 'Configure', icon: Settings, onClick: () => openEdit(t), ariaLabel: `Configure template ${t.templateCode}` }} />,
    }] : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Template Master"
        subtitle="A template defines an outlet’s DSR layout. Each DSR keeps the version it was created with, so editing a template never changes past DSRs."
        actions={<>
          <ExportButton path="/templates" filters={{ search: list.search, status: list.status, sort: list.sort }} fallbackName="Templates.xlsx" />
          {canUpdate && <button type="button" className="btn-secondary" onClick={() => setAssign({ outletId: '', templateId: '' })}><Store className="h-4 w-4" aria-hidden="true" /> Assign to outlet</button>}
          {canCreate && <button type="button" className="btn-primary" onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" /> Add template</button>}
        </>}
      />

      <section className="card overflow-hidden" aria-label="Templates">
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Search template or outlet"
          searchHint="Searches template code and name, and outlet code, name and WBS (an outlet finds the template it uses)"
          status={list.status}
          onStatus={list.setStatus}
          onClear={clearFilters}
          total={list.error ? undefined : list.pagination.total}
          loading={list.loading && list.records.length === 0}
        />
        <DataTable
          className=""
          scrollClassName="min-h-[16rem] md:max-h-[calc(100vh-17rem)]"
          columns={columns}
          data={list.records}
          loading={list.loading || (loading && !loadError)}
          keepRowsWhileLoading
          error={list.error || loadError}
          onRetry={() => { load(); list.reload(); }}
          pagination={list.pagination}
          onPageChange={list.setPage}
          sort={list.sort}
          onSort={list.setSort}
          pageSizeOptions={MASTER_PAGE_SIZES}
          onPageSizeChange={list.setPageSize}
          empty={<ListEmpty filtered={filtered} search={list.search} noun="templates" onClear={clearFilters} onCreate={canCreate ? openCreate : undefined} createLabel="Add template" />}
        />
      </section>

      <Modal
        isOpen={Boolean(editing)}
        onClose={() => !saving && setEditing(null)}
        title={editing?._id ? `Configure template · ${editing.templateCode}` : 'New template'}
        maxWidth="max-w-4xl"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
            <button type="submit" form="template-form" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save template'}</button>
          </>
        }
      >
        <form id="template-form" onSubmit={save} className="space-y-7">
          {formError && <Notice tone="error" title="The template was not saved">{formError}</Notice>}
          {editing?._id && (
            <Notice tone="info">
              Changing fields or layout saves this as <strong>version {editing.version + 1}</strong>. Existing DSRs keep version {editing.version} and are not affected.
            </Notice>
          )}

          <FormSection title="Template" columns={3}>
            <Field id="t-code" label="Template code" required hint={editing?._id ? 'Codes cannot be changed after creation.' : undefined}>
              {(props) => <input {...props} className="input font-mono uppercase" required disabled={Boolean(editing?._id)} value={form.templateCode} onChange={(e) => setForm({ ...form, templateCode: e.target.value })} />}
            </Field>
            <div className="sm:col-span-2">
              <Field id="t-name" label="Template name" required>
                {(props) => <input {...props} className="input" required value={form.templateName} onChange={(e) => setForm({ ...form, templateName: e.target.value })} />}
              </Field>
            </div>
            {editing?._id && (
              <Field id="t-status" label="Status">
                {(props) => (
                  <select {...props} className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                )}
              </Field>
            )}
            <label className={`flex items-center gap-2 text-body text-slate-700 ${editing?._id ? 'sm:col-span-2 sm:pt-6' : 'sm:col-span-3'}`}>
              <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} /> Default template (used by outlets without one)
            </label>
          </FormSection>

          {!editing?._id && templates.length > 0 && (
            <FormSection columns={1}>
              <Field id="t-copy" label="Start from an existing template" hint="Copies its header fields, revenue heads, tax columns and collection modes. You can change anything before saving.">
                {(props) => (
                  <select {...props} className="select" defaultValue="" onChange={(e) => copyFrom(e.target.value)}>
                    <option value="">Blank template</option>
                    {templates.map((t) => <option key={t._id} value={t._id}>{t.templateName} ({t.layout?.revenueHeads?.length || 0} heads, {t.layout?.collectionModes?.length || 0} modes)</option>)}
                  </select>
                )}
              </Field>
            </FormSection>
          )}

          <FormSection title="Header fields" description="Business Date and the Variation rule are fixed by business rules." columns={1}>
            <div className="overflow-x-auto rounded-control border border-slate-200">
              <table className="w-full text-left">
                <thead className="bg-slate-50"><tr><th scope="col" className="th pl-4">Field</th><th scope="col" className="th">Label on the DSR</th><th scope="col" className="th text-center">Visible</th><th scope="col" className="th text-center">Required to submit</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {form.fields.map((f) => {
                    const locked = LOCKED_FIELDS.includes(f.fieldKey);
                    const name = FIELD_NAMES[f.fieldKey] || f.fieldKey;
                    return (
                      <tr key={f.fieldKey}>
                        <td className="td whitespace-nowrap pl-4 font-medium text-slate-800" title={f.fieldKey}>{name}{locked && <span className="ml-2 text-caption font-normal text-slate-500">Fixed</span>}</td>
                        <td className="td min-w-[10rem]"><input aria-label={`${name} label`} className="input py-1.5" value={f.label} onChange={(e) => setField(f.fieldKey, { label: e.target.value })} /></td>
                        <td className="td text-center"><input type="checkbox" aria-label={`${name} visible`} disabled={locked} checked={f.visible !== false} onChange={(e) => setField(f.fieldKey, { visible: e.target.checked })} /></td>
                        <td className="td text-center">
                          {SYSTEM_GENERATED_KEYS.includes(f.fieldKey)
                            ? <span className="text-caption text-slate-500" title="Generated by the system, so the Outlet Maker cannot fill it">System</span>
                            : <input type="checkbox" aria-label={`${name} required`} disabled={locked} checked={f.required === true} onChange={(e) => setField(f.fieldKey, { required: e.target.checked })} />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </FormSection>

          <FormSection title={`Revenue heads · ${form.layout.revenueHeads.length} of ${heads.length} selected`} description="Tax on each head always comes from its Tax Code in the Revenue Head master." columns={1}>
            {heads.length > 0 && (
              <div className="flex gap-4">
                <button type="button" className="text-helper font-semibold text-primary-800 hover:underline" onClick={() => setLayout({ revenueHeads: heads.map((h) => h.revenueCode) })}>Select all</button>
                <button type="button" className="text-helper font-semibold text-slate-600 hover:underline" onClick={() => setLayout({ revenueHeads: [], taxColumns: form.layout.taxColumns.map((c) => ({ ...c, revenueHeads: [] })) })}>Clear</button>
              </div>
            )}
            {heads.length === 0 && <Notice tone="warning">No active Revenue Heads exist. Create them under Masters → Revenue Heads first.</Notice>}
            {heads.length > 0 && (
              <div className="grid max-h-56 gap-0.5 overflow-y-auto rounded-control border border-slate-200 p-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {heads.map((h) => (
                  <label key={h.revenueCode} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-helper text-slate-700 hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5" checked={form.layout.revenueHeads.includes(h.revenueCode)} onChange={() => toggleHead(h.revenueCode)} />
                    <span className="min-w-0">{h.revenueHead} <span className="font-mono text-caption text-slate-400">{h.revenueCode}</span></span>
                  </label>
                ))}
              </div>
            )}
          </FormSection>

          <FormSection title="Tax columns" description="Display grouping only: each Revenue Head can be in one tax column, and tax itself is never changed by columns." columns={1}>
            {form.layout.taxColumns.map((c, i) => (
              <div key={i} className="rounded-control border border-slate-200 p-3">
                <div className="flex items-center gap-2">
                  <input aria-label="Tax column label" required className="input py-1.5" placeholder="e.g. GST on Food" value={c.label} onChange={(e) => patchCol(i, { label: e.target.value })} />
                  <button type="button" className="btn-icon btn-touch shrink-0" aria-label="Remove tax column" title="Remove tax column" onClick={() => setLayout({ taxColumns: form.layout.taxColumns.filter((_, idx) => idx !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {form.layout.revenueHeads.map((code) => {
                    const takenBy = form.layout.taxColumns.find((o, idx) => idx !== i && o.revenueHeads.includes(code));
                    return (
                      <label key={code} className={`inline-flex items-center gap-1.5 font-mono text-helper ${takenBy ? 'text-slate-400' : 'text-slate-700'}`} title={takenBy ? `Already in "${takenBy.label || 'another column'}". A head can belong to only one tax column.` : undefined}>
                        <input type="checkbox" disabled={Boolean(takenBy) && !c.revenueHeads.includes(code)} checked={c.revenueHeads.includes(code)} onChange={() => patchCol(i, { revenueHeads: c.revenueHeads.includes(code) ? c.revenueHeads.filter((h) => h !== code) : [...c.revenueHeads, code] })} /> {code}
                      </label>
                    );
                  })}
                  {form.layout.revenueHeads.length === 0 && <span className="text-helper text-slate-500">Select revenue heads first.</span>}
                </div>
              </div>
            ))}
            <div><button type="button" className="btn-secondary btn-touch px-3.5 py-2" onClick={() => setLayout({ taxColumns: [...form.layout.taxColumns, { key: '', label: '', revenueHeads: [] }] })}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add tax column</button></div>
          </FormSection>

          <FormSection
            title={`Collection modes · ${modeOptions.length > 0 ? form.layout.collectionModes.filter((m) => !isAdjustmentMode(m.key)).length : form.layout.collectionModes.length}`}
            description={modeOptions.length > 0 ? 'Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment and Other Adjustment are switched on or off under Excess / Short & Adjustments below.' : undefined}
            columns={1}
          >
            {(modeOptions.length > 0 ? form.layout.collectionModes.filter((m) => !isAdjustmentMode(m.key)) : form.layout.collectionModes).length === 0 && <p className="text-helper text-slate-500">No collection modes yet. Add each payment mode the outlet settles with, or copy an existing template above.</p>}
            {modeOptions.length > 0 ? (
              <>
                {form.layout.collectionModes.some((m) => !isAdjustmentMode(m.key)) && (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {form.layout.collectionModes.filter((m) => !isAdjustmentMode(m.key)).map((m) => {
                      const master = modeOptions.find((o) => o.collectionCode === m.key);
                      return (
                        <li key={m.key} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 px-3 py-1.5 text-table text-slate-800">
                          <span className="min-w-0 truncate">{master ? master.collectionName : m.label}{master?.status === 'ACTIVE' ? '' : <span className="ml-2 text-caption text-slate-500">{master ? 'Inactive: not offered' : 'Not in the Collection Master'}</span>}</span>
                          <button type="button" className="btn-icon btn-touch shrink-0" aria-label={`Remove ${m.label}`} title={`Remove ${m.label}`} onClick={() => setLayout({ collectionModes: form.layout.collectionModes.filter((x) => x.key !== m.key) })}><Trash2 className="h-3.5 w-3.5" /></button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="max-w-sm">
                  <label className="label" htmlFor="t-add-mode">Add collection mode</label>
                  <select id="t-add-mode" className="select" value="" onChange={(e) => { const o = modeOptions.find((x) => x.collectionCode === e.target.value); if (o) setLayout({ collectionModes: [...form.layout.collectionModes, { key: o.collectionCode, label: o.collectionName }] }); }}>
                    <option value="">Select from the Collection Master</option>
                    {modeOptions.filter((o) => o.status === 'ACTIVE' && !isAdjustmentMode(o.collectionCode) && !form.layout.collectionModes.some((m) => m.key === o.collectionCode)).map((o) => <option key={o.collectionCode} value={o.collectionCode}>{o.collectionName}</option>)}
                  </select>
                </div>
              </>
            ) : (<>
            {form.layout.collectionModes.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {form.layout.collectionModes.map((m, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input aria-label="Collection mode label" required className="input py-1.5" placeholder="e.g. Cash" value={m.label} onChange={(e) => patchMode(i, { label: e.target.value, key: editing?._id && m.key ? m.key : keyOf(e.target.value) })} />
                    <button type="button" className="btn-icon btn-touch shrink-0" aria-label="Remove collection mode" title="Remove collection mode" onClick={() => setLayout({ collectionModes: form.layout.collectionModes.filter((_, idx) => idx !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
            <div><button type="button" className="btn-secondary btn-touch px-3.5 py-2" onClick={() => setLayout({ collectionModes: [...form.layout.collectionModes, { key: '', label: '' }] })}><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add collection mode</button></div>
            </>)}
          </FormSection>

          <FormSection
            title="Excess / Short & Adjustments"
            description="Tick the fields the DSR's Excess / Short & Adjustments box shows for outlets on this template. Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment and Other Adjustment are collection modes: ticking one adds it to this template. No field of the box is part of Total Collection."
            columns={1}
          >
              <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2" aria-label="Fields shown in the Excess / Short & Adjustments box" data-testid="template-adjustment-switches">
                {TEMPLATE_ADJUSTMENT_SWITCHES.map((sw) => {
                  const on = switchOn(form.layout, sw);
                  const { available, reason } = switchAvailable(form.layout, sw, modeOptions);
                  return (
                    <li key={sw.id} data-switch={sw.id}>
                      <label className={`flex items-start gap-2 text-body ${available ? 'text-slate-700' : 'text-slate-400'}`}>
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={on}
                          disabled={!available}
                          onChange={(e) => setLayout(switchPatch(form.layout, sw, e.target.checked, modeOptions))}
                        />
                        <span>
                          {sw.label}
                          {sw.code && <span className="block text-caption text-slate-500">{available ? 'Collection mode · not in Total Collection' : reason}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
          </FormSection>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(assign)}
        onClose={() => !assigning && setAssign(null)}
        title="Assign template to outlet"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setAssign(null)} disabled={assigning}>Cancel</button>
            <button type="submit" form="assign-form" className="btn-primary" disabled={assigning}>{assigning ? 'Assigning…' : 'Assign template'}</button>
          </>
        }
      >
        {assign && (
          <form id="assign-form" onSubmit={doAssign}>
            <FormSection columns={1}>
              <Field id="a-outlet" label="Outlet" required>
                {(props) => (
                  <select {...props} className="select" required value={assign.outletId} onChange={(e) => setAssign({ ...assign, outletId: e.target.value })}>
                    <option value="">Select outlet…</option>
                    {outlets.map((o) => <option key={o._id} value={o._id}>{outletLabel(o)}</option>)}
                  </select>
                )}
              </Field>
              <Field id="a-template" label="Template" required hint="An outlet has one active template. DSRs already created are not changed.">
                {(props) => (
                  <select {...props} className="select" required value={assign.templateId} onChange={(e) => setAssign({ ...assign, templateId: e.target.value })}>
                    <option value="">Select template…</option>
                    {templates.filter((t) => t.status === 'ACTIVE').map((t) => <option key={t._id} value={t._id}>{t.templateName} (v{t.version})</option>)}
                  </select>
                )}
              </Field>
            </FormSection>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default TemplateManager;
