import React, { useEffect, useState } from 'react';
import { Save, RotateCcw } from 'lucide-react';
import API from '../lib/api';
import { errMsg, fmtDateTime } from '../lib/format';
import { useNotify } from './Notifications';
import { Notice } from './MasterUI';
import CodePicker from './CodePicker';
import { customerOptions, glOptions, adjustmentDraftOf, adjustmentPayload, adjustmentChanged, adjustmentProblems, linkTypesOf } from '../lib/customerMaster';
import { POST_TO_OUTLET_HINT } from '../lib/postingTarget';
import IncompleteBadge from './IncompleteBadge';

// Collection Master → "Excess / Short, Rounding Off and Tips": the company-wide mapping of each DSR adjustment, with the same "Post to outlet customer" checkbox and
// Customer / GL pickers as a collection mode (2026-12-15): ticked = the outlet's customer; not ticked = a GL account or a customer, never both. None of them
// (Tips too since 2026-12-18, when Tips started to be sent to SAP) can be saved with nothing set; one saved that way earlier shows an "Incomplete" badge until
// it is filled. (mapping.glOnly, a GL-only mapping, is no longer sent by the server for any type.)
// One card per adjustment, saved separately (each is its own record on the server, with its own stale-save check). The Tips and Rounding Off links are copied into
// each DSR when it is saved; no DSR total reads them, and they are never collection modes.
const AdjustmentCard = ({ mapping, options, canUpdate, onSaved }) => {
  const notify = useNotify();
  const [draft, setDraft] = useState(adjustmentDraftOf(mapping));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  // Reset to the stored mapping only when it really changed (a save, or someone else's save on reload). A reload that returns the same data (React StrictMode
  // loads twice on mount, or a retry) must not wipe a choice already made on this card.
  useEffect(() => { setDraft(adjustmentDraftOf(mapping)); setError(''); setStale(false); }, [mapping.updatedAt, mapping.glCode, mapping.customerCode, mapping.postToOutletCustomer]);

  const gls = glOptions(options?.gls);
  const customers = customerOptions(options?.customers);
  const changed = adjustmentChanged(draft, mapping);
  const problems = adjustmentProblems(draft, mapping, { gls, customers });
  const problemOf = (field) => problems.find((p) => p.field === field)?.message;
  const base = `adj-${mapping.adjustmentType}`;
  const linkedText = mapping.postToOutletCustomer ? 'Post to outlet customer' : mapping.linkType === 'GL'
    ? `GL account ${mapping.glCode}${mapping.gl ? ` · ${mapping.gl.glName}` : ''}`
    : mapping.linkType === 'CUSTOMER' ? `Customer ${mapping.customerCode}${mapping.customer ? ` · ${mapping.customer.customerName}` : ''}` : 'Not set';

  const save = async () => {
    if (saving || problems.length || !changed) return;
    setSaving(true);
    setError('');
    try {
      await API.put(`/collection-modes/adjustment-mappings/${mapping.adjustmentType}`, { ...adjustmentPayload(draft), updatedAt: mapping.updatedAt || null });
      notify.success(`${mapping.label} mapping saved.`);
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'The mapping could not be saved.'));
      if (err?.response?.status === 409) setStale(true);
    } finally {
      setSaving(false);
    }
  };

  const ticked = draft.postToOutletCustomer === true;
  const types = linkTypesOf(mapping);
  const picker = ticked ? null : draft.linkType === 'GL'
    ? { field: 'glCode', options: gls, noun: 'GL account', help: 'From the GL Master.' }
    : draft.linkType === 'CUSTOMER' ? { field: 'customerCode', options: customers, noun: 'customer', help: 'From the Customer Master.' } : null;

  return (
    <section className="rounded-2xl border border-slate-200 p-4" aria-labelledby={`${base}-title`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id={`${base}-title`} className="text-body font-semibold text-slate-900">{mapping.label}</h3>
          {mapping.incomplete === true && <IncompleteBadge />}
        </div>
        <span className="text-caption text-slate-500">{mapping.updatedAt ? `Last saved ${fmtDateTime(mapping.updatedAt)}` : 'Not mapped yet'}</span>
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="error" title="Not saved">
            {error}
            {stale && <div className="mt-2"><button type="button" className="font-semibold underline" onClick={onSaved}>Discard my changes and reload the latest values</button></div>}
          </Notice>
        </div>
      )}
      {!canUpdate ? (
        <p className="mt-2 text-table text-slate-800">{linkedText}</p>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="flex items-start gap-2 text-table text-slate-800" htmlFor={`${base}-outlet`}>
            <input id={`${base}-outlet`} type="checkbox" className="mt-0.5 h-4 w-4" checked={ticked} aria-describedby={`${base}-outlet-help`}
              onChange={(e) => setDraft((d) => ({ ...d, postToOutletCustomer: e.target.checked }))} />
            <span>
              <span className="font-semibold">Post to outlet customer</span>
              <span id={`${base}-outlet-help`} className="block text-caption text-slate-500">{POST_TO_OUTLET_HINT}</span>
            </span>
          </label>
        {!ticked && (
        <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
          <fieldset>
            <legend className="label">Linked to <span className="text-rose-600" aria-hidden="true">*</span></legend>
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" role="radiogroup" aria-describedby={problemOf('linkType') ? `${base}-type-err` : undefined}>
              {types.map((t) => (
                <label key={t.value} className={`cursor-pointer rounded-full px-4 py-1.5 text-helper font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary-500 ${draft.linkType === t.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                  <input type="radio" name={`${base}-type`} value={t.value} className="sr-only" checked={draft.linkType === t.value} onChange={() => setDraft((d) => ({ ...d, linkType: t.value }))} />
                  {t.label}
                </label>
              ))}
            </div>
            {problemOf('linkType') && <p id={`${base}-type-err`} className="mt-1 text-caption text-slate-600">{problemOf('linkType')}</p>}
            {draft.linkType === 'NONE' && <p className="mt-1 text-caption text-slate-500">Not set: allowed for {mapping.label}, which is not sent to SAP.</p>}
          </fieldset>
          {picker && (
            <div className="min-w-0">
              <label className="label" htmlFor={`${base}-${picker.field}`}>{picker.noun === 'customer' ? 'Customer' : 'GL account'} <span className="text-rose-600" aria-hidden="true">*</span></label>
              <CodePicker
                id={`${base}-${picker.field}`}
                options={picker.options}
                value={draft[picker.field]}
                noun={picker.noun}
                clearable={false}
                invalid={Boolean(problemOf(picker.field)) && Boolean(draft[picker.field])}
                describedBy={`${base}-${picker.field}-help`}
                onChange={(code) => setDraft((d) => ({ ...d, [picker.field]: code }))}
              />
              <p id={`${base}-${picker.field}-help`} className={`mt-1 text-caption ${problemOf(picker.field) && draft[picker.field] ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
                {problemOf(picker.field) && draft[picker.field] ? problemOf(picker.field)
                  : mapping.glOnly ? `${picker.help} ${mapping.label} is never linked to a customer.` : `${picker.help} Saving replaces any ${picker.field === 'glCode' ? 'customer' : 'GL account'} link.`}
              </p>
            </div>
          )}
        </div>
        )}
        </div>
      )}
      {canUpdate && (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {changed && <button type="button" className="btn-secondary" disabled={saving} onClick={() => setDraft(adjustmentDraftOf(mapping))}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Undo changes</button>}
          <button type="button" className="btn-primary disabled:cursor-not-allowed disabled:opacity-50" disabled={!changed || saving || stale || problems.length > 0} onClick={save}>
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? 'Saving…' : `Save ${mapping.label}`}
          </button>
        </div>
      )}
    </section>
  );
};

const AdjustmentMappings = () => {
  const [state, setState] = useState({ loading: true, error: '', mappings: [], options: null, canUpdate: false });
  const load = async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const { mappings = [], options = null, canUpdate = false } = (await API.get('/collection-modes/adjustment-mappings')).data.data;
      setState({ loading: false, error: '', mappings, options, canUpdate });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: errMsg(err, 'The Excess / Short, Rounding Off and Tips mappings could not be loaded.') }));
    }
  };
  useEffect(() => { load(); }, []);

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="adj-heading">
      <h2 id="adj-heading" className="text-section font-semibold text-slate-900">Excess / Short, Rounding Off and Tips</h2>
      <p className="mt-1 text-helper text-slate-500">
        The same for the whole company. Each one either posts to the outlet&apos;s own customer (Post to outlet customer), or is linked to one GL account or one
        customer, never both. None can be saved with nothing set. Tips, Rounding Off (+) and Rounding Off (−) are posted to SAP on these accounts.
        These are not collection modes: they are never offered in a template or added to a DSR&apos;s collection, and they never change a DSR total.
        When a DSR is saved it keeps a copy of the Tips and Rounding Off GL, so a change here applies to DSRs saved from now on; submitted and posted DSRs keep theirs.
      </p>
      <div className="mt-4 space-y-4">
        {state.error && <Notice tone="error">{state.error} <button type="button" className="font-semibold underline" onClick={load}>Retry</button></Notice>}
        {state.loading && !state.mappings.length && <p className="text-helper text-slate-500">Loading…</p>}
        {state.mappings.map((m) => <AdjustmentCard key={m.adjustmentType} mapping={m} options={state.options} canUpdate={state.canUpdate} onSaved={load} />)}
      </div>
    </section>
  );
};

export default AdjustmentMappings;
