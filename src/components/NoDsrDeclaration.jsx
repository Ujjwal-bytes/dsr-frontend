import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleSlash, Send, Trash2, CheckCircle2 } from 'lucide-react';
import API from '../lib/api';
import { useNotify } from './Notifications';
import NoDsrView, { NoDsrTag } from './NoDsrView';
import StatusBadge from './StatusBadge';
import { errMsg, fmtDate, isoDay } from '../lib/format';
import { makerActions, reasonProblem, NO_DSR_REASON_MAX } from '../lib/noDsr';

// DSR Entry, new form: "Mark as No DSR" for a day that has no DSR yet. Asks for the reason (saved as Final Remarks) and submits the declaration
// for the Corporate Checker's approval. `confirmDiscard()` resolves false when the maker keeps unsaved entries on the form.
export const MarkNoDsrButton = ({ outletId, outletName, businessDate, disabled, confirmDiscard, onDeclared }) => {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const mark = async () => {
    if (confirmDiscard && !(await confirmDiscard())) return;
    const reason = await notify.confirm({
      title: 'Mark this day as No DSR?',
      message: `No DSR will be filled for ${outletName || 'this outlet'} on ${fmtDate(businessDate)}. Say why; the declaration goes to the Corporate Checker for approval. No amounts or documents are needed.`,
      input: { label: 'Reason (saved as Final Remarks)', placeholder: 'e.g. Outlet closed for renovation', maxLength: NO_DSR_REASON_MAX, required: true },
      confirmLabel: 'Submit No DSR',
    });
    if (!reason) return;
    setBusy(true);
    try {
      const res = await API.post('/dsr/no-dsr', { outletId, businessDate, reason });
      notify.success('No DSR declaration submitted for approval.');
      onDeclared(res.data.data);
    } catch (err) {
      notify.error(errMsg(err, 'Could not submit the No DSR declaration'));
    } finally {
      setBusy(false);
    }
  };
  return (
    // Small outline button, 24 px: it sits in the DSR form's section heading row at the heading's height
    <button type="button" className="btn-secondary h-6 shrink-0 gap-1.5 px-3 py-0" disabled={disabled || busy} onClick={mark} data-testid="mark-no-dsr"
      title="No DSR was filled for this day: record the reason instead of filling the form">
      <CircleSlash className="h-3.5 w-3.5" aria-hidden="true" /> {busy ? 'Submitting…' : 'Mark as No DSR'}
    </button>
  );
};

// DSR Entry, an opened No DSR declaration. Read-only, except a sent-back one: the maker edits the reason and resubmits, or discards it (the date is
// then free for a normal DSR).
const NoDsrDeclarationPage = ({ data, canWrite, exitTo, exitLabel, justDeclared, onChanged, onDiscarded }) => {
  const notify = useNotify();
  const { record } = data;
  const actions = canWrite ? makerActions(record) : [];
  const [reason, setReason] = useState(record.finalRemarks || '');
  const [busy, setBusy] = useState('');
  const [tried, setTried] = useState(false);
  const problem = reasonProblem(reason);

  const resubmit = async () => {
    setTried(true);
    if (problem) return;
    setBusy('resubmit');
    try {
      await API.put(`/dsr/${record._id}/no-dsr`, { reason: reason.trim() });
      notify.success('No DSR declaration resubmitted for approval.');
      onChanged('resubmitted');
    } catch (err) {
      notify.error(errMsg(err, 'Could not resubmit the declaration'));
      if (err?.response?.status === 409) onChanged();
    } finally {
      setBusy('');
    }
  };
  const discard = async () => {
    const ok = await notify.confirm({
      title: 'Discard this No DSR declaration?',
      message: `The declaration for ${fmtDate(record.businessDate)} is removed and you can enter a normal DSR for that day instead.`,
      confirmLabel: 'Discard declaration',
      danger: true,
    });
    if (!ok) return;
    setBusy('discard');
    try {
      await API.delete(`/dsr/${record._id}/no-dsr`);
      notify.success('No DSR declaration discarded. You can enter the DSR for this day now.');
      onDiscarded(isoDay(record.businessDate));
    } catch (err) {
      notify.error(errMsg(err, 'Could not discard the declaration'));
      if (err?.response?.status === 409) onChanged();
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="-mt-1 space-y-5 sm:-mt-2 lg:-mt-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Link to={exitTo} className="inline-flex items-center gap-1 rounded text-helper font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {exitLabel}
        </Link>
        <span className="h-4 w-px bg-slate-300" aria-hidden="true" />
        <h1 className="text-[1.375rem] leading-7 text-slate-900">No DSR declaration</h1>
        <span className="text-body text-slate-500">{fmtDate(record.businessDate)}</span>
        <NoDsrTag />
        <StatusBadge status={record.status} />
      </header>

      {justDeclared && record.status === 'SUBMITTED' && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-primary-200 bg-primary-50 px-4 py-3 text-primary-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
          <div className="text-body font-semibold">{justDeclared === 'resubmitted' ? 'Declaration resubmitted.' : 'Declaration submitted.'} It is waiting for the Corporate Checker&apos;s approval.</div>
        </div>
      )}

      <NoDsrView data={data} correctionHint={actions.length ? 'Edit the reason below and resubmit it, or discard the declaration and enter a DSR for this day instead.' : undefined} />

      {actions.length > 0 && (
        <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="no-dsr-edit">
          <h2 id="no-dsr-edit" className="text-section text-slate-900">Correct the declaration</h2>
          <div>
            <label className="label" htmlFor="no-dsr-reason">Reason (Final Remarks) <span className="text-rose-600" aria-hidden="true">*</span><span className="sr-only">(required)</span></label>
            <textarea id="no-dsr-reason" rows={3} className="input" value={reason} maxLength={NO_DSR_REASON_MAX} onChange={(e) => setReason(e.target.value)}
              aria-invalid={Boolean(tried && problem)} aria-describedby="no-dsr-reason-help" />
            <p id="no-dsr-reason-help" className={`mt-1 text-caption ${tried && problem ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
              {tried && problem ? problem : 'Say why no DSR was filled for this day.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={discard}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> {busy === 'discard' ? 'Discarding…' : 'Discard and enter a DSR'}
            </button>
            <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={resubmit}>
              <Send className="h-4 w-4" aria-hidden="true" /> {busy === 'resubmit' ? 'Resubmitting…' : 'Resubmit'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

export default NoDsrDeclarationPage;
