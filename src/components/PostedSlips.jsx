import React, { useState } from 'react';
import { Upload, RefreshCw } from 'lucide-react';
import API from '../lib/api';
import { useNotify } from './Notifications';
import { errMsg } from '../lib/format';
import { ATTACHMENT_ACCEPT as FILE_ACCEPT, attachmentProblem, uploadEach, uploadPercent, progressLabel } from '../lib/attachments';

export const SLIP_TYPES = { CREDIT_CARD_SLIP: 'Credit Card Slip', COLLECTION_SLIP: 'Collection Slip' };

// After posting only Credit Card Slip and Collection Slip may change; every change is audited by the server.
// Returns { renderActions, addControl } to plug into <DsrView> and the surrounding modal.
export const usePostedSlips = (recordId, onChanged) => {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null); // { current, total, percent } while slips are being added
  const [type, setType] = useState('COLLECTION_SLIP');

  const run = async (file, fn, okMessage) => {
    const problem = attachmentProblem(file);
    if (problem) {
      notify.error(problem);
      return;
    }
    setBusy(true);
    try {
      await fn();
      notify.success(okMessage);
      onChanged();
    } catch (err) {
      notify.error(errMsg(err, 'Slip update failed'));
    } finally {
      setBusy(false);
    }
  };

  const replace = (attachment, file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('documentType', attachment.documentType);
    return run(
      file,
      () => API.put(`/attachments/${attachment._id}/post-update`, form, { headers: { 'Content-Type': 'multipart/form-data' } }),
      `${SLIP_TYPES[attachment.documentType]} replaced.`
    );
  };

  // Adds the chosen files one request at a time: each is validated on its own, and one failure never loses the others.
  const add = async (files) => {
    if (!files.length) return;
    setBusy(true);
    const { uploaded, failed } = await uploadEach(files, async (file, onPercent) => {
      const form = new FormData();
      form.append('file', file);
      form.append('documentType', type);
      form.append('dsrRecordId', recordId);
      return (await API.post('/attachments/upload', form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: uploadPercent(onPercent) })).data.data;
    }, { onProgress: setProgress, messageOf: (err) => errMsg(err, 'Slip upload failed') });
    setProgress(null);
    setBusy(false);
    if (uploaded.length) {
      notify.success(uploaded.length === 1 ? `${SLIP_TYPES[type]} added.` : `${uploaded.length} slips added.`);
      onChanged();
    }
    failed.forEach((f) => notify.error(f.message));
  };

  const renderActions = (a) =>
    SLIP_TYPES[a.documentType] ? (
      <label className={`btn-secondary btn-touch cursor-pointer px-2 py-1 ${busy ? 'opacity-50' : ''}`} title={`Replace ${a.originalName}`} aria-label={`Replace ${a.originalName}`}>
        <RefreshCw className="h-3.5 w-3.5" /> Replace
        <input type="file" className="sr-only" disabled={busy} accept={FILE_ACCEPT} onChange={(e) => { replace(a, e.target.files[0]); e.target.value = ''; }} />
      </label>
    ) : null;

  const addControl = (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div>
        <label className="label" htmlFor="slip-type">Add a slip to this posted DSR</label>
        <select id="slip-type" className="select w-52" value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(SLIP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <label className={`btn-secondary cursor-pointer ${busy ? 'opacity-50' : ''}`}>
        <Upload className="h-4 w-4" /> <span aria-live="polite">{progress ? progressLabel(progress) : 'Add attachment'}</span>
        <input type="file" className="sr-only" multiple disabled={busy} accept={FILE_ACCEPT} onChange={(e) => { const files = Array.from(e.target.files); e.target.value = ''; add(files); }} />
      </label>
      <span className="pb-2 text-caption text-slate-500">Only slips can change after posting; changes are recorded in the audit log.</span>
    </div>
  );

  return { renderActions, addControl };
};
