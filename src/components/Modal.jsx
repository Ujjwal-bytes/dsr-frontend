import React, { useEffect } from 'react';
import { X } from 'lucide-react';

const Modal = ({ isOpen, onClose, title, children, maxWidth = 'max-w-xl', footer }) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-900/45 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-[28px] bg-white shadow-overlay`}>
        <div className="flex items-center justify-between gap-4 px-6 pb-4 pt-5 sm:px-7">
          <h3 className="text-section font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} aria-label="Close dialog" title="Close" className="btn-icon shrink-0"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-5 overflow-y-auto border-t border-slate-100 px-6 py-5 sm:px-7">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:px-7">{footer}</div>}
      </div>
    </div>
  );
};

export default Modal;
