import React from 'react';

// Amount input: blank means 0 and is not sent. The mouse wheel never changes a figure by accident (it scrolls the page instead).
// `signed`: the manual Excess / Short and Rounding Off adjustments. Negative amounts are allowed, and the input is a text box that keeps exactly what was typed: a
// number input hands the page an empty value for text it cannot parse, which would silently become 0. The form validates the text instead (lib/customerMaster
// signedAmountProblem) and shows an error. Every other amount is unchanged: a non-negative number input.
const AmountInput = ({ id, value, onChange, disabled, describedBy, onKeyDown, className = '', signed = false, invalid = false }) => (signed ? (
  <input
    id={id}
    type="text"
    inputMode="text"
    autoComplete="off"
    spellCheck={false}
    value={value}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value)}
    onKeyDown={onKeyDown}
    className={`input text-right tabular-nums ${className}`}
    placeholder="0.00"
    aria-describedby={describedBy}
    aria-invalid={invalid || undefined}
  />
) : (
  <input
    id={id}
    type="number"
    inputMode="decimal"
    min="0"
    step="0.01"
    value={value}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value)}
    onWheel={(e) => e.currentTarget.blur()}
    onKeyDown={onKeyDown}
    className={`input text-right tabular-nums ${className}`}
    placeholder="0.00"
    aria-describedby={describedBy}
    aria-invalid={invalid || undefined}
  />
));

export default AmountInput;
