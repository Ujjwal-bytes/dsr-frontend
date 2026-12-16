// "Post to outlet customer" (2026-12-15), the same rules as the backend (backend/src/utils/postingTarget.js) for the Collection Master form and the adjustment
// mappings: ticked = SAP gets the amount on the outlet's customer, the row's GL / Customer are not used; not ticked = a customer (customer line) OR a GL (GL
// line), never both. A new row, or a save that changes the tick, the GL or the customer, needs one of the three (INCOMPLETE_MESSAGE). An old row with nothing set
// stays as it is (its name or status can still be edited), is shown as incomplete, and a DSR that needs it cannot be posted to SAP.
export const BOTH_MESSAGE = 'Fill either Customer or GL, not both';
export const INCOMPLETE_MESSAGE = "Tick 'Post to outlet customer' or fill Customer or GL.";
export const INCOMPLETE_BADGE = 'Incomplete — set tick, Customer or GL';
export const POST_TO_OUTLET_HINT = 'Ticked: SAP gets this amount on the outlet\'s own customer, and GL / Customer are not used. Not ticked: fill either Customer or GL, not both.';

const filled = (v) => (typeof v === 'string' ? Boolean(v.trim()) : Boolean(v));
const codeOf = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : '');

// The save rule: ticked, or exactly one of Customer / GL.
export const postingSaveProblem = ({ postToOutletCustomer, glCode, customerCode } = {}) => {
  if (postToOutletCustomer === true) return null;
  if (filled(glCode) && filled(customerCode)) return BOTH_MESSAGE;
  return filled(glCode) || filled(customerCode) ? null : INCOMPLETE_MESSAGE;
};
// Does the form change the tick, the GL or the customer of `record` (as the list shows it)? A new row (no record) always does.
export const postingTargetChanged = (data = {}, record = null) => {
  if (!record) return true;
  const ticked = data.postToOutletCustomer === true;
  if (ticked !== (record.postToOutletCustomer === true)) return true;
  return !ticked && (codeOf(data.glCode) !== codeOf(record.glCode) || codeOf(data.customerCode) !== codeOf(record.customerCode));
};
// The Collection Master form's check on save: { field, message } or null. Customer + GL together is refused on every save (as before). Nothing set is refused only
// when the row is new or its tick / GL / customer changes, so an old row with nothing set can still be renamed, deactivated or reactivated.
export const modeFormProblem = (data = {}, record = null) => {
  const message = postingSaveProblem(data);
  if (message === BOTH_MESSAGE) return { field: 'customerCode', message };
  return message && postingTargetChanged(data, record) ? { field: 'postToOutletCustomer', message } : null;
};
// The list's banner: "N modes are incomplete".
export const incompleteBannerText = (n) => `${n} mode${n === 1 ? ' is' : 's are'} incomplete`;
// The list's text for a row.
export const postingTargetText = (row = {}) => {
  if (row.postToOutletCustomer === true) return 'Outlet customer';
  if (filled(row.glCode) && filled(row.customerCode)) return 'GL and customer: fix';
  if (filled(row.customerCode)) return 'Customer';
  if (filled(row.glCode)) return 'GL';
  return 'Not set';
};
