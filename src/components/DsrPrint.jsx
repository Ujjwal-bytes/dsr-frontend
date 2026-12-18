import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APP_NAME, LOGO_SRC } from '../config/brand';
import { num, fmtDate, fmtDateTime } from '../lib/format';
import { dsrOutlet } from '../lib/labels';
import { dsrTimeline, excessShort } from '../lib/dsrDetail';
import { groupDocuments } from '../lib/attachments';
import { boxOfRecord, shownBoxFields, gridCollectionRows } from '../lib/adjustmentBox';
import { canPrintDsr, signedText, sapDocNumbers, printPageCss } from '../lib/dsrPrint';

const statusText = (s) => String(s || '').replace(/_/g, ' ');

// The printed DSR (A4 portrait, black and white). Rendered into <body> beside the app only while printing; the print stylesheet in index.css
// hides everything else (sidebar, header, dialogs, buttons, bell, toasts). Table rows never split across pages and table headers repeat.
export const DsrPrintSheet = React.forwardRef(({ data, printedBy, printedAt }, ref) => {
  const { record, details = [], attachments = [], taxColumns = [] } = data;
  const outlet = dsrOutlet(record) || {};
  const outletCode = [outlet.outletCode, outlet.wbs].filter(Boolean).join(' · ');
  const collections = gridCollectionRows((record.collections || []).map((c) => ({ ...c, key: c.modeKey })));
  const box = shownBoxFields(boxOfRecord(record));
  const es = excessShort(record.excessShort);
  const sap = sapDocNumbers(record);
  const timeline = dsrTimeline(record);

  return (
    <div className="dsr-print" ref={ref} data-testid="dsr-print">
      <style>{printPageCss(printedBy, printedAt)}</style>
      <header className="dp-head">
        <div className="dp-brand">
          <img src={LOGO_SRC} alt="" width={36} height={36} />
          <span>{APP_NAME}</span>
        </div>
        <h1>Daily Sales Report</h1>
      </header>
      <dl className="dp-meta">
        <div><dt>Outlet</dt><dd>{outlet.outletName || outletCode || '—'}{outlet.outletName && outletCode ? ` (${outletCode})` : ''}</dd></div>
        <div><dt>Business date</dt><dd>{fmtDate(record.businessDate)}</dd></div>
        <div><dt>Status</dt><dd>{statusText(record.status)}</dd></div>
        <div><dt>Template</dt><dd>{record.templateSnapshot?.templateName || '—'}</dd></div>
      </dl>

      <section>
        <h2>Revenue</h2>
        <table>
          <thead><tr><th>Revenue head</th><th>Tax code</th><th className="num">Net amount</th><th className="num">Tax</th></tr></thead>
          <tbody>
            {details.length === 0 && <tr><td colSpan={4}>No revenue entered.</td></tr>}
            {details.map((d) => (
              <tr key={d._id}>
                <td>{d.revenueHead || d.revenueCode}{d.revenueHead && d.revenueCode ? ` (${d.revenueCode})` : ''}{d.itemCode ? ` · ${d.itemName || ''} ${d.itemCode}` : ''}</td>
                <td>{d.taxCode}{d.taxPercentage !== undefined && d.taxPercentage !== null ? ` · ${d.taxPercentage}%` : ''}</td>
                <td className="num">{num(d.amount)}</td>
                <td className="num">{num(d.calculatedTax)}</td>
              </tr>
            ))}
            <tr className="dp-total"><td colSpan={2}>Net revenue</td><td className="num">{num(record.netRevenue)}</td><td className="num">{num(record.totalTax)}</td></tr>
            {taxColumns.map((c) => (
              <tr key={c.key} className="dp-sub"><td colSpan={3}>{c.label}</td><td className="num">{num(c.amount)}</td></tr>
            ))}
            <tr className="dp-total"><td colSpan={3}>Gross revenue (net + tax)</td><td className="num">{num(record.grossRevenue)}</td></tr>
          </tbody>
        </table>
      </section>

      <section>
        <h2>Collections</h2>
        <table>
          <thead><tr><th>Collection mode</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {collections.length === 0 && <tr><td colSpan={2}>No collection entered.</td></tr>}
            {collections.map((c) => <tr key={c.modeKey}><td>{c.modeLabel}</td><td className="num">{num(c.amount)}</td></tr>)}
            <tr className="dp-total"><td>Total collection</td><td className="num">{num(record.totalCollection)}</td></tr>
            <tr className="dp-total"><td>Excess / Short (collection minus gross revenue)</td><td className="num" data-testid="print-excess-short">{es.v > 0 ? '+' : ''}{num(es.v)} ({es.word})</td></tr>
          </tbody>
        </table>
      </section>

      {box.length > 0 && (
        <section>
          <h2>Adjustments</h2>
          <table>
            <thead><tr><th>Adjustment</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {box.map((f) => (
                <tr key={f.id}>
                  <td>{f.label}{f.remark && f.remarkText ? <span className="dp-note">{f.remark.label}: {f.remarkText}</span> : null}</td>
                  <td className="num">{signedText(f.value, num)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="dp-keep">
        <h2>Remarks</h2>
        <dl className="dp-pairs">
          <div><dt>Variation</dt><dd>{record.hasVariation ? 'Yes' : 'No'}{record.hasVariation && record.variationRemarks ? ` · ${record.variationRemarks}` : ''}</dd></div>
          <div><dt>Final remarks</dt><dd>{record.finalRemarks || '—'}</dd></div>
        </dl>
      </section>

      <section className="dp-keep">
        <h2>SAP</h2>
        <dl className="dp-pairs">
          <div><dt>Revenue doc no.</dt><dd data-testid="print-sap-revenue">{sap.revenue}</dd></div>
          <div><dt>Collection doc no.</dt><dd data-testid="print-sap-collection">{sap.collection}</dd></div>
        </dl>
      </section>

      <section>
        <h2>Documents</h2>
        {attachments.length === 0 ? <p>No documents attached.</p> : (
          <ul className="dp-list">
            {groupDocuments(attachments).flatMap((g) => g.documents.map((a) => <li key={a._id}>{a.originalName} <span className="dp-note-inline">({g.label})</span></li>))}
          </ul>
        )}
      </section>

      {timeline.length > 0 && (
        <section>
          <h2>History</h2>
          <table>
            <thead><tr><th>Step</th><th>By</th><th>When</th></tr></thead>
            <tbody>
              {timeline.map((e, i) => <tr key={`${e.event}-${i}`}><td>{e.label}</td><td>{e.by || '—'}</td><td>{fmtDateTime(e.at)}</td></tr>)}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
});
DsrPrintSheet.displayName = 'DsrPrintSheet';

// Waits (at most 2 s) for the sheet's images, so the logo is on the page when the print dialog draws it.
const imagesReady = (el) => Promise.race([
  Promise.all([...(el?.querySelectorAll('img') || [])].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })))),
  new Promise((r) => setTimeout(r, 2000)),
]);

// "Print" on the DSR view: Outlet Maker, Corporate Checker and Admin, once the DSR is submitted (lib/dsrPrint canPrintDsr). Opens the browser's
// print dialog for the sheet above; "Save as PDF" there gives a PDF.
export const PrintDsrButton = ({ data }) => {
  const { user } = useAuth();
  const [printing, setPrinting] = useState(null); // { at } while the sheet is on the page
  const sheet = useRef(null);

  useEffect(() => {
    if (!printing) return undefined;
    const root = document.documentElement;
    root.classList.add('printing-dsr');
    let live = true;
    const finish = () => { if (live) setPrinting(null); };
    window.addEventListener('afterprint', finish);
    imagesReady(sheet.current).then(() => {
      if (!live) return;
      window.print();
    });
    return () => {
      live = false;
      window.removeEventListener('afterprint', finish);
      root.classList.remove('printing-dsr');
    };
  }, [printing]);

  if (!canPrintDsr(user, data?.record)) return null;
  return (
    <>
      <button type="button" className="btn-secondary" data-testid="dsr-print-button" disabled={Boolean(printing)} onClick={() => setPrinting({ at: fmtDateTime(new Date()) })}>
        <Printer className="h-4 w-4" aria-hidden="true" /> Print
      </button>
      {printing && createPortal(<DsrPrintSheet ref={sheet} data={data} printedBy={user?.name} printedAt={printing.at} />, document.body)}
    </>
  );
};
