import React from 'react';
import { MessageSquareWarning, CircleSlash } from 'lucide-react';
import StatusBadge from './StatusBadge';
import ProvisionalBadge from './ProvisionalBadge';
import { fmtDate, fmtDateTime } from '../lib/format';
import { dsrOutlet } from '../lib/labels';
import { dsrTimeline, EVENT_LABELS } from '../lib/dsrDetail';

// "No DSR" tag shown next to the workflow status wherever a declaration is listed.
export const NoDsrTag = ({ className = '' }) => (
  <span className={`badge bg-sky-50 font-semibold uppercase tracking-wide text-sky-800 ring-1 ring-inset ring-sky-200 ${className}`}>
    <CircleSlash className="h-3 w-3" aria-hidden="true" /> No DSR
  </span>
);

const Meta = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-helper text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-table font-medium text-slate-900">{children || '—'}</dd>
  </div>
);

// Read-only view of a No DSR declaration (DsrView hands declarations here): no amounts, lines or documents; the reason is its Final Remarks.
const NoDsrView = ({ data, correctionHint }) => {
  const { record } = data;
  const outlet = dsrOutlet(record) || {};
  const outletCode = [outlet.outletCode, outlet.wbs].filter(Boolean).join(' · ');
  const timeline = dsrTimeline(record);
  return (
    <div className="space-y-5">
      {record.status === 'SENT_BACK' && (
        <div role="note" className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <MessageSquareWarning className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-body font-semibold">Declaration sent back</div>
            <div className="mt-0.5 text-helper text-amber-800">{record.sentBackBy?.name ? `By ${record.sentBackBy.name} · ` : ''}{fmtDateTime(record.sentBackAt)}</div>
            {record.sendBackReason && <p className="mt-2 whitespace-pre-line break-words text-body text-slate-900">{record.sendBackReason}</p>}
            {correctionHint && <p className="mt-2 text-helper">{correctionHint}</p>}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-sky-200">
        <div className="flex flex-wrap items-center gap-2 border-b border-sky-100 bg-sky-50/70 px-4 py-3">
          <NoDsrTag />
          <StatusBadge status={record.status} />
          <span className="text-helper text-slate-600">No DSR was filled for this day. No amounts; never sent to SAP; not part of any total.</span>
        </div>
        <div className="px-4 py-3">
          <h4 className="text-helper font-semibold text-slate-500">Reason (Final Remarks)</h4>
          <p className="mt-1 whitespace-pre-line break-words text-body text-slate-900" data-testid="no-dsr-reason">{record.finalRemarks || '—'}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 md:grid-cols-3">
          <Meta label="Business date">{fmtDate(record.businessDate)}</Meta>
          <Meta label="Outlet">
            <span className="block">{outlet.outletName || outletCode}</span>
            {outlet.outletName && outletCode && <span className="block text-helper font-normal text-slate-500">{outletCode}</span>}
            <ProvisionalBadge outlet={outlet} />
          </Meta>
          <Meta label={record.status === 'APPROVED' ? 'Approved' : 'Submitted'}>
            {record.status === 'APPROVED'
              ? `${fmtDateTime(record.approvedAt)}${record.approvedBy?.name ? ` · ${record.approvedBy.name}` : ''}`
              : `${fmtDateTime(record.submittedAt)}${record.submittedBy?.name ? ` · ${record.submittedBy.name}` : ''}`}
          </Meta>
        </dl>
      </div>

      {timeline.length > 0 && (
        <section>
          <h4 className="mb-2 text-body font-semibold text-slate-900">History</h4>
          <ol className="space-y-1.5">
            {timeline.map((e, i) => (
              <li key={`${e.event}-${i}`} className="text-table text-slate-700">
                <span className="font-medium text-slate-900">{EVENT_LABELS[e.event] || e.event}</span>
                <span className="text-slate-500"> · {fmtDateTime(e.at)}{e.by ? ` · ${e.by}` : ''}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
};

export default NoDsrView;
