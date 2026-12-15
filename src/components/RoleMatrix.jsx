import React from 'react';
import { Pencil, Lock, AlertTriangle } from 'lucide-react';
import { groupModules, moduleAccess, cellLabel, actionAbbr, actionName, actionNameWithAbbr, effectivePermissions } from '../lib/roleMatrix';

// Role × module comparison matrix (read-only). Each cell shows the module's actions as letters; a filled letter is granted, an
// outlined one is not, and the full wording is in the cell's accessible label / tooltip. Editing happens one role at a time in the
// permission editor, so no cell here is interactive.

// One module's actions as a small segmented bar: a filled segment (bold letter) is granted, a blank one (faint letter) is not.
export const ActionBar = ({ actions }) => (
  <span aria-hidden="true" className="inline-flex divide-x divide-slate-200 overflow-hidden whitespace-nowrap rounded border border-slate-200">
    {actions.map((a) => (
      <span
        key={a.action}
        className={`inline-flex h-4 w-[15px] items-center justify-center text-[10px] leading-none ${a.granted ? 'bg-primary-100 font-bold text-primary-800' : 'font-medium text-slate-300'}`}
      >
        {actionAbbr(a.action)}
      </span>
    ))}
  </span>
);

export const MatrixLegend = ({ actions }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-slate-500" aria-hidden="true">
    <span>{actions.map((a) => `${actionAbbr(a)} ${actionName(a)}`).join(' · ')}</span>
    <span className="inline-flex items-center gap-1.5">
      <ActionBar actions={[{ action: 'READ', granted: true }, { action: 'CREATE', granted: false }]} /> filled = granted
    </span>
  </div>
);

const RoleMatrix = ({ roles, modules, titleOf, total, isSystem, isFixed, canEdit, onView, onEdit }) => {
  const groups = groupModules(modules);

  return (
    <div
      className="overflow-x-auto"
      style={{
        background: 'linear-gradient(to left, white 40%, rgb(255 255 255 / 0)) right center / 48px 100% no-repeat local, '
          + 'radial-gradient(farthest-side at 100% 50%, rgb(18 32 26 / 0.14), transparent) right center / 14px 100% no-repeat scroll',
      }}
    >
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Permissions of each role by module. Use the role name to open its details.</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="th sticky left-0 z-20 w-[164px] min-w-[164px] bg-white pl-4 align-bottom shadow-[inset_-1px_0_0_theme(colors.slate.100)] sm:pl-5">Role</th>
            {groups.map((g) => (
              <th key={g.key} scope="colgroup" colSpan={g.modules.length} className="border-l border-slate-100 px-2 pb-1 pt-3 text-left text-caption font-semibold uppercase tracking-wider text-slate-400">
                {g.label}
              </th>
            ))}
          </tr>
          <tr className="border-b border-slate-200">
            {groups.flatMap((g) => g.modules.map((m, i) => (
              <th
                key={m.key}
                scope="col"
                title={`${m.label}: ${m.permissions.map((p) => actionNameWithAbbr(p.action)).join(', ')}`}
                className={`px-1 pb-2.5 pt-1 align-bottom text-helper font-semibold leading-tight text-slate-600 ${i === 0 ? 'border-l border-slate-100 pl-2' : ''}`}
              >
                {m.label}
              </th>
            )))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {roles.map((r) => {
            const title = titleOf(r);
            const perms = effectivePermissions(r, modules); // Admin: what it can actually do (server role rule), not its fixed stored list
            const fixed = isFixed(r);
            const held = modules.reduce((n, m) => n + moduleAccess(perms, m).count, 0);
            return (
              <tr key={r._id} className="group transition-colors hover:bg-slate-50/70">
                <th
                  scope="row"
                  className={`sticky left-0 z-10 bg-white py-3 pl-4 pr-1.5 text-left font-normal group-hover:bg-slate-50 sm:pl-5 ${
                    r.separationConflict ? 'shadow-[inset_3px_0_0_theme(colors.amber.400),inset_-1px_0_0_theme(colors.slate.100)]' : 'shadow-[inset_-1px_0_0_theme(colors.slate.100)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onView(r)}
                        className="block max-w-full break-words rounded text-left text-table font-semibold text-slate-900 hover:text-primary-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                        aria-label={`View details of ${title}`}
                      >
                        {title}
                      </button>
                      <div className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-caption text-slate-500">
                        {r.separationConflict && <AlertTriangle className="h-3 w-3 text-amber-600" aria-label="Combines DSR entry and approval" />}
                        <span>{`${isSystem(r) ? 'System' : 'Custom'} · ${held} of ${total}`}</span>
                      </div>
                    </div>
                    {fixed ? (
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-slate-400" title="Fixed role: always keeps full administrative access">
                        <Lock className="h-3.5 w-3.5" aria-label="Fixed role" />
                      </span>
                    ) : canEdit ? (
                      <button type="button" onClick={() => onEdit(r)} className="btn-touch inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900" aria-label={`Edit permissions of ${title}`} title="Edit permissions">
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </th>
                {groups.flatMap((g) => g.modules.map((m, i) => {
                  const access = moduleAccess(perms, m);
                  const label = cellLabel(title, m, access);
                  return (
                    <td key={m.key} className={`px-1 py-3 ${i === 0 ? 'border-l border-slate-100 pl-2' : ''}`}>
                      <span role="img" aria-label={label} title={cellLabel(title, m, access, { letters: true })} className="inline-flex"><ActionBar actions={access.actions} /></span>
                    </td>
                  );
                }))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default RoleMatrix;
