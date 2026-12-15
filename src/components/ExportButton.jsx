import React, { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { downloadFile } from '../lib/download';
import { useNotify } from './Notifications';
import { errMsg } from '../lib/format';
import { exportParams } from '../lib/listQuery';

// "Export to Excel" for a master list: downloads GET <path>/export with the list's current filters (every matching row, not one page). The server checks the
// permission, builds the file (services/masterExport.js) and names it <Master>_<YYYY-MM-DD>.xlsx. Shows progress, and a clear message when it fails.
const ExportButton = ({ path, filters = {}, fallbackName = 'export.xlsx', disabled = false }) => {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const click = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await downloadFile(`${path}/export`, exportParams(filters), fallbackName);
    } catch (e) {
      notify.error(errMsg(e, 'The Excel export failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn-secondary disabled:cursor-wait disabled:opacity-70" onClick={click} disabled={busy || disabled} aria-busy={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
      {' '}{busy ? 'Exporting…' : 'Export to Excel'}
    </button>
  );
};

export default ExportButton;
