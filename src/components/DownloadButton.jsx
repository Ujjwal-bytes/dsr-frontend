import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';

// Download button for one document: shows progress and ignores further clicks until the download finishes or fails. `onDownload` returns a promise
// (callers show their own error message).
const DownloadButton = ({ name, onDownload, className = 'btn-secondary btn-touch px-3 py-1.5' }) => {
  const [busy, setBusy] = useState(false);
  const click = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDownload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={`${className} disabled:cursor-wait disabled:opacity-70`} onClick={click} disabled={busy} aria-busy={busy} aria-label={busy ? `Downloading ${name}` : `Download ${name}`} title={`Download ${name}`}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
      {' '}
      <span className="hidden sm:inline">{busy ? 'Downloading…' : 'Download'}</span>
    </button>
  );
};

export default DownloadButton;
