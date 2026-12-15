// No DSR declarations (backend: DSRRecord recordType NO_DSR). Pure helpers, unit-tested. A declaration records why no DSR was filled for a day:
// the reason is its Final Remarks; it is submitted at once, then APPROVED (final) or SENT_BACK (edit the reason and resubmit, or discard it).
// It has no amounts, lines or documents and never counts in a total.
export const NO_DSR = 'NO_DSR';
export const NO_DSR_REASON_MAX = 1000;

export const isNoDsr = (record) => Boolean(record) && record.recordType === NO_DSR;

const STATE = { SUBMITTED: 'Submitted', SENT_BACK: 'Sent back', APPROVED: 'Approved' };
export const noDsrState = (status) => STATE[status] || status || '';
// "No DSR · Approved": how a declaration reads in lists, the Day-wise report and the bell.
export const noDsrLabel = (record) => `No DSR · ${noDsrState(record?.status)}`;

// The problem with a typed reason, or '' when it can be sent.
export const reasonProblem = (text) => {
  const t = String(text || '').trim();
  if (!t) return 'A reason is required: say why no DSR was filled for this day.';
  if (t.length > NO_DSR_REASON_MAX) return `The reason can be at most ${NO_DSR_REASON_MAX} characters.`;
  return '';
};

// What the maker may do with a declaration they can write to (outlet assigned, DSR_UPDATE): only a sent-back one can change.
export const makerActions = (record) => (isNoDsr(record) && record.status === 'SENT_BACK' ? ['resubmit', 'discard'] : []);
// What a checker may do (DSR_VERIFY, not their own): approve or send back a submitted declaration.
export const checkerActions = (record) => (isNoDsr(record) && record.status === 'SUBMITTED' ? ['approve', 'send-back'] : []);
