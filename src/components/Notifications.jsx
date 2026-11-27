import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, X } from 'lucide-react';

const NotificationContext = createContext(null);

const TONES = {
  success: { icon: CheckCircle2, cls: 'border-primary-200 bg-primary-50 text-primary-900', ic: 'text-primary-700' },
  error: { icon: AlertCircle, cls: 'border-rose-300 bg-rose-50 text-rose-900', ic: 'text-rose-600' },
  warning: { icon: AlertTriangle, cls: 'border-amber-300 bg-amber-50 text-amber-900', ic: 'text-amber-600' },
};

// Toasts (success / error / warning) and a promise-based confirmation dialog. Replaces window.alert/confirm.
export const NotificationProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const push = useCallback((tone, message) => {
    seq.current += 1;
    const id = seq.current;
    setToasts((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => dismiss(id), tone === 'error' ? 8000 : 4500);
  }, [dismiss]);

  const api = useMemo(() => ({
    success: (m) => push('success', m),
    error: (m) => push('error', m),
    warning: (m) => push('warning', m),
    confirm: (opts) => new Promise((resolve) => setDialog({ ...opts, resolve })),
  }), [push]);

  const close = (result) => {
    dialog.resolve(result);
    setDialog(null);
  };

  return (
    <NotificationContext.Provider value={api}>
      {children}

      <div className="fixed top-4 right-4 z-[60] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {toasts.map(({ id, tone, message }) => {
          const { icon: Icon, cls, ic } = TONES[tone];
          return (
            <div key={id} role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-helper shadow-overlay ${cls}`}>
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ic}`} />
              <span className="flex-1 font-medium">{message}</span>
              <button onClick={() => dismiss(id)} aria-label="Dismiss notification" title="Dismiss" className="text-slate-500 hover:text-slate-800"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>

      {dialog && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-forest-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="w-full max-w-md overflow-hidden rounded-[28px] bg-white shadow-overlay">
            <div className="px-7 pb-5 pt-7">
              <h3 id="confirm-title" className="text-section font-semibold text-slate-900">{dialog.title || 'Please confirm'}</h3>
              <p className="mt-1.5 text-body text-slate-600">{dialog.message}</p>
              {Array.isArray(dialog.details) && dialog.details.length > 0 && (
                <ul className="mt-3 max-h-60 list-disc space-y-1 overflow-y-auto pl-5 text-helper text-slate-700">
                  {dialog.details.map((d) => <li key={d}>{d}</li>)}
                </ul>
              )}
            </div>
            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-7 py-4">
              {/* alertOnly: information that needs no decision (e.g. a blocked action) — a single Close button */}
              <button className={dialog.alertOnly ? 'btn-primary' : 'btn-secondary'} onClick={() => close(false)} autoFocus={dialog.alertOnly}>{dialog.cancelLabel || (dialog.alertOnly ? 'Close' : 'Cancel')}</button>
              {!dialog.alertOnly && (
                <button className={dialog.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
                  {dialog.confirmLabel || 'Confirm'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export const useNotify = () => useContext(NotificationContext);
