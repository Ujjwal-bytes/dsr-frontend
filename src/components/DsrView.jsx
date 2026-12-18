import React from 'react';
import { Paperclip, MessageSquareWarning, Trash2 } from 'lucide-react';
import StatusBadge from './StatusBadge';
import DownloadButton from './DownloadButton';
import DocumentMeta from './DocumentMeta';
import AddDocument from './AddDocument';
import { num, fmtDate, fmtDateTime } from '../lib/format';
import { dsrOutlet } from '../lib/labels';
import { dsrTimeline, excessShort, fiscalYearOf } from '../lib/dsrDetail';
import { groupDocuments, checkerDeletableIds } from '../lib/attachments';
import { revenueDocumentReferences, collectionNumberOf } from '../lib/dsrEntry';
import ProvisionalBadge from './ProvisionalBadge';
import { AdjustmentBoxView } from './AdjustmentBox';
import { boxOfRecord, shownBoxFields, gridCollectionRows } from '../lib/adjustmentBox';
import NoDsrView from './NoDsrView';
import { isNoDsr } from '../lib/noDsr';
import { PrintDsrButton } from './DsrPrint';
import { useAuth } from '../context/AuthContext';
import { canPrintDsr } from '../lib/dsrPrint';

const Meta = ({ label, children, className = '' }) => (
  <div className={`min-w-0 ${className}`}>
    <dt className="text-helper text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-table font-medium text-slate-900">{children || '—'}</dd>
  </div>
);

const SectionTitle = ({ children, aside }) => (
  <div className="mb-2 flex items-baseline justify-between gap-3">
    <h4 className="text-body font-semibold text-slate-900">{children}</h4>
    {aside && <span className="text-helper text-slate-500">{aside}</span>}
  </div>
);

const Row = ({ label, value, strong }) => (
  <div className={`flex items-baseline justify-between gap-6 px-4 py-2 text-table ${strong ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
    <span className="min-w-0">{label}</span>
    <span className="shrink-0 tabular-nums">{num(value)}</span>
  </div>
);

// Collection minus gross: the sign and the word ("Short") carry the meaning; colour only reinforces it.
export const ExcessShortValue = ({ value, className = '' }) => {
  const es = excessShort(value);
  return (
    <span className={`tabular-nums ${es.tone === 'short' ? 'text-rose-700' : es.tone === 'excess' ? 'text-primary-800' : 'text-slate-900'} ${className}`}>
      {es.v > 0 ? '+' : ''}{num(es.v)} <span className="text-helper font-medium">{es.word}</span>
    </span>
  );
};

// Read-only presentation of a DSR, shared by the maker's list, the checker's review and the viewer.
// Order follows how a DSR is checked: what needs attention, the totals that must agree, the breakdowns behind them, the evidence
// (documents, remarks) and finally the history. Revenue Document and Collection Number are always rendered, whatever the status.
// `correctionHint` (maker only) tells the reader what to do with a sent-back DSR. `onDocumentAdded(document)` offers "Add document" on a submitted or
// posted DSR to the users who may add one.
// `onDeleteDocument(document)` (checker): shows a delete icon on the documents the server allows (data.documentsDeletable; never the last Revenue Document).
const DsrView = ({ data, onDownload, onDocumentAdded, onDeleteDocument, correctionHint }) => {
  const { user } = useAuth();
  // A No DSR declaration has no figures, lines or documents: its own view.
  if (isNoDsr(data.record)) return <NoDsrView data={data} correctionHint={correctionHint} />;
  const { record, details = [], attachments = [], taxColumns = [] } = data;
  const deletable = onDeleteDocument ? checkerDeletableIds(data.documentsDeletable, attachments) : new Set();
  const hasItems = details.some((d) => d.itemCode);
  const outlet = dsrOutlet(record) || {};
  const outletCode = [outlet.outletCode, outlet.wbs].filter(Boolean).join(' · ');
  // System-generated references, read-only everywhere: any number of Revenue Document References, one Collection Number. The attached
  // files are listed under Documents, so a file name never stands in for a reference here.
  const revenueRefs = revenueDocumentReferences(record);
  const collectionNo = collectionNumberOf(record);
  const collections = record.collections || [];
  // Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment and Other Adjustment are listed in the Excess / Short & Adjustments box, not again under Collection; Total collection does not count them
  // (rule of 2026-12-11: no box field is in Total Collection).
  const gridCollections = gridCollectionRows(collections.map((c) => ({ ...c, key: c.modeKey })));
  // Only the adjustment fields with an amount (blank / 0 are not listed); none at all hides the box and its Total row.
  const box = shownBoxFields(boxOfRecord(record));
  const timeline = dsrTimeline(record);
  const cols = hasItems ? 6 : 5;
  const printable = canPrintDsr(user, record);

  return (
    <div className="space-y-6">
      {/* Print (Outlet Maker, Corporate Checker, Admin; submitted or later): renders nothing otherwise */}
      {printable && <div className="flex justify-end"><PrintDsrButton data={data} /></div>}
      {record.status === 'SENT_BACK' && (
        <div role="note" className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <MessageSquareWarning className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-body font-semibold">Returned for correction</div>
            <div className="mt-0.5 text-helper text-amber-800">
              {record.sentBackBy?.name ? `By ${record.sentBackBy.name} · ` : ''}{fmtDateTime(record.sentBackAt)}
            </div>
            {record.sendBackReason && <p className="mt-2 whitespace-pre-line break-words text-body text-slate-900">{record.sendBackReason}</p>}
            {correctionHint && <p className="mt-2 text-helper text-amber-900">{correctionHint}</p>}
          </div>
        </div>
      )}

      {/* The figures that must agree, then the record's identity */}
      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <dl className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3">
            <dt className="text-helper text-slate-500">Gross revenue</dt>
            <dd className="mt-0.5 text-section font-semibold tabular-nums text-slate-900">{num(record.grossRevenue)}</dd>
            <dd className="text-caption text-slate-500">Net {num(record.netRevenue)} + tax {num(record.totalTax)}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-helper text-slate-500">Total collection</dt>
            <dd className="mt-0.5 text-section font-semibold tabular-nums text-slate-900">{num(record.totalCollection)}</dd>
            <dd className="text-caption text-slate-500">{collections.length} collection mode{collections.length === 1 ? '' : 's'}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-helper text-slate-500">Excess / short</dt>
            <dd className="mt-0.5 text-section font-semibold"><ExcessShortValue value={record.excessShort} /></dd>
            <dd className="text-caption text-slate-500">Collection minus gross revenue</dd>
          </div>
        </dl>
        {/* 9 fields: 3 x 3 from md up, 2 columns on phones (the last one full width): no empty cells. SAP status is on the Admin SAP Postings page, not here. */}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 md:grid-cols-3">
          <Meta label="Status"><StatusBadge status={record.status} /></Meta>
          <Meta label="Business date">{fmtDate(record.businessDate)}</Meta>
          <Meta label="Outlet">
            <span className="block">{outlet.outletName || outletCode}</span>
            {outlet.outletName && outletCode && <span className="block text-helper font-normal text-slate-500">{outletCode}</span>}
            {(outlet.retired || outlet.provisionalLocation) && (
              <span className="mt-1 flex flex-wrap gap-1">
                {outlet.retired && <span className="badge bg-slate-100 font-medium text-slate-600">Outlet retired</span>}
                <ProvisionalBadge outlet={outlet} />
              </span>
            )}
          </Meta>
          {/* The WBS of this DSR: copied from the outlet when the DSR was created (read-only; it is what SAP receives). */}
          <Meta label="WBS">{record.outletWbs}</Meta>
          <Meta label="Business area">{record.businessAreaCode}</Meta>
          <Meta label={revenueRefs.length > 1 ? 'Revenue document refs' : 'Revenue document ref'}>
            {revenueRefs.length > 0 && revenueRefs.map((ref) => <span key={ref} className="block select-all">{ref}</span>)}
          </Meta>
          <Meta label="Collection number">{collectionNo && <span className="select-all">{collectionNo}</span>}</Meta>
          <Meta label="Fiscal year"><span data-testid="dsr-fiscal-year">{fiscalYearOf(record)}</span></Meta>
          {/* the 9th field spans both columns on phones (2 columns), so no empty cell is left */}
          <Meta label="Entered by" className="col-span-2 md:col-span-1">{record.createdBy?.name}</Meta>
        </dl>
      </div>

      <section>
        <SectionTitle aside={`${details.length} line${details.length === 1 ? '' : 's'}`}>Revenue</SectionTitle>
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[34rem] text-left">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Revenue head</th>
                {hasItems && <th className="th">Item</th>}
                <th className="th">GL</th>
                <th className="th">Tax</th>
                <th className="th text-right">Net amount</th>
                <th className="th text-right">Tax amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {details.length === 0 && (
                <tr><td className="td text-slate-500" colSpan={cols}>No revenue entered.</td></tr>
              )}
              {details.map((d) => (
                <tr key={d._id}>
                  <td className="td">
                    <span className="block font-medium text-slate-900">{d.revenueHead || d.revenueCode}</span>
                    {d.revenueHead && <span className="block text-caption text-slate-500">{d.revenueCode}</span>}
                  </td>
                  {hasItems && <td className="td">{d.itemCode ? `${d.itemName || ''} ` : ''}{d.itemCode && <span className="text-caption text-slate-500">{d.itemCode}</span>}</td>}
                  <td className="td text-slate-600">{d.glCode || '—'}</td>
                  <td className="td whitespace-nowrap text-slate-600">{d.taxCode} · {d.taxPercentage}%</td>
                  <td className="td text-right tabular-nums text-slate-900">{num(d.amount)}</td>
                  <td className="td text-right tabular-nums">{num(d.calculatedTax)}</td>
                </tr>
              ))}
            </tbody>
            {details.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50/70 font-semibold text-slate-900">
                <tr>
                  <td className="td align-top text-slate-900" colSpan={cols - 2}>Total</td>
                  <td className="td text-right tabular-nums text-slate-900">
                    <span className="block">{num(record.netRevenue)}</span>
                    <span className="block text-caption font-normal text-slate-500">Net revenue</span>
                  </td>
                  <td className="td text-right tabular-nums text-slate-900">
                    <span className="block">{num(record.totalTax)}</span>
                    <span className="block text-caption font-normal text-slate-500">Total tax</span>
                  </td>
                </tr>
                {/* Same figure as the Gross revenue card at the top */}
                <tr className="border-t border-slate-200">
                  <td className="td text-slate-900" colSpan={cols - 1}>Gross revenue (net + tax)</td>
                  <td className="td text-right tabular-nums text-slate-900" data-testid="revenue-gross-total">{num(record.grossRevenue)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section>
          <SectionTitle>Taxes</SectionTitle>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {taxColumns.length === 0 && <div className="px-4 py-2 text-table text-slate-500">No tax.</div>}
            {taxColumns.map((c) => <Row key={c.key} label={c.label} value={c.amount} />)}
            <Row label="Gross revenue" value={record.grossRevenue} strong />
          </div>
        </section>
        <section>
          <SectionTitle>Collection</SectionTitle>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {collections.length === 0 && <div className="px-4 py-2 text-table text-slate-500">No collection entered.</div>}
            {gridCollections.map((c) => <Row key={c.modeKey} label={c.modeLabel} value={c.amount} />)}
            <Row label="Total collection" value={record.totalCollection} strong />
          </div>
        </section>
      </div>

      {/* Manual Excess / Short, Rounding Off, Tips, Discounts / Complimentary, Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment, Other Adjustment (with its remark): one box, in that order */}
      <AdjustmentBoxView fields={box} />

      <section>
        <SectionTitle>Remarks</SectionTitle>
        <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2">
          <Meta label="Variation">
            {record.hasVariation ? 'Yes' : 'No'}
            {record.hasVariation && record.variationRemarks && <span className="mt-1 block whitespace-pre-line font-normal text-slate-700">{record.variationRemarks}</span>}
          </Meta>
          <Meta label="Final remarks">{record.finalRemarks && <span className="whitespace-pre-line font-normal text-slate-700">{record.finalRemarks}</span>}</Meta>
        </dl>
      </section>

      <section>
        <SectionTitle aside={`${attachments.length} attached`}>Documents</SectionTitle>
        {attachments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-table text-slate-500">No documents attached.</div>
        ) : (
          <div className="space-y-3">
            {groupDocuments(attachments).map((group) => (
              <div key={group.type}>
                <div className="mb-1.5 text-caption font-semibold text-slate-600">{group.label}{group.documents.length > 1 ? ` (${group.documents.length})` : ''}</div>
                <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                  {group.documents.map((a) => (
                    <li key={a._id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 text-table">
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-slate-800" title={a.originalName}>{a.originalName}</span>
                          <DocumentMeta document={a} />
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <DownloadButton name={a.originalName} onDownload={() => onDownload(a)} />
                        {deletable.has(String(a._id)) && (
                          <button type="button" className="btn-icon btn-touch text-rose-600" aria-label={`Delete ${a.originalName}`} title="Delete document" onClick={() => onDeleteDocument(a)}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {onDocumentAdded && <AddDocument key={record._id} record={record} onAdded={onDocumentAdded} />}
      </section>

      {timeline.length > 0 && (
        <section>
          <SectionTitle aside={record.resubmitCount ? `Resubmitted ${record.resubmitCount}×` : undefined}>History</SectionTitle>
          <ol className="relative ml-1.5 space-y-3 border-l border-slate-200 pl-5">
            {timeline.map((e, i) => (
              <li key={`${e.event}-${i}`} className="relative text-table">
                <span
                  className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${e.event === 'SENT_BACK' ? 'bg-amber-500' : e.event === 'POSTED' ? 'bg-primary-700' : 'bg-slate-300'}`}
                  aria-hidden="true"
                />
                <span className="font-medium text-slate-900">{e.label}</span>
                {e.by && <span className="text-slate-600"> by {e.by}</span>}
                <span className="block text-helper text-slate-500">{fmtDateTime(e.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
};

export default DsrView;
