import React from 'react';
import { num, fmtDate, compactNum } from '../lib/format';

const weekday = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const dayOfMonth = (iso) => iso.slice(8, 10);

// Seven-day pill chart: gross revenue (deep green) beside collection (soft green); days with no DSR are hatched.
// `daily` is /reports/dashboard `daily` (reported basis: SUBMITTED + POSTED).
const RevenueChart = ({ daily, heightClass = 'h-52' }) => {
  const max = Math.max(...daily.flatMap((d) => [d.grossRevenue, d.totalCollection]), 0);
  const peak = daily.reduce((best, d) => (d.grossRevenue > best.grossRevenue ? d : best), daily[0]);
  return (
    <div>
      <div className={`flex ${heightClass} items-end justify-between gap-2 sm:gap-4`} role="img" aria-label="Gross revenue and collection for the last seven days">
        {daily.map((d) => {
          const empty = d.dsrCount === 0;
          const h = (v) => (max > 0 ? Math.max(6, (v / max) * 82) : 6);
          return (
            <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${fmtDate(d.date)} · Gross ${num(d.grossRevenue)} · Collection ${num(d.totalCollection)} · ${d.dsrCount} DSR`}>
              <div className="relative flex h-full w-full items-end justify-center gap-1">
                {empty ? (
                  <div className="hatch h-[28%] w-full max-w-[34px] rounded-full" />
                ) : (
                  <>
                    {d === peak && d.grossRevenue > 0 && (
                      <span className="absolute -top-1 left-1/2 -translate-x-1/2 rounded-md bg-primary-50 px-1.5 py-0.5 text-caption font-semibold text-primary-800" style={{ bottom: `calc(${h(d.grossRevenue)}% + 4px)`, top: 'auto', height: 'fit-content' }}>
                        {compactNum(d.grossRevenue)}
                      </span>
                    )}
                    <div className="w-1/2 max-w-[18px] rounded-full bg-primary-800" style={{ height: `${h(d.grossRevenue)}%` }} />
                    <div className="w-1/2 max-w-[18px] rounded-full bg-primary-300" style={{ height: `${h(d.totalCollection)}%` }} />
                  </>
                )}
              </div>
              <div className="text-center leading-tight">
                <div className="text-caption font-semibold text-slate-700">{weekday(d.date)}</div>
                <div className="text-caption text-slate-400">{dayOfMonth(d.date)}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-helper text-slate-500">
        <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-primary-800" /> Gross revenue</span>
        <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-primary-300" /> Collection</span>
        <span className="inline-flex items-center gap-2"><span className="hatch h-2.5 w-2.5 rounded-full" /> No submitted DSR</span>
      </div>
    </div>
  );
};

export default RevenueChart;
