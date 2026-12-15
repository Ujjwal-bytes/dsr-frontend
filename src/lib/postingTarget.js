// "Post to outlet customer" (2026-12-15), the same rule as the backend (backend/src/utils/postingTarget.js) for the Collection Master form and the adjustment
// mappings: ticked = SAP gets the amount on the outlet's customer, the row's GL / customer are not used; not ticked = a customer (customer line) OR a GL (GL
// line), never both. Neither is saved, but posting a DSR that needs the row is blocked.
export const BOTH_MESSAGE = 'Fill either Customer or GL, not both';
export const POST_TO_OUTLET_HINT = 'Ticked: SAP gets this amount on the outlet\'s own customer, and GL / Customer are not used. Not ticked: fill either Customer or GL (a DSR that needs it cannot be posted while both are empty).';

const filled = (v) => typeof v === 'string' ? Boolean(v.trim()) : Boolean(v);
// The form's rule: a message, or null.
export const postingFormProblem = ({ postToOutletCustomer, glCode, customerCode } = {}) => (postToOutletCustomer !== true && filled(glCode) && filled(customerCode) ? BOTH_MESSAGE : null);
// The list's text for a row.
export const postingTargetText = (row = {}) => {
  if (row.postToOutletCustomer === true) return 'Outlet customer';
  if (filled(row.glCode) && filled(row.customerCode)) return 'GL and customer: fix';
  if (filled(row.customerCode)) return 'Customer';
  if (filled(row.glCode)) return 'GL';
  return 'Not set';
};
