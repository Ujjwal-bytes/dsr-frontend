import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, RotateCcw, X, ArrowRight, Loader2, Send, RefreshCw, AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { PageHeader, EmptyState, LoadingState, ErrorState } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../components/Notifications';
import { usePagedList } from '../../lib/usePagedList';
import { noResultsTitle } from '../../lib/listQuery';
import API from '../../lib/api';
import { errMsg, fmtDate, fmtDateTimeIndia, num, STATUS_LABELS } from '../../lib/format';
import { dsrRecordLink } from '../../lib/adminDashboard';
import {
  SAP_LIST_STATUSES, SAP_STATUS_TONES, sapStatusOf, sapStatusLabel, parseSapQuery, sapSearch, sapApiParams, sapRangeError, prettyBody, attemptOutcome,
  retryHint, canRetrySap, SAP_PAUSED_BANNER, canMarkSapSent, needsCheckWarning, markSentError, sentTypes, attemptTone, attemptTrigger, canResumeSap,
  ATTEMPT_RESULTS, ATTEMPT_RESULT_TONES, attemptResultOf, attemptResultLabel, attemptBy, noResponseText, rowProblem,
  partsOf, partName, canRetryPart, canMarkPartSent, partNeedsCheckWarning, markPartSentError, partRetryToast, PART_STATUSES,
} from '../../lib/sapPostingsView';

// SAP Postings (Admin: SAP_READ; Retry, Mark as sent and Resume sending need SAP_RETRY). Every Verify & Post attempt, whether or not it posted the DSR:
// the posted DSRs and their SAP status, Reference (the DSR _id) and SAP document numbers, and the DSRs that SAP refused, that our check blocked or that
// did not reach SAP (Not posted: still Submitted, or sent back since). Each attempt shows who clicked Post, when, the payload (or, for a blocked one,
// the payload that would have been sent) and SAP's answer. Retry for FAILED / NEEDS_CHECK ones (it queues the DSR again for the backend's SAP worker);
// Mark as sent for NEEDS_CHECK ones found in SAP; Resume sending after a failed SAP login paused it.

export const SapStatusBadge = ({ status }) => (
  <span className={`badge whitespace-nowrap uppercase tracking-wide ${SAP_STATUS_TONES[status] || SAP_STATUS_TONES.NOT_SENT}`} data-sap-status={status}>
    {sapStatusLabel(status)}
  </span>
);

const Field = ({ label, children }) => (
  <label className="flex min-w-0 flex-col gap-1 text-helper text-slate-600">
    <span className="section-title">{label}</span>
    {children}
  </label>
);

const Code = ({ children, label }) => (
  <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3 text-caption leading-relaxed text-slate-100" aria-label={label}>{children}</pre>
);

export const ResultBadge = ({ result }) => (
  <span className={`badge whitespace-nowrap ${ATTEMPT_RESULT_TONES[result] || ATTEMPT_RESULT_TONES.UNREACHABLE}`} data-attempt-result={result}>{attemptResultLabel(result)}</span>
);

// Copies the text; the textarea fallback covers a browser without the Clipboard API (or that refuses it).
const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
};

// One attempt: its result, who clicked Post and when, the payload (as sent, or as it would have been sent) and SAP's answer, both shown in full.
const Attempt = ({ a }) => {
  const notify = useNotify();
  const result = attemptResultOf(a);
  const payload = a.requestPayload ? prettyBody(a.requestPayload) : '';
  const blocked = result === 'BLOCKED';
  const copy = async () => {
    if (await copyText(payload)) notify.success(`Payload of attempt ${a.attempt} copied.`);
    else notify.error('The payload could not be copied. Select it and copy it by hand.');
  };
  return (
    <li className="rounded-2xl border border-slate-200 p-4" data-testid="sap-attempt" data-attempt-result={result}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-body font-semibold text-slate-900" data-attempt-part={a.part || ''}>{a.part ? `${partName(a.part)} attempt` : 'Attempt'} {a.attempt}{attemptTrigger(a)}</div>
        <span className={`badge ${attemptTone(a)}`}>{attemptOutcome(a)}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-helper sm:grid-cols-4">
        <div className="min-w-0"><dt className="text-slate-500">{a.trigger === 'POST' ? 'Post clicked by' : 'Sent by'}</dt><dd className="break-words text-slate-900" data-testid="sap-attempt-by">{attemptBy(a)}</dd></div>
        <div><dt className="text-slate-500">When</dt><dd className="text-slate-900">{fmtDateTimeIndia(a.timestamp)}</dd></div>
        <div><dt className="text-slate-500">HTTP status</dt><dd className="text-slate-900">{a.httpStatus ?? '—'}</dd></div>
        <div><dt className="text-slate-500">Duration</dt><dd className="text-slate-900">{a.durationMs !== undefined ? `${a.durationMs} ms` : '—'}</dd></div>
        <div className="col-span-2 min-w-0"><dt className="text-slate-500">Reference {blocked ? 'that would have been sent' : 'sent'} (UUID)</dt><dd className="break-all font-mono text-slate-900">{a.uuid || '—'}</dd></div>
        {result === 'SENT' && <div className="col-span-2"><dt className="text-slate-500">Fiscal year</dt><dd className="text-slate-900">{a.fiscalYear || '—'}</dd></div>}
      </dl>
      {blocked && Array.isArray(a.blockers) && a.blockers.length > 0 ? (
        <div className="mt-2 text-helper text-orange-900" data-testid="sap-attempt-blockers">
          <p className="font-medium">Blocked before sending. Nothing was sent to SAP because:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{a.blockers.map((b) => <li key={b} className="break-words">{b}</li>)}</ul>
        </div>
      ) : a.errorMessage && (
        <p className={`mt-2 break-words text-helper ${result === 'REFUSED' ? 'font-medium text-rose-800' : 'text-rose-700'}`} data-testid="sap-attempt-message">
          {result === 'REFUSED' ? `SAP says: ${a.errorMessage}` : a.errorMessage}
        </p>
      )}
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="section-title">{blocked ? 'Payload that would have been sent' : 'Payload sent'}</span>
          {payload && (
            <button type="button" className="btn-ghost h-7 px-2 text-caption" onClick={copy} aria-label={`Copy payload of attempt ${a.attempt}`}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy payload
            </button>
          )}
        </div>
        {payload ? <Code label="Payload sent">{payload}</Code> : <p className="text-helper text-slate-500">No payload was stored for this attempt.</p>}
      </div>
      <div className="mt-3">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <span className="section-title">SAP response</span>
          {a.responseBody && a.responseContentType && <span className="text-caption text-slate-500">{a.responseContentType}{a.responseTruncated ? ' · cut at 4 MB' : ''}</span>}
        </div>
        {a.responseBody ? <Code label="SAP response">{prettyBody(a.responseBody)}</Code> : <p className="text-helper text-slate-500">{noResponseText(a)}</p>}
      </div>
    </li>
  );
};

// One part of a DSR posted part by part: its status, SAP document, attempts and what an Admin can do (Retry sends it again at once; Mark as sent
// records the number found in SAP, nothing is sent).
const PartCard = ({ record, part, enabled, onChanged }) => {
  const { hasPermission } = useAuth();
  const notify = useNotify();
  const [retrying, setRetrying] = useState(false);
  const [marking, setMarking] = useState(null);
  const [saving, setSaving] = useState(false);
  const lower = part.name.toLowerCase();
  const retry = async () => {
    setRetrying(true);
    try {
      const res = await API.post(`/sap-postings/${record._id}/retry`, { part: part.part });
      const toast = partRetryToast(res.data, part.part);
      notify[toast.tone](toast.message);
    } catch (e) {
      const body = e?.response?.data;
      if (body && body.sap) notify.error(partRetryToast(body, part.part).message);
      else notify.error(errMsg(e, `The ${lower} part could not be retried.`));
    } finally {
      setRetrying(false);
      onChanged();
    }
  };
  const markError = marking ? markPartSentError(marking, part.part) : '';
  const markSent = async (e) => {
    e.preventDefault();
    if (markError) return;
    setSaving(true);
    try {
      await API.post(`/sap-postings/${record._id}/mark-sent`, { part: part.part, docNumber: marking.docNumber.trim(), fiscalYear: marking.fiscalYear.trim() });
      notify.success(`${part.name} marked as sent to SAP.`);
      setMarking(null);
      onChanged();
    } catch (err) {
      notify.error(errMsg(err, `Could not mark the ${lower} part as sent.`));
    } finally {
      setSaving(false);
    }
  };
  return (
    <li className="rounded-2xl border border-slate-200 p-4" data-testid={`sap-part-${part.part}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-semibold text-slate-900">{part.name}</span>
        <SapStatusBadge status={part.status} />
        {part.legacy && <span className="text-caption text-slate-500">(posted together, before Lock)</span>}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-helper sm:grid-cols-4">
        <div className="min-w-0"><dt className="text-slate-500">Document</dt><dd className="break-all font-mono text-slate-900" data-testid={`sap-part-${part.part}-doc`}>{part.docNumber || '—'}</dd></div>
        <div><dt className="text-slate-500">Fiscal year</dt><dd className="text-slate-900">{part.fiscalYear || '—'}</dd></div>
        <div><dt className="text-slate-500">Attempts</dt><dd className="text-slate-900">{part.attempts || 0}</dd></div>
        <div><dt className="text-slate-500">Posted</dt><dd className="text-slate-900">{part.postedAt ? fmtDateTimeIndia(part.postedAt) : '—'}</dd></div>
      </dl>
      {part.status === 'NEEDS_CHECK' && <p role="alert" className="mt-2 break-words text-helper font-medium text-amber-900">{partNeedsCheckWarning(record, part)}</p>}
      {part.lastError && ['FAILED', 'NEEDS_CHECK'].includes(part.status) && <p className="mt-1 break-words text-helper text-rose-700">{part.lastError}</p>}
      {(canRetryPart(part, hasPermission) || canMarkPartSent(part, hasPermission)) && !part.legacy && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canRetryPart(part, hasPermission) && (
            <button type="button" className="btn-primary" onClick={retry} disabled={retrying || !enabled} aria-busy={retrying}
              title={enabled ? `Send the ${lower} part to SAP again now` : 'The SAP integration is switched off'}>
              {retrying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} {retrying ? 'Sending…' : `Retry ${lower}`}
            </button>
          )}
          {canMarkPartSent(part, hasPermission) && !marking && (
            <button type="button" className="btn-secondary" onClick={() => setMarking({ docNumber: '', fiscalYear: '' })} title="SAP posted it: enter SAP's document number (nothing is sent)">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark {lower} as sent
            </button>
          )}
        </div>
      )}
      {marking && (
        <form className="mt-3 space-y-3 rounded-xl border border-slate-200 p-3" onSubmit={markSent} aria-label={`Mark ${lower} as sent`} noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={`${part.name} document *`}>
              <input className="input font-mono" inputMode="numeric" maxLength={10} value={marking.docNumber} onChange={(e) => setMarking((m) => ({ ...m, docNumber: e.target.value }))} />
            </Field>
            <Field label="Fiscal year">
              <input className="input" inputMode="numeric" maxLength={4} value={marking.fiscalYear} onChange={(e) => setMarking((m) => ({ ...m, fiscalYear: e.target.value }))} />
            </Field>
          </div>
          {markError && <p className="text-helper text-rose-700" role="status">{markError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary" disabled={saving || Boolean(markError)} aria-busy={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />} Confirm: posted in SAP
            </button>
            <button type="button" className="btn-ghost" onClick={() => setMarking(null)} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}
    </li>
  );
};

export const SapDetailsPanel = ({ id, onClose, onChanged }) => {
  const { hasPermission } = useAuth();
  const notify = useNotify();
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [retrying, setRetrying] = useState(false);
  const [marking, setMarking] = useState(null); // the Mark as sent form: null = closed
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const res = await API.get(`/sap-postings/${id}`);
      setState({ loading: false, error: '', data: res.data.data });
    } catch (e) {
      setState({ loading: false, error: errMsg(e, 'Could not load this posting.'), data: null });
    }
  }, [id]);
  useEffect(() => { if (id) load(); }, [id, load]);
  useEffect(() => {
    if (!id) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, onClose]);
  if (!id) return null;

  const record = state.data?.record;
  const status = sapStatusOf(record);
  const parts = partsOf(record);
  const partChanged = async () => { await load(); onChanged(); };
  const retry = async () => {
    setRetrying(true);
    try {
      await API.post(`/sap-postings/${id}/retry`);
      notify.success('Queued for another SAP attempt. The SAP worker sends it within a minute.');
      await load();
      onChanged();
    } catch (e) {
      notify.error(errMsg(e, 'The retry could not be queued.'));
    } finally {
      setRetrying(false);
    }
  };

  const types = sentTypes(state.data?.attempts);
  const markError = marking ? markSentError(marking, types) : '';
  const markSent = async (e) => {
    e.preventDefault();
    if (markError) return;
    setSaving(true);
    try {
      await API.post(`/sap-postings/${id}/mark-sent`, { revenueDocNumber: marking.revenueDocNumber.trim(), collectionDocNumber: marking.collectionDocNumber.trim(), fiscalYear: marking.fiscalYear.trim() });
      notify.success('Marked as sent to SAP.');
      setMarking(null);
      await load();
      onChanged();
    } catch (err) {
      notify.error(errMsg(err, 'Could not mark this posting as sent.'));
    } finally {
      setSaving(false);
    }
  };
  const markField = (k) => (e) => setMarking((m) => ({ ...m, [k]: e.target.value }));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-forest-900/45" role="dialog" aria-modal="true" aria-label="SAP posting details" onClick={onClose}>
      <aside className="flex h-full w-full max-w-2xl flex-col bg-white shadow-overlay" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6">
          <div className="min-w-0">
            {record && <SapStatusBadge status={status} />}
            <h3 className="mt-2 text-section font-semibold text-slate-900">{record ? `${record.outletName || record.outletCode} · ${fmtDate(record.businessDate)}` : 'SAP posting'}</h3>
            {record && (
              <p className="mt-0.5 text-helper text-slate-500">
                {record.outletCode} · {record.status === 'POSTED' ? `posted ${fmtDateTimeIndia(record.postedAt)}` : record.status === 'PARTIALLY_POSTED' ? 'partially posted: one part is in SAP' : `not posted: the DSR is ${(STATUS_LABELS[record.status] || record.status || '').toLowerCase()}`}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={load} aria-label="Refresh" title="Refresh" className="btn-icon"><RefreshCw className="h-4 w-4" /></button>
            <button onClick={onClose} aria-label="Close details" title="Close" className="btn-icon"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto border-t border-slate-100 px-5 py-5 sm:px-6">
          {state.loading && !state.data && <LoadingState text="Loading the posting…" />}
          {state.error && <ErrorState message={state.error} onRetry={load} />}
          {record && (
            <>
              {parts.length > 0 ? (
                <>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-body sm:grid-cols-3">
                    <div className="col-span-2 min-w-0"><dt className="section-title">Reference in SAP (UUID = DSR id)</dt><dd className="break-all font-mono text-slate-900" data-testid="sap-reference">{record._id}</dd></div>
                    <div><dt className="section-title">Attempts</dt><dd className="text-slate-900">{state.data.attempts.length}</dd></div>
                    <div><dt className="section-title">Gross revenue</dt><dd className="text-slate-900">{num(record.grossRevenue)}</dd></div>
                    <div><dt className="section-title">Total collection</dt><dd className="text-slate-900">{num(record.totalCollection)}</dd></div>
                  </dl>
                  <div>
                    <div className="section-title mb-2">Parts (posted separately, same Reference)</div>
                    <ul className="space-y-3">{parts.map((p) => <PartCard key={p.part} record={record} part={p} enabled={Boolean(state.data.settings?.enabled)} onChanged={partChanged} />)}</ul>
                  </div>
                  <p className="text-helper text-slate-600">{retryHint(record)}</p>
                  {hasPermission('DSR_READ') && (
                    <div><Link to={dsrRecordLink(record)} className="btn-secondary" onClick={onClose}>Open this DSR <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link></div>
                  )}
                </>
              ) : (
              <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-body sm:grid-cols-3">
                <div className="col-span-2 min-w-0"><dt className="section-title">Reference in SAP (UUID = DSR id)</dt><dd className="break-all font-mono text-slate-900" data-testid="sap-reference">{record._id}</dd></div>
                <div className="min-w-0"><dt className="section-title">Revenue document</dt><dd className="break-all font-mono text-slate-900" data-testid="sap-revenue-document">{record.sapRevenueDocNumber || '—'}</dd></div>
                <div className="min-w-0"><dt className="section-title">Collection document</dt><dd className="break-all font-mono text-slate-900" data-testid="sap-collection-document">{record.sapCollectionDocNumber || '—'}</dd></div>
                <div><dt className="section-title">Fiscal year</dt><dd className="text-slate-900">{record.sapFiscalYear || '—'}</dd></div>
                <div><dt className="section-title">Attempts</dt><dd className="text-slate-900">{state.data.attempts.length}</dd></div>
                <div><dt className="section-title">Gross revenue</dt><dd className="text-slate-900">{num(record.grossRevenue)}</dd></div>
                <div><dt className="section-title">Total collection</dt><dd className="text-slate-900">{num(record.totalCollection)}</dd></div>
                <div><dt className="section-title">Sent at</dt><dd className="text-slate-900">{record.sapSentAt ? fmtDateTimeIndia(record.sapSentAt) : '—'}</dd></div>
              </dl>
              {status === 'NEEDS_CHECK' && (
                <div role="alert" className="flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900" data-testid="sap-needs-check">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-1 text-body">
                    <p className="font-semibold">{needsCheckWarning(record)}</p>
                    {record.sapLastError && <p className="break-words text-helper">{record.sapLastError}</p>}
                  </div>
                </div>
              )}
              {record.sapLastError && status === 'FAILED' && (
                <div role="alert" className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <p className="min-w-0 break-words text-body" data-testid="sap-last-error">{record.sapLastError}</p>
                </div>
              )}
              {retryHint(record) && <p className="text-helper text-slate-600">{retryHint(record)}</p>}
              <div className="flex flex-wrap gap-2">
                {canRetrySap(record, hasPermission) && (
                  <button type="button" className="btn-primary" onClick={retry} disabled={retrying || !state.data.settings?.enabled} aria-busy={retrying}
                    title={state.data.settings?.enabled ? 'Queue this DSR for another SAP attempt' : 'The SAP integration is switched off'}>
                    {retrying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />} Retry
                  </button>
                )}
                {canMarkSapSent(record, hasPermission) && !marking && (
                  <button type="button" className="btn-secondary" onClick={() => setMarking({ revenueDocNumber: '', collectionDocNumber: '', fiscalYear: '' })}
                    title="SAP posted it: enter SAP's document numbers (nothing is sent)">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark as sent
                  </button>
                )}
                {hasPermission('DSR_READ') && (
                  <Link to={dsrRecordLink(record)} className="btn-secondary" onClick={onClose}>Open this DSR <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                )}
              </div>

              {marking && (
                <form className="space-y-3 rounded-2xl border border-slate-200 p-4" onSubmit={markSent} aria-label="Mark as sent" noValidate>
                  <p className="text-helper text-slate-600">Enter the document numbers SAP shows for Reference {record._id}. Nothing is sent to SAP.</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label={`Revenue document${types.includes('R') ? ' *' : ''}`}>
                      <input className="input font-mono" inputMode="numeric" maxLength={10} value={marking.revenueDocNumber} onChange={markField('revenueDocNumber')} />
                    </Field>
                    <Field label={`Collection document${types.includes('C') ? ' *' : ''}`}>
                      <input className="input font-mono" inputMode="numeric" maxLength={10} value={marking.collectionDocNumber} onChange={markField('collectionDocNumber')} />
                    </Field>
                    <Field label="Fiscal year">
                      <input className="input" inputMode="numeric" maxLength={4} value={marking.fiscalYear} onChange={markField('fiscalYear')} />
                    </Field>
                  </div>
                  {markError && <p className="text-helper text-rose-700" role="status">{markError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className="btn-primary" disabled={saving || Boolean(markError)} aria-busy={saving}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />} Confirm: posted in SAP
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setMarking(null)} disabled={saving}>Cancel</button>
                  </div>
                </form>
              )}

              </>
              )}
              {state.data.preview && (
                <div>
                  <div className="section-title mb-2">Payload preview (nothing sent yet)</div>
                  {state.data.preview.problems.length > 0 && (
                    <ul className="mb-2 list-disc space-y-1 pl-5 text-helper text-rose-700">{state.data.preview.problems.map((p) => <li key={p} className="break-words">{p}</li>)}</ul>
                  )}
                  <Code label="Payload preview">{prettyBody(state.data.preview.payload)}</Code>
                </div>
              )}
              {status === 'NOT_POSTED' && (
                <div role="note" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-body text-rose-900" data-testid="sap-not-posted">
                  Not posted: SAP has not posted this DSR (refused, blocked or not reached). The DSR is {(STATUS_LABELS[record.status] || record.status || '').toLowerCase()}; once the cause is fixed the checker can post it again.
                </div>
              )}
              {state.data.attempts.length > 0 && (
                <div>
                  <div className="section-title mb-2">Attempts (newest first)</div>
                  <ul className="space-y-3">{state.data.attempts.map((a) => <Attempt key={a._id} a={a} />)}</ul>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

const SapPostings = () => {
  const { hasPermission } = useAuth();
  const notify = useNotify();
  const [resuming, setResuming] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const applied = useMemo(() => parseSapQuery(searchParams), [searchKey]);
  const [selected, setSelected] = useState(null);
  const invalidRange = sapRangeError(applied.fromDate, applied.toDate);
  const list = usePagedList('/sap-postings', { baseParams: sapApiParams(applied), limit: 25, initialSearch: applied.search, enabled: !invalidRange });
  const counts = list.extra.counts || {};
  const settings = list.extra.settings;
  const outlets = list.extra.outlets || [];

  // ?open=<id> (the header bell): show that posting's details once, then drop the parameter.
  const openParam = searchParams.get('open');
  useEffect(() => {
    if (!openParam) return;
    setSelected(openParam);
    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
  }, [openParam]);

  // After a failed SAP login (HTTP 401) nothing is sent to SAP, Verify & Post included, until an Admin resumes it (once the credentials are fixed).
  const resume = async () => {
    setResuming(true);
    try {
      await API.post('/sap-postings/resume');
      notify.success('Sending to SAP resumed.');
    } catch (e) {
      notify.error(errMsg(e, 'Sending could not be resumed.'));
    } finally {
      setResuming(false);
      list.reload();
    }
  };

  const update = (patch) => setSearchParams(sapSearch({ ...applied, ...patch }), { replace: true });
  const set = (k) => (e) => update({ [k]: e.target.value });
  const reset = () => { list.setSearch(''); setSearchParams(new URLSearchParams(), { replace: true }); };

  // Refresh by itself while something is on its way to SAP, so PENDING / SENDING -> SENT shows without a reload.
  const anyPending = list.records.some((r) => ['PENDING', 'SENDING'].includes(r.sapStatus) || partsOf(r).some((p) => p.status === 'SENDING'));
  useEffect(() => {
    if (!anyPending) return undefined;
    const timer = setInterval(list.reload, 10000);
    return () => clearInterval(timer);
  }, [anyPending, list.reload]);

  const columns = [
    { header: 'Outlet', sortKey: 'outletCode', sortLabel: 'outlet code', wrap: true, cell: (r) => <div className="min-w-[9rem]"><div className="font-medium text-slate-900">{r.outletName || r.outletCode}</div><div className="text-caption text-slate-500">{r.outletCode}</div></div> },
    { header: 'Business date', sortKey: 'businessDate', cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.businessDate)}</span> },
    { header: 'Reference (DSR id)', cell: (r) => <span className="font-mono text-caption">{r._id}</span> },
    {
      header: 'Status', sortKey: 'sapStatus', sortLabel: 'SAP status',
      cell: (r) => (
        <div className="space-y-0.5">
          <SapStatusBadge status={r.sapStatus} />
          {partsOf(r).map((p) => (
            <div key={p.part} className="whitespace-nowrap text-caption text-slate-600" data-testid={`sap-row-part-${p.part}`}>{p.name}: {sapStatusLabel(p.status)}</div>
          ))}
          {r.sapStatus === 'NOT_POSTED' && <div className="text-caption text-slate-500">DSR {(STATUS_LABELS[r.status] || r.status || '').toLowerCase()}</div>}
        </div>
      ),
    },
    { header: 'SAP documents', cell: (r) => <span className="block font-mono text-helper leading-snug">{r.sapRevenueDocNumber || r.sapCollectionDocNumber ? <>{r.sapRevenueDocNumber || '—'}<br />{r.sapCollectionDocNumber || '—'}</> : '—'}</span> },
    { header: 'Attempts', align: 'right', cell: (r) => r.attemptCount || '—' },
    {
      header: 'Last attempt',
      wrap: true,
      cell: (r) => (
        <div className="min-w-[10rem] max-w-[15rem] space-y-0.5" data-testid="sap-last-attempt">
          {r.lastAttempt ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <ResultBadge result={r.lastAttempt.inProgress ? 'IN_PROGRESS' : r.lastAttempt.result} />
              <span className="whitespace-nowrap text-caption text-slate-500">{fmtDateTimeIndia(r.lastAttempt.at)}</span>
            </div>
          ) : <span className="text-helper text-slate-400">No attempt</span>}
          {rowProblem(r) && <p className={`break-words text-helper ${r.sapStatus === 'NEEDS_CHECK' ? 'text-amber-900' : 'text-rose-700'}`}>{rowProblem(r)}</p>}
        </div>
      ),
    },
    {
      header: 'Details',
      align: 'right',
      cell: (r) => (
        <button className="btn-icon h-8 w-8" onClick={() => setSelected(r._id)} aria-label={`View SAP posting of ${r.outletCode} ${fmtDate(r.businessDate)}`} title="View details">
          <Eye className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="SAP Postings"
          subtitle="Every post attempt (Revenue and Collection separately, or Verify & Post before Lock), posted or not: status, reference (the DSR id), SAP revenue and collection documents, and the payload and SAP's answer of each attempt. Times are India time."
          actions={<button type="button" className="btn-secondary" onClick={list.reload}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh</button>}
        />

        {settings && !settings.enabled && (
          <div role="note" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-body text-amber-900">
            The SAP integration is switched off (SAP_ENABLED is not true). Posted DSRs are marked Not sent and nothing is sent to SAP.
          </div>
        )}
        {settings && settings.enabled && !settings.configured && (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-body text-rose-800">
            The SAP settings are incomplete, so every attempt fails: {settings.problems.join('; ')}.
          </div>
        )}
        {settings && settings.paused && (
          <div role="alert" className="flex gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900" data-testid="sap-paused">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-body">
              <p className="font-semibold">{SAP_PAUSED_BANNER}</p>
              <p className="mt-1 text-helper">Nothing is sent to SAP, the checker's posts included, until an Admin resumes sending (or retries a failed posting){settings.pausedSince ? `. Paused since ${fmtDateTimeIndia(settings.pausedSince)}` : ''}.</p>
            </div>
            {canResumeSap(settings, hasPermission) && (
              <button type="button" className="btn-secondary shrink-0 self-start" onClick={resume} disabled={resuming} aria-busy={resuming}>
                {resuming ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />} Resume sending
              </button>
            )}
          </div>
        )}
        {settings && settings.mockEnabled && (
          <div role="note" className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-helper text-slate-600">Test mode: the mock SAP endpoint is enabled on this server.</div>
        )}

        <div className="flex flex-wrap gap-2" aria-label="Postings by status">
          <button type="button" className={`badge ${!applied.status ? 'bg-forest-900 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => update({ status: '' })}>All</button>
          {SAP_LIST_STATUSES.map((s) => (
            <button key={s} type="button" onClick={() => update({ status: applied.status === s ? '' : s })}
              className={`badge ${applied.status === s ? 'ring-2 ring-inset ring-forest-900' : ''} ${SAP_STATUS_TONES[s]}`}>
              {sapStatusLabel(s)} · {counts[s] ?? 0}
            </button>
          ))}
        </div>

        <section className="card p-4 sm:p-5" aria-label="Filters">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
            <Field label="Status">
              <select className="select" value={applied.status} onChange={set('status')}>
                <option value="">All statuses</option>
                {SAP_LIST_STATUSES.map((s) => <option key={s} value={s}>{sapStatusLabel(s)}</option>)}
              </select>
            </Field>
            <Field label="Attempt result">
              <select className="select" value={applied.result} onChange={set('result')} title="DSRs with at least one attempt of this result">
                <option value="">All results</option>
                {ATTEMPT_RESULTS.map((r) => <option key={r} value={r}>{attemptResultLabel(r)}</option>)}
              </select>
            </Field>
            {['revenueStatus', 'collectionStatus'].map((k) => (
              <Field key={k} label={k === 'revenueStatus' ? 'Revenue part' : 'Collection part'}>
                <select className="select" value={applied[k]} onChange={set(k)} title="DSRs whose part has this status (a DSR posted before Lock: its SAP status)">
                  <option value="">All</option>
                  {PART_STATUSES.map((st) => <option key={st} value={st}>{sapStatusLabel(st)}</option>)}
                </select>
              </Field>
            ))}
            <Field label="Outlet">
              <select className="select" value={applied.outletCode} onChange={set('outletCode')}>
                <option value="">All outlets</option>
                {(applied.outletCode && !outlets.includes(applied.outletCode) ? [applied.outletCode, ...outlets] : outlets).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </Field>
            <Field label="From (business date)">
              <input type="date" className="input" value={applied.fromDate} max={applied.toDate || undefined} onChange={set('fromDate')} />
            </Field>
            <Field label="To (business date)">
              <input type="date" className="input" value={applied.toDate} min={applied.fromDate || undefined} onChange={set('toDate')} />
            </Field>
            <div className="flex items-end">
              <button type="button" className="btn-ghost text-helper" onClick={reset}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset filters</button>
            </div>
          </div>
          {invalidRange && <p className="mt-3 text-helper font-medium text-rose-700" role="alert">{invalidRange}</p>}
        </section>

        <DataTable
          title="Postings"
          subtitle={list.sort ? 'Sorted by the selected column' : 'Latest first (posted, or the newest attempt of a DSR not posted)'}
          columns={columns}
          data={invalidRange ? [] : list.records}
          loading={list.loading}
          error={list.error ? `Could not load the SAP postings: ${list.error}` : ''}
          onRetry={list.reload}
          searchValue={list.search}
          onSearchChange={list.setSearch}
          pagination={list.pagination}
          onPageChange={list.setPage}
          sort={list.sort}
          onSort={list.setSort}
          pageSizeOptions={[25, 50, 100]}
          onPageSizeChange={list.setPageSize}
          empty={<EmptyState className="h-60" icon={Send} title={list.search.trim() ? noResultsTitle(list.search) : 'No SAP postings or attempts for these filters'} text={invalidRange || 'Try a wider date range or clear a filter.'} />}
          emptyText="No SAP postings or attempts for these filters"
        />
      </div>
      <SapDetailsPanel id={selected} onClose={() => setSelected(null)} onChanged={list.reload} />
    </>
  );
};

export default SapPostings;
