import { isNoDsr } from './noDsr.js';

// DSR print (pure, unit-tested): who sees the Print button, and the text the printed page needs. The page itself is the browser's print
// (window.print) of components/DsrPrint.jsx with the print stylesheet in index.css; "Save as PDF" in the print dialog gives a PDF.

// A DSR can be printed once it was submitted: never a draft (SAVED) or the entry form.
export const PRINTABLE_STATUSES = ['SUBMITTED', 'SENT_BACK', 'LOCKED', 'PARTIALLY_POSTED', 'POSTED'];
// The roles that print: the Outlet Maker (own DSRs), the Corporate Checker (review) and the Admin. Not the Viewer.
export const PRINT_ROLES = ['OUTLET_MAKER', 'CORPORATE_CHECKER', 'ADMIN'];

// `user` is the logged-in user ({ roleCode }), `record` the DSR. A No DSR declaration has no figures to print.
export const canPrintDsr = (user, record) => Boolean(user && record)
  && PRINT_ROLES.includes(user.roleCode)
  && PRINTABLE_STATUSES.includes(record.status)
  && !isNoDsr(record);

// An adjustment amount with its sign always written: +1,200.00 / −50.00 (`fmt` formats the absolute value).
export const signedText = (value, fmt) => {
  const n = Number(value) || 0;
  return `${n < 0 ? '−' : n > 0 ? '+' : ''}${fmt(Math.abs(n))}`;
};

// SAP document numbers of the two parts, as the record stores them; "Not posted" when SAP has not given one.
export const sapDocNumbers = (record = {}) => ({
  revenue: String(record?.sapRevenueDocNumber || '').trim() || 'Not posted',
  collection: String(record?.sapCollectionDocNumber || '').trim() || 'Not posted',
});

// A value for a CSS string ("..."), so a user's name can never end the string or the rule.
export const cssString = (s) => `"${String(s ?? '').replace(/[\\"]/g, (c) => `\\${c}`).replace(/[\n\r\f]+/g, ' ')}"`;

// The page rule of the print: A4 portrait, and on every page the footer "Printed by <user> on <date time>" (left) and "Page X of Y" (right),
// drawn in the page margin so it repeats on each page.
export const printPageCss = (printedBy, printedAt) => `@page {
  size: A4 portrait;
  margin: 14mm 12mm 16mm 12mm;
  @bottom-left { content: ${cssString(`Printed by ${printedBy || 'unknown user'} on ${printedAt}`)}; font-size: 8pt; color: #000; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #000; }
}`;
