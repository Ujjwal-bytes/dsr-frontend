// Item choices for the Revenue Head form (pure, unit-tested). The server applies the same rules on save (backend masterController
// resolveItemLink); this only decides what the picker offers and how it reads.
//  - Search matches the item code or the item name (case-insensitive).
//  - An item can be chosen when it is ACTIVE and not linked to another revenue head.
//  - The head's current item is always listed and stays chosen, also when it has become inactive since (the link is kept).
// items: [{ _id, itemCode, itemName, status, linkedTo: { _id, revenueCode } | null }] (GET /revenue-heads/item-options)

export const itemLabel = (item) => (item ? `${item.itemCode} · ${item.itemName}` : '');

export const itemChoices = (items = [], { query = '', currentId = null, selfId = null } = {}) => {
  const q = query.trim().toLowerCase();
  return items
    .filter((i) => !q || String(i.itemCode).toLowerCase().includes(q) || String(i.itemName).toLowerCase().includes(q))
    .map((i) => {
      const current = Boolean(currentId) && String(i._id) === String(currentId);
      const elsewhere = i.linkedTo && String(i.linkedTo._id) !== String(selfId || '');
      let reason = null;
      if (!current && i.status !== 'ACTIVE') reason = 'Inactive';
      else if (!current && elsewhere) reason = `Linked to ${i.linkedTo.revenueCode}`;
      return { ...i, current, disabled: Boolean(reason), reason };
    });
};

// What the form says about the chosen item: null (nothing chosen), or { tone, text }.
export const itemSelectionNote = (item, { isCurrent = false } = {}) => {
  if (!item) return null;
  if (item.status !== 'ACTIVE') {
    return isCurrent
      ? { tone: 'warning', text: `${itemLabel(item)} is inactive. The link is kept; choose an active item only if this head should change.` }
      : { tone: 'error', text: `${itemLabel(item)} is inactive and cannot be selected.` };
  }
  return { tone: 'info', text: `Selected: ${itemLabel(item)}. The revenue head's display name is "${item.itemName}".` };
};
