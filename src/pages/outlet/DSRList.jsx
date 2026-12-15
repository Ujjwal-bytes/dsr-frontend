import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, Pencil, Send, Plus, Search, SlidersHorizontal, ChevronDown, ArrowRight, SearchX, ClipboardCheck } from 'lucide-react';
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
import { num, fmtDate, errMsg } from '../../lib/format';
import { orDash, dsrOutlet } from '../../lib/labels';
import { dateRangeError } from '../../lib/dsrFilters';
import { hasDateSelection, DATE_REQUIRED_MESSAGE, NO_RECORDS_FOR_DATE, guideParams, isPendingStatus, outsideRange } from '../../lib/dateGate';
import DatePrompt, { useDateGuide, OutsideRangeNotice } from '../../components/DatePrompt';
import { isOutletScopedRole, outletsInScope, canUseVerificationQueue } from '../../lib/access';
import { duplicateNames, outletDisplay } from '../../lib/reportsView';
import {
  parseListQuery, listSearch, apiParams, sameFilters, isFiltered, secondaryCount, waitingText, optionLabel,
  EMPTY_FILTERS, STATUS_TABS, PAGE_SIZES, DEFAULT_DATE_TYPE,
} from '../../lib/dsrListView';
import { queueRecordLink, reasonPreview } from '../../lib/roleDashboard';

// Short labels for the date-type selector (the meaning is unchanged: Submitted = the latest submission).
const DATE_TYPES = [
  { value: 'businessDate', label: 'Business date' },
  { value: 'submittedDate', label: 'Submitted date', title: 'Date of the latest submission' },
  { value: 'createdDate', label: 'Created date' },
];

const outletKey = (o) => `${o?.outletCode || ''}|${o?.wbs || o?.outletWbs || ''}`;

// Compact row action: icon + label from the sm breakpoint, icon only (with an accessible name and tooltip) on phones.
// `labelFrom` moves the breakpoint at which the label appears (secondary actions keep the table narrow on laptops).
const RowAction = ({ icon: Icon, label, title, onClick, disabled, tone = 'default', labelFrom = 'sm:inline' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={title}
    title={title}
    className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-full px-2.5 text-helper font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[30px] sm:min-w-0 sm:px-3 ${
      tone === 'primary'
        ? 'bg-primary-700 text-white hover:bg-primary-800'
        : 'border border-slate-200 bg-white text-slate-700 hover:border-primary-300 hover:text-primary-800'
    }`}
  >
    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <span className={`hidden ${labelFrom}`}>{label}</span>
  </button>
);

// Status badge plus, for a DSR waiting on someone, the stage and how long it has waited.
const StatusCell = ({ r }) => {
  const waiting = waitingText(r.workflow);
  return (
    <>
      {isNoDsr(r) && <NoDsrTag className="mb-1" />}
      <StatusBadge status={r.status} />
      {waiting && <div className="mt-1 text-caption text-slate-500" title={waiting.title}>{waiting.text}</div>}
    </>
  );
};

const DSRList = () => {
  const { user, selectedOutlet, hasPermission } = useAuth();
  const notify = useNotify();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  // APPLIED filters come from the URL (dashboards and reports link here); the form edits a draft until Apply.
  const applied = useMemo(() => parseListQuery(searchParams), [searchKey]);
  const [draft, setDraft] = useState(applied);
  const [moreOpen, setMoreOpen] = useState(() => secondaryCount(applied) > 0);
  // Phones only: dates and secondary filters fold away (open while no date is chosen, since the list needs one).
  const [filtersOpen, setFiltersOpen] = useState(() => !hasDateSelection(applied));
  useEffect(() => {
    setDraft(applied);
    if (secondaryCount(applied) > 0) setMoreOpen(true);
  }, [searchKey]);

  const [options, setOptions] = useState({ locations: [], brands: [], businessAreas: [] });
  const [lookupOutlets, setLookupOutlets] = useState([]);
  const [areaNames, setAreaNames] = useState({});
  const [detail, setDetail] = useState(null);
  const [submittingId, setSubmittingId] = useState('');

  // Outlet Makers work in the outlet chosen in the header; other roles see everything they are allowed to.
  const scoped = isOutletScopedRole(user);
  const baseParams = apiParams(applied, { outletId: scoped && selectedOutlet ? selectedOutlet._id : undefined });
  // Nothing is loaded until a date is chosen (client requirement); search, status and the other filters still apply alongside it.
  const dateChosen = hasDateSelection(applied);
  const list = usePagedList('/dsr', { baseParams, initialSort: '-businessDate', enabled: dateChosen });
  // Which dates hold DSRs of the requested status (dashboard cards and the bell link here by status only): guides the date choice and, for
  // pending work, warns when the chosen dates leave some of it out.
  const [guideVersion, setGuideVersion] = useState(0);
  const guide = useDateGuide(guideParams(baseParams), true, guideVersion);
  const statusLabel = (STATUS_TABS.find((t) => t.value === applied.status && t.value)?.label || '').toLowerCase();

  useEffect(() => {
    let cancelled = false;
    API.get('/dsr/filter-options').then((res) => { if (!cancelled) setOptions(res.data.data); }).catch(() => {});
    // Display only: the outlet master tells which names are shared by several outlets (those keep their code on screen),
    // and the business-area master turns area codes into names. Roles without those masters simply see codes.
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

  // Outlet names shared by more than one outlet (master list + the outlets on this page, each outlet counted once).
  const dupes = useMemo(() => {
    const byId = new Map();
    for (const o of lookupOutlets) byId.set(outletKey(o), o);
    for (const r of list.records) { const o = dsrOutlet(r); if (o && !byId.has(outletKey(o))) byId.set(outletKey(o), o); }
    return duplicateNames([...byId.values()]);
  }, [lookupOutlets, list.records]);
  const outletOf = (r) => outletDisplay(dsrOutlet(r), dupes);

  const draftRangeError = dateRangeError(draft.fromDate, draft.toDate);
  const dirty = !sameFilters(draft, applied);
  const filtered = isFiltered(applied);
  const canReset = filtered || !sameFilters(draft, EMPTY_FILTERS);
  const moreCount = secondaryCount(draft);
  const hiddenCount = ['fromDate', 'toDate', 'locationCode', 'brandCode', 'businessAreaCode'].filter((k) => applied[k]).length;
  const set = (k) => (e) => setDraft((f) => ({ ...f, [k]: e.target.value }));
  // The date is the filter the list depends on, so choosing, changing or clearing it applies at once (with the rest of the form): results
  // of a previous date never stay on screen, and clearing it returns to the date prompt.
  // A range picked on the date prompt. The pending span is a span of business dates, so it also selects that date type.
  const pickRange = (fromDate, toDate, kind) => {
    const next = { ...draft, fromDate, toDate, ...(kind === 'pending' ? { dateType: DEFAULT_DATE_TYPE } : {}) };
    setDraft(next);
    setSearchParams(listSearch(next));
  };
  const setDate = (k) => (e) => {
    const next = { ...draft, [k]: e.target.value };
    setDraft(next);
    if (!dateRangeError(next.fromDate, next.toDate)) setSearchParams(listSearch(next));
  };

  const apply = (e) => {
    e?.preventDefault();
    if (draftRangeError) return;
    setSearchParams(listSearch(draft));
    setFiltersOpen(false);
  };
  const reset = () => { setDraft(EMPTY_FILTERS); setSearchParams(''); };
  const chooseStatus = (status) => setSearchParams(listSearch({ ...applied, status }));

  const open = async (id) => {
    try {
      const res = await API.get(`/dsr/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      notify.error(errMsg(err, 'Failed to load the DSR'));
    }
  };
  const documentAdded = (document) => setDetail((d) => (d && d.record._id === document.dsrRecordId ? { ...d, attachments: [...d.attachments, document] } : d));

  const submit = async (row) => {
    const ok = await notify.confirm({
      title: row.status === 'SENT_BACK' ? 'Resubmit DSR?' : 'Submit DSR for verification?',
      message: `DSR of ${outletOf(row).name} for ${fmtDate(row.businessDate)} will go to the Corporate Checker and can no longer be edited by you unless it is sent back.`,
      confirmLabel: 'Submit',
    });
    if (!ok) return;
    setSubmittingId(row._id);
    try {
      await API.post(`/dsr/${row._id}/submit`);
      notify.success('DSR submitted for verification.');
      list.reload();
      setGuideVersion((n) => n + 1);
    } catch (err) {
      notify.error(errMsg(err, 'Submission failed'));
    } finally {
      setSubmittingId('');
    }
  };

  const canEdit = (r) => hasPermission('DSR_UPDATE') && ['SAVED', 'SENT_BACK'].includes(r.status);

  const columns = [
    {
      header: 'Business Date',
      sortKey: 'businessDate',
      sortLabel: 'business date',
      className: 'hidden md:table-cell',
      cell: (r) => <span className="font-medium text-slate-900">{fmtDate(r.businessDate)}</span>,
    },
    {
      header: 'Outlet',
      sortKey: 'outletCode',
      sortLabel: 'outlet code',
      wrap: true,
      cell: (r) => {
        const o = dsrOutlet(r);
        const { name, code } = outletOf(r);
        return (
          <div className="min-w-[8rem] max-w-[50vw] sm:max-w-[17rem] md:max-w-[12rem] xl:max-w-[13rem] 2xl:max-w-[20rem]">
            <button
              type="button"
              onClick={() => open(r._id)}
              title={code && !name.includes(code) ? `${name} · ${code}` : name}
              aria-label={`View DSR of ${name} for ${fmtDate(r.businessDate)}`}
              className="block max-w-full truncate rounded text-left font-semibold text-slate-900 underline-offset-2 hover:text-primary-800 hover:underline"
            >
              {name}
            </button>
            {/* Phones and small tablets: the date and amount columns are hidden, so they are summarized here
                (and on phones the status too, so the row's action stays on screen). */}
            <div className="mt-0.5 text-helper text-slate-500 xl:hidden">
              <span className="md:hidden">{fmtDate(r.businessDate)}{isNoDsr(r) ? '' : ' · '}</span>{isNoDsr(r) ? '' : `Gross ${num(r.grossRevenue)}`}
            </div>
            {/* A No DSR declaration: its reason (it has no amounts) */}
            {isNoDsr(r) && r.finalRemarks && (
              <div className="mt-1 line-clamp-2 whitespace-normal text-helper text-slate-700" title={r.finalRemarks}>
                <span className="font-semibold">No DSR:</span> {reasonPreview(r.finalRemarks, 120)}
              </div>
            )}
            <div className="mt-1.5 sm:hidden"><StatusCell r={r} /></div>
            {/* Sent back: the checker's reason, so the correction is clear before the DSR is opened */}
            {r.status === 'SENT_BACK' && r.sendBackReason && (
              <div className="mt-1 line-clamp-2 whitespace-normal text-helper text-amber-900" title={r.sendBackReason}>
                <span className="font-semibold">Reason:</span> {reasonPreview(r.sendBackReason, 120)}
              </div>
            )}
            {(o?.retired || o?.provisionalLocation) && (
              <div className="mt-1 flex flex-wrap gap-1">
                {o.retired && <span className="badge bg-slate-100 font-medium text-slate-600" title="This outlet is no longer in the outlet master; the DSR keeps the outlet as it was recorded.">Outlet retired</span>}
                <ProvisionalBadge outlet={o} />
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Collection No',
      className: 'hidden min-[1400px]:table-cell',
      cell: (r) => <span className="text-slate-600">{orDash(r.collectionNumber)}</span>,
    },
    {
      header: 'Status',
      sortKey: 'status',
      sortLabel: 'status',
      wrap: true,
      className: 'hidden sm:table-cell',
      cell: (r) => <div className="min-w-[7.5rem]"><StatusCell r={r} /></div>,
    },
    {
      header: 'Entered By',
      wrap: true,
      className: 'hidden 2xl:table-cell',
      cell: (r) => <span className="block max-w-[10rem] truncate" title={r.createdBy?.email}>{orDash(r.createdBy?.name)}</span>,
    },
    { header: 'Gross Revenue', sortKey: 'grossRevenue', sortLabel: 'gross revenue', align: 'right', className: 'hidden xl:table-cell', cell: (r) => (isNoDsr(r) ? <span className="text-slate-400">—</span> : <span className="text-slate-900">{num(r.grossRevenue)}</span>) },
    { header: 'Total Collection', sortKey: 'totalCollection', sortLabel: 'total collection', align: 'right', className: 'hidden xl:table-cell', cell: (r) => (isNoDsr(r) ? <span className="text-slate-400">—</span> : num(r.totalCollection)) },
    {
      header: 'Excess / Short',
      align: 'right',
      className: 'hidden xl:table-cell',
      cell: (r) => {
        if (isNoDsr(r)) return <span className="text-slate-400">—</span>;
        const v = Number(r.excessShort) || 0;
        return (
          <span className={v < 0 ? 'font-medium text-rose-700' : v > 0 ? 'font-medium text-primary-700' : 'text-slate-400'}>
            {v > 0 ? '+' : ''}{num(v)}
            {v !== 0 && <span className="sr-only">{v < 0 ? ' short' : ' excess'}</span>}
          </span>
        );
      },
    },
    {
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          {isNoDsr(r) ? (
            // A declaration is changed (resubmitted or discarded) on its own page, only after a send back.
            canEdit(r)
              ? <RowAction icon={Pencil} tone="primary" label="Correct" title="Correct the sent back No DSR declaration" labelFrom="2xl:inline" onClick={() => navigate(`/outlet/dsr/${r._id}/edit`)} />
              : <RowAction icon={Eye} label="View" title="View No DSR declaration" onClick={() => open(r._id)} />
          ) : canEdit(r) ? (
            <>
              <RowAction
                icon={Pencil}
                label={r.status === 'SENT_BACK' ? 'Correct' : 'Edit'}
                title={r.status === 'SENT_BACK' ? 'Correct the sent back DSR' : 'Edit saved draft'}
                labelFrom="2xl:inline"
                onClick={() => navigate(`/outlet/dsr/${r._id}/edit`)}
              />
              <RowAction
                icon={Send}
                tone="primary"
                label={r.status === 'SENT_BACK' ? 'Resubmit' : 'Submit'}
                title={r.status === 'SENT_BACK' ? 'Resubmit for verification' : 'Submit for verification'}
                disabled={submittingId === r._id}
                onClick={() => submit(r)}
              />
            </>
          ) : (
            <RowAction icon={Eye} label="View" title="View DSR" onClick={() => open(r._id)} />
          )}
        </div>
      ),
    },
  ].map((c) => ({ ...c, className: `${c.className || ''} px-2.5` })); // slightly tighter cells: every column fits without sideways scrolling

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

  const selectedName = scoped && selectedOutlet ? outletDisplay(selectedOutlet, dupes).name : '';
  const canCreate = hasPermission('DSR_CREATE');
  const canVerify = hasPermission('DSR_VERIFY') || hasPermission('DSR_POST');
  // A role that can neither enter nor decide on DSRs only reads them; the page says so instead of leaving it to be discovered.
  const readOnly = !canCreate && !hasPermission('DSR_UPDATE') && !canVerify;
  const subtitle = selectedName
    ? `Daily sales reports of ${selectedName}`
    : readOnly ? 'View-only: open any DSR to see its figures, documents and history.'
      : canVerify ? 'Every DSR in your scope. Submitted DSRs are reviewed in the Verification Queue.' : undefined;

  // Every empty result is for a chosen date (without one nothing is loaded and the date prompt is shown instead).
  const empty = (
    <div className="flex flex-col items-center pb-10">
      <EmptyState
        className="pb-4"
        icon={SearchX}
        title={NO_RECORDS_FOR_DATE}
        text={filtered && (applied.search || applied.status || secondaryCount(applied)) ? 'Try another date, search or filter.' : 'Try another date or date range.'}
      />
      {canCreate && <Link to="/outlet/dsr/new" className="btn-primary"><Plus className="h-4 w-4" aria-hidden="true" /> New DSR</Link>}
    </div>
  );
  const datePrompt = <DatePrompt guide={guide} status={applied.status} statusLabel={statusLabel} noun="list" onPick={pickRange} />;
  const outside = dateChosen && isPendingStatus(applied.status) && !list.loading && !list.error ? outsideRange(guide?.pending, list.pagination.total) : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="DSR List"
        subtitle={subtitle}
        actions={canCreate ? <Link className="btn-primary" to="/outlet/dsr/new"><Plus className="h-4 w-4" aria-hidden="true" /> New DSR</Link>
          : canUseVerificationQueue(hasPermission) ? <Link className="btn-secondary" to="/checker/verification"><ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Verification Queue</Link> : null}
      />

      <section className="card overflow-hidden" aria-label="DSR records">
        {/* Status: the one filter people switch most, applied immediately */}
        <div className="overflow-x-auto overflow-y-hidden border-b border-slate-100 px-1 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden">
          <div className="flex min-w-max gap-1" role="group" aria-label="Filter by status">
            {STATUS_TABS.map((t) => {
              const active = applied.status === t.value;
              return (
                <button
                  key={t.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseStatus(t.value)}
                  className={`border-b-2 px-1.5 py-3 text-helper font-semibold transition-colors sm:px-3 ${
                    active ? 'border-primary-700 text-primary-800' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search and filters: edited as a draft, applied together (Enter or Apply), so typing never fires partial requests */}
        <form onSubmit={apply} className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 md:flex-row md:flex-wrap md:items-end" role="search" aria-label="Search and filter DSRs">
          <div className="min-w-0 md:w-64 xl:w-80">
            <label className="label" htmlFor="f-search">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="f-search"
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

          <div id="dsr-filters" className={`${filtersOpen ? 'flex' : 'hidden'} flex-col gap-3 md:contents`}>
            <div className="min-w-0" role="group" aria-labelledby="f-date-label">
              <span id="f-date-label" className="label">Date</span>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <select aria-label="Date type" className="select w-full py-2 sm:w-[11rem]" value={draft.dateType} onChange={setDate('dateType')}>
                  {DATE_TYPES.map((d) => <option key={d.value} value={d.value} title={d.title}>{d.label}</option>)}
                </select>
                <input aria-label="From date" type="date" className="input min-w-0 flex-1 py-2 sm:w-[9.5rem] sm:flex-none" value={draft.fromDate} onChange={setDate('fromDate')} aria-invalid={Boolean(draftRangeError) || !dateChosen} aria-describedby={draftRangeError ? 'f-range-error' : undefined} />
                <span className="text-slate-400" aria-hidden="true">–</span>
                <input aria-label="To date" type="date" className="input min-w-0 flex-1 py-2 sm:w-[9.5rem] sm:flex-none" value={draft.toDate} onChange={setDate('toDate')} aria-invalid={Boolean(draftRangeError) || !dateChosen} aria-describedby={draftRangeError ? 'f-range-error' : undefined} />
              </div>
            </div>
            {/* Secondary filters: always shown inside the phone filter panel; behind "More filters" from md up */}
            <div className={`flex-col gap-3 md:flex-row ${moreOpen ? 'flex' : 'flex md:hidden'}`}>
              {selectField('locationCode', 'f-location', 'Location', 'All locations', options.locations)}
              {selectField('brandCode', 'f-brand', 'Brand', 'All brands', options.brands)}
              {selectField('businessAreaCode', 'f-area', 'Business area', 'All business areas', options.businessAreas, (a) => areaNames[a.code] || a.code)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:ml-auto md:pb-0.5">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-helper font-semibold text-slate-700 md:hidden"
              aria-expanded={filtersOpen}
              aria-controls="dsr-filters"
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
          {draftRangeError && <p id="f-range-error" role="alert" className="w-full text-helper font-medium text-rose-700">{draftRangeError}</p>}
          {!dateChosen && !draftRangeError && <p className="w-full text-helper font-medium text-rose-700">{DATE_REQUIRED_MESSAGE}</p>}
        </form>

        {dateChosen && <OutsideRangeNotice outside={outside} pending={guide?.pending} statusLabel={statusLabel} onShowAll={pickRange} />}
        {!dateChosen ? datePrompt : (
        <DataTable
          className=""
          scrollClassName="min-h-[16rem] md:max-h-[calc(100vh-14rem)]"
          columns={columns}
          data={list.records}
          loading={list.loading}
          keepRowsWhileLoading
          error={list.error}
          onRetry={list.reload}
          pagination={list.pagination}
          onPageChange={list.setPage}
          pageSizeOptions={PAGE_SIZES}
          onPageSizeChange={list.setPageSize}
          sort={list.sort}
          onSort={list.setSort}
          empty={empty}
        />
        )}
      </section>

      <Modal
        isOpen={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${isNoDsr(detail.record) ? 'No DSR' : 'DSR'} · ${outletOf(detail.record).name} · ${fmtDate(detail.record.businessDate)}` : ''}
        maxWidth="max-w-4xl"
        footer={
          detail && canEdit(detail.record) ? (
            <Link className="btn-primary" to={`/outlet/dsr/${detail.record._id}/edit`}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> {isNoDsr(detail.record) ? 'Correct declaration' : detail.record.status === 'SENT_BACK' ? 'Correct DSR' : 'Edit draft'}
            </Link>
          ) : detail && detail.record.status === 'SUBMITTED' && canUseVerificationQueue(hasPermission) ? (
            <Link className="btn-primary" to={queueRecordLink(detail.record)}>
              Review in verification queue <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : detail && readOnly ? (
            <span className="mr-auto inline-flex items-center gap-1.5 text-helper text-slate-500"><Eye className="h-3.5 w-3.5" aria-hidden="true" /> View only</span>
          ) : null
        }
      >
        {detail && (
          <>
            <DsrView
              data={detail}
              correctionHint={!canEdit(detail.record) ? undefined : isNoDsr(detail.record)
                ? 'Edit the reason and resubmit it, or discard the declaration and enter a DSR for this day instead.'
                : 'Correct the DSR, then resubmit it for verification.'}
              onDownload={(a) => downloadAttachment(a).catch((e) => notify.error(errMsg(e, 'Download failed')))}
              onDocumentAdded={documentAdded}
            />
          </>
        )}
      </Modal>
    </div>
  );
};

export default DSRList;
