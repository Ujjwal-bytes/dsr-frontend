import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import { Store, Upload, Save, Send, Paperclip, MessageSquareWarning, ArrowLeft, AlertCircle, CheckCircle2, Circle, RefreshCw, Trash2, Info, Plus, Lock } from 'lucide-react';
import DownloadButton from '../../components/DownloadButton';
import DocumentMeta from '../../components/DocumentMeta';
import AddDocument from '../../components/AddDocument';
import API from '../../lib/api';
import { downloadAttachment } from '../../lib/download';
import { ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS, attachmentProblem, fileTypeLabel, deleteBlockReason, uploadEach, uploadPercent, progressLabel } from '../../lib/attachments';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../components/Notifications';
import StatusBadge from '../../components/StatusBadge';
import { LoadingState } from '../../components/ui';
import { ExcessShortValue } from '../../components/DsrView';
import NoDsrDeclarationPage, { MarkNoDsrButton } from '../../components/NoDsrDeclaration';
import { isNoDsr } from '../../lib/noDsr';
import { signedAmountText, signedAmountValue } from '../../lib/customerMaster';
import AmountInput from '../../components/AmountInput';
import CollectionEntry from '../../components/CollectionEntry';
import { AdjustmentBoxFields } from '../../components/AdjustmentBox';
import { ADJUSTMENT_BOX } from '../../config/adjustmentBox';
import { visibleBoxFields, gridCollectionRows, countedCollectionTotal, boxHint, recordAccount, mappingAccount, missingAccounts, boxFieldIssues, signedCollectionProblem, remarkProblem, explainPartsOf } from '../../lib/adjustmentBox';
import { num, errMsg, isoDay, fmtDate, fmtDateTime } from '../../lib/format';
import { outletLabel as formatOutlet } from '../../lib/labels';
import ProvisionalBadge from '../../components/ProvisionalBadge';
import { buildTaxMap, previewTax, groupTaxByColumn, taxCodeProblem } from '../../lib/tax';
import {
  entryIssues, nonNegativeProblem, submitChecklist, FIELD_IDS, DOCUMENT_SLOTS, revenueDocumentCount, documentsOfSlot, collectionRows, enteredKeys, visibleCollectionRows, initialCollectionView,
  exitLink, exitLabel, businessTodayKey, isFutureDateKey, FUTURE_DATE_MESSAGE,
  isEditableStatus, existingDsrMessage, SUBMITTED_MESSAGE, RESUBMITTED_MESSAGE, initialBusinessDate, isDateKey, dateNavigationTarget, DATE_PICK_HINT,
  ADJUSTMENT_FIELDS, unsignedAdjustmentProblem, splitCheck, savedAsText, READ_ONLY_INPUT, SYSTEM_GENERATED_HINT, NOT_GENERATED, revenueDocumentReferences, collectionNumberOf,
} from '../../lib/dsrEntry';

const toNumber = (v) => (v === '' || v === undefined ? 0 : Number(v));
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Numbered form section. The number gives the form a natural order without turning it into a wizard.
// `locked` (display mode): every control inside is disabled by the fieldset, so nothing can be typed, chosen or uploaded.
const Section = ({ step, id, title, hint, children, aside, locked = false }) => (
  <section className="card" aria-labelledby={id}>
    <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-caption font-semibold text-slate-600" aria-hidden="true">{step}</span>
        <div className="min-w-0">
          <h2 id={id} className="text-card font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-helper text-slate-500">{hint}</p>}
        </div>
      </div>
      {aside}
    </div>
    <div className="p-5 pt-4 sm:p-6 sm:pt-4">
      <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">{children}</fieldset>
    </div>
  </section>
);

const Required = () => <><span className="text-rose-600" aria-hidden="true">*</span><span className="sr-only">(required)</span></>;
const FieldError = ({ id, children }) => (children ? <p id={id} className="mt-1 flex items-start gap-1 text-helper font-medium text-rose-700"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{children}</p> : null);
const invalidCls = (bad) => (bad ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : '');

// One attached document: its name and type, then Download, Replace and Delete (display mode: Download only). A document added after submission
// keeps Download only, also when the DSR is sent back: the server refuses to replace or delete it.
export const DocumentRow = ({ document, blockReason, busy, onDownload, onReplace, onDelete, readOnly = false }) => {
  const fixed = readOnly || Boolean(document.addedAfterSubmit);
  return (
  <li className="flex flex-wrap items-center gap-2 text-table">
    <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
    <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={document.originalName}>
      {document.originalName}
      {fixed && <DocumentMeta document={document} />}
    </span>
    {!fixed && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-caption font-semibold text-slate-600">{fileTypeLabel(document.originalName)}</span>}
    <span className="flex shrink-0 items-center gap-1.5">
      <DownloadButton name={document.originalName} onDownload={onDownload} className="btn-secondary btn-touch px-2 py-1" />
      {!fixed && <>
      <label className={`btn-secondary btn-touch cursor-pointer px-2 py-1 focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 ${busy ? 'pointer-events-none opacity-50' : ''}`} title={`Replace ${document.originalName}`}>
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> <span className="hidden sm:inline">Replace</span>
        <input type="file" className="sr-only" disabled={busy} accept={ATTACHMENT_ACCEPT} onChange={onReplace} aria-label={`Replace ${document.originalName}`} />
      </label>
      <button
        type="button"
        className="btn-secondary btn-touch px-2 py-1 text-rose-700 hover:border-rose-300 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={busy || Boolean(blockReason)}
        onClick={onDelete}
        aria-label={`Delete ${document.originalName}`}
        title={blockReason || `Delete ${document.originalName}`}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      </>}
    </span>
    {!fixed && blockReason && <span className="w-full pl-5 text-caption text-slate-500">{blockReason}</span>}
    {!readOnly && document.addedAfterSubmit && <span className="w-full pl-5 text-caption text-slate-500">Added after submit: it cannot be replaced or deleted.</span>}
  </li>
  );
};

const DSREntry = () => {
  const { id } = useParams(); // present for a saved DSR: editable while SAVED / SENT_BACK, display mode otherwise
  const editing = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation(); // state: { submitted } right after a submit, { existing } when the outlet + date already had this DSR
  const notify = useNotify();
  const { selectedOutlet, hasPermission } = useAuth();
  // The DSR List needs DSR_READ and submitting needs DSR_UPDATE (the server checks both); a role holding only DSR_CREATE saves drafts
  // and returns to the dashboard.
  const canList = hasPermission('DSR_READ');
  const canSubmit = hasPermission('DSR_UPDATE');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // blocks a second Save / Submit even before the disabled state has rendered
  const [uploading, setUploading] = useState(null); // { type, current, total, percent } of the upload in progress (null when idle)
  const [uploadErrors, setUploadErrors] = useState({}); // document type -> last upload error for that field
  const [deleting, setDeleting] = useState(''); // id of the document being deleted ('' when idle)
  const [error, setError] = useState(''); // load or server error
  const [attempt, setAttempt] = useState(''); // '' | 'save' | 'submit': once the user has tried, problems are shown live
  const [dirty, setDirty] = useState(false);
  const summaryRef = useRef(null);

  const [layout, setLayout] = useState(null); // frozen template snapshot (version, fields, layout)
  const [heads, setHeads] = useState([]); // revenue head master rows, filtered to the layout
  const [taxMap, setTaxMap] = useState({}); // taxCode -> { percentage, status } (preview only; the server recalculates)
  const [existing, setExisting] = useState(null); // loaded record (GET /dsr/:id) of a saved DSR
  const existingRef = useRef(null);
  const [found, setFound] = useState(null); // a DSR that already exists for the outlet + date chosen on a NEW form ({ _id, status })

  // A new DSR starts on the business day today in India time (not UTC, not the browser's zone); future dates are refused.
  // A link may name the date (?date=YYYY-MM-DD, e.g. after switching outlet); never a future one.
  const [businessDate, setBusinessDate] = useState(() => initialBusinessDate(location.search, businessTodayKey()));
  // A new ?date= while this form is already open (e.g. a "No DSR" day picked in the header bell) moves the form to that date.
  const linkedDate = editing ? '' : new URLSearchParams(location.search).get('date') || '';
  useEffect(() => {
    if (linkedDate) setBusinessDate(initialBusinessDate(location.search, businessTodayKey()));
  }, [linkedDate]);
  const [revenue, setRevenue] = useState({});
  const [collections, setCollections] = useState({}); // { modeKey: amount text }: a blank or missing amount is not sent
  const [collectionRemarks, setCollectionRemarks] = useState({}); // { modeKey: remark text }: only for a box mode that takes one (Other Adjustment)
  const [collectionView, setCollectionView] = useState(null); // null = every mode; otherwise the fixed list of modes shown
  const [adjustmentAccounts, setAdjustmentAccounts] = useState(null); // current Tips / Rounding Off accounts, which the next save copies into the DSR
  const [collectionOptions, setCollectionOptions] = useState([]); // what the server says can be newly selected: active Collection Master modes of this DSR's template
  const [tips, setTips] = useState('');
  const [discounts, setDiscounts] = useState('');
  const [adjustments, setAdjustments] = useState({ excessShortAmount: '', roundingOffAmount: '' }); // typed AMOUNT of the manual adjustments (no sign; display mode: the saved signed value)
  const [hasVariation, setHasVariation] = useState(false);
  const [variationRemarks, setVariationRemarks] = useState('');
  const [finalRemarks, setFinalRemarks] = useState('');
  const [documents, setDocuments] = useState([]); // uploaded attachment rows (already linked when editing)

  // Every edit marks the form as changed, so leaving the page (reload, close tab, Cancel) asks first.
  const edit = (setter) => (v) => { setDirty(true); setter(v); };

  const outletId = editing ? existing?.record?.outletId?._id || existing?.record?.outletId : selectedOutlet?._id;

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError('');
        let layoutData;
        if (editing) {
          const res = await API.get(`/dsr/${id}`);
          const { record, details, attachments, collectionOptions: options } = res.data.data;
          if (isNoDsr(record)) {
            // A No DSR declaration: no template, lines or documents; its own page (NoDsrDeclarationPage) shows it.
            setExisting(res.data.data);
            existingRef.current = res.data.data;
            setBusinessDate(isoDay(record.businessDate));
            setDirty(false);
            return;
          }
          // Every status loads: SAVED / SENT_BACK are edited, SUBMITTED / POSTED are shown in display mode (read-only). Always the server's values.
          setExisting(res.data.data);
          existingRef.current = res.data.data;
          setAttempt('');
          setDirty(false);
          layoutData = record.templateSnapshot;
          setBusinessDate(isoDay(record.businessDate));
          setRevenue(Object.fromEntries(details.map((d) => [d.revenueCode, String(d.amount)])));
          const savedAmounts = Object.fromEntries((record.collections || []).map((c) => [c.modeKey, String(c.amount)]));
          setCollections(savedAmounts);
          setCollectionRemarks(Object.fromEntries((record.collections || []).filter((c) => c.remark).map((c) => [c.modeKey, c.remark])));
          setCollectionView(initialCollectionView(gridCollectionRows(collectionRows(options, record.collections)), savedAmounts));
          setTips(record.tips ? String(record.tips) : '');
          setDiscounts(record.discountsComplimentary ? String(record.discountsComplimentary) : '');
          // Editable: the amount only (the server sets the sign again on save). Display mode: the saved signed value, as the DSR view shows it.
          const asText = (v) => signedAmountText(isEditableStatus(record.status) ? Math.abs(v || 0) : v);
          setAdjustments({ excessShortAmount: asText(record.excessShortAmount), roundingOffAmount: asText(record.roundingOffAmount) });
          setHasVariation(record.hasVariation);
          setVariationRemarks(record.variationRemarks || '');
          setFinalRemarks(record.finalRemarks || '');
          setDocuments(attachments);
          setCollectionOptions(options || []);
          setAdjustmentAccounts(res.data.data.adjustmentAccounts || null);
        } else {
          if (!selectedOutlet) {
            setLoading(false);
            return;
          }
          layoutData = (await API.get(`/dsr/layout/${selectedOutlet._id}`)).data.data;
          setCollectionOptions(layoutData.collectionOptions || []);
          setAdjustmentAccounts(layoutData.adjustmentAccounts || null);
        }
        setLayout(layoutData);

        const [revRes, taxRes] = await Promise.all([
          API.get('/revenue-heads', { params: { limit: 200, status: 'ACTIVE' } }),
          API.get('/tax-codes', { params: { limit: 200 } }),
        ]);
        const allowed = layoutData.layout.revenueHeads;
        const rows = revRes.data.data.records;
        const shownHeads = allowed.length ? allowed.map((c) => rows.find((r) => r.revenueCode === c)).filter(Boolean) : rows;
        // Display mode shows every saved line, also one whose head is no longer active or no longer in the template (with its saved name).
        const savedDetails = editing && existingRef.current && !isEditableStatus(existingRef.current.record.status) ? existingRef.current.details : [];
        const extra = savedDetails.filter((d) => !shownHeads.some((h) => h.revenueCode === d.revenueCode))
          .map((d) => ({ revenueCode: d.revenueCode, revenueHead: d.revenueHead || d.revenueCode, taxCode: d.taxCode }));
        setHeads([...shownHeads, ...extra]);
        setTaxMap(buildTaxMap(taxRes.data.data.records));
      } catch (err) {
        setError(errMsg(err, 'Failed to load the DSR form'));
      } finally {
        setLoading(false);
      }
    };
    load();
    // location.key: a submit on this page navigates to the same URL with new state, which reloads the DSR from the server (display mode).
  }, [id, selectedOutlet?._id, location.key]);

  // Display mode: a saved DSR that can no longer be edited (SUBMITTED, POSTED). Everything is read-only; no Save / Submit.
  const readOnly = Boolean(editing && existing && !isEditableStatus(existing.record.status));
  // Opening an existing DSR in place needs GET /dsr/:id (DSR_READ) and the edit route (DSR_UPDATE).
  const canOpenExisting = canList && canSubmit;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  // One outlet + one business date = one DSR. On a NEW form, whenever the outlet or the date changes, ask whether that DSR already exists. If it
  // does, the page loads THAT DSR (editable while SAVED / SENT_BACK, display mode otherwise) instead of an empty form. With unsaved entries the
  // page does not jump: it says so, offers to open it, and refuses to save a second one. The server's unique index stays the final guard.
  useEffect(() => {
    setFound(null);
    if (editing || !selectedOutlet?._id || !isDateKey(businessDate) || isFutureDateKey(businessDate, businessTodayKey())) return undefined;
    let live = true;
    API.get('/dsr/lookup', { params: { outletId: selectedOutlet._id, businessDate } })
      .then((res) => {
        const record = res.data.data.record;
        if (!live || !record) return;
        setFound(record);
        if (canOpenExisting && !dirtyRef.current) navigate(`/outlet/dsr/${record._id}/edit`, { replace: true, state: { existing: record.status } });
      })
      .catch(() => {}); // the lookup only helps; the server still refuses a duplicate on save
    return () => { live = false; };
  }, [editing, selectedOutlet?._id, businessDate]);

  // On a saved DSR, switching the outlet in the header moves to that outlet's DSR for the same date (or an empty form if it has none).
  const shownOutletRef = useRef(selectedOutlet?._id);
  useEffect(() => {
    const before = shownOutletRef.current;
    shownOutletRef.current = selectedOutlet?._id;
    if (!editing || !existing || !selectedOutlet?._id || before === selectedOutlet._id || dirtyRef.current) return;
    if (String(selectedOutlet._id) !== String(outletId)) navigate(`/outlet/dsr/new?date=${isoDay(existing.record.businessDate)}`);
  }, [selectedOutlet?._id]);

  // On an opened DSR the date field is navigation: another date opens that day's DSR (or an empty new form). This DSR's date never changes.
  const goToDate = async (picked) => {
    const target = dateNavigationTarget(picked, businessDate, businessTodayKey());
    if (!target) return;
    if (dirtyRef.current) {
      const ok = await notify.confirm({
        title: "Open that day's DSR?",
        message: 'The changes you made to this DSR have not been saved and will be discarded.',
        confirmLabel: 'Open that day',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      if (!ok) return;
    }
    setDirty(false);
    navigate(target);
  };

  const openFound = async () => {
    if (!found) return;
    if (dirtyRef.current) {
      const ok = await notify.confirm({
        title: 'Open the existing DSR?',
        message: 'The entries you made on this page have not been saved and will be discarded.',
        confirmLabel: 'Open existing DSR',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      if (!ok) return;
    }
    setDirty(false);
    navigate(`/outlet/dsr/${found._id}/edit`, { replace: true, state: { existing: found.status } });
  };

  // Reloading or closing the tab with unsaved entries asks the browser to confirm.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const fieldCfg = (key, fallback) => {
    const f = layout?.fields?.find((x) => x.fieldKey === key);
    return { visible: f ? f.visible !== false : true, required: f?.required === true, label: f?.label || fallback };
  };

  // Client-side preview of the server calculation (tax % comes from the Tax Code master; amounts are tax-exclusive).
  // Display mode lists exactly the modes the DSR saved, under their saved names (nothing can be selected, so no "no longer offered" hint).
  const collectionLines = useMemo(() => (existing && !isEditableStatus(existing.record.status)
    ? (existing.record.collections || []).map((c) => ({ key: c.modeKey, label: c.modeLabel, selectable: true }))
    : collectionRows(collectionOptions, existing?.record?.collections)), [collectionOptions, existing]);

  const calc = useMemo(() => {
    let net = 0;
    for (const h of heads) net += toNumber(revenue[h.revenueCode]);
    // A missing / unknown / inactive Tax Code is reported in `taxProblems` instead of being treated as 0%.
    const { taxByHead, problems: taxProblems } = previewTax(heads, revenue, taxMap);
    const totalTax = Object.values(taxByHead).reduce((s, v) => s + v, 0);
    // Only the normal collection modes: the adjustment box (Advance, Advance Adjust, Credit Sale included) is never part of Total Collection.
    const totalCollection = countedCollectionTotal(collectionLines.map((m) => m.key), (k) => toNumber(collections[k]));
    const gross = round2(net + totalTax);
    return {
      net: round2(net), taxByHead, taxProblems, totalTax: round2(totalTax), gross,
      columns: groupTaxByColumn(layout?.layout?.taxColumns, taxByHead),
      totalCollection: round2(totalCollection), excessShort: round2(totalCollection - gross),
    };
  }, [heads, revenue, collections, collectionLines, taxMap, layout]);

  // Display mode shows the figures the server SAVED (not a fresh preview, which could differ if a tax rate changed since): totals from the record,
  // each line's tax and tax code from its saved line, the tax summary as the server groups it.
  const savedLines = useMemo(() => Object.fromEntries((existing?.details || []).map((d) => [d.revenueCode, d])), [existing]);
  const figures = readOnly ? {
    net: existing.record.netRevenue, totalTax: existing.record.totalTax, gross: existing.record.grossRevenue,
    totalCollection: existing.record.totalCollection, excessShort: existing.record.excessShort,
    taxByHead: Object.fromEntries((existing.details || []).map((d) => [d.revenueCode, d.calculatedTax])),
    columns: existing.taxColumns || [], taxProblems: [],
  } : calc;

  // System-generated, read-only from the start: shown from the SAVED record only (blank on a new DSR), never typed and never sent.
  const revenueDocumentRefs = revenueDocumentReferences(existing?.record);
  const collectionNumber = collectionNumberOf(existing?.record);
  const cfgCollection = fieldCfg('collectionNumber', 'Collection Number');
  const cfgRevDoc = fieldCfg('revenueDocumentRef', 'Revenue Document Reference');
  const cfgFinal = fieldCfg('finalRemarks', 'Final Remarks');
  // The template's visible + required text fields the Outlet Maker can fill (checked on submit). The system-generated references are never
  // required here: they cannot be entered, so requiring them would block submission (the server skips them too).
  const required = [
    ['finalRemarks', cfgFinal, finalRemarks],
  ].filter(([, cfg]) => cfg.visible && cfg.required).map(([key, cfg, value]) => ({ key, label: cfg.label, value }));

  // The manual adjustments this DSR's template shows. A saved non-zero amount stays visible (and editable) even if the template no longer shows the section.
  const shownAdjustments = layout ? ADJUSTMENT_FIELDS.filter((a) => layout.layout?.[a.flag] || Number(existing?.record?.[a.key] || 0) !== 0) : [];
  // The "Excess / Short & Adjustments" box (config/adjustmentBox.js): the manual adjustments above, Tips and Discounts by the template's switches, and the
  // Advance / Advance Adjust / Credit Sale collection modes this DSR offers (display mode: also those its template offered). Those modes stay in `collections`,
  // so Total Collection and the saved collections[] are exactly as before; they are only left out of the Collection grid.
  const boxFields = layout ? visibleBoxFields({
    layout: layout.layout,
    collectionCodes: [...collectionLines.map((m) => m.key), ...(readOnly ? (layout.layout?.collectionModes || []).map((m) => m.key) : [])],
    saved: { excessShortAmount: existing?.record?.excessShortAmount, roundingOffAmount: existing?.record?.roundingOffAmount },
  }) : [];
  // The live value of each box field: the same form state its input shows.
  const boxValueOf = (f) => (f.kind === 'collection' ? collections[f.code] : f.kind === 'manual' ? adjustments[f.id] : f.id === 'tips' ? tips : discounts);
  // Display mode (a submitted / posted DSR) lists only the fields with an amount, like the read-only DSR view (lib/adjustmentBox shownBoxFields); none hides
  // the box. Editing always shows every field.
  const boxShown = readOnly ? boxFields.filter((f) => { const n = Number(boxValueOf(f) || 0); return Number.isFinite(n) && n !== 0; }) : boxFields;
  const gridLines = gridCollectionRows(collectionLines);
  const today = businessTodayKey(); // re-read on every render, so a form left open past midnight IST moves on with the day
  // All the adjustments against the Excess / Short (rules 2026-12-15 / 2026-12-16): checked live while editing a template that shows Manual / Rounding Off.
  // Only the box's collection fields the template shows count (explainPartsOf); Tips does not.
  const splitShown = !readOnly && shownAdjustments.length > 0;
  const split = splitCheck(calc.excessShort, adjustments.excessShortAmount, adjustments.roundingOffAmount,
    explainPartsOf(boxFields, (layout?.layout?.collectionModes || []).map((m) => m.key), (f) => collections[f.code]),
    { manual: shownAdjustments.some((a) => a.key === 'excessShortAmount'), rounding: shownAdjustments.some((a) => a.key === 'roundingOffAmount') });
  const rules = {
    businessDate, today, outletId, taxProblems: calc.taxProblems, hasVariation, variationRemarks, revenueDocuments: revenueDocumentCount(documents), required,
    adjustments: shownAdjustments.map((a) => ({ key: a.key, label: a.label, value: adjustments[a.key] })),
    split: splitShown ? split : undefined,
    nonNegative: boxFields.filter((f) => f.kind === 'collection' && !f.signed).map((f) => ({ key: `col-${f.code}`, label: f.label, value: collections[f.code] })),
    boxIssues: boxFieldIssues(boxFields.filter((f) => f.kind === 'collection'), (f) => collections[f.code], (f) => collectionRemarks[f.code]),
    existing: editing ? null : found, // a NEW form cannot save a second DSR for an outlet + date that already has one
  };
  const issues = attempt ? entryIssues({ ...rules, forSubmit: attempt === 'submit' }) : [];
  const issueOf = (key) => issues.find((i) => i.key === key)?.message;
  // A future date is reported as soon as it is typed (the date picker's max already stops picking one), not only after Save.
  const dateError = issueOf('businessDate') || (isFutureDateKey(businessDate, today) ? FUTURE_DATE_MESSAGE : undefined)
    || (!editing && found ? existingDsrMessage(found.status) : undefined);
  const checklist = submitChecklist(rules);

  const payload = () => ({
    businessDate,
    hasVariation,
    variationRemarks: hasVariation ? variationRemarks.trim() : '',
    finalRemarks: finalRemarks.trim(),
    // Revenue Document Reference(s) and Collection Number are never sent: they are system-generated (the server ignores them anyway).
    revenue: heads
      .filter((h) => revenue[h.revenueCode] !== undefined && revenue[h.revenueCode] !== '')
      .map((h) => ({ revenueCode: h.revenueCode, amount: toNumber(revenue[h.revenueCode]) })),
    collections: collectionLines
      .filter((m) => collections[m.key] !== undefined && collections[m.key] !== '')
      .map((m) => {
        const f = ADJUSTMENT_BOX.fields.find((x) => x.code === m.key);
        // Other Adjustment: signed, with its remark
        if (f?.signed) return { modeKey: m.key, amount: signedAmountValue(collections[m.key]), ...(f.remark ? { remark: String(collectionRemarks[m.key] || '').trim() } : {}) };
        return { modeKey: m.key, amount: toNumber(collections[m.key]) };
      }),
    tips: toNumber(tips),
    discountsComplimentary: toNumber(discounts),
    // Sent only for the sections this DSR shows; a section that is not shown keeps what is saved (the server never accepts an amount its template turns off).
    ...Object.fromEntries(shownAdjustments.map((a) => [a.key, signedAmountValue(adjustments[a.key])])),
  });

  // Adds the chosen files to one document field, one request per file: each is validated on its own, and each stored file appears as soon as it is
  // stored, so a later failure never loses it. Nothing already attached is touched.
  const upload = (documentType) => async (e) => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    if (!files.length) return;
    setUploadErrors((u) => ({ ...u, [documentType]: '' }));
    const { uploaded, failed } = await uploadEach(files, async (file, onPercent) => {
      const form = new FormData();
      form.append('file', file);
      form.append('documentType', documentType);
      if (editing) form.append('dsrRecordId', id);
      const res = await API.post('/attachments/upload', form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: uploadPercent(onPercent) });
      setDocuments((d) => [...d, res.data.data]);
      if (!editing) setDirty(true); // a new DSR's uploads are only linked when it is saved
      return res.data.data;
    }, { onProgress: (p) => setUploading({ type: documentType, ...p }), messageOf: (err) => errMsg(err, 'File upload failed') });
    setUploading(null);
    if (uploaded.length) notify.success(uploaded.length === 1 ? `${uploaded[0].originalName} attached.` : `${uploaded.length} files attached.`);
    if (failed.length) {
      setUploadErrors((u) => ({ ...u, [documentType]: failed.map((f) => f.message).join(' ') }));
      failed.forEach((f) => notify.error(f.message));
    }
  };

  // Swaps the file of a document already linked to this DSR. The server keeps the old file until the new one has been accepted.
  const replaceDocument = (document) => async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const { documentType } = document;
    const problem = attachmentProblem(file);
    setUploadErrors((u) => ({ ...u, [documentType]: problem }));
    if (problem) {
      notify.error(problem);
      return;
    }
    const form = new FormData();
    form.append('file', file);
    const onProgress = (percent) => setUploading({ type: documentType, current: 1, total: 1, percent });
    onProgress(0);
    try {
      const res = await API.put(`/attachments/${document._id}/replace`, form, { params: { dsrRecordId: document.dsrRecordId || undefined }, headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: uploadPercent(onProgress) });
      setDocuments((list) => list.map((d) => (d._id === document._id ? res.data.data : d)));
      notify.success(`${document.originalName} replaced with ${file.name}.`);
    } catch (err) {
      const message = errMsg(err, 'The document could not be replaced; the previous file is still attached.');
      setUploadErrors((u) => ({ ...u, [documentType]: message }));
      notify.error(message);
    } finally {
      setUploading(null);
    }
  };

  const deleteDocument = async (document, label) => {
    const confirmed = await notify.confirm({
      title: `Delete ${label}?`,
      message: `"${document.originalName}" will be removed permanently. This cannot be undone.`,
      confirmLabel: 'Delete document',
      danger: true,
    });
    if (!confirmed) return;
    const drop = () => {
      setDocuments((list) => list.filter((d) => d._id !== document._id));
      if (!editing) setDirty(true);
    };
    setDeleting(document._id);
    try {
      await API.delete(`/attachments/${document._id}`, document.dsrRecordId ? { params: { dsrRecordId: document.dsrRecordId } } : undefined);
      drop();
      notify.success(`${document.originalName} deleted.`);
    } catch (err) {
      if (err.response?.status === 404) {
        drop();
        notify.warning(`${document.originalName} had already been removed.`);
      } else {
        notify.error(errMsg(err, 'The document could not be deleted.'));
      }
    } finally {
      setDeleting('');
    }
  };

  const downloadDocument = (document) => downloadAttachment(document)
    .catch((err) => notify.error(errMsg(err, 'Download failed')));

  const documentRow = (document, deleteLabel) => (
    <DocumentRow
      key={document._id}
      document={document}
      blockReason={deleteBlockReason(documents, document)}
      busy={Boolean(uploading) || Boolean(deleting)}
      onDownload={() => downloadDocument(document)}
      onReplace={replaceDocument(document)}
      onDelete={() => deleteDocument(document, deleteLabel)}
      readOnly={readOnly}
    />
  );

  // Saves (create or update) and returns the DSR id.
  const save = async () => {
    const body = payload();
    if (editing) {
      // expectedUpdatedAt: the server refuses (409) the save if the DSR changed after it was opened (another tab / user).
      const res = await API.put(`/dsr/${id}`, { ...body, expectedUpdatedAt: existing?.record?.updatedAt });
      // Keep the token current: a later save on this page (e.g. after a failed submit) is based on THIS version. The stored (system-generated)
      // references come along, so the read-only fields show what the server holds.
      const saved = res.data.data;
      setExisting((prev) => (prev ? {
        ...prev,
        record: {
          ...prev.record, updatedAt: saved.updatedAt,
          revenueDocumentRef: saved.revenueDocumentRef, revenueDocumentRefs: saved.revenueDocumentRefs, collectionNumber: saved.collectionNumber,
        },
      } : prev));
      return id;
    }
    const res = await API.post('/dsr', { ...body, outletId, tempAttachments: documents.map((d) => d._id) });
    return res.data.data._id;
  };

  const showSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  const handleSave = async (andSubmit) => {
    if (busyRef.current) return;
    setError('');
    setAttempt(andSubmit ? 'submit' : 'save');
    const problems = entryIssues({ ...rules, forSubmit: andSubmit });
    if (problems.length) {
      showSummary();
      return;
    }
    if (andSubmit) {
      // A Tips / Rounding Off GL that is not set is a warning, never a block: the DSR is submitted without it.
      const noAccount = missingAccounts(boxFields, adjustmentAccounts);
      const ok = await notify.confirm({
        title: existing?.record?.status === 'SENT_BACK' ? 'Resubmit DSR?' : 'Submit DSR for verification?',
        message: 'After submission the DSR goes to the Corporate Checker and you cannot edit it unless it is sent back.'
          + (noAccount.length ? ` Warning: the GL of ${noAccount.join(' and ')} is not set in the Collection Master. You can still submit; the DSR will show "GL not set".` : ''),
        ...(noAccount.length ? { details: noAccount.map((l) => `${l}: GL not set`) } : {}),
        confirmLabel: 'Submit',
      });
      if (!ok) return;
    }
    busyRef.current = true;
    setBusy(true);
    let savedId = null;
    const wasSentBack = existing?.record?.status === 'SENT_BACK';
    try {
      savedId = await save();
      if (andSubmit) {
        await API.post(`/dsr/${savedId}/submit`);
        setDirty(false);
        if (canOpenExisting) {
          // Stay on this page: it reloads the DSR from the server and shows it in display mode (read-only, every field filled with what was
          // SAVED). The URL is the DSR's own (/outlet/dsr/:id/edit), so a refresh shows the same DSR. A new DSR's page moves to that URL; an
          // existing one stays on it (the new navigation key reloads it).
          navigate(`/outlet/dsr/${savedId}/edit`, { replace: true, state: { submitted: wasSentBack ? 'resubmitted' : 'submitted' } });
        } else {
          // Without DSR_READ the DSR cannot be opened again: return to the dashboard as before.
          notify.success('DSR submitted for verification.');
          navigate(exitLink(canList, businessDate));
        }
        return;
      }
      // Save draft: the form stays filled and editable.
      setDirty(false);
      if (editing) {
        notify.success('Draft saved. You can keep editing or submit it.');
      } else if (canList && canSubmit) {
        // A new DSR continues on its own edit page (reloaded from the server), so a second Save updates it instead of creating a duplicate.
        notify.success('Draft saved. You can keep editing or submit it.');
        navigate(`/outlet/dsr/${savedId}/edit`, { replace: true });
      } else {
        // A role that cannot open or edit saved DSRs (e.g. DSR_CREATE only) cannot continue on it: return as before.
        notify.success('DSR saved.');
        navigate(exitLink(canList, businessDate));
      }
    } catch (err) {
      if (savedId && !editing) {
        // The new DSR WAS saved; only the submission failed. Continue on its edit page (saving again here would be a duplicate DSR).
        setDirty(false);
        notify.error(`DSR saved, but not submitted: ${errMsg(err, 'submission failed')}`);
        navigate(`/outlet/dsr/${savedId}/edit`, { replace: true });
        return;
      }
      // Nothing entered is lost: the form keeps every value so the user can correct and try again.
      setError(errMsg(err, 'Saving the DSR failed'));
      notify.error(errMsg(err, 'Saving the DSR failed'));
      showSummary();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (dirty) {
      const ok = await notify.confirm({
        title: 'Discard your changes?',
        message: 'The entries you made on this page have not been saved.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      if (!ok) return;
    }
    navigate(exitLink(canList));
  };

  const focusField = (key) => {
    const el = document.getElementById(FIELD_IDS[key] || '');
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); }
  };

  if (loading) return <LoadingState text="Loading DSR form…" className="py-24" />;
  if (editing && existing && isNoDsr(existing.record)) {
    return (
      <NoDsrDeclarationPage
        key={existing.record.updatedAt}
        data={existing}
        canWrite={canSubmit}
        exitTo={exitLink(canList)}
        exitLabel={exitLabel(canList)}
        justDeclared={location.state?.declared}
        onChanged={(declared) => navigate(location.pathname, { replace: true, state: declared ? { declared } : {} })}
        onDiscarded={(date) => navigate(`/outlet/dsr/new?date=${date}`, { replace: true })}
      />
    );
  }
  if (!editing && !selectedOutlet) {
    return <div className="card p-6 text-body text-slate-600">No outlet is assigned to your account. Ask an administrator to assign one.</div>;
  }
  if (error && !layout) {
    return (
      <div className="mx-auto max-w-xl space-y-3 pt-6">
        <div role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-body text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </div>
        <Link to={exitLink(canList)} className="btn-secondary inline-flex"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to {exitLabel(canList)}</Link>
      </div>
    );
  }

  const outletObj = editing ? existing.record.outletId : selectedOutlet;
  const outletName = outletObj?.outletName
    || (editing ? `${existing.record.outletCode}${existing.record.outletWbs ? ` · ${existing.record.outletWbs}` : ''}` : '');
  const outletFull = editing
    ? (existing.record.outletId?.outletCode ? formatOutlet(existing.record.outletId) : outletName)
    : formatOutlet(selectedOutlet);
  const resubmitting = existing?.record?.status === 'SENT_BACK';
  const title = readOnly ? 'DSR' : resubmitting ? 'Correct DSR' : editing ? 'Edit DSR draft' : 'New DSR';
  // Shown right after this page submitted the DSR (while it is still SUBMITTED), or when it was opened because the outlet + date already had it.
  const submittedNote = existing?.record?.status === 'SUBMITTED' && location.state?.submitted
    ? (location.state.submitted === 'resubmitted' ? RESUBMITTED_MESSAGE : SUBMITTED_MESSAGE) : null;
  const existingNote = editing && existing && location.state?.existing && !submittedNote ? existingDsrMessage(existing.record.status) : null;
  const submitLabel = resubmitting ? 'Resubmit' : 'Submit';
  // No DSR for this day: record the reason instead of filling the form (only a date that has no DSR or declaration yet). Shown at the right of the
  // "Date and references" heading row.
  const markNoDsr = !editing && hasPermission('DSR_CREATE') && !found && isDateKey(businessDate) && !dateError && selectedOutlet && (
    <MarkNoDsrButton
      outletId={selectedOutlet._id}
      outletName={outletName}
      businessDate={businessDate}
      disabled={busy}
      confirmDiscard={() => (!dirtyRef.current ? Promise.resolve(true) : notify.confirm({
        title: 'Discard the entries on this form?',
        message: 'Marking the day as No DSR discards what you entered on this form.',
        confirmLabel: 'Discard and continue',
        cancelLabel: 'Keep editing',
        danger: true,
      }))}
      onDeclared={(rec) => { setDirty(false); navigate(`/outlet/dsr/${rec._id}/edit`, { replace: true, state: { declared: 'submitted' } }); }}
    />
  );
  let step = 0;
  const next = () => { step += 1; return step; };

  const actions = (compact) => (
    <>
      <button type="button" className={`btn-secondary ${compact ? 'flex-1 sm:flex-none' : 'flex-1'}`} disabled={busy} onClick={() => handleSave(false)}>
        <Save className="h-4 w-4" aria-hidden="true" /> {busy && attempt === 'save' ? 'Saving…' : 'Save draft'}
      </button>
      {canSubmit && (
        <button type="button" className={`btn-primary ${compact ? 'flex-1 sm:flex-none' : 'flex-1'}`} disabled={busy} onClick={() => handleSave(true)}>
          <Send className="h-4 w-4" aria-hidden="true" /> {busy && attempt === 'submit' ? 'Submitting…' : submitLabel}
        </button>
      )}
    </>
  );

  return (
    <div className="-mt-1 space-y-5 sm:-mt-2 lg:-mt-4">
      {/* Header: a small muted back link on its own line, the title (+ date / status) below it, then outlet · template on one muted line.
          -mb-1: 16 px to the first card (the page's space-y-5 less 4 px). */}
      <header className="-mb-1">
        <button type="button" onClick={cancel} className="flex w-fit items-center gap-1 rounded text-helper font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {exitLabel(canList)}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-[1.375rem] leading-7 text-slate-900">{title}</h1>
          {editing && <span className="text-body text-slate-500">{fmtDate(existing.record.businessDate)}</span>}
          {existing && <StatusBadge status={existing.record.status} />}
          <ProvisionalBadge outlet={outletObj} />
          {readOnly && (
            // md:-my-1: the 36 px New DSR button does not make the 28 px title row taller
            <div className="flex flex-wrap items-center gap-2.5 md:-my-1 md:ml-auto">
              <span className="inline-flex items-center gap-1.5 text-helper text-slate-500"><Lock className="h-3.5 w-3.5" aria-hidden="true" /> Display only · cannot be edited</span>
              {hasPermission('DSR_CREATE') && <Link to="/outlet/dsr/new" className="btn-primary"><Plus className="h-4 w-4" aria-hidden="true" /> New DSR</Link>}
            </div>
          )}
        </div>
        <div className="mt-1.5 flex flex-col gap-x-4 gap-y-0.5 text-helper text-slate-500 md:flex-row md:items-center md:justify-between">
          <p className="flex min-w-0 items-center gap-1.5">
            <Store className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate font-medium text-slate-700" title={outletFull}>{outletName}</span>
            <span className="shrink-0">· Template {layout.templateName || layout.templateCode} · v{layout.version}</span>
          </p>
          {!readOnly && <p className="shrink-0"><span className="text-rose-600" aria-hidden="true">*</span> Required · amounts exclude tax</p>}
        </div>
      </header>

      {submittedNote && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-primary-200 bg-primary-50 px-4 py-3 text-primary-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-body font-semibold">{submittedNote}</div>
            <p className="mt-0.5 text-helper">Shown as saved. It can no longer be edited unless the Corporate Checker sends it back.</p>
          </div>
        </div>
      )}

      {existingNote && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sky-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-body font-semibold">{existingNote}</div>
            <p className="mt-0.5 text-helper">{readOnly ? 'It is shown below in display mode.' : 'It is opened below so you can continue it; saving updates this DSR.'}</p>
          </div>
        </div>
      )}

      {!editing && found && dirty && (
        <div role="alert" className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-body font-semibold">{existingDsrMessage(found.status)}</div>
            <p className="mt-0.5 text-helper">A second DSR cannot be saved for this outlet and date. Open the existing one, or choose another date.</p>
          </div>
          {canOpenExisting && <button type="button" className="btn-secondary" onClick={openFound}>Open existing DSR</button>}
        </div>
      )}

      {resubmitting && (
        <div role="note" className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <MessageSquareWarning className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-body font-semibold">Returned for correction</div>
            <div className="mt-0.5 text-helper text-amber-800">
              {existing.record.sentBackBy?.name ? `By ${existing.record.sentBackBy.name} · ` : 'By the Corporate Checker · '}{fmtDateTime(existing.record.sentBackAt)}
            </div>
            {existing.record.sendBackReason && <p className="mt-2 whitespace-pre-line break-words text-body text-slate-900">{existing.record.sendBackReason}</p>}
            <p className="mt-2 text-helper">Correct the figures or documents below, then choose <strong>{submitLabel}</strong> to send it back to the checker.</p>
          </div>
        </div>
      )}

      {(issues.length > 0 || error) && (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
          <div className="flex items-center gap-2 text-body font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error ? 'The DSR was not saved' : `Fix ${issues.length === 1 ? 'this' : `these ${issues.length} items`} before ${attempt === 'submit' ? 'submitting' : 'saving'}`}
          </div>
          <ul className="mt-1.5 space-y-1 pl-6 text-table">
            {error && <li>{error} Your entries are still here; correct them and try again.</li>}
            {issues.map((i) => (
              <li key={i.key} className="list-disc">
                {FIELD_IDS[i.key] ? (
                  <button type="button" className="text-left underline underline-offset-2 hover:text-rose-950" onClick={() => focusField(i.key)}>{i.message}</button>
                ) : i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {figures.taxProblems.length > 0 && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-body text-rose-700">
          <div className="font-semibold">Tax configuration is invalid. This DSR cannot be saved or submitted yet.</div>
          <ul className="mt-1 list-disc pl-5">{figures.taxProblems.map((p) => <li key={p.revenueCode}>{p.message}</li>)}</ul>
          <div className="mt-1 text-helper">Ask an administrator to fix the Revenue Head or Tax Code master. Clear the amount on the affected head to continue without it.</div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section step={next()} id="sec-ident" title="Date and references" hint="One DSR per outlet per business date." aside={markNoDsr}>
            {/* The three columns line up: label, a 44 px input (h-11 also on the date input, which Chrome draws 2 px taller), one-line helper */}
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="label" htmlFor="bd">Business date <Required /></label>
                <input
                  id="bd"
                  type="date"
                  className={`input h-11 ${invalidCls(dateError)}`}
                  value={businessDate}
                  max={today}
                  // Choosing a date is not an entry to protect: it only picks which DSR this is (the lookup then opens an existing one). On an opened
                  // DSR it navigates to that day instead; the opened DSR's own date is never changed. Not locked in display mode (sec-ident is not).
                  onChange={(e) => (editing ? goToDate(e.target.value) : setBusinessDate(e.target.value))}
                  aria-invalid={Boolean(dateError)}
                  aria-describedby="bd-help"
                />
                {dateError ? <FieldError id="bd-help">{dateError}</FieldError> : (
                  <p id="bd-help" className="mt-1 text-caption text-slate-500">{editing ? DATE_PICK_HINT : 'Today or an earlier trading day (India time).'}</p>
                )}
              </div>
              {/* No WBS field: the DSR's WBS is copied from the outlet by the server (shown in the header and the DSR view, never entered here). */}
              {/* Revenue Document Reference(s) first, then Collection Number. Both are system-generated and read-only from the start, also while
                  blank (on create, draft, edit and after a send-back): no change handler, never sent. readOnly (not disabled) keeps them selectable
                  and copyable. A DSR can have several Revenue Document References (one read-only box each) and exactly one Collection Number. */}
              {cfgRevDoc.visible && (
                <div>
                  <label className="label" htmlFor="rd">{cfgRevDoc.label}</label>
                  <div className="space-y-2">
                    {(revenueDocumentRefs.length ? revenueDocumentRefs : ['']).map((ref, i) => (
                      <input
                        key={ref || 'blank'}
                        id={i === 0 ? 'rd' : `rd-${i + 1}`}
                        className={`input ${READ_ONLY_INPUT}`}
                        value={ref}
                        readOnly
                        placeholder={NOT_GENERATED}
                        aria-label={revenueDocumentRefs.length > 1 ? `${cfgRevDoc.label} ${i + 1} of ${revenueDocumentRefs.length}` : undefined}
                        aria-describedby="rd-help"
                      />
                    ))}
                  </div>
                  <p id="rd-help" className="mt-1 text-caption text-slate-500">{SYSTEM_GENERATED_HINT}</p>
                </div>
              )}
              {cfgCollection.visible && (
                <div>
                  <label className="label" htmlFor="cn">{cfgCollection.label}</label>
                  <input
                    id="cn"
                    className={`input ${READ_ONLY_INPUT}`}
                    value={collectionNumber}
                    readOnly
                    placeholder={NOT_GENERATED}
                    aria-describedby="cn-help"
                  />
                  <p id="cn-help" className="mt-1 text-caption text-slate-500">{SYSTEM_GENERATED_HINT}</p>
                </div>
              )}
            </div>
          </Section>

          <Section step={next()} id="sec-revenue" locked={readOnly} title="Revenue" hint="Enter each amount excluding tax. Tax is calculated from the Tax Code of each revenue head.">
            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="hidden grid-cols-[minmax(0,1fr)_11rem_7.5rem] gap-3 bg-slate-50 px-4 py-2 text-caption font-semibold uppercase tracking-wider text-slate-500 sm:grid" aria-hidden="true">
                <span>Revenue head</span><span className="text-right">Amount</span><span className="text-right">Tax</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {heads.length === 0 && <li className="px-4 py-3 text-table text-slate-500">No revenue heads are configured for this outlet's template.</li>}
                {heads.map((h) => {
                  const savedLine = readOnly ? savedLines[h.revenueCode] : null; // display mode: the tax code and rate the line was SAVED with
                  const problem = readOnly ? null : taxCodeProblem(h.taxCode, taxMap);
                  return (
                    <li key={h.revenueCode} className="grid grid-cols-[minmax(0,1fr)_9.5rem] items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_11rem_7.5rem]">
                      <div className="min-w-0">
                        <label htmlFor={`rev-${h.revenueCode}`} className="block break-words text-table font-medium text-slate-900">{h.revenueHead}</label>
                        <span id={`rev-${h.revenueCode}-tax`} className="block text-caption text-slate-500">
                          {h.revenueCode} ·{' '}
                          {problem
                            ? <span className="font-semibold text-rose-700" title={`Revenue Head [${h.revenueCode}] ${problem}.`}>Tax {h.taxCode || '—'} invalid</span>
                            : savedLine ? <>Tax {savedLine.taxCode} · {savedLine.taxPercentage}%</>
                              : <>Tax {h.taxCode || '—'}{taxMap[h.taxCode] ? ` · ${taxMap[h.taxCode].percentage}%` : ''}</>}
                        </span>
                      </div>
                      <AmountInput
                        id={`rev-${h.revenueCode}`}
                        value={revenue[h.revenueCode] ?? ''}
                        onChange={(v) => { setDirty(true); setRevenue({ ...revenue, [h.revenueCode]: v }); }}
                        describedBy={`rev-${h.revenueCode}-tax`}
                      />
                      <span className="col-span-2 text-right text-helper tabular-nums text-slate-500 sm:col-span-1 sm:text-table sm:text-slate-600">
                        <span className="sm:hidden">Tax </span>{num(figures.taxByHead[h.revenueCode])}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <dl className="space-y-1 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-table">
                <div className="flex justify-between gap-4 text-slate-700"><dt>Net revenue</dt><dd className="tabular-nums">{num(figures.net)}</dd></div>
                {figures.columns.map((c) => (
                  <div key={c.key} className="flex justify-between gap-4 text-slate-600"><dt>{c.label}</dt><dd className="tabular-nums">{num(c.amount)}</dd></div>
                ))}
                <div className="flex justify-between gap-4 border-t border-slate-200 pt-1.5 font-semibold text-slate-900"><dt>Gross revenue</dt><dd className="tabular-nums">{num(figures.gross)}</dd></div>
              </dl>
            </div>
          </Section>

          <Section
            step={next()}
            id="sec-collection"
            locked={readOnly}
            title="Collection"
            hint="Enter an amount for each way the day's revenue was collected. Leave the rest blank."
          >
            <CollectionEntry
              rows={gridLines}
              visibleRows={visibleCollectionRows(gridLines, collectionView)}
              onlyEntered={Boolean(collectionView)}
              enteredCount={enteredKeys(gridLines, collections).length}
              collections={collections}
              onAmount={(key, v) => { setDirty(true); setCollections((c) => ({ ...c, [key]: v })); }}
              onShowAll={() => setCollectionView(null)}
              onShowEntered={() => setCollectionView(enteredKeys(gridLines, collections))}
              totalCollection={figures.totalCollection}
              excessShort={figures.excessShort}
              noneAvailable={collectionLines.length === 0}
            />
          </Section>

          {/* One box: Manual Excess / Short, Rounding Off, Tips, Discounts / Complimentary, Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment, Other Adjustment (each only where the template
              shows it; in display mode only those with an amount). Hidden when none is shown. */}
          {boxShown.length > 0 && (
            <Section step={next()} id="sec-adjustments" locked={readOnly} title={ADJUSTMENT_BOX.title} hint={boxHint(boxShown)}>
              <AdjustmentBoxFields
                fields={boxShown}
                valueOf={boxValueOf}
                onChange={(f, v) => {
                  setDirty(true);
                  if (f.kind === 'collection') setCollections((c) => ({ ...c, [f.code]: v }));
                  else if (f.kind === 'manual') setAdjustments((x) => ({ ...x, [f.id]: v }));
                  else if (f.id === 'tips') setTips(v);
                  else setDiscounts(v);
                }}
                // A format error shows as soon as the text is invalid (not only after Save), so a mistyped amount is never mistaken for 0.
                errorOf={(f) => {
                  if (f.kind === 'collection') {
                    if (f.signed) {
                      const live = signedCollectionProblem(f, collections[f.code]);
                      return issueOf(`col-${f.code}`) || (live ? `${live}.` : undefined);
                    }
                    const negative = nonNegativeProblem(collections[f.code], f.label);
                    return negative ? `${negative}.` : undefined;
                  }
                  if (f.kind !== 'manual' || readOnly) return undefined;
                  const live = unsignedAdjustmentProblem(adjustments[f.id], f.label);
                  return issueOf(f.id) || (live ? `${live}.` : undefined);
                }}
                noteOf={(f) => (f.kind === 'manual' && splitShown ? savedAsText(adjustments[f.id], split.rest / 100) : '')}
                check={splitShown ? split : undefined}
                // The Total adds Manual Excess / Short and Rounding Off with the sign they will be saved with.
                totalValueOf={(f) => {
                  const v = boxValueOf(f);
                  if (f.kind !== 'manual' || readOnly || unsignedAdjustmentProblem(v, f.label)) return v;
                  const n = Math.abs(Number(String(v ?? '').trim() || 0));
                  return split.sign < 0 ? -n : n;
                }}
                remarkOf={(f) => collectionRemarks[f.code] ?? ''}
                onRemarkChange={(f, v) => { setDirty(true); setCollectionRemarks((r) => ({ ...r, [f.code]: v })); }}
                // Shown after Save / Submit was tried (or once the remark is too long), like the other required fields.
                remarkErrorOf={(f) => issueOf(`col-${f.code}-remark`) || (String(collectionRemarks[f.code] || '').trim().length > f.remark.max ? `${remarkProblem(f, collections[f.code], collectionRemarks[f.code])}.` : undefined)}
                notOffered={(f) => f.kind === 'collection' && collectionLines.some((m) => m.key === f.code && !m.selectable)}
                // Tips / Rounding Off: a saved read-only DSR shows its own copy; an editable one shows what the next save will copy.
                accountOf={(f) => (readOnly ? recordAccount(existing?.record, f) : mappingAccount(adjustmentAccounts, f))}
              />
            </Section>
          )}

          <Section
            step={next()}
            id="sec-docs"
            title="Documents"
            hint={readOnly ? 'The documents attached to this DSR. Supporting documents that arrive later can still be added.' : `The Revenue Document is required before you can submit. Everything else is optional, and you can add as many files as you need. ${ATTACHMENT_FORMATS} up to 10 MB each.`}
          >
            <div className="space-y-3">
              {DOCUMENT_SLOTS.map((slot) => {
                const files = documentsOfSlot(documents, slot.type);
                const canAdd = !readOnly && (slot.multiple || files.length === 0); // the Revenue Document is one file: once attached, it is replaced
                const err = (slot.required && issueOf('revenueDocument')) || uploadErrors[slot.type];
                const errId = `${slot.inputId}-err`;
                const labelId = `${slot.inputId}-label`;
                return (
                  <div key={slot.type} className={`rounded-2xl border px-4 py-3 ${err ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span id={labelId} className="text-table font-semibold text-slate-900">{slot.label}</span>
                        {slot.multiple && files.length > 0 && <span className="text-caption text-slate-500">{files.length} attached</span>}
                        {slot.required
                          ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-caption font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">Required</span>
                          : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-caption font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">Optional</span>}
                      </div>
                      {canAdd ? (
                        <label className={`btn-secondary relative shrink-0 cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 ${uploading || deleting ? 'pointer-events-none opacity-50' : ''}`}>
                          <Upload className="h-4 w-4" aria-hidden="true" />
                          <span aria-live="polite">{uploading?.type === slot.type ? progressLabel(uploading) : slot.multiple ? 'Add attachment' : 'Choose file'}</span>
                          <input
                            id={slot.inputId}
                            type="file"
                            className="sr-only"
                            multiple={slot.multiple}
                            disabled={Boolean(uploading) || Boolean(deleting)}
                            accept={ATTACHMENT_ACCEPT}
                            onChange={upload(slot.type)}
                            aria-labelledby={labelId}
                            aria-required={slot.required}
                            aria-invalid={Boolean(err)}
                            aria-describedby={err ? errId : undefined}
                          />
                        </label>
                      ) : uploading?.type === slot.type && <span className="shrink-0 text-helper font-semibold text-slate-600" aria-live="polite">{progressLabel(uploading)}</span>}
                    </div>
                    {files.length > 0 ? (
                      <ul className="mt-2 space-y-1.5">
                        {files.map((d) => documentRow(d, slot.item))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-helper text-slate-500">{slot.multiple ? 'No files added.' : 'No file selected.'}</p>
                    )}
                    <FieldError id={errId}>{err}</FieldError>
                  </div>
                );
              })}
            </div>
            {readOnly && <AddDocument key={id} record={existing.record} onAdded={(document) => setDocuments((d) => (document.dsrRecordId === existingRef.current?.record._id ? [...d, document] : d))} />}
          </Section>

          <Section step={next()} id="sec-remarks" locked={readOnly} title="Variation and remarks">
            <div className="space-y-4">
              <fieldset>
                <legend className="label">Was there a variation? <Required /></legend>
                <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" role="radiogroup">
                  {[[false, 'No'], [true, 'Yes']].map(([value, label]) => (
                    <label
                      key={label}
                      className={`cursor-pointer rounded-full px-5 py-1.5 text-helper font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary-500 ${hasVariation === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                    >
                      <input type="radio" name="variation" className="sr-only" checked={hasVariation === value} onChange={() => edit(setHasVariation)(value)} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {hasVariation && (
                <div>
                  <label className="label" htmlFor="vr">Variation remarks <Required /></label>
                  <textarea
                    id="vr"
                    rows={3}
                    className={`input ${invalidCls(issueOf('variationRemarks'))}`}
                    value={variationRemarks}
                    onChange={(e) => edit(setVariationRemarks)(e.target.value)}
                    aria-invalid={Boolean(issueOf('variationRemarks'))}
                    aria-describedby={issueOf('variationRemarks') ? 'vr-err' : undefined}
                    placeholder="Explain the variation"
                  />
                  <FieldError id="vr-err">{issueOf('variationRemarks')}</FieldError>
                </div>
              )}
              {cfgFinal.visible && (
                <div>
                  <label className="label" htmlFor="fr">
                    {cfgFinal.label} {cfgFinal.required ? <Required /> : <span className="font-normal text-slate-400">(optional)</span>}
                  </label>
                  <textarea id="fr" rows={2} className={`input ${invalidCls(issueOf('finalRemarks'))}`} value={finalRemarks} onChange={(e) => edit(setFinalRemarks)(e.target.value)} aria-invalid={Boolean(issueOf('finalRemarks'))} aria-describedby={issueOf('finalRemarks') ? 'fr-err' : undefined} />
                  <FieldError id="fr-err">{issueOf('finalRemarks')}</FieldError>
                </div>
              )}
            </div>
          </Section>
        </div>

        {/* Summary: sticky beside the form on wide screens; below it on smaller ones (the bottom bar keeps Save / Submit in reach) */}
        <aside className="space-y-4 xl:sticky xl:-top-1 xl:self-start" aria-label="DSR summary">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-card font-semibold text-slate-900">Summary</h2>
              <span className="text-caption text-slate-500">{readOnly ? 'As saved' : 'Updates as you type'}</span>
            </div>
            <dl className="mt-4 space-y-2 text-table">
              <div className="flex justify-between gap-4 text-slate-600"><dt>Net revenue</dt><dd className="tabular-nums">{num(figures.net)}</dd></div>
              <div className="flex justify-between gap-4 text-slate-600"><dt>Total tax</dt><dd className="tabular-nums">{num(figures.totalTax)}</dd></div>
              <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2"><dt className="font-semibold text-slate-900">Gross revenue</dt><dd className="text-card font-semibold tabular-nums text-slate-900">{num(figures.gross)}</dd></div>
              <div className="flex justify-between gap-4 text-slate-600"><dt>Total collection</dt><dd className="tabular-nums">{num(figures.totalCollection)}</dd></div>
              <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2"><dt className="font-semibold text-slate-900">Excess / short</dt><dd className="font-semibold"><ExcessShortValue value={figures.excessShort} /></dd></div>
            </dl>
            {!readOnly && <p className="mt-3 text-caption text-slate-500">Preview only: the server recalculates every figure when you save.</p>}
          </div>

          {/* Display mode: no checklist and no Save / Submit */}
          {!readOnly && (
          <div className="card p-5">
            <h2 className="text-body font-semibold text-slate-900">Before you {submitLabel.toLowerCase()}</h2>
            <ul className="mt-3 space-y-2 text-table">
              {checklist.map((c) => (
                <li key={c.key} className="flex items-start gap-2">
                  {c.done
                    ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />
                    : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />}
                  <span className={c.done ? 'text-slate-700' : 'text-slate-600'}>{c.label}<span className="sr-only">{c.done ? ' — done' : ' — not yet'}</span></span>
                </li>
              ))}
            </ul>
            <div className="mt-5 hidden gap-2.5 xl:flex">{actions(false)}</div>
            <p className="mt-3 hidden text-caption text-slate-500 xl:block">Save draft keeps it editable. {submitLabel} sends it to the Corporate Checker.</p>
          </div>
          )}
        </aside>
      </div>

      {/* Below xl: actions stay in reach at the bottom of the screen (not in display mode) */}
      {!readOnly && (
      <div className="sticky bottom-0 z-10 -mx-4 border-t lg:-bottom-8 border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 text-helper text-slate-500">
            Gross <span className="font-semibold tabular-nums text-slate-900">{num(figures.gross)}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <ExcessShortValue value={figures.excessShort} className="font-semibold" />
          </div>
          <div className="flex w-full gap-2.5 sm:w-auto">{actions(true)}</div>
        </div>
      </div>
      )}
    </div>
  );
};

// /outlet/dsr/new and /outlet/dsr/:id/edit render the form at the same place, so React would keep one instance when the page moves from a
// new DSR to its edit page (after Save draft, or a failed submit), and render once with editing = true but nothing loaded yet. Keying it by
// the DSR id gives every DSR a fresh form that loads its own saved data.
const DSREntryPage = () => {
  const { id } = useParams();
  return <DSREntry key={id || 'new'} />;
};

export default DSREntryPage;
