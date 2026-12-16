import React from 'react';
import AmountInput from './AmountInput';
import { num } from '../lib/format';
import { ADJUSTMENT_BOX } from '../config/adjustmentBox';
import { FIELD_IDS } from '../lib/dsrEntry';
import { boxTotal } from '../lib/adjustmentBox';

// Input id of each box field: the existing ids of the manual adjustments, tips and discounts (error links and tests rely on them), `col-<code>` for a
// collection mode, as in the Collection grid.
export const boxInputId = (f) => (f.kind === 'collection' ? `col-${f.code}` : f.id === 'tips' ? 'tips' : f.id === 'discountsComplimentary' ? 'disc' : FIELD_IDS[f.id]);

// The one "Total" row at the bottom of the box (lib/adjustmentBox boxTotal): display only. No row when no field is visible; "—" while a value is invalid.
export const AdjustmentBoxTotal = ({ total, className = '' }) => (total === undefined ? null : (
  <dl className={className} aria-label="Box total" data-testid="adjustment-box-total">
    <div className="flex items-baseline justify-between gap-6 py-2">
      <dt className="min-w-0">
        <span className="block text-table font-medium text-slate-800">{ADJUSTMENT_BOX.total.label}</span>
        <span className="block text-caption text-slate-500">{ADJUSTMENT_BOX.total.hint}</span>
      </dt>
      <dd className="shrink-0 text-table font-semibold tabular-nums text-slate-900">{total === null ? '—' : num(total)}</dd>
    </div>
  </dl>
));

// The account (GL) of Tips / Rounding Off next to the amount: "GL 40010", "Customer C001", or an amber "GL not set". `info` is lib/adjustmentBox accountLabel().
export const AccountTag = ({ info, prefix = '' }) => (info ? (
  <span data-testid="adjustment-account" className={`block text-caption ${info.missing ? 'font-medium text-amber-700' : 'text-slate-600'}`}>
    {prefix}{info.text}
  </span>
) : null);

const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

// The box's fields on the DSR entry form, in the config's order. `fields` is lib/adjustmentBox visibleBoxFields(). `valueOf(f)` gives the typed text,
// `onChange(f, text)` stores it (a collection code into `collections`, so Total Collection and the saved collections[] are as before). `errorOf(f)` is the
// field's validation message; `notOffered(f)` is true for a saved collection mode that the template no longer offers. `accountOf(f)` is the account the
// save will copy (Tips, Rounding Off; lib/adjustmentBox mappingAccount), shown under the field.
// A field with `remark` (Other Adjustment) also has a text input under the amount: `remarkOf(f)` its text, `onRemarkChange(f, text)`, `remarkErrorOf(f)`.
// A `signed` field takes a negative amount too. Below the inputs, the Total row follows what is typed, live (`totalValueOf`: the value the Total adds, e.g.
// Manual Excess / Short with the sign it will be saved with; default valueOf). `noteOf(f)`: a line under the field ("Saved as −1,000.00 (Short)"); `check`:
// lib/dsrEntry splitCheck, shown under the fields: each adjustment that explains the Excess / Short with its sign, their total, the Excess / Short and what is
// still unexplained, then the message.
export const AdjustmentBoxFields = ({
  fields, valueOf, onChange, errorOf = () => undefined, notOffered = () => false, accountOf = () => undefined,
  remarkOf = () => '', onRemarkChange = () => {}, remarkErrorOf = () => undefined, readOnly = false,
  noteOf = () => '', check, totalValueOf,
}) => (
  <>
    <ul className="grid gap-x-6 gap-y-4 md:grid-cols-2" data-testid="adjustment-box">
      {fields.map((f) => {
        const inputId = boxInputId(f);
        const err = errorOf(f);
        const stale = notOffered(f);
        return (
          <li key={f.id} data-field={f.id} className="min-w-0">
            <label className="label" htmlFor={inputId}>{f.label}</label>
            <AmountInput
              id={inputId}
              // text input for Manual Excess / Short and Rounding Off too, so a typed minus sign gets its message (they take amounts only)
              signed={f.kind === 'manual' || f.signed === true}
              value={valueOf(f) ?? ''}
              onChange={(v) => onChange(f, v)}
              invalid={Boolean(err)}
              describedBy={`${inputId}-help`}
              className={`${f.kind === 'manual' || f.signed ? '' : NO_SPINNER} ${err ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
            />
            {err
              ? <p id={`${inputId}-help`} className="mt-1 text-helper font-medium text-rose-700">{err}</p>
              : <p id={`${inputId}-help`} className="mt-1 text-caption text-slate-500">
                  {f.hint}{f.kind === 'manual' ? ' Up to 2 decimals; blank means 0.' : ''}{f.signed ? ' Up to 2 decimals; not 0.' : ''}
                </p>}
            {f.remark && (() => {
              const remarkId = `${inputId}-remark`;
              const remarkErr = remarkErrorOf(f);
              return (
                <div className="mt-2" data-field-remark={f.id}>
                  <label className="label" htmlFor={remarkId}>{f.label} {f.remark.label.toLowerCase()}</label>
                  <input
                    id={remarkId}
                    type="text"
                    maxLength={f.remark.max}
                    readOnly={readOnly}
                    className={`input ${remarkErr ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
                    value={remarkOf(f) ?? ''}
                    onChange={(e) => onRemarkChange(f, e.target.value)}
                    aria-invalid={Boolean(remarkErr)}
                    aria-describedby={`${remarkId}-help`}
                    placeholder="What is this adjustment for?"
                  />
                  {remarkErr
                    ? <p id={`${remarkId}-help`} className="mt-1 text-helper font-medium text-rose-700">{remarkErr}</p>
                    : <p id={`${remarkId}-help`} className="mt-1 text-caption text-slate-500">Required with an amount. Up to {f.remark.max} characters.</p>}
                </div>
              );
            })()}
            {stale && <p className="mt-0.5 text-caption text-amber-700">No longer offered. Clear it to remove it from this DSR.</p>}
            {noteOf(f) && <p data-testid="adjustment-saved-as" className="mt-0.5 text-caption font-medium text-slate-700">{noteOf(f)}</p>}
            <AccountTag info={accountOf(f)} prefix="Posts to: " />
          </li>
        );
      })}
    </ul>
    {check && (
      <div data-testid="adjustment-split-check" role="status" className="mt-4 rounded-control border border-slate-200 bg-slate-50 px-3.5 py-3 text-helper">
        {check.lines?.length > 0 && (
          <dl className="space-y-0.5 tabular-nums text-slate-700" data-testid="adjustment-explain-lines">
            {check.lines.map((l) => (
              <div key={l.label} className="flex justify-between gap-6"><dt>{l.label}</dt><dd>{num(l.cents / 100)}</dd></div>
            ))}
            <div className="flex justify-between gap-6 border-t border-slate-200 pt-0.5 font-semibold text-slate-900"><dt>Total adjustments</dt><dd>{num(check.total / 100)}</dd></div>
            <div className="flex justify-between gap-6"><dt>Excess / Short (Total Collection − Gross Revenue)</dt><dd>{num((check.total + check.unexplained) / 100)}</dd></div>
            <div className={`flex justify-between gap-6 font-semibold ${check.unexplained ? 'text-rose-700' : 'text-emerald-700'}`}><dt>Still unexplained</dt><dd>{num(check.unexplained / 100)}</dd></div>
          </dl>
        )}
        <p className={`${check.lines?.length ? 'mt-2' : ''} font-medium ${check.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{check.message}</p>
      </div>
    )}
    <AdjustmentBoxTotal total={boxTotal(fields, totalValueOf || valueOf)} className="mt-5 border-t border-slate-200 pt-1" />
  </>
);

// The same box, read-only, on a saved DSR (DSR List "View", checker review). `fields` is lib/adjustmentBox shownBoxFields(boxOfRecord(record)): only the
// fields with an amount. No field: no section (so no Total row either).
export const AdjustmentBoxView = ({ fields }) => {
  if (!fields || fields.length === 0) return null;
  return (
    <section aria-labelledby="adjustment-box-title" data-testid="adjustment-box">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h4 id="adjustment-box-title" className="text-body font-semibold text-slate-900">{ADJUSTMENT_BOX.title}</h4>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <dl className="divide-y divide-slate-100">
          {fields.map((f) => (
            <div key={f.id} data-field={f.id} className="flex items-baseline justify-between gap-6 px-4 py-2 text-table text-slate-700">
              <dt className="min-w-0">
                <span className="block">{f.label}</span>
                <span className="block text-caption text-slate-500">{f.hint}</span>
                {f.remark && f.remarkText && <span data-testid="adjustment-remark" className="block text-caption text-slate-700">{f.remark.label}: {f.remarkText}</span>}
                <AccountTag info={f.accountInfo} prefix="Posts to: " />
              </dt>
              <dd className="shrink-0 tabular-nums">{num(f.value)}</dd>
            </div>
          ))}
        </dl>
        <AdjustmentBoxTotal total={boxTotal(fields, (f) => f.value)} className="border-t border-slate-200 bg-slate-50/60 px-4" />
      </div>
    </section>
  );
};
