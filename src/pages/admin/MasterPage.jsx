import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import API from '../../lib/api';
import DataTable from '../../components/DataTable';
import ExportButton from '../../components/ExportButton';
import StatusBadge from '../../components/StatusBadge';
import { PageHeader } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { orDash, PROVISIONAL_HINT } from '../../lib/labels';
import Modal from '../../components/Modal';
import ProvisionalBadge from '../../components/ProvisionalBadge';
import ItemPicker from '../../components/ItemPicker';
import CollectionGlMapping from '../../components/CollectionGlMapping';
import CollectionCustomerMapping from '../../components/CollectionCustomerMapping';
import CodePicker from '../../components/CodePicker';
import { POST_TO_OUTLET_HINT, INCOMPLETE_MESSAGE, modeFormProblem, postingTargetText, incompleteBannerText } from '../../lib/postingTarget';
import IncompleteBadge from '../../components/IncompleteBadge';
import AdjustmentMappings from '../../components/AdjustmentMappings';
import { mappingProblems, mappingsEqual, mappingChangeCount, mappingRows, mappingSummary, rowErrorMap } from '../../lib/collectionGl';
import {
  customerOptions, glOptions, customerCodeProblem, customerNameProblem, customerMappingsEqual, customerMappingChangeCount, customerRowErrors, glRowErrors, customerMappingRows,
} from '../../lib/customerMaster';
import { itemSelectionNote } from '../../lib/itemPicker';
import { useNotify } from '../../components/Notifications';
import { usePagedList } from '../../lib/usePagedList';
import { errMsg, fmtDate } from '../../lib/format';
import {
  MASTER_PAGE_SIZES, labelInSentence, statusPermission, businessAreaCodeTaken, businessAreaCodeTakenMessage, itemCodeProblem, itemNameProblem, collectionCodeProblem, collectionNameProblem, fmtRate, buildLookup, lookupLabel, refOptionText, uniqueByCode, validateFields, emptyKind, dependencyLine, matchServerError,
} from '../../lib/masterView';
import { ListToolbar, RowActions, FormSection, Field, Notice, ListEmpty, CellStack, Code, ACTIONS_COL } from '../../components/MasterUI';

// One configuration per master. Field names, the values sent to the API and the server rules are unchanged; the configuration only
// decides labels, grouping, helper text and which columns a master shows.
// Field: { name, label, hint?, type, maxLength?, required?, masterRef?, valueKey?, labelKey?, optionFormat?, wide?, upper?,
//          lockedWhenEditing?, min?, max?, serverMatch? }
const masterConfigs = {
  locations: {
    title: 'Location Master',
    singular: 'location',
    noun: 'locations',
    subtitle: 'Locations from WSA.',
    codeField: 'locationCode',
    nameField: 'locationName',
    search: { placeholder: 'Search code or name', hint: 'Searches location code and location name' },
    sections: [
      { fields: [
        { name: 'locationCode', label: 'Location code', hint: 'Up to 4 characters', type: 'text', maxLength: 4, required: true, upper: true, serverMatch: /same location code/i },
        { name: 'locationName', label: 'Location name', type: 'text', maxLength: 50, required: true, wide: true },
      ] },
    ],
  },
  brands: {
    title: 'Brand Master',
    singular: 'brand',
    noun: 'brands',
    subtitle: 'Brands that outlets trade under.',
    codeField: 'brandCode',
    nameField: 'brandName',
    search: { placeholder: 'Search code or name', hint: 'Searches brand code and brand name' },
    sections: [
      { fields: [
        { name: 'brandCode', label: 'Brand code', hint: 'Up to 10 characters', type: 'text', maxLength: 10, required: true, upper: true, serverMatch: /same brand code/i },
        { name: 'brandName', label: 'Brand name', type: 'text', maxLength: 50, required: true, wide: true },
      ] },
    ],
  },
  'business-areas': {
    title: 'Business Area Master',
    singular: 'business area',
    noun: 'business areas',
    subtitle: 'SAP business areas with their profit center and posting attributes. Each business area code is used only once.',
    codeField: 'businessAreaCode',
    nameField: 'businessAreaName',
    wideForm: true,
    search: { placeholder: 'Search code or name', hint: 'Searches business area code and business area name' },
    sections: [
      { title: 'Identification', fields: [
        { name: 'businessAreaCode', label: 'Business area code', hint: 'Up to 4 characters. Must not already exist.', type: 'text', maxLength: 4, required: true, upper: true, serverMatch: /^Business Area code \[/i },
        { name: 'businessAreaName', label: 'Business area name', type: 'text', maxLength: 50, required: true, wide: true },
      ] },
      { title: 'SAP attributes', fields: [
        { name: 'profitCenter', label: 'Profit center', hint: 'Up to 10 characters', type: 'text', maxLength: 10 },
        { name: 'companyCode', label: 'Company code', type: 'text' },
        { name: 'segCode', label: 'Segment code', hint: 'Up to 10 characters', type: 'text', maxLength: 10 },
        { name: 'businessPlace', label: 'Business place', hint: 'Up to 4 characters', type: 'text', maxLength: 4 },
        { name: 'sectionCode', label: 'Section code', hint: 'Up to 4 characters', type: 'text', maxLength: 4 },
      ] },
    ],
  },
  'gl-masters': {
    title: 'GL Master',
    singular: 'GL account',
    noun: 'GL accounts',
    subtitle: 'SAP general ledger accounts that revenue heads and their collection modes are mapped to.',
    codeField: 'glCode',
    nameField: 'glName',
    search: { placeholder: 'Search GL code or name', hint: 'Searches GL code and GL name' },
    sections: [
      { fields: [
        { name: 'glCode', label: 'GL code', hint: 'Up to 10 characters', type: 'text', maxLength: 10, required: true, upper: true, serverMatch: /same gl code/i },
        { name: 'glName', label: 'GL account name', type: 'text', maxLength: 50, required: true, wide: true },
      ] },
    ],
  },
  'tax-codes': {
    title: 'Tax Code Master',
    singular: 'tax code',
    noun: 'tax codes',
    subtitle: 'SAP tax codes and their rates. A revenue head’s tax always comes from its tax code.',
    codeField: 'taxCode',
    search: { placeholder: 'Search tax code', hint: 'Searches the tax code' },
    sections: [
      { fields: [
        { name: 'taxCode', label: 'Tax code', hint: 'Up to 2 characters', type: 'text', maxLength: 2, required: true, upper: true, serverMatch: /same tax code/i },
        { name: 'taxPercentage', label: 'Tax rate (%)', hint: 'From 0 to 100', type: 'number', required: true, min: 0, max: 100 },
      ] },
    ],
  },
  'revenue-heads': {
    title: 'Revenue Head Master',
    singular: 'revenue head',
    noun: 'revenue heads',
    subtitle: 'DSR revenue lines, each for one Item Master item, with its own revenue GL, tax code and collection GLs.',
    codeField: 'revenueCode',
    nameField: 'revenueHead',
    wideForm: true,
    // A form can split into tabs: a section names its tab, and one that names none is on the first.
    tabs: [{ key: 'details', label: 'Details' }, { key: 'collection-gl', label: 'Collection GLs' }, { key: 'collection-customer', label: 'Collection customers' }],
    search: { placeholder: 'Search code, revenue head or item code', hint: 'Searches revenue code, revenue head and the linked item code' },
    sections: [
      { fields: [
        // The Item Master item this head is for (docs/item-master.md). The display name below follows the chosen item.
        { name: 'itemId', label: 'Item', type: 'item', required: true, wide: true, serverMatch: /^Item (is|must|\[)|selected item|linked item|same item/i },
        { name: 'revenueCode', label: 'Revenue code', hint: 'Up to 10 characters. Separate from the item code.', type: 'text', maxLength: 10, required: true, upper: true, serverMatch: /same revenue code/i },
        { name: 'revenueHead', label: 'Revenue head (display name)', type: 'text', required: true, wide: true, followsItem: true },
        // Typed by hand; this head's own value, separate from the Outlet Master's customer code and from its Collection customers tab.
        { name: 'customerCode', label: 'Customer code', hint: 'Optional, up to 10 characters', type: 'text', maxLength: 10, serverMatch: /^Customer code/i },
      ] },
      { title: 'Accounting', description: 'Only active GL accounts and tax codes can be selected.', fields: [
        { name: 'glCode', label: 'Item revenue GL', type: 'select', masterRef: 'gl-masters', valueKey: 'glCode', labelKey: 'glName', required: true, serverMatch: /^GL Code \[/ },
        { name: 'taxCode', label: 'Tax code', type: 'select', masterRef: 'tax-codes', valueKey: 'taxCode', optionFormat: (o) => fmtRate(o.taxPercentage), required: true, serverMatch: /^Tax Code \[/ },
      ] },
      { tab: 'collection-gl', fields: [
        { name: 'collectionGlMappings', label: 'Collection GLs', type: 'collection-gl', serverMatch: /^Collection GL|collection GL mappings need/ },
      ] },
      // Independent of the Collection GLs tab and of the Collection Master's own mappings (docs/customer-master.md).
      { tab: 'collection-customer', fields: [
        { name: 'collectionCustomerMappings', label: 'Collection customers', type: 'collection-customer', serverMatch: /^Collection customer|collection customer mappings need/ },
      ] },
    ],
  },
  'item-masters': {
    title: 'Item Master',
    singular: 'item',
    noun: 'items',
    subtitle: 'Revenue items: the item code and name that revenue heads will refer to.',
    codeField: 'itemCode',
    nameField: 'itemName',
    search: { placeholder: 'Search item code or name', hint: 'Searches item code and item name' },
    sections: [
      { fields: [
        { name: 'itemCode', label: 'Item code', hint: 'Up to 10 characters: letters, digits, hyphens and underscores', type: 'text', maxLength: 10, required: true, upper: true, check: itemCodeProblem, serverMatch: /^Item code|same item code/i },
        { name: 'itemName', label: 'Item name', hint: 'Up to 50 characters, on one line', type: 'text', maxLength: 50, required: true, wide: true, check: itemNameProblem, serverMatch: /^Item name/i },
      ] },
    ],
  },
  'collection-modes': {
    title: 'Collection Master',
    singular: 'collection mode',
    noun: 'collection modes',
    subtitle: 'How a day\'s revenue is collected, with each mode\'s own GL account and customer. Templates choose which modes each outlet\'s DSR offers. Excess / Short and Rounding Off are mapped below the list.',
    codeField: 'collectionCode',
    nameField: 'collectionName',
    search: { placeholder: 'Search code or name', hint: 'Searches collection code and collection name' },
    sections: [
      { fields: [
        { name: 'collectionCode', label: 'Collection code', hint: '2 to 30 characters: letters, digits and underscores', type: 'text', maxLength: 30, required: true, upper: true, check: collectionCodeProblem, serverMatch: /^Collection code/i },
        { name: 'collectionName', label: 'Collection name', hint: 'Up to 50 characters, on one line', type: 'text', maxLength: 50, required: true, wide: true, check: collectionNameProblem, serverMatch: /^Collection name/i },
      ] },
      // Where SAP gets this mode's amount ("Post to outlet customer", 2026-12-15, lib/postingTarget.js): ticked = the outlet's customer (GL / Customer hidden, not
      // used); not ticked = either the GL account or the customer, never both. Independent of the Revenue Head mappings; nothing is copied either way.
      { title: 'Posting to SAP', description: 'Kept separately from the Revenue Head mappings. Only active values can be selected.', fields: [
        { name: 'postToOutletCustomer', label: 'Post to outlet customer', type: 'checkbox', wide: true, hint: POST_TO_OUTLET_HINT, serverMatch: /^Post to outlet customer|^Tick 'Post to outlet customer'/ },
        { name: 'glCode', label: 'GL account', type: 'picker', options: 'gls', noun: 'GL account', hint: 'From the GL Master. Fill either GL or Customer.', hiddenWhen: (d) => d.postToOutletCustomer === true, serverMatch: /^GL Code \[/ },
        { name: 'customerCode', label: 'Customer', type: 'picker', options: 'customers', noun: 'customer', hint: 'From the Customer Master. Fill either Customer or GL.', hiddenWhen: (d) => d.postToOutletCustomer === true, serverMatch: /^Customer Code \[|^Fill either Customer or GL/ },
      ] },
    ],
    // Checked on save (the server refuses the same): a new mode, or one whose tick / GL / Customer changes, needs the tick or exactly one of Customer / GL. A name or
    // status edit of an old mode with nothing set is never refused.
    formCheck: (d, record) => modeFormProblem(d, record),
  },
  customers: {
    title: 'Customer Master',
    singular: 'customer',
    noun: 'customers',
    subtitle: 'SAP customers (code and name). Outlets, collection modes and revenue head collection mappings select their customer from this list.',
    codeField: 'customerCode',
    nameField: 'customerName',
    search: { placeholder: 'Search code or name', hint: 'Searches customer code and customer name' },
    sections: [
      { fields: [
        { name: 'customerCode', label: 'Customer code', hint: 'Up to 10 characters: letters, digits, hyphens and underscores', type: 'text', maxLength: 10, required: true, upper: true, check: customerCodeProblem, serverMatch: /^Customer code|same customer code/i },
        { name: 'customerName', label: 'Customer name', hint: 'Up to 100 characters, on one line', type: 'text', maxLength: 100, required: true, wide: true, check: customerNameProblem, serverMatch: /^Customer name/i },
      ] },
    ],
  },
  outlets: {
    title: 'Outlet Master',
    singular: 'outlet',
    noun: 'outlets',
    subtitle: 'Outlets with their location, brand and business area. Outlet code and WBS together identify an outlet.',
    codeField: 'outletCode',
    nameField: 'outletName',
    wideForm: true,
    search: { placeholder: 'Search name, code or WBS', hint: 'Searches outlet name, outlet code and WBS' },
    sections: [
      { title: 'Outlet', fields: [
        { name: 'outletName', label: 'Outlet name', type: 'text', maxLength: 50, required: true, wide: true },
        { name: 'outletCode', label: 'Outlet code', hint: 'Up to 10 characters', type: 'text', maxLength: 10, required: true, upper: true, serverMatch: /^Outlet Code \[/ },
        { name: 'wbs', label: 'WBS', hint: 'Optional, up to 40 characters. Tells apart outlets that share an outlet code.', type: 'text', maxLength: 40, serverMatch: /\bWBS\b/ },
        // A Customer Master customer (stored by code in customerCode, as before). An outlet whose code is not in the master yet keeps it until it is changed.
        { name: 'customerCode', label: 'Customer', type: 'picker', options: 'customers', noun: 'customer', required: true, wide: true, hint: 'An active Customer Master customer.', serverMatch: /^Customer Code \[/ },
      ] },
      { title: 'Assignment', description: 'Only active values can be selected.', fields: [
        { name: 'locationCode', label: 'Location', type: 'select', masterRef: 'locations', valueKey: 'locationCode', labelKey: 'locationName', required: true, serverMatch: /^Location Code \[/ },
        { name: 'brandCode', label: 'Brand', type: 'select', masterRef: 'brands', valueKey: 'brandCode', labelKey: 'brandName', required: true, serverMatch: /^Brand Code \[/ },
        { name: 'businessAreaCode', label: 'Business area', type: 'select', masterRef: 'business-areas', valueKey: 'businessAreaCode', labelKey: 'businessAreaName', required: true, wide: true, serverMatch: /^Business Area Code \[/ },
      ] },
      { title: 'Operations', fields: [
        { name: 'openingDate', label: 'Opening date', hint: 'Optional. No DSR is expected before this date.', type: 'date' },
      ] },
    ],
  },
};

// Permission prefix of each master (READ / CREATE / UPDATE are appended; the status toggle's permission comes from statusPermission)
const PERMISSION_PREFIX = {
  locations: 'LOCATION', brands: 'BRAND', 'business-areas': 'BUSINESS_AREA', 'gl-masters': 'GL',
  'tax-codes': 'TAX_CODE', 'revenue-heads': 'REVENUE_HEAD', outlets: 'OUTLET', 'item-masters': 'ITEM_MASTER', 'collection-modes': 'COLLECTION_MODE', customers: 'CUSTOMER',
};
// Searchable pickers ('picker' fields) load their choices from an endpoint guarded by the form's own permissions, so an editor needs no read access to the referenced
// master (as for the Revenue Head item and GL mapping options).
const MAPPING_TYPES = ['collection-gl', 'collection-customer']; // whole-tab mapping sections, rendered without a Field wrapper
const PICKER_OPTIONS_URL = { outlets: '/outlets/customer-options', 'collection-modes': '/collection-modes/mapping-options' };

// A stored code with the referenced record's name (from the server's summary), or the code alone with a note when it is not in the master or is inactive.
const LinkedCell = ({ code, record, nameKey, missing = 'Not in the master' }) => {
  if (!code) return <span className="text-slate-400">—</span>;
  return (
    <div className="min-w-0">
      {record ? <CellStack primary={record[nameKey]} secondary={code} mono /> : <Code strong>{code}</Code>}
      {!record && <div className="mt-0.5 text-caption text-amber-700">{missing}</div>}
      {record && record.status !== 'ACTIVE' && <div className="mt-0.5 text-caption text-amber-700">Inactive</div>}
    </div>
  );
};
const REF_READ = { locations: 'LOCATION_READ', brands: 'BRAND_READ', 'business-areas': 'BUSINESS_AREA_READ', 'gl-masters': 'GL_READ', 'tax-codes': 'TAX_CODE_READ' };

const FIRST = 'pl-4 sm:pl-5';
const muted = (v) => <span className="text-slate-600">{orDash(v)}</span>;
const sourceCol = { header: 'Source', sortKey: 'source', className: 'hidden lg:table-cell', cell: (r) => <span className="text-helper text-slate-500">{r.source || 'DSR'}</span> };

// A referenced master in a table cell: its name with the stored code underneath; the code alone when no single name is known.
const RefCell = ({ map, code, children }) => {
  const { name, others } = lookupLabel(map, code);
  return (
    <div className="min-w-0">
      {name ? <CellStack primary={name} secondary={code} mono /> : <Code strong>{orDash(code)}</Code>}
      {others > 0 && <div className="mt-0.5 text-caption text-slate-500" title="The approved list repeats this code under several names">{others} names share this code</div>}
      {children}
    </div>
  );
};

const columnsFor = (type, lookups) => {
  const code = (key, header = 'Code') => ({ header, sortKey: key, className: FIRST, cell: (r) => <Code strong>{r[key]}</Code> });
  const name = (key, header) => ({ header, sortKey: key, wrap: true, className: 'min-w-[12rem]', cell: (r) => <span className="font-medium text-slate-900">{orDash(r[key])}</span> });
  switch (type) {
    case 'locations':
      return [code('locationCode'), name('locationName', 'Location name'), sourceCol];
    case 'brands':
      return [code('brandCode'), name('brandName', 'Brand name'), sourceCol];
    case 'business-areas':
      return [code('businessAreaCode'), name('businessAreaName', 'Business area name'),
        { header: 'Profit center', sortKey: 'profitCenter', cell: (r) => <Code>{orDash(r.profitCenter)}</Code> },
        { header: 'Company code', sortKey: 'companyCode', cell: (r) => <Code>{orDash(r.companyCode)}</Code> },
        { header: 'Business place', className: 'hidden md:table-cell', cell: (r) => <Code>{orDash(r.businessPlace)}</Code> },
        { header: 'Section', className: 'hidden md:table-cell', cell: (r) => <Code>{orDash(r.sectionCode)}</Code> },
        { header: 'Segment', className: 'hidden xl:table-cell', cell: (r) => <Code>{orDash(r.segCode)}</Code> },
        sourceCol];
    case 'gl-masters':
      return [code('glCode', 'GL code'), name('glName', 'GL account name'), sourceCol];
    case 'tax-codes':
      return [code('taxCode', 'Tax code'),
        { header: 'Tax rate', sortKey: 'taxPercentage', align: 'right', cell: (r) => <span className="font-semibold tabular-nums text-slate-900">{fmtRate(r.taxPercentage)}</span> },
        sourceCol];
    case 'revenue-heads':
      return [code('revenueCode'), name('revenueHead', 'Revenue head'),
        { header: 'Customer code', sortKey: 'customerCode', className: 'hidden md:table-cell', cell: (r) => <Code>{orDash(r.customerCode)}</Code> },
        { header: 'Item', wrap: true, className: 'min-w-[9rem]', cell: (r) => (r.item
          ? <div className="min-w-0"><CellStack primary={r.item.itemName} secondary={r.item.itemCode} mono />{r.item.status !== 'ACTIVE' && <div className="mt-0.5 text-caption text-amber-700">Item inactive</div>}</div>
          : <span className="text-helper text-slate-500">Not linked</span>) },
        { header: 'Item revenue GL', sortKey: 'glCode', sortLabel: 'item revenue GL code', cell: (r) => <RefCell map={lookups['gl-masters']} code={r.glCode} /> },
        { header: 'Collection GLs', className: 'hidden md:table-cell', cell: (r) => (r.collectionGlMappings?.length
          ? <span className="whitespace-nowrap text-helper font-semibold text-emerald-700">{r.collectionGlMappings.length} mapped</span>
          : <span className="whitespace-nowrap text-helper text-slate-500">Not mapped</span>) },
        { header: 'Collection customers', className: 'hidden lg:table-cell', cell: (r) => (r.collectionCustomerMappings?.length
          ? <span className="whitespace-nowrap text-helper font-semibold text-emerald-700">{r.collectionCustomerMappings.length} mapped</span>
          : <span className="whitespace-nowrap text-helper text-slate-500">Not mapped</span>) },
        { header: 'Tax code', sortKey: 'taxCode', cell: (r) => {
          const rate = lookups['tax-codes']?.rates?.get(r.taxCode);
          return <span className="whitespace-nowrap"><Code strong>{orDash(r.taxCode)}</Code>{rate !== undefined && <span className="ml-1.5 text-slate-600">{fmtRate(rate)}</span>}</span>;
        } },
        sourceCol];
    case 'item-masters':
      return [code('itemCode', 'Item code'), name('itemName', 'Item name')];
    case 'collection-modes':
      return [code('collectionCode', 'Collection code'),
        // An old mode with nothing set (no tick, Customer or GL): a red badge under its name until it is filled.
        { ...name('collectionName', 'Collection name'), cell: (r) => (
          <>
            <span className="font-medium text-slate-900">{orDash(r.collectionName)}</span>
            {r.incomplete === true && <div className="mt-1"><IncompleteBadge /></div>}
          </>
        ) },
        { header: 'GL account', sortKey: 'glCode', sortLabel: 'GL code', wrap: true, className: 'hidden md:table-cell min-w-[9rem]', cell: (r) => <LinkedCell code={r.glCode} record={r.gl} nameKey="glName" missing="Not in GL Master" /> },
        { header: 'Customer', sortKey: 'customerCode', sortLabel: 'customer code', wrap: true, className: 'hidden md:table-cell min-w-[9rem]', cell: (r) => <LinkedCell code={r.customerCode} record={r.customer} nameKey="customerName" missing="Not in Customer Master" /> },
        { header: 'Post to outlet customer', className: 'hidden md:table-cell whitespace-nowrap', cell: (r) => (r.postToOutletCustomer === true
          ? <span className="font-semibold text-slate-800">Yes</span>
          : <span className="text-slate-600">No · {postingTargetText(r)}</span>) }];
    case 'customers':
      return [code('customerCode', 'Customer code'), name('customerName', 'Customer name'), sourceCol];
    case 'outlets':
      return [
        { header: 'Outlet', sortKey: 'outletName', sortLabel: 'outlet name', wrap: true, className: `${FIRST} min-w-[11rem]`, cell: (r) => <CellStack primary={orDash(r.outletName)} secondary={r.wbs ? `${r.outletCode} · ${r.wbs}` : r.outletCode} mono /> },
        { header: 'Location', sortKey: 'locationCode', sortLabel: 'location code', wrap: true, className: 'min-w-[9rem]', cell: (r) => <RefCell map={lookups.locations} code={r.locationCode}>{r.provisionalLocation && <div className="mt-1"><ProvisionalBadge outlet={r} /></div>}</RefCell> },
        { header: 'Brand', sortKey: 'brandCode', sortLabel: 'brand code', wrap: true, className: 'min-w-[8rem]', cell: (r) => <RefCell map={lookups.brands} code={r.brandCode} /> },
        { header: 'Business area', sortKey: 'businessAreaCode', sortLabel: 'business area code', wrap: true, className: 'min-w-[10rem]', cell: (r) => <RefCell map={lookups['business-areas']} code={r.businessAreaCode} /> },
        { header: 'Customer', sortKey: 'customerCode', sortLabel: 'customer code', wrap: true, className: 'hidden md:table-cell min-w-[9rem]', cell: (r) => <LinkedCell code={r.customerCode} record={r.customer} nameKey="customerName" missing="Not in Customer Master" /> },
        { header: 'Opening date', sortKey: 'openingDate', className: 'hidden lg:table-cell', cell: (r) => (r.openingDate ? fmtDate(r.openingDate) : <span className="text-slate-400">—</span>) },
      ];
    default:
      return [];
  }
};

const MasterPage = ({ type = 'outlets' }) => {
  const config = masterConfigs[type] || masterConfigs.outlets;
  const fields = useMemo(() => config.sections.flatMap((s) => s.fields), [config]);
  const notify = useNotify();
  const { hasPermission } = useAuth();
  const prefix = PERMISSION_PREFIX[type];
  const canCreate = hasPermission(`${prefix}_CREATE`);
  const canUpdate = hasPermission(`${prefix}_UPDATE`);
  const canDelete = hasPermission(statusPermission(type, prefix));
  const canWrite = canCreate || canUpdate;

  // Collection Master "Show incomplete only": the modes with nothing set (the server's ?incomplete=true); the list's response also carries their count (banner).
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const incompleteFilter = type === 'collection-modes' && incompleteOnly ? { incomplete: 'true' } : {};
  const list = usePagedList(`/${type}`, { limit: MASTER_PAGE_SIZES[0], baseParams: incompleteFilter });
  const incompleteCount = type === 'collection-modes' ? Number(list.extra.incompleteCount) || 0 : 0;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [formData, setFormData] = useState({});
  const [refRecords, setRefRecords] = useState({}); // masterRef -> every record (any status), for names in the table
  const [refOptions, setRefOptions] = useState({}); // masterRef -> ACTIVE records, for the form dropdowns
  const [formError, setFormError] = useState('');
  const [formConflict, setFormConflict] = useState(false); // someone else changed this record: saving can only fail until the form is reloaded
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [confirmLocation, setConfirmLocation] = useState(false);
  const [togglingId, setTogglingId] = useState('');
  const [refsLoaded, setRefsLoaded] = useState(false);
  const [itemOptions, setItemOptions] = useState({ records: null, loading: false, error: '' }); // Revenue Head form: Item Master items
  const [glMapOptions, setGlMapOptions] = useState({ modes: [], gls: [], customers: [], loading: false, error: '' }); // Revenue Head form: collection modes, GL accounts, customers
  const [mappingErrors, setMappingErrors] = useState({}); // Revenue Head form: collection code -> message (Collection GLs tab)
  const [customerMapErrors, setCustomerMapErrors] = useState({}); // Revenue Head form: collection code -> message (Collection customers tab)
  const [pickerOptions, setPickerOptions] = useState({ gls: [], customers: [], loading: false, error: '' }); // 'picker' fields: GL accounts and customers
  const firstTab = config.tabs?.[0]?.key;
  const [formTab, setFormTab] = useState(firstTab);
  const formTopRef = useRef(null);
  const tabOfField = (name) => config.sections.find((s) => s.fields.some((f) => f.name === name))?.tab || firstTab;

  // Revenue Head form: the item choices are loaded each time the form opens, so links made meanwhile are current.
  const loadItemOptions = async () => {
    setItemOptions({ records: null, loading: true, error: '' });
    try {
      const res = await API.get('/revenue-heads/item-options');
      setItemOptions({ records: res.data.data.records || [], loading: false, error: '' });
    } catch (err) {
      setItemOptions({ records: null, loading: false, error: errMsg(err, 'The item list could not be loaded.') });
    }
  };
  const loadGlMapOptions = async () => {
    setGlMapOptions({ modes: [], gls: [], loading: true, error: '' });
    try {
      const { modes = [], gls = [], customers = [] } = (await API.get('/revenue-heads/gl-mapping-options')).data.data;
      setGlMapOptions({ modes, gls, customers: customerOptions(customers), loading: false, error: '' });
    } catch (err) {
      setGlMapOptions({ modes: [], gls: [], customers: [], loading: false, error: errMsg(err, 'The collection modes, GL accounts and customers could not be loaded.') });
    }
  };
  // 'picker' fields: their choices are loaded each time the form opens, so records added or deactivated meanwhile are current.
  const loadPickerOptions = async () => {
    const url = PICKER_OPTIONS_URL[type];
    if (!url) return;
    setPickerOptions({ gls: [], customers: [], loading: true, error: '' });
    try {
      const { gls = [], customers = [] } = (await API.get(url)).data.data;
      setPickerOptions({ gls: glOptions(gls), customers: customerOptions(customers), loading: false, error: '' });
    } catch (err) {
      setPickerOptions({ gls: [], customers: [], loading: false, error: errMsg(err, 'The choices could not be loaded.') });
    }
  };
  // Every revenue head needs an item (the server refuses any save without one, also for a head created before the integration); the
  // display name is always the chosen item's name, never typed.
  const formFields = fields.map((f) => (f.followsItem ? { ...f, required: false } : f));

  // Referenced masters: names for the table and active options for the form. A reader without access to a referenced master simply
  // sees its codes (no error); someone who must pick a value is told when the options could not be loaded.
  useEffect(() => {
    let cancelled = false;
    const refs = fields.filter((f) => f.type === 'select' && f.masterRef);
    const load = async () => {
      const all = {};
      const active = {};
      for (const ref of refs) {
        if (!hasPermission(REF_READ[ref.masterRef])) continue;
        try {
          const res = await API.get(`/${ref.masterRef}`, { params: { limit: 200 } });
          const { records = [], pagination = {} } = res.data.data;
          all[ref.masterRef] = records;
          active[ref.masterRef] = (pagination.total || 0) > records.length
            ? (await API.get(`/${ref.masterRef}`, { params: { limit: 200, status: 'ACTIVE' } })).data.data.records || []
            : records.filter((r) => r.status === 'ACTIVE');
        } catch (e) {
          if (canWrite) notify.error(errMsg(e, `The ${labelInSentence(ref.label)} list could not be loaded.`));
        }
      }
      if (!cancelled) { setRefRecords(all); setRefOptions(active); setRefsLoaded(true); }
    };
    setRefRecords({});
    setRefOptions({});
    setRefsLoaded(false);
    load();
    return () => { cancelled = true; };
  }, [type]);

  const lookups = useMemo(() => {
    const out = {};
    for (const f of fields) {
      if (f.type !== 'select' || !refRecords[f.masterRef]) continue;
      out[f.masterRef] = buildLookup(refRecords[f.masterRef], f.valueKey, f.labelKey);
      if (f.masterRef === 'tax-codes') out[f.masterRef].rates = new Map(refRecords[f.masterRef].map((t) => [t.taxCode, t.taxPercentage]));
    }
    return out;
  }, [refRecords, fields]);

  // An outlet stores its Business Area by code, and the approved list repeats a code (6216 / 6217) under several names:
  // offer each code once so the dropdown never shows entries that select the same value.
  const optionsFor = (field) => {
    const all = refOptions[field.masterRef] || [];
    return field.masterRef === 'business-areas' ? uniqueByCode(all, field.valueKey) : all;
  };

  const resetForm = () => { setFormError(''); setFormConflict(false); setFieldErrors({}); setMappingErrors({}); setCustomerMapErrors({}); setConfirmLocation(false); setFormTab(firstTab); };
  const usesGlMapping = fields.some((f) => f.type === 'collection-gl');
  const usesCustomerMapping = fields.some((f) => f.type === 'collection-customer');
  const usesPicker = fields.some((f) => f.type === 'picker');

  // Unsaved collection GL / customer choices are easy to lose in a long list: closing the form or the browser tab asks first.
  const mappingDirty = isModalOpen && (
    (usesGlMapping && !mappingsEqual(formData.collectionGlMappings, editingRecord?.collectionGlMappings))
    || (usesCustomerMapping && !customerMappingsEqual(formData.collectionCustomerMappings, editingRecord?.collectionCustomerMappings)));
  useEffect(() => {
    if (!mappingDirty) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [mappingDirty]);
  // A message at the top of the form must be seen, wherever the form was scrolled to.
  useEffect(() => { if (formError) formTopRef.current?.scrollIntoView({ block: 'nearest' }); }, [formError]);
  const closeForm = async () => {
    if (submitting) return;
    if (mappingDirty && !(await notify.confirm({
      title: 'Close without saving?',
      message: 'Your collection mapping changes have not been saved. They will be lost if you close this form.',
      confirmLabel: 'Close without saving',
      danger: true,
    }))) return;
    setIsModalOpen(false);
  };

  const handleOpenCreate = () => {
    setEditingRecord(null);
    setFormData(Object.fromEntries(fields.map((f) => [f.name, MAPPING_TYPES.includes(f.type) ? [] : f.type === 'checkbox' ? false : ''])));
    resetForm();
    if (fields.some((f) => f.type === 'item')) loadItemOptions();
    if (usesGlMapping) loadGlMapOptions();
    if (usesPicker) loadPickerOptions();
    setIsModalOpen(true);
  };

  const handleOpenEdit = (record) => {
    setEditingRecord(record);
    // date inputs need YYYY-MM-DD
    const form = { ...record };
    for (const f of fields) {
      if (f.type === 'date') form[f.name] = record[f.name] ? String(record[f.name]).slice(0, 10) : '';
    }
    if (usesGlMapping) form.collectionGlMappings = record.collectionGlMappings || [];
    if (usesCustomerMapping) form.collectionCustomerMappings = record.collectionCustomerMappings || [];
    for (const f of fields) if (f.type === 'picker') form[f.name] = record[f.name] || '';
    for (const f of fields) if (f.type === 'checkbox') form[f.name] = record[f.name] === true;
    // Display summaries the list adds (linked GL / customer) are not fields of the record: they are never sent back.
    delete form.gl;
    delete form.customer;
    setFormData(form);
    resetForm();
    if (fields.some((f) => f.type === 'item')) loadItemOptions();
    if (usesGlMapping) loadGlMapOptions();
    if (usesPicker) loadPickerOptions();
    setIsModalOpen(true);
  };

  const setValue = (name, value) => {
    setFormData((d) => ({ ...d, [name]: value }));
    if (fieldErrors[name]) setFieldErrors((e) => ({ ...e, [name]: undefined }));
  };

  // A field on another tab of the form: that tab opens first.
  const focusField = (name) => {
    if (firstTab) setFormTab(tabOfField(name));
    setTimeout(() => document.getElementById(`mf-${name}`)?.focus(), 0);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || formConflict) return; // one save at a time, even on a double click / double Enter
    setFormError('');
    const errors = validateFields(formFields.filter((f) => !f.hiddenWhen?.(formData)), formData);
    const formProblem = config.formCheck?.(formData, editingRecord);
    if (formProblem && !errors[formProblem.field]) errors[formProblem.field] = formProblem.message;
    setFieldErrors(errors);
    const firstInvalid = formFields.find((f) => errors[f.name]);
    if (firstInvalid) { focusField(firstInvalid.name); return; }
    if (usesGlMapping) {
      const problems = mappingProblems(formData.collectionGlMappings, formData.glCode, glMapOptions.modes);
      setMappingErrors(rowErrorMap(problems));
      if (problems.length) { setFormTab('collection-gl'); return; }
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      // A new Business Area code must not exist yet (any status). Checked before sending so the message sits next to the field; the server and
      // its unique index still refuse a duplicate (e.g. one created at the same moment), with the same message.
      if (type === 'business-areas' && !editingRecord) {
        const found = (await API.get('/business-areas', { params: { search: String(formData.businessAreaCode || '').trim(), limit: 200 } })).data.data.records;
        if (businessAreaCodeTaken(formData.businessAreaCode, found)) {
          setFieldErrors((x) => ({ ...x, businessAreaCode: businessAreaCodeTakenMessage(formData.businessAreaCode) }));
          focusField('businessAreaCode');
          return;
        }
      }
      // The provisional marker is only cleared by ticking the explicit confirmation box (the server enforces this too).
      if (editingRecord) await API.put(`/${type}/${editingRecord._id}`, confirmLocation ? { ...formData, provisionalLocation: false, confirmLocation: true } : formData);
      else await API.post(`/${type}`, formData);
      const key = formData[config.codeField];
      notify.success(`${config.singular.charAt(0).toUpperCase()}${config.singular.slice(1)} ${key} ${editingRecord ? 'updated' : 'added'}.`);
      setIsModalOpen(false);
      list.reload();
    } catch (err) {
      // The entered values stay in the form; the message goes next to its field when it names one.
      const message = errMsg(err, 'The record could not be saved.');
      const field = matchServerError(message, fields);
      const serverRows = err?.response?.data?.errors;
      const glRows = usesGlMapping ? rowErrorMap(glRowErrors(serverRows)) : {};
      if (usesGlMapping) {
        setMappingErrors(glRows);
        if (Object.keys(glRows).length) setFormTab('collection-gl');
      }
      if (usesCustomerMapping) {
        const rows = customerRowErrors(serverRows);
        setCustomerMapErrors(rows);
        if (Object.keys(rows).length && !Object.keys(glRows).length) setFormTab('collection-customer');
      }
      if (err?.response?.status === 409) { // someone else changed it: the list shows the latest values, and the form offers to load them
        list.reload();
        if (editingRecord && (usesGlMapping || usesCustomerMapping)) setFormConflict(true);
      }
      if (field && !(editingRecord && (field === config.codeField || fields.find((f) => f.name === field)?.lockedWhenEditing))) {
        setFieldErrors((x) => ({ ...x, [field]: message }));
        focusField(field);
      } else setFormError(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // After a conflict: the record as it is now, replacing what is on the form.
  const reloadEditingRecord = async () => {
    try {
      handleOpenEdit((await API.get(`/${type}/${editingRecord._id}`)).data.data);
    } catch (err) {
      notify.error(errMsg(err, 'The latest values could not be loaded.'));
    }
  };

  const handleToggleStatus = async (record) => {
    const deactivating = record.status === 'ACTIVE';
    const code = record[config.codeField];
    // Dependencies first (read-only). BLOCKING = active / in-progress records that need this value; HISTORICAL = references that keep
    // working on an inactive value. The server applies the same rule (409) whatever the screen shows.
    let historical = [];
    if (deactivating) {
      let deps;
      try {
        deps = (await API.get(`/${type}/${record._id}/dependents`)).data.data;
      } catch (err) {
        notify.error(errMsg(err, 'The records that use it could not be checked; nothing was changed.'));
        return;
      }
      if (deps.blocking.length) {
        await notify.confirm({
          title: `${code} cannot be deactivated`,
          message: 'Active or in-progress records still need it. Resolve these first:',
          details: deps.blocking.map(dependencyLine),
          alertOnly: true,
        });
        return;
      }
      historical = deps.historical.map(dependencyLine);
    }
    const ok = await notify.confirm({
      title: deactivating ? `Deactivate ${config.singular} ${code}?` : `Activate ${config.singular} ${code}?`,
      message: deactivating
        ? `${code} will no longer be selectable for new entries. Nothing is deleted and history is unchanged.${historical.length ? ' Historical references that stay as they are:' : ' Nothing else uses it.'}`
        : `${code} will be selectable again.`,
      details: historical,
      confirmLabel: deactivating ? 'Deactivate' : 'Activate',
      danger: deactivating,
    });
    if (!ok) return;
    setTogglingId(record._id);
    try {
      await API.delete(`/${type}/${record._id}`);
      notify.success(deactivating ? `${code} deactivated.` : `${code} activated.`);
      list.reload();
    } catch (err) {
      notify.error(errMsg(err, 'Failed to update record status'));
    } finally {
      setTogglingId('');
    }
  };

  const recordName = (r) => (config.nameField && r[config.nameField] ? `${r[config.codeField]} ${r[config.nameField]}` : r[config.codeField]);
  const columns = [
    ...columnsFor(type, lookups),
    // Tax codes have only short columns: the status column takes the spare width so code and rate stay together.
    { header: 'Status', sortKey: 'status', className: type === 'tax-codes' ? 'w-full' : '', cell: (r) => <StatusBadge status={r.status} /> },
    ...(canUpdate || canDelete
      ? [{
          header: <span className="sr-only">Actions</span>,
          className: ACTIONS_COL,
          cell: (r) => (
            <RowActions
              label={recordName(r)}
              primary={canUpdate ? { label: 'Edit', icon: Pencil, onClick: () => handleOpenEdit(r), ariaLabel: `Edit ${recordName(r)}` } : null}
              items={canDelete ? [{
                label: r.status === 'ACTIVE' ? 'Deactivate…' : 'Activate…',
                danger: r.status === 'ACTIVE',
                disabled: togglingId === r._id,
                onClick: () => handleToggleStatus(r),
              }] : []}
            />
          ),
        }]
      : []),
  ];

  const filtered = emptyKind({ search: list.search, status: list.status }) === 'filtered' || Boolean(incompleteFilter.incomplete);
  const clearFilters = () => { list.setSearch(''); list.setStatus(''); setIncompleteOnly(false); };
  const addLabel = `Add ${config.singular}`;

  const renderControl = (field, props) => {
    const locked = (Boolean(editingRecord) && (field.name === config.codeField || field.lockedWhenEditing))
      || Boolean(field.followsItem);
    const value = formData[field.name];
    if (field.type === 'item') {
      const chosen = (itemOptions.records || []).find((i) => String(i._id) === String(value || ''));
      const note = itemSelectionNote(chosen, { isCurrent: Boolean(editingRecord?.itemId) && String(editingRecord.itemId) === String(value || '') });
      return (
        <>
          <ItemPicker
            fieldProps={props}
            items={itemOptions.records}
            loading={itemOptions.loading}
            error={itemOptions.error}
            value={value}
            currentId={editingRecord?.itemId}
            selfId={editingRecord?._id}
            onChange={(item) => { setValue('itemId', item._id); setValue('revenueHead', item.itemName); }}
          />
          {itemOptions.error && (
            <div className="mt-2"><Notice tone="error">{itemOptions.error} <button type="button" className="font-semibold underline" onClick={loadItemOptions}>Retry</button></Notice></div>
          )}
          {note && !itemOptions.error && <div className="mt-2"><Notice tone={note.tone}>{note.text}</Notice></div>}
        </>
      );
    }
    if (field.type === 'collection-gl') {
      return (
        <CollectionGlMapping
          modes={glMapOptions.modes}
          gls={glMapOptions.gls}
          loading={glMapOptions.loading}
          error={glMapOptions.error}
          onRetry={loadGlMapOptions}
          mappings={value}
          savedMappings={editingRecord?.collectionGlMappings}
          editing={Boolean(editingRecord)}
          itemGlCode={formData.glCode}
          errors={mappingErrors}
          onChange={(next, code) => {
            setValue('collectionGlMappings', next);
            setMappingErrors(({ [code]: _cleared, ...rest }) => rest);
          }}
        />
      );
    }
    if (field.type === 'collection-customer') {
      return (
        <CollectionCustomerMapping
          modes={glMapOptions.modes}
          customers={glMapOptions.customers}
          loading={glMapOptions.loading}
          error={glMapOptions.error}
          onRetry={loadGlMapOptions}
          mappings={value}
          savedMappings={editingRecord?.collectionCustomerMappings}
          editing={Boolean(editingRecord)}
          errors={customerMapErrors}
          onChange={(next, code) => {
            setValue('collectionCustomerMappings', next);
            setCustomerMapErrors(({ [code]: _cleared, ...rest }) => rest);
          }}
        />
      );
    }
    if (field.type === 'checkbox') {
      return (
        <label className="inline-flex items-center gap-2 text-table text-slate-800">
          <input {...props} type="checkbox" className="h-4 w-4" checked={value === true} onChange={(e) => setValue(field.name, e.target.checked)} />
          {value === true ? 'Yes: posts to the outlet\'s customer' : 'No'}
        </label>
      );
    }
    if (field.type === 'picker') {
      return (
        <>
          <CodePicker
            id={props.id}
            describedBy={props['aria-describedby']}
            invalid={Boolean(props['aria-invalid'])}
            options={pickerOptions[field.options] || []}
            value={value || ''}
            noun={field.noun}
            loading={pickerOptions.loading}
            error={pickerOptions.error}
            clearable={!field.required}
            onChange={(v) => setValue(field.name, v)}
          />
          {pickerOptions.error && <div className="mt-2"><Notice tone="error">{pickerOptions.error} <button type="button" className="font-semibold underline" onClick={loadPickerOptions}>Retry</button></Notice></div>}
        </>
      );
    }
    if (field.type === 'select') {
      const options = optionsFor(field);
      return (
        <select {...props} value={value || ''} onChange={(e) => setValue(field.name, e.target.value)} className="select">
          <option value="">Select {labelInSentence(field.label)}…</option>
          {/* The record may still reference a master that was deactivated since: show it (it is kept unless changed) rather than a blank "Select…". */}
          {value && !options.some((opt) => opt[field.valueKey] === value) && (
            <option value={value}>{value} (inactive or not found; select an active value to change it)</option>
          )}
          {options.map((opt) => (
            <option key={opt._id} value={opt[field.valueKey]}>{refOptionText(opt, { valueKey: field.valueKey, labelKey: field.labelKey, format: field.optionFormat })}</option>
          ))}
        </select>
      );
    }
    return (
      <input
        {...props}
        type={field.type}
        step={field.type === 'number' ? '0.01' : undefined}
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        maxLength={field.maxLength}
        disabled={locked}
        autoComplete="off"
        value={value ?? ''}
        onChange={(e) => setValue(field.name, e.target.value)}
        className={`input ${field.upper ? 'font-mono uppercase' : ''}`}
      />
    );
  };

  const hintFor = (field) => {
    if (editingRecord && field.name === config.codeField) return 'Codes cannot be changed after creation.';
    if (field.type === 'item') {
      if (!editingRecord) return 'Choose an active item. Its name becomes the revenue head\'s display name.';
      if (editingRecord.itemId) return 'The link cannot be removed. Choose another active item only if this head should change.';
      return 'Not linked yet (created before Item Master). Choose its item to save changes; the display name becomes the item\'s name.';
    }
    if (field.followsItem) return formData.itemId ? 'Taken from the selected item.' : editingRecord ? 'Current name. It becomes the item\'s name once an item is chosen.' : 'Filled in from the selected item.';
    if (field.type === 'select' && refsLoaded && !refOptions[field.masterRef]) return `The ${labelInSentence(field.label)} list is not available to your role or could not be loaded.`;
    if (field.type === 'select' && !refsLoaded) return 'Loading options…';
    return field.hint;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={config.title}
        subtitle={config.subtitle}
        actions={<>
          <ExportButton path={`/${type}`} filters={{ search: list.search, status: list.status, sort: list.sort, ...incompleteFilter }} fallbackName={`${config.title.replace(/\s+/g, '_')}.xlsx`} />
          {canCreate && <button type="button" className="btn-primary" onClick={handleOpenCreate}><Plus className="h-4 w-4" aria-hidden="true" /> {addLabel}</button>}
        </>}
      />

      {/* Collection Master: old modes with nothing set (no tick, Customer or GL). They stay usable in DSR entry; a DSR that uses one cannot be posted to SAP. */}
      {incompleteCount > 0 && (
        <Notice tone="warning" title={incompleteBannerText(incompleteCount)}>
          {INCOMPLETE_MESSAGE} They can still be used in DSR entry, but a DSR that uses one cannot be posted to SAP.
          {!incompleteOnly && <> <button type="button" className="font-semibold underline" onClick={() => setIncompleteOnly(true)}>Show incomplete only</button></>}
        </Notice>
      )}

      <section className="card overflow-hidden" aria-label={config.title}>
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder={config.search.placeholder}
          searchHint={config.search.hint}
          status={list.status}
          onStatus={list.setStatus}
          onClear={clearFilters}
          filtered={filtered}
          total={list.error ? undefined : list.pagination.total}
          loading={list.loading && list.records.length === 0}
        >
          {type === 'collection-modes' && (
            <label className="inline-flex items-center gap-2 text-helper text-slate-700">
              <input type="checkbox" className="h-4 w-4" checked={incompleteOnly} onChange={(e) => setIncompleteOnly(e.target.checked)} />
              Show incomplete only
            </label>
          )}
        </ListToolbar>
        <DataTable
          className=""
          scrollClassName="min-h-[16rem] md:max-h-[calc(100vh-17rem)]"
          columns={columns}
          data={list.records}
          loading={list.loading}
          keepRowsWhileLoading
          error={list.error}
          onRetry={list.reload}
          pagination={list.pagination}
          onPageChange={list.setPage}
          sort={list.sort}
          onSort={list.setSort}
          pageSizeOptions={MASTER_PAGE_SIZES}
          onPageSizeChange={list.setPageSize}
          empty={<ListEmpty filtered={filtered} search={list.search} noun={config.noun} onClear={clearFilters} onCreate={canCreate ? handleOpenCreate : undefined} createLabel={addLabel} />}
        />
      </section>

      {/* Excess / Short, Rounding Off and Tips: company-wide, kept apart from the collection modes themselves; an incomplete one shows its own badge. */}
      {type === 'collection-modes' && <AdjustmentMappings />}

      <Modal
        isOpen={isModalOpen}
        onClose={closeForm}
        title={editingRecord ? `Edit ${config.singular} · ${editingRecord[config.codeField]}` : addLabel.replace(/^Add/, 'New')}
        maxWidth={config.wideForm ? 'max-w-2xl' : 'max-w-lg'}
        footer={
          <>
            {mappingDirty && editingRecord && (() => {
              const n = (usesGlMapping ? mappingChangeCount(formData.collectionGlMappings, editingRecord?.collectionGlMappings) : 0)
                + (usesCustomerMapping ? customerMappingChangeCount(formData.collectionCustomerMappings, editingRecord?.collectionCustomerMappings) : 0);
              return <span className="mr-auto text-helper font-medium text-slate-600">{n} unsaved collection mapping change{n === 1 ? '' : 's'}</span>;
            })()}
            <button type="button" onClick={closeForm} className="btn-secondary" disabled={submitting}>Cancel</button>
            <button type="submit" form="master-form" disabled={submitting || formConflict} title={formConflict ? 'Reload the latest values before saving' : undefined} className="btn-primary disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? 'Saving…' : editingRecord ? 'Save changes' : addLabel}
            </button>
          </>
        }
      >
        <form id="master-form" onSubmit={handleFormSubmit} noValidate className="space-y-6">
          {formError && (
            <div ref={formTopRef}>
              <Notice tone="error" title="The record was not saved">
                {formError}
                {formConflict && <div className="mt-2"><button type="button" className="font-semibold underline" onClick={reloadEditingRecord}>Discard my changes and reload the latest values</button></div>}
              </Notice>
            </div>
          )}

          {type === 'outlets' && editingRecord?.provisionalLocation && (
            <Notice tone="warning" title="Provisional location">
              <div className="space-y-2">
                <ProvisionalBadge outlet={editingRecord} />
                <p>{PROVISIONAL_HINT} Editing other fields keeps this marker.</p>
                <label className="flex items-start gap-2 font-semibold">
                  <input type="checkbox" className="mt-0.5" checked={confirmLocation} onChange={(e) => setConfirmLocation(e.target.checked)} />
                  <span>The business has confirmed this outlet's Location Code (removes the PROVISIONAL marker)</span>
                </label>
              </div>
            </Notice>
          )}

          {config.tabs && (
            <div role="tablist" aria-label={`${config.title} form`} className="flex gap-1 border-b border-slate-200">
              {config.tabs.map((t) => {
                const issues = t.key === 'collection-gl' ? Object.keys(mappingErrors).length
                  : t.key === 'collection-customer' ? Object.keys(customerMapErrors).length
                    : fields.filter((f) => tabOfField(f.name) === t.key && fieldErrors[f.name]).length;
                const ready = !glMapOptions.loading && !glMapOptions.error;
                let glSummary = null;
                if (t.key === 'collection-gl' && ready) glSummary = mappingSummary(mappingRows(glMapOptions.modes, glMapOptions.gls, formData.collectionGlMappings));
                if (t.key === 'collection-customer' && ready) glSummary = mappingSummary(customerMappingRows(glMapOptions.modes, glMapOptions.customers, formData.collectionCustomerMappings));
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    id={`form-tab-${t.key}`}
                    aria-selected={formTab === t.key}
                    onClick={() => setFormTab(t.key)}
                    className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-table font-semibold transition-colors ${formTab === t.key ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
                  >
                    {t.label}
                    {glSummary && <span className="font-medium tabular-nums text-slate-500">{glSummary.mapped}/{glSummary.total}</span>}
                    {issues > 0 && <span className="rounded-full bg-rose-100 px-1.5 text-caption font-semibold text-rose-700" aria-label={`${issues} to fix`}>{issues}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {config.sections.map((section, i) => (
            <div key={section.title || section.tab || i} hidden={Boolean(firstTab) && (section.tab || firstTab) !== formTab} role={firstTab ? 'tabpanel' : undefined}>
            {MAPPING_TYPES.includes(section.fields[0].type) ? renderControl(section.fields[0], {}) : (
            <FormSection title={section.title} description={section.description}>
              {section.fields.filter((field) => !field.hiddenWhen?.(formData)).map((field) => (
                <Field
                  key={field.name}
                  id={`mf-${field.name}`}
                  label={field.label}
                  required={formFields.find((f) => f.name === field.name)?.required}
                  hint={hintFor(field)}
                  error={fieldErrors[field.name]}
                  wide={field.wide}
                >
                  {(props) => renderControl(field, props)}
                </Field>
              ))}
            </FormSection>
            )}
            </div>
          ))}
          <p className="text-caption text-slate-500"><span className="text-rose-600">*</span> Required</p>
        </form>
      </Modal>
    </div>
  );
};

export default MasterPage;
