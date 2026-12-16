// The "Excess / Short & Adjustments" box of the DSR: the ONE place that says which fields it holds, in which order, and which collection codes belong in it.
// Rule (2026-12-11): NO field of the box is part of Total Collection. Advance, Advance Adjust, Credit Sale, Credit Sale Adjustment and Other Adjustment are still collection modes (typed here, saved
// in collections[]) but are left out of Total Collection, the calculated Excess / Short, the Collection-wise report and the SAP C document (backend
// config/adjustmentBox.js, utils/dsrCalc.js computeTotals); Tips, Discounts / Complimentary, Manual Excess / Short and Rounding Off stay outside every total.
//
// kind 'manual'    : a DSR field typed as an AMOUNT only (0 or positive; rule 2026-12-15) and saved with the sign of the Short / Excess (Short = negative,
//                    Excess = positive; lib/dsrEntry splitCheck). Shown when the template's `flag` is on or the DSR holds a saved non-zero amount.
// kind 'reference' : a non-negative DSR field, shown when the template's `flag` is on (read-only views also show a saved non-zero amount).
// kind 'collection': a collection mode, matched by CODE only (Collection Master collectionCode = template layout.collectionModes[].key = DSR
//                    collections[].modeKey), never by label. Found on 2026-12-01 in the local collectionmodes master and the DSR_LAYOUT_A / DSR_LAYOUT_B
//                    templates: ADVANCE (both layouts), CREDIT_SALE (both layouts), ADVANCE_ADJUST (DSR_LAYOUT_B only). Shown when the template offers
//                    the mode or the DSR saved an amount for it. CREDIT_SALE_ADJUST (Credit Sale Adjustment) and OTHER_ADJUSTMENT (Other Adjustment) were added 2026-12-14; such a mode is left out of the Collection grid so it appears in exactly one place.
// signed (collection only): the amount is entered + or -, never 0 (Other Adjustment); every other collection field takes 0 or a positive amount.
// explainSign (collection only): how the amount counts when the adjustments explain the Excess / Short (rule 2026-12-16; the SAP signs, backend
//         config/sapAdjustmentLines.js): Credit Sale -, Credit Sale Adjustment +, Advance +, Advance Adjust -, Other Adjustment as entered.
// remark (collection only): a text of at most `max` characters, REQUIRED with an amount, saved on the collections[] line (Other Adjustment). Backend:
//         config/adjustmentBox.js COLLECTION_RULES holds the same rules.
// total: the one "Total" row at the bottom of the box (display only; nothing is stored, sent, reported or exported): the sum of every visible field,
//        signed values as they are. Not added to Total Collection.
// account: the field has an account (GL) mapped company-wide in the Collection Master and copied into the DSR when it is saved (Tips, Rounding Off). Views
//          show it next to the amount ("GL not set" when there is none). Display only.
// To change a code, edit `code` below; no UI code needs to change.
export const ADJUSTMENT_BOX = {
  title: 'Excess / Short & Adjustments',
  fields: [
    { id: 'excessShortAmount', kind: 'manual', flag: 'showExcessShort', label: 'Manual Excess / Short', hint: 'Amount only: the sign follows the part of the Short / Excess the other adjustments leave unexplained. Not in any total.' },
    { id: 'roundingOffAmount', kind: 'manual', flag: 'showRoundingOff', label: 'Rounding Off', account: 'roundingOff', hint: 'Amount only: the sign follows the part of the Short / Excess the other adjustments leave unexplained. Not in any total.' },
    { id: 'tips', kind: 'reference', flag: 'showTips', label: 'Tips', account: 'tips', hint: 'Recorded for reference only; not in any total.' },
    { id: 'discountsComplimentary', kind: 'reference', flag: 'showDiscounts', label: 'Discounts / Complimentary', hint: 'Not posted; not in any total.' },
    { id: 'advance', kind: 'collection', code: 'ADVANCE', explainSign: 1, label: 'Advance', hint: 'Money received for a future sale. Not added to Total Collection.' },
    { id: 'advanceAdjust', kind: 'collection', code: 'ADVANCE_ADJUST', explainSign: -1, label: 'Advance Adjust', hint: "Today's sale settled from an earlier advance. Not added to Total Collection." },
    { id: 'creditSale', kind: 'collection', code: 'CREDIT_SALE', explainSign: -1, label: 'Credit Sale', hint: 'Sale made, money to be received later. Not added to Total Collection.' },
    { id: 'creditSaleAdjust', kind: 'collection', code: 'CREDIT_SALE_ADJUST', explainSign: 1, label: 'Credit Sale Adjustment', hint: 'The customer pays back an earlier Credit Sale. Not added to Total Collection.' },
    { id: 'otherAdjustment', kind: 'collection', code: 'OTHER_ADJUSTMENT', explainSign: 1, label: 'Other Adjustment', signed: true, remark: { label: 'Remark', max: 50 }, hint: 'Any other adjustment, + or -. A remark is required. Not added to Total Collection.' },
  ],
  total: { label: 'Total', hint: 'Sum of the amounts in this box. Display only; not added to Total Collection.' },
};
