// Template Master → "Excess / Short & Adjustments": one on/off checkbox per field of the DSR's adjustment box (pure, unit-tested).
// No new setting is created. Each checkbox reads and writes a setting the template already has (config/adjustmentBox.js says which):
//   - a 'manual' or 'reference' field (Manual Excess / Short, Rounding Off, Tips, Discounts / Complimentary): its layout switch (showExcessShort, …);
//   - a 'collection' field (Advance, Advance Adjust, Credit Sale): whether its collection mode code is in layout.collectionModes. Ticking adds the mode
//     (under its Collection Master name), unticking removes it, so DSRs and templates that already hold these modes keep working unchanged.
// Saving a template still creates a new version; existing DSRs keep their own templateSnapshot.
import { ADJUSTMENT_BOX } from '../config/adjustmentBox.js';

export const TEMPLATE_ADJUSTMENT_SWITCHES = ADJUSTMENT_BOX.fields.map((f) => (f.kind === 'collection'
  ? { id: f.id, label: f.label, code: f.code }
  : { id: f.id, label: f.label, flag: f.flag }));

// The collection mode codes that the adjustment section controls (so the Collection modes list does not offer them a second time).
export const ADJUSTMENT_MODE_CODES = TEMPLATE_ADJUSTMENT_SWITCHES.filter((s) => s.code).map((s) => s.code);
export const isAdjustmentMode = (key) => ADJUSTMENT_MODE_CODES.includes(String(key || '').toUpperCase());

// Is the switch on in this layout?
export const switchOn = (layout = {}, s) => (s.code
  ? (layout.collectionModes || []).some((m) => String(m.key).toUpperCase() === s.code)
  : layout[s.flag] === true);

// Can the checkbox be ticked? A layout switch always can. A collection mode needs to be ACTIVE in the Collection Master (`modeOptions`, as GET
// /collection-modes/options returns it); before the master is loaded (empty list) it can, as typed modes could. A mode already on can always be turned off.
export const switchAvailable = (layout, s, modeOptions = []) => {
  if (!s.code || switchOn(layout, s) || !modeOptions.length) return { available: true };
  const master = modeOptions.find((o) => o.collectionCode === s.code);
  if (!master) return { available: false, reason: `${s.code} is not in the Collection Master` };
  if (master.status !== 'ACTIVE') return { available: false, reason: `${master.collectionName} is inactive in the Collection Master` };
  return { available: true };
};

// The layout patch for ticking (on = true) or unticking a switch. Turning a mode on appends it at the end of the modes, named as the Collection Master
// names it (else the field's label); turning it off removes it. Turning on a mode that is already there changes nothing.
export const switchPatch = (layout = {}, s, on, modeOptions = []) => {
  if (!s.code) return { [s.flag]: Boolean(on) };
  const modes = layout.collectionModes || [];
  const has = switchOn(layout, s);
  if (on && !has) {
    const master = modeOptions.find((o) => o.collectionCode === s.code);
    return { collectionModes: [...modes, { key: s.code, label: master ? master.collectionName : s.label }] };
  }
  if (!on && has) return { collectionModes: modes.filter((m) => String(m.key).toUpperCase() !== s.code) };
  return { collectionModes: modes };
};
