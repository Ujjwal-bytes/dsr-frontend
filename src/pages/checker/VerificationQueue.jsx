import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, CheckCircle2, Undo2, Search, SlidersHorizontal, ChevronDown, SearchX, ClipboardCheck, Loader2, Lock, LockOpen, Send } from 'lucide-react';
import API from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useNotify } from '../../components/Notifications';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import ProvisionalBadge from '../../components/ProvisionalBadge';
import { PageHeader, EmptyState } from '../../components/ui';
import MultiSelect from '../../components/MultiSelect';
import Modal from '../../components/Modal';
import DsrView from '../../components/DsrView';
import { NoDsrTag } from '../../components/NoDsrView';
import { isNoDsr } from '../../lib/noDsr';
import { usePagedList } from '../../lib/usePagedList';
import { downloadAttachment } from '../../lib/download';
import { DELETE_REASON_MAX } from '../../lib/attachments';
import { num, fmtDate, fmtDateTime, errMsg } from '../../lib/format';
import { dsrOutlet } from '../../lib/labels';
import { dateRangeError } from '../../lib/dsrFilters';
import { hasDateSelection, DATE_REQUIRED_MESSAGE, NO_RECORDS_FOR_DATE, guideParams, isPendingStatus, outsideRange } from '../../lib/dateGate';
import DatePrompt, { useDateGuide, OutsideRangeNotice } from '../../components/DatePrompt';
import { outletsInScope } from '../../lib/access';
import { duplicateNames, outletDisplay } from '../../lib/reportsView';
import { optionLabel } from '../../lib/dsrListView';
import {
  parseQueueQuery, queueSearch, queueApiParams, sameFilters, isFiltered, secondaryCount, tabOf, reviewStage, waitingFor, isOwnDsr,
  sapPostingOn, sapPostError, postResultToast, partPostToast, checkerActions, isLockedForPosting, partBlockers, partHasLines, partStatusText,
  PART_KEYS, PART_NAMES, PART_PATHS, EMPTY_FILTERS, QUEUE_TABS, PAGE_SIZES, DEFAULT_TAB,
} from '../../lib/verificationQueueView';

const outletKey = (o) => `${o?.outletCode || ''}|${o?.wbs || o?.outletWbs || ''}`;

// Signed amount, coloured as on the DSR List: "+120.00" excess, "-80.00" short (rose), 0.00 muted. The sign is also spelled out for screen readers.
const ExcessShort = ({ value }) => {
  const v = Number(value) || 0;
  return (
    <span className={v < 0 ? 'font-medium text-rose-700' : v > 0 ? 'font-medium text-primary-700' : 'text-slate-400'}>
      {v > 0 ? '+' : ''}{num(v)}
      {v !== 0 && <span className="sr-only">{v < 0 ? ' short' : ' excess'}</span>}
    </span>
  );
};

// Corporate Checker worklist. Default view = SUBMITTED DSRs (awaiting review), oldest business date first.
const VerificationQueue = () => {
  const { user, hasPermission } = useAuth();
  const notify = useNotify();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  // APPLIED filters live in the URL; the form edits a draft until Apply (Enter), so typing never fires partial requests.
  const applied = useMemo(() => parseQueueQuery(searchParams), [searchKey]);
  const [draft, setDraft] = useState(applied);
  const [moreOpen, setMoreOpen] = useState(() => secondaryCount(applied) > 0);
  // Phones only: dates and secondary filters fold away (open while no date is chosen, since the queue needs one).
  const [filtersOpen, setFiltersOpen] = useState(() => !hasDateSelection(applied));
  useEffect(() => {
    setDraft(applied);
    if (secondaryCount(applied) > 0) setMoreOpen(true);
  }, [searchKey]);

  const [options, setOptions] = useState({ locations: [], brands: [], businessAreas: [] });
  const [lookupOutlets, setLookupOutlets] = useState([]);
  const [areaNames, setAreaNames] = useState({});
  const [detail, setDetail] = useState(null);
  const [openingId, setOpeningId] = useState('');
  const [reason, setReason] = useState('');
  const [sendingBack, setSendingBack] = useState(false);
  const [busy, setBusy] = useState(''); // '' | 'post' | 'send-back'
  // The last Post SAP did not take (the DSR stays SUBMITTED): { outcome: 'REFUSED' | 'UNREACHABLE', message }. Shown in the red box; Post stays enabled.
  const [sapError, setSapError] = useState(null);
  const sapErrorRef = useRef(null);

  const tab = tabOf(applied.tab);
  // Nothing is loaded until a business date is chosen (client requirement); the tab, search and other filters still apply alongside it.
  const dateChosen = hasDateSelection(applied);
  const queueParams = { ...queueApiParams(applied), status: tab.status };
  const queueList = usePagedList('/dsr', { baseParams: queueParams, initialSort: 'businessDate', enabled: dateChosen });
  // The backlog: how many DSRs of this tab wait and on which business dates (the bell, dashboards and sidebar open the queue without a
  // date). The prompt offers exactly that span, and a date-filtered "To review" / "Sent back" view warns when it leaves pending DSRs out.
  const [guideVersion, setGuideVersion] = useState(0);
  const guide = useDateGuide(guideParams(queueParams), true, guideVersion);
  const statusLabel = { review: 'submitted', SENT_BACK: 'sent back', POSTED: 'posted' }[tab.key] || '';

  useEffect(() => {
    let cancelled = false;
    API.get('/dsr/filter-options').then((res) => { if (!cancelled) setOptions(res.data.data); }).catch(() => {});
    // Display only: the outlet master tells which names are shared by several outlets (those keep their code on screen), and the
    // business-area master turns area codes into names. Roles without those masters simply see codes.
    if (hasPermission('OUTLET_READ')) {
      API.get('/outlets', { params: { limit: 200 } })
        .then((res) => { if (!cancelled) setLookupOutlets(outletsInScope(user, res.data.data.records)); })
        .catch(() => {});
    }
    if (hasPermission('BUSINESS_AREA_READ')) {
      API.get('/business-areas', { params: { limit: 200 } })
        .then((res) => {
          if (!cancelled) setAreaNames(Object.fromEntries(res.data.data.records.filter((a) => a.businessAreaName).map((a) => [a.businessAreaCode, a.businessAreaName])));
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, []);

  const dupes = useMemo(() => {
    const byId = new Map();
    for (const o of lookupOutlets) byId.set(outletKey(o), o);
    for (const r of queueList.records) { const o = dsrOutlet(r); if (o && !byId.has(outletKey(o))) byId.set(outletKey(o), o); }
    return duplicateNames([...byId.values()]);
  }, [lookupOutlets, queueList.records]);
  const outletOf = (r) => outletDisplay(dsrOutlet(r), dupes);

  // ---- Filters -------------------------------------------------------------------------------------------------------------------
  const draftRangeError = dateRangeError(draft.fromDate, draft.toDate);
  const dirty = !sameFilters(draft, applied);
  const filtered = isFiltered(applied);
  const canReset = filtered || !sameFilters({ ...draft, tab: DEFAULT_TAB }, EMPTY_FILTERS);
  const moreCount = secondaryCount(draft);
  const hiddenCount = ['fromDate', 'toDate', 'businessAreaCode', 'locationCode', 'brandCode'].filter((k) => applied[k]).length;
  const set = (k) => (e) => setDraft((f) => ({ ...f, [k]: e.target.value }));
  // Choosing, changing or clearing the business date applies at once (with the rest of the form), so results of a previous date never stay.
  // A range picked on the date prompt or the backlog notice (the queue's dates are always business dates).
  const pickRange = (fromDate, toDate) => {
    const next = { ...draft, fromDate, toDate };
    setDraft(next);
    setSearchParams(queueSearch({ ...next, tab: applied.tab }));
  };
  const setDate = (k) => (e) => {
    const next = { ...draft, [k]: e.target.value };
    setDraft(next);
    if (!dateRangeError(next.fromDate, next.toDate)) setSearchParams(queueSearch({ ...next, tab: applied.tab }));
  };

  const apply = (e) => {
    e?.preventDefault();
    if (draftRangeError) return;
    setSearchParams(queueSearch({ ...draft, tab: applied.tab }));
    setFiltersOpen(false);
  };
  // Reset clears search and filters but stays on the current tab.
  const reset = () => { setDraft({ ...EMPTY_FILTERS, tab: applied.tab }); setSearchParams(queueSearch({ tab: applied.tab })); };
  const chooseTab = (key) => setSearchParams(queueSearch({ ...applied, tab: key }));

  // ---- Review --------------------------------------------------------------------------------------------------------------------
  const open = async (id) => {
    setOpeningId(id);
    try {
      const res = await API.get(`/dsr/${id}`);
      setDetail(res.data.data);
      setReason('');
      setSendingBack(false);
      setSapError(null);
    } catch (err) {
      notify.error(errMsg(err, 'Failed to load the DSR'));
    } finally {
      setOpeningId('');
    }
  };
  // ?open=<id> (the header bell): open that DSR once, then drop the parameter so a reload or Back does not reopen it.
  const openParam = searchParams.get('open');
  useEffect(() => {
    if (!openParam) return;
    open(openParam);
    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
  }, [openParam]);
  const documentAdded = (document) => setDetail((d) => (d && d.record._id === document.dsrRecordId ? { ...d, attachments: [...d.attachments, document] } : d));
  const closeDetail = () => { if (!busy) setDetail(null); };

  // Corporate Checker, DSR not posted: soft delete with a required reason (asked in the app's own dialog). The server re-checks everything.
  const deleteDocument = async (document) => {
    const reason = await notify.confirm({
      title: 'Delete this document?',
      message: `"${document.originalName}" will be removed from this DSR and can no longer be viewed or downloaded here. The deletion and your reason are recorded in the audit log.`,
      input: { label: 'Reason', placeholder: 'e.g. wrong file, duplicate, unreadable', maxLength: DELETE_REASON_MAX, required: true },
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!reason) return;
    const dsrId = detail.record._id;
    try {
      await API.post(`/dsr/${dsrId}/attachments/${document._id}/delete`, { reason });
      setDetail((d) => (d && d.record._id === dsrId ? { ...d, attachments: d.attachments.filter((a) => a._id !== document._id) } : d));
      notify.success('Document deleted.');
    } catch (err) {
      notify.error(errMsg(err, 'Could not delete the document'));
      if (err?.response?.status === 409) open(dsrId); // posted or changed meanwhile: show the real state
    }
  };

  // Send back and Approve (Verify & Post has its own handler below).
  const act = async (action, okMessage) => {
    setBusy(action);
    try {
      await API.post(`/dsr/${detail.record._id}/${action}`, action === 'send-back' ? { reason: reason.trim() } : undefined);
      notify.success(okMessage);
      setDetail(null);
      queueList.reload();
      setGuideVersion((n) => n + 1);
    } catch (err) {
      notify.error(errMsg(err, 'Action failed'));
      // 409 = someone else already acted on this DSR (or a Post is waiting for SAP on it): close the stale review and refresh the queue.
      if (err?.response?.status === 409) { setDetail(null); queueList.reload(); setGuideVersion((n) => n + 1); }
    } finally {
      setBusy('');
    }
  };

  // Reloads the DSR shown (after Lock, Unlock or a part post) without clearing SAP's message.
  const refresh = async (id) => {
    try {
      const res = await API.get(`/dsr/${id}`);
      setDetail((d) => (d && d.record._id === id ? res.data.data : d));
    } catch (err) {
      notify.error(errMsg(err, 'Failed to reload the DSR'));
    }
    queueList.reload();
    setGuideVersion((n) => n + 1);
  };

  // SAP off: Verify & Post (the DSR is POSTED; nothing is sent to SAP). With SAP on the server refuses it: Lock, then post each part.
  const post = async () => {
    setBusy('post');
    try {
      const res = await API.post(`/dsr/${detail.record._id}/post`);
      const toast = postResultToast(res);
      notify[toast.tone](toast.message);
      setDetail(null);
      queueList.reload();
      setGuideVersion((n) => n + 1);
    } catch (err) {
      notify.error(errMsg(err, 'Action failed'));
      if (err?.response?.status === 409) { setDetail(null); queueList.reload(); setGuideVersion((n) => n + 1); }
    } finally {
      setBusy('');
    }
  };

  // SAP on: Lock (SUBMITTED -> LOCKED; nothing can change any more, except adding slips) and Unlock (back to SUBMITTED, only while no part is posted).
  const lockAction = async (action) => {
    const r = detail.record;
    if (action === 'lock') {
      const ok = await notify.confirm({
        title: 'Lock this DSR for posting?',
        message: `The DSR of ${outletOf(r).name} for ${fmtDate(r.businessDate)} (gross revenue ${num(r.grossRevenue)}) is verified and locked: it can no longer be edited or sent back, and its documents can no longer be deleted (Collection Slips and Credit Card Slips can still be added). Then post Revenue and Collection to SAP. You can unlock it until a part is posted.`,
        confirmLabel: 'Lock',
      });
      if (!ok) return;
    }
    const dsrId = r._id;
    setBusy(action);
    setSapError(null);
    try {
      await API.post(`/dsr/${dsrId}/${action}`);
      notify.success(action === 'lock' ? 'DSR locked. Post Revenue and Collection to SAP.' : 'DSR unlocked: it is Submitted again.');
      await refresh(dsrId);
    } catch (err) {
      notify.error(errMsg(err, 'Action failed'));
      if (err?.response?.status === 409) await refresh(dsrId);
    } finally {
      setBusy('');
    }
  };

  // SAP on, DSR locked: posts one part (revenue or collection) while the checker waits for SAP. Accepted -> that part is posted (the DSR becomes
  // Partially posted, then Posted with the second part). Refused or not reached -> nothing is posted for that part; the red box shows why and the
  // part can be posted again.
  const postPart = async (part) => {
    const dsrId = detail.record._id;
    setBusy(`post-${part}`);
    setSapError(null);
    try {
      const res = await API.post(`/dsr/${dsrId}/post/${PART_PATHS[part]}`);
      const toast = partPostToast(res, part);
      notify[toast.tone](toast.message);
      await refresh(dsrId);
    } catch (err) {
      const sap = sapPostError(err);
      if (sap) {
        setSapError({ ...sap, part });
        notify.error(sap.outcome === 'REFUSED' ? `Not posted: SAP refused the ${PART_NAMES[part].toLowerCase()} part.` : 'Not posted: SAP is not reachable right now.');
        await refresh(dsrId);
        return;
      }
      if (!err?.response) {
        // No answer from the server: whether the part was posted is unknown here, so show its real state.
        notify.error('No answer from the server. The part may have been posted: its current state is shown again.');
        await refresh(dsrId);
        return;
      }
      notify.error(errMsg(err, 'Action failed'));
      // Refused because the part cannot be sent to SAP (the masters changed since it was opened): show the server's list for that part.
      const blockers = err.response.data?.errors;
      if (err.response.status === 400 && Array.isArray(blockers) && blockers.length) {
        setDetail((d) => (d ? { ...d, sapPartBlockers: { ...(d.sapPartBlockers || {}), [part]: blockers } } : d));
      }
      if (err.response.status === 409) await refresh(dsrId);
    } finally {
      setBusy('');
    }
  };
  useEffect(() => { if (sapError && sapErrorRef.current) sapErrorRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [sapError]);

  const verifyAndPost = async () => {
    const r = detail.record;
    const ok = await notify.confirm({
      title: 'Verify and post this DSR?',
      message: `The DSR of ${outletOf(r).name} for ${fmtDate(r.businessDate)} (gross revenue ${num(r.grossRevenue)}) will be posted and locked. Supporting documents can still be added afterwards.`,
      confirmLabel: 'Verify & Post',
    });
    if (ok) post();
  };

  const reasonMissing = !reason.trim();
  const rec = detail?.record;
  const sapOn = sapPostingOn(detail);
  const lockedForPosting = isLockedForPosting(rec);
  // SUBMITTED: send back, verify & post (SAP off) or lock (SAP on). LOCKED / PARTIALLY_POSTED (SAP on): post each part, unlock.
  const canDecide = rec?.status === 'SUBMITTED' || (sapOn && lockedForPosting);
  const ownDsr = isOwnDsr(rec, user?._id);
  const actions = checkerActions(detail);
  // A No DSR declaration is approved (DSR_VERIFY) or sent back; it is never verified, posted or sent to SAP.
  const declaration = isNoDsr(rec);
  // Send back needs DSR_VERIFY, Verify & Post needs DSR_POST (the same permissions the server checks); each button follows its own.
  const canSendBack = rec?.status === 'SUBMITTED' && !ownDsr && hasPermission('DSR_VERIFY');
  const canPost = actions.verifyAndPost && !ownDsr && !declaration && hasPermission('DSR_POST');
  const canApprove = rec?.status === 'SUBMITTED' && !ownDsr && declaration && hasPermission('DSR_VERIFY');
  // SAP on: Lock / Unlock need DSR_VERIFY, each part's Post needs DSR_POST (as the server checks).
  const canLock = actions.lock && !ownDsr && !declaration && hasPermission('DSR_VERIFY');
  const canUnlock = actions.unlock && !ownDsr && hasPermission('DSR_VERIFY');
  const postableParts = !ownDsr && hasPermission('DSR_POST') ? actions.parts : [];
  const hasActions = canSendBack || canPost || canApprove || canLock || canUnlock || postableParts.length > 0;
  const postingPart = busy.startsWith('post-') ? busy.slice(5) : '';
  const approveDeclaration = async () => {
    const ok = await notify.confirm({
      title: 'Approve this No DSR declaration?',
      message: `${outletOf(rec).name} declared no DSR for ${fmtDate(rec.businessDate)}. Once approved it is final and cannot be changed.`,
      confirmLabel: 'Approve',
    });
    if (ok) act('approve', 'No DSR declaration approved.');
  };
  // SAP on: the parts this DSR has (a part without lines has nothing to send) and what stops each from being sent (from the server).
  const sapPartsShown = sapOn && !declaration && (rec?.status === 'SUBMITTED' || lockedForPosting) ? PART_KEYS.filter((p) => partHasLines(detail, p)) : [];
  // Row level: a DSR this user can decide on gets the primary Review action; everything else is View.
  const canReview = (r) => (r.status === 'SUBMITTED' || isLockedForPosting(r)) && !isOwnDsr(r, user?._id) && (isNoDsr(r) ? hasPermission('DSR_VERIFY') : (hasPermission('DSR_VERIFY') || hasPermission('DSR_POST')));

  // ---- Table ---------------------------------------------------------------------------------------------------------------------
  const onReviewTab = tab.key === DEFAULT_TAB;
  const columns = [
    {
      header: 'Business Date',
      sortKey: 'businessDate',
      sortLabel: 'business date',
      className: 'hidden md:table-cell',
      cell: (r) => <span className="font-medium tabular-nums text-slate-900">{fmtDate(r.businessDate)}</span>,
    },
    {
      header: 'Outlet',
      sortKey: 'outletCode',
      sortLabel: 'outlet code',
      wrap: true,
      cell: (r) => {
        const o = dsrOutlet(r);
        const { name, code } = outletOf(r);
        const waiting = waitingFor(r.workflow);
        return (
          <div className="min-w-[8rem] max-w-[52vw] sm:max-w-[18rem] lg:max-w-[16rem] 2xl:max-w-[22rem]">
            <div className="truncate font-semibold text-slate-900" title={code && !name.includes(code) ? `${name} · ${code}` : name}>{name}</div>
            {/* The business area by name only (a bare area code adds noise; it stays available as a filter) */}
            {areaNames[r.businessAreaCode] && <div className="mt-0.5 truncate text-helper text-slate-500">{areaNames[r.businessAreaCode]}</div>}
            {/* Phones: the date and waiting time columns are hidden, so they are summarized here */}
            <div className="mt-1 text-helper tabular-nums text-slate-600 md:hidden">
              {fmtDate(r.businessDate)}{waiting ? ` · ${waiting.days === 0 ? 'submitted today' : `waiting ${waiting.text}`}` : ''}
            </div>
            {isNoDsr(r) ? (
              // A No DSR declaration: the tag and its reason (it has no amounts)
              <div className="mt-1 space-y-1">
                <NoDsrTag />
                <div className="line-clamp-2 text-helper text-slate-700" title={r.finalRemarks || ''}>{r.finalRemarks}</div>
              </div>
            ) : (
              /* Below xl the amount columns are hidden, so the two figures a checker compares first are summarized here */
              <div className="mt-0.5 text-helper tabular-nums text-slate-600 xl:hidden">
                Gross {num(r.grossRevenue)} · <ExcessShort value={r.excessShort} />
              </div>
            )}
            {(o?.retired || o?.provisionalLocation || (r.status === 'SUBMITTED' && isOwnDsr(r, user?._id))) && (
              <div className="mt-1 flex flex-wrap gap-1">
                {r.status === 'SUBMITTED' && isOwnDsr(r, user?._id) && (
                  <span className="badge bg-slate-100 font-medium text-slate-600" title="You created, edited or submitted this DSR, so another checker must review it.">Your DSR</span>
                )}
                {o.retired && <span className="badge bg-slate-100 font-medium text-slate-600" title="This outlet is no longer in the outlet master; the DSR keeps the outlet as it was recorded.">Outlet retired</span>}
                <ProvisionalBadge outlet={o} />
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Submitted',
      sortKey: 'submittedAt',
      sortLabel: 'submission time',
      wrap: true,
      className: 'hidden md:table-cell',
      cell: (r) => {
        const waiting = waitingFor(r.workflow);
        const stage = reviewStage(r);
        return (
          <div className="min-w-[8.5rem]">
            <div className="tabular-nums text-slate-900">{fmtDateTime(r.submittedAt)}</div>
            {/* Time in the current stage; two days or more is highlighted (muted amber) so old work stands out */}
            {waiting && (
              <div className={`text-helper ${waiting.days >= 2 ? 'font-medium text-amber-800' : 'text-slate-500'}`} title={waiting.title}>
                {waiting.days === 0 ? 'Today' : `Waiting ${waiting.text}`}
              </div>
            )}
            {onReviewTab && stage.key === 'verified' && <div className="mt-0.5 text-helper font-medium text-primary-800">{stage.label}</div>}
          </div>
        );
      },
    },
    // Every row on "To review" is SUBMITTED, so the status column only appears on the other tabs.
    ...(onReviewTab ? [] : [{
      header: 'Status',
      sortKey: 'status',
      sortLabel: 'status',
      wrap: true,
      className: 'hidden sm:table-cell',
      cell: (r) => {
        const stage = reviewStage(r);
        return (
          <div className="min-w-[7rem]">
            {isNoDsr(r) && <NoDsrTag className="mb-1" />}
            <StatusBadge status={r.status} />
            {stage.key === 'verified' && <div className="mt-1 text-caption text-slate-500">{stage.label}</div>}
          </div>
        );
      },
    }]),
    { header: 'Gross Revenue', sortKey: 'grossRevenue', sortLabel: 'gross revenue', align: 'right', className: 'hidden xl:table-cell', cell: (r) => (isNoDsr(r) ? <span className="text-slate-400">—</span> : <span className="font-medium tabular-nums text-slate-900">{num(r.grossRevenue)}</span>) },
    { header: 'Total Collection', sortKey: 'totalCollection', sortLabel: 'total collection', align: 'right', className: 'hidden xl:table-cell', cell: (r) => (isNoDsr(r) ? <span className="text-slate-400">—</span> : <span className="tabular-nums">{num(r.totalCollection)}</span>) },
    { header: 'Excess / Short', align: 'right', className: 'hidden xl:table-cell', cell: (r) => (isNoDsr(r) ? <span className="text-slate-400">—</span> : <span className="tabular-nums"><ExcessShort value={r.excessShort} /></span>) },
    {
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (r) => {
        const review = canReview(r);
        const { name } = outletOf(r);
        const label = `${review ? 'Review' : 'View'} ${isNoDsr(r) ? 'No DSR declaration' : 'DSR'} of ${name} for ${fmtDate(r.businessDate)}`;
        return (
          <button
            type="button"
            onClick={() => open(r._id)}
            disabled={openingId === r._id}
            aria-label={label}
            title={label}
            className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-full px-3 text-helper font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 sm:min-h-[32px] ${
              review ? 'bg-primary-700 text-white hover:bg-primary-800' : 'border border-slate-200 bg-white text-slate-700 hover:border-primary-300 hover:text-primary-800'
            }`}
          >
            {review ? <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span className="hidden sm:inline">{review ? 'Review' : 'View'}</span>
          </button>
        );
      },
    },
  ].map((c) => ({ ...c, className: `${c.className || ''} px-3` }));

  // Location / Brand / Business area: several values may be ticked (none = all); applied together with the other filters.
  const selectField = (key, id, label, allLabel, items, labelOf = optionLabel) => (
    <MultiSelect
      id={id}
      className="md:w-48"
      label={label}
      allLabel={allLabel}
      options={items.map((i) => ({ value: i.code, label: labelOf(i) }))}
      value={draft[key]}
      onChange={(v) => setDraft((f) => ({ ...f, [key]: v }))}
    />
  );

  // Every empty result is for a chosen business date (without one nothing is loaded and the date prompt is shown instead).
  const EMPTY_TEXT = {
    review: 'No submitted DSRs are waiting for verification for this date.',
    SENT_BACK: 'No DSR of this date is with an outlet for correction.',
    POSTED: 'No DSR of this date has been posted.',
    all: 'There are no submitted, sent back or posted DSRs of this date in your scope.',
  };
  const narrowed = Boolean(applied.search.trim()) || secondaryCount(applied) > 0;
  const empty = (
    <EmptyState
      className="py-16"
      icon={narrowed ? SearchX : CheckCircle2}
      title={NO_RECORDS_FOR_DATE}
      text={narrowed ? `Nothing in “${tab.label}” matches the current date, search or filters.` : EMPTY_TEXT[tab.key]}
    />
  );
  const datePrompt = <DatePrompt guide={guide} status={tab.status} statusLabel={statusLabel} noun="queue" onPick={pickRange} />;
  const outside = dateChosen && isPendingStatus(tab.status) && !queueList.loading && !queueList.error ? outsideRange(guide?.pending, queueList.pagination.total) : 0;

  // The whole review backlog in the checker's scope, whatever dates are chosen (from the date guide; not shown until it has loaded).
  const backlog = onReviewTab && !narrowed && typeof guide?.pending?.count === 'number' ? guide.pending.count : null;
  const countText = backlog === null ? '' : backlog === 0 ? 'No DSRs waiting' : `${backlog.toLocaleString('en-IN')} DSR${backlog === 1 ? '' : 's'} to review`;

  const name = rec ? outletOf(rec).name : '';

  return (
    <div className="space-y-5">
      <PageHeader title="Verification Queue" subtitle="Submitted DSRs waiting for Checker review. Verify and post them, or send them back to the outlet with a reason.">
        {countText && <p className="mt-2 text-helper font-semibold text-slate-700" aria-live="polite">{countText}</p>}
      </PageHeader>

      <section className="card overflow-hidden" aria-label="Verification queue">
        <div className="overflow-x-auto overflow-y-hidden border-b border-slate-100 px-1 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden">
          <div className="flex min-w-max gap-1" role="group" aria-label="Queue view">
            {QUEUE_TABS.map((t) => {
              const active = tab.key === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseTab(t.key)}
                  className={`border-b-2 px-2 py-3 text-helper font-semibold transition-colors sm:px-3 ${
                    active ? 'border-primary-700 text-primary-800' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={apply} className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 md:flex-row md:flex-wrap md:items-end" role="search" aria-label="Search and filter the queue">
          <div className="min-w-0 md:w-64 xl:w-80">
            <label className="label" htmlFor="vq-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="vq-search"
                type="search"
                className="input py-2 pl-9"
                placeholder="Outlet, code or collection no."
                value={draft.search}
                onChange={set('search')}
                title="Searches outlet name, outlet code, WBS, collection number and revenue document reference"
                maxLength={50}
              />
            </div>
          </div>

          <div id="vq-filters" className={`${filtersOpen ? 'flex' : 'hidden'} flex-col gap-3 md:contents`}>
            <div className="min-w-0" role="group" aria-labelledby="vq-date-label">
              <span id="vq-date-label" className="label">Business date</span>
              <div className="flex items-center gap-2">
                <input aria-label="Business date from" type="date" className="input min-w-0 flex-1 py-2 sm:w-[9.5rem] sm:flex-none" value={draft.fromDate} onChange={setDate('fromDate')} aria-invalid={Boolean(draftRangeError) || !dateChosen} aria-describedby={draftRangeError ? 'vq-range-error' : undefined} />
                <span className="text-slate-400" aria-hidden="true">–</span>
                <input aria-label="Business date to" type="date" className="input min-w-0 flex-1 py-2 sm:w-[9.5rem] sm:flex-none" value={draft.toDate} onChange={setDate('toDate')} aria-invalid={Boolean(draftRangeError) || !dateChosen} aria-describedby={draftRangeError ? 'vq-range-error' : undefined} />
              </div>
            </div>
            <div className={`flex-col gap-3 md:flex-row ${moreOpen ? 'flex' : 'flex md:hidden'}`}>
              {selectField('businessAreaCode', 'vq-area', 'Business area', 'All business areas', options.businessAreas, (a) => areaNames[a.code] || a.code)}
              {selectField('locationCode', 'vq-location', 'Location', 'All locations', options.locations)}
              {selectField('brandCode', 'vq-brand', 'Brand', 'All brands', options.brands)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:ml-auto md:pb-0.5">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-helper font-semibold text-slate-700 md:hidden"
              aria-expanded={filtersOpen}
              aria-controls="vq-filters"
              onClick={() => setFiltersOpen((o) => !o)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filters{hiddenCount ? ` (${hiddenCount})` : ''}
              <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="hidden items-center gap-1 text-helper font-semibold text-slate-600 hover:text-slate-900 md:inline-flex"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((o) => !o)}
            >
              {moreOpen ? 'Less filters' : `More filters${moreCount ? ` (${moreCount})` : ''}`}
            </button>
            <div className="ml-auto flex items-center gap-4 md:ml-0">
              <button type="button" className="text-helper font-semibold text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-300" disabled={!canReset} onClick={reset}>Reset</button>
              <button type="submit" className="btn-primary px-4 py-2" disabled={!dirty || Boolean(draftRangeError)}>Apply</button>
            </div>
          </div>
          {draftRangeError && <p id="vq-range-error" role="alert" className="w-full text-helper font-medium text-rose-700">{draftRangeError}</p>}
          {!dateChosen && !draftRangeError && <p className="w-full text-helper font-medium text-rose-700">{DATE_REQUIRED_MESSAGE}</p>}
        </form>

        {dateChosen && <OutsideRangeNotice outside={outside} pending={guide?.pending} statusLabel={statusLabel} onShowAll={pickRange} />}
        {!dateChosen ? datePrompt : (
        <DataTable
          className=""
          scrollClassName="min-h-[16rem] md:max-h-[calc(100vh-16rem)]"
          columns={columns}
          data={queueList.records}
          loading={queueList.loading}
          keepRowsWhileLoading
          error={queueList.error}
          onRetry={queueList.reload}
          pagination={queueList.error ? null : queueList.pagination}
          onPageChange={queueList.setPage}
          pageSizeOptions={PAGE_SIZES}
          onPageSizeChange={queueList.setPageSize}
          sort={queueList.sort}
          onSort={queueList.setSort}
          empty={empty}
        />
        )}
      </section>

      <Modal
        isOpen={Boolean(detail)}
        onClose={closeDetail}
        title={detail ? `${hasActions ? 'Review' : declaration ? 'No DSR' : 'DSR'}${declaration && (canSendBack || canApprove) ? ' No DSR' : ''} · ${name} · ${fmtDate(rec.businessDate)}` : ''}
        maxWidth="max-w-4xl"
        footer={
          hasActions ? (
            sendingBack && canSendBack ? (
              <>
                <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => setSendingBack(false)}>Cancel</button>
                <button type="button" className="btn-danger" disabled={Boolean(busy) || reasonMissing} onClick={() => act('send-back', declaration ? 'No DSR declaration sent back to the outlet.' : 'DSR sent back to the outlet.')}>
                  <Undo2 className="h-4 w-4" aria-hidden="true" /> {busy === 'send-back' ? 'Sending back…' : 'Confirm send back'}
                </button>
              </>
            ) : (
              <>
                {canSendBack && (
                  <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => setSendingBack(true)}>
                    <Undo2 className="h-4 w-4" aria-hidden="true" /> Send back
                  </button>
                )}
                {canApprove && (
                  <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={approveDeclaration}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {busy === 'approve' ? 'Approving…' : 'Approve'}
                  </button>
                )}
                {canPost && (
                  <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={verifyAndPost} aria-busy={busy === 'post'}>
                    {busy === 'post' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    {' '}{busy === 'post' ? 'Posting…' : 'Verify & Post'}
                  </button>
                )}
                {canUnlock && (
                  <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={() => lockAction('unlock')} aria-busy={busy === 'unlock'}>
                    <LockOpen className="h-4 w-4" aria-hidden="true" /> {busy === 'unlock' ? 'Unlocking…' : 'Unlock'}
                  </button>
                )}
                {canLock && (
                  <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={() => lockAction('lock')} aria-busy={busy === 'lock'}>
                    <Lock className="h-4 w-4" aria-hidden="true" /> {busy === 'lock' ? 'Locking…' : 'Lock'}
                  </button>
                )}
                {postableParts.map((p) => {
                  const blocked = partBlockers(detail, p).length > 0;
                  return (
                    <button key={p} type="button" className="btn-primary" disabled={Boolean(busy) || blocked} onClick={() => postPart(p)} aria-busy={postingPart === p}
                      title={blocked ? `The ${PART_NAMES[p].toLowerCase()} part cannot be sent to SAP yet: see the list above.` : undefined}>
                      {postingPart === p ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                      {' '}{postingPart === p ? `Posting ${PART_NAMES[p].toLowerCase()}…` : `Post ${PART_NAMES[p]}`}
                    </button>
                  );
                })}
              </>
            )
          ) : null
        }
      >
        {detail && (
          <>
            {canDecide && ownDsr && (
              <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-helper text-amber-900">
                You created, edited or submitted this DSR, so a different checker must send it back, verify or post it (maker-checker separation).
              </p>
            )}
            {sapPartsShown.length > 0 && (
              <div className="rounded-2xl border border-slate-200 px-4 py-3 text-helper" data-testid="sap-parts">
                <p className="font-semibold text-slate-900">
                  SAP posting{lockedForPosting ? ' · locked' : ''}
                </p>
                {!lockedForPosting && <p className="text-slate-600">Lock the DSR, then post Revenue and Collection to SAP separately.</p>}
                <ul className="mt-2 space-y-2">
                  {sapPartsShown.map((p) => {
                    const part = detail.sapParts && detail.sapParts[p];
                    const blockers = partBlockers(detail, p);
                    return (
                      <li key={p} data-testid={`sap-part-${p}`}>
                        <span className="font-medium text-slate-900">{PART_NAMES[p]}:</span>{' '}
                        <span className={part?.posted ? 'text-primary-800' : 'text-slate-700'}>{part ? partStatusText(part) : 'Not posted'}</span>
                        {part && !part.posted && part.lastError && <span className="block break-words text-rose-800">Last try: {part.lastError}</span>}
                        {blockers.length > 0 && (
                          <div role="alert" className="mt-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900">
                            <p className="font-semibold">The {PART_NAMES[p].toLowerCase()} part cannot be sent to SAP yet:</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {postingPart && (
              <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl border border-primary-200 bg-primary-50 px-4 py-3 text-helper text-primary-900" data-testid="sap-posting">
                <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Posting {PART_NAMES[postingPart].toLowerCase()} to SAP…</p>
                  <p>Waiting for SAP's answer. Please keep this window open.</p>
                </div>
              </div>
            )}
            {sapError && !postingPart && (
              <div ref={sapErrorRef} role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-helper text-rose-900" data-testid="sap-post-error">
                <p className="font-semibold">{sapError.outcome === 'REFUSED' ? `Not posted: SAP refused the ${PART_NAMES[sapError.part].toLowerCase()} part.` : `Not posted: the ${PART_NAMES[sapError.part].toLowerCase()} part did not reach SAP.`}</p>
                {sapError.outcome === 'REFUSED'
                  ? <p className="mt-1 break-words">SAP says: <span className="font-medium">{sapError.message}</span></p>
                  : <p className="mt-1 break-words">{sapError.message}</p>}
                <p className="mt-1">
                  Nothing was posted for this part. {sapError.outcome === 'REFUSED' ? 'Fix the cause, then post it again.' : 'You can post it again later.'}
                </p>
              </div>
            )}
            {/* Totals, breakdown, documents and history are all in DsrView (gross / collection / excess-short lead it) */}
            {canSendBack && sendingBack && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <label className="label" htmlFor="sb-reason">Reason for sending back <span className="text-rose-600" aria-hidden="true">*</span><span className="sr-only">(required)</span></label>
                <textarea id="sb-reason" rows={3} className="input bg-white" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain what the outlet needs to correct, e.g. which amount or document is wrong" autoFocus />
              </div>
            )}
            {canDecide && !ownDsr && !sendingBack && hasActions && (
              <p className="text-helper text-slate-500">
                {declaration
                  ? 'The outlet declared that no DSR was filled for this day. Approve the reason, or send it back so the outlet corrects it or enters a DSR instead.'
                  : lockedForPosting
                    ? 'This DSR is locked: it can no longer be edited or sent back. Post each part to SAP.'
                    : sapOn
                      ? 'Check that collection agrees with gross revenue and that the documents support the figures, then lock it for posting to SAP, or send it back with a reason.'
                      : 'Check that collection agrees with gross revenue and that the documents support the figures, then verify and post, or send it back with a reason.'}
              </p>
            )}
            <DsrView
              data={detail}
              onDownload={(a) => downloadAttachment(a).catch((e) => notify.error(errMsg(e, 'Download failed')))}
              onDocumentAdded={documentAdded}
              onDeleteDocument={deleteDocument}
            />
          </>
        )}
      </Modal>
    </div>
  );
};

export default VerificationQueue;
