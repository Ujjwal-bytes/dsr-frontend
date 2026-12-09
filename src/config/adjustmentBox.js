// The "Excess / Short & Adjustments" box of the DSR: the ONE place that says which fields it holds, in which order, and which collection codes belong in it.
// Display / layout only. No total and no stored value changes: Advance, Advance Adjust and Credit Sale are still collection modes (saved in collections[] and
// counted in Total Collection, backend utils/dsrCalc.js computeTotals); Tips, Discounts / Complimentary, Manual Excess / Short and Rounding Off stay outside
// every total, exactly as before.
//
// kind 'manual'    : a signed DSR field (positive, zero or negative), shown when the template's `flag` is on or the DSR holds a saved non-zero amount.
// kind 'reference' : a non-negative DSR field, shown when the template's `flag` is on (read-only views also show a saved non-zero amount).
// kind 'collection': a collection mode, matched by CODE only (Collection Master collectionCode = template layout.collectionModes[].key = DSR
//                    collections[].modeKey), never by label. Found on 2026-12-01 in the local collectionmodes master and the DSR_LAYOUT_A / DSR_LAYOUT_B
//                    templates: ADVANCE (both layouts), CREDIT_SALE (both layouts), ADVANCE_ADJUST (DSR_LAYOUT_B only). Shown when the template offers
//                    the mode or the DSR saved an amount for it; such a mode is left out of the Collection grid so it appears in exactly one place.
// total: the one "Total" row at the bottom of the box (display only; nothing is stored, sent, reported or exported): the sum of every visible field,
//        signed values as they are. Not added to Total Collection.
// account: the field has an account (GL) mapped company-wide in the Collection Master and copied into the DSR when it is saved (Tips, Rounding Off). Views
//          show it next to the amount ("GL not set" when there is none). Display only.
// To change a code, edit `code` below; no UI code needs to change.
export const ADJUSTMENT_BOX = {
  title: 'Excess / Short & Adjustments',
  fields: [
    { id: 'excessShortAmount', kind: 'manual', flag: 'showExcessShort', label: 'Manual Excess / Short', hint: 'Excess (positive) or short (negative) to record. Separate from the calculated Excess / Short. Not in any total.' },
    { id: 'roundingOffAmount', kind: 'manual', flag: 'showRoundingOff', label: 'Rounding Off', account: 'roundingOff', hint: 'Positive or negative. Recorded for reference; not in any total.' },
    { id: 'tips', kind: 'reference', flag: 'showTips', label: 'Tips', account: 'tips', hint: 'Recorded for reference only; not in any total.' },
    { id: 'discountsComplimentary', kind: 'reference', flag: 'showDiscounts', label: 'Discounts / Complimentary', hint: 'Not posted; not in any total.' },
    { id: 'advance', kind: 'collection', code: 'ADVANCE', label: 'Advance', hint: 'Money received for a future sale. Counted in Total Collection.' },
    { id: 'advanceAdjust', kind: 'collection', code: 'ADVANCE_ADJUST', label: 'Advance Adjust', hint: "Today's sale settled from an earlier advance. Counted in Total Collection." },
    { id: 'creditSale', kind: 'collection', code: 'CREDIT_SALE', label: 'Credit Sale', hint: 'Sale made, money to be received later. Counted in Total Collection.' },
  ],
  total: { label: 'Total', hint: 'Sum of the amounts in this box. Display only; not added to Total Collection.' },
};
