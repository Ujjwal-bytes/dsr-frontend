import React from 'react';
import { Check, Minus, Lock } from 'lucide-react';
import { groupModules, actionsOf, actionName, actionAbbr, actionColumn } from '../lib/roleMatrix';

// One role's permissions as a module × action grid, grouped like the Role Master matrix. Read-only (check / dash) or, in the
// editor, one switch per permission plus a module checkbox (select / clear the module). Only the registry's own permissions
// get a control; an action a module does not have is shown as an empty "not applicable" cell.
const Switch = ({ on, disabled, changed, label, onChange }) => (
  <label className={`relative inline-flex items-center justify-center p-1.5 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
    <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={disabled} onChange={onChange} aria-label={`${label}${changed ? ' (unsaved change)' : ''}`} />
    <span
      aria-hidden="true"
      className={`relative block h-[18px] w-8 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-focus-visible:ring-offset-2 ${
        on ? 'bg-primary-600' : 'bg-slate-300'
      } ${disabled ? 'opacity-40' : ''}`}
    >
      <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform ${on ? 'translate-x-[16px]' : 'translate-x-[2px]'}`} />
    </span>
    {changed && <span aria-hidden="true" className="absolute right-0 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />}
  </label>
);

const LOCK_TEXT = { 'Admin-only': 'Admin-only, cannot be given to this role', Reserved: 'Reserved: not used by any action yet, cannot be given to a role' };

const PermissionGrid = ({ modules, selected, initial, editable = false, isLocked = () => false, lockReason = () => 'Admin-only', onToggle, onModule, roleTitle }) => {
  const groups = groupModules(modules);
  const actions = actionsOf(modules);
  const cols = actions.length + 1;

  return (
    <div className="overflow-x-auto rounded-control border border-slate-200">
      <table className="w-full min-w-[540px] border-collapse text-left" aria-label={`${roleTitle} permissions`}>
        <thead>
          <tr className="bg-slate-50">
            <th scope="col" className="th sticky left-0 z-10 bg-slate-50 pl-4">Module</th>
            {actions.map((a) => (
              <th key={a} scope="col" className="th w-[13%] text-center">
                {actionName(a)} <span className="font-mono font-normal text-slate-400" title={`Shown as ${actionAbbr(a)} in the role matrix`}>({actionAbbr(a)})</span>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            <tr>
              <th scope="colgroup" colSpan={cols} className="border-t border-slate-200 bg-white px-4 pb-1 pt-3.5 text-left text-caption font-semibold uppercase tracking-wider text-slate-400">{g.label}</th>
            </tr>
            {g.modules.map((m) => {
              const any = m.permissions.some((p) => selected.includes(p.code));
              const full = m.permissions.every((p) => selected.includes(p.code) || isLocked(p.code));
              const allLocked = m.permissions.every((p) => isLocked(p.code));
              const held = m.permissions.filter((p) => selected.includes(p.code)).length;
              return (
                <tr key={m.key} className="border-t border-slate-100 transition-colors hover:bg-slate-50/60">
                  <th scope="row" className="sticky left-0 z-[1] bg-white py-2 pl-4 pr-3 text-left text-table font-medium text-slate-800">
                    {editable ? (
                      <label className={`flex items-center gap-2.5 ${allLocked ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 accent-primary-600"
                          ref={(el) => { if (el) el.indeterminate = any && !full; }}
                          checked={any && full}
                          disabled={allLocked}
                          onChange={() => onModule(m, !(any && full))}
                          aria-label={`All ${m.label} permissions`}
                        />
                        <span className="whitespace-nowrap">{m.label}</span>
                        <span className="text-caption font-normal text-slate-400">{`${held}/${m.permissions.length}`}</span>
                      </label>
                    ) : (
                      <span className="whitespace-nowrap">{m.label}</span>
                    )}
                  </th>
                  {actions.map((a) => {
                    const p = m.permissions.find((x) => actionColumn(x.action) === a);
                    if (!p) return <td key={a} className="py-2 text-center"><span className="sr-only">Not applicable</span></td>;
                    const on = selected.includes(p.code);
                    const label = `${actionName(a)} ${m.label}`;
                    if (!editable) {
                      return (
                        <td key={a} className="py-2 text-center" title={`${p.code} · ${on ? 'granted' : 'not granted'}`}>
                          {on
                            ? <Check className="mx-auto h-4 w-4 text-primary-700" strokeWidth={2.5} aria-hidden="true" />
                            : <Minus className="mx-auto h-3.5 w-3.5 text-slate-300" aria-hidden="true" />}
                          <span className="sr-only">{label}: {on ? 'granted' : 'not granted'}</span>
                        </td>
                      );
                    }
                    const locked = isLocked(p.code);
                    const reason = locked ? lockReason(p.code) : null;
                    return (
                      <td key={a} className="py-1 text-center" title={locked ? `${p.code} · ${LOCK_TEXT[reason]}` : p.code}>
                        <span className="inline-flex items-center">
                          <Switch on={on} disabled={locked} changed={on !== initial.includes(p.code)} label={label} onChange={() => onToggle(p.code)} />
                          {locked && <Lock className="-ml-0.5 h-3 w-3 text-slate-400" aria-label={`${reason} permission`} />}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};

export default PermissionGrid;
