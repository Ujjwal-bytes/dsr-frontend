// DSR List filter helpers (pure).
export const DATE_TYPE_LABELS = {
  businessDate: 'Business Date',
  submittedDate: 'Submitted Date (latest submission)',
  createdDate: 'Created Date',
};

// Mirrors the server rule: a From Date later than the To Date is invalid (the request is not sent).
export const dateRangeError = (fromDate, toDate) => (fromDate && toDate && fromDate > toDate ? 'From Date cannot be later than To Date' : '');

// "Checker Review Pending · Day 2 (48.5 h)": Day 0 = the same business day. Shown for DSRs that are waiting on someone.
export const agingLabel = (workflow) => {
  if (!workflow) return '';
  const day = workflow.calendarDays === null || workflow.calendarDays === undefined ? '' : `Day ${workflow.calendarDays}`;
  const hours = workflow.elapsedHours === null || workflow.elapsedHours === undefined ? '' : ` (${workflow.elapsedHours} h)`;
  return `${workflow.label}${day ? ` · ${day}` : ''}${hours}`;
};
