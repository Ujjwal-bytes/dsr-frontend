import React, { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import API from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useNotify } from './Notifications';
import { errMsg } from '../lib/format';
import { canAddDocuments } from '../lib/access';
import { ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS, addableDocumentTypes, attachmentProblem, uploadEach, uploadPercent, progressLabel } from '../lib/attachments';

// Adds supporting documents to a submitted or posted DSR (add-only). Renders nothing for users who may not. `onAdded(document)` gets each stored document.
const AddDocument = ({ record, onAdded }) => {
  const { user } = useAuth();
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('');
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState(null); // { current, total, percent } while uploading
  const [error, setError] = useState('');
  if (!canAddDocuments(user, record)) return null;

  const close = () => { setOpen(false); setType(''); setFiles([]); setError(''); };
  const choose = (e) => {
    const chosen = Array.from(e.target.files);
    e.target.value = '';
    setFiles(chosen);
    setError(chosen.map(attachmentProblem).filter(Boolean).join(' '));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!type || !files.length || progress) return;
    setError('');
    setProgress({ current: 1, total: files.length, percent: 0 });
    const { uploaded, failed } = await uploadEach(files, async (file, onPercent) => {
      const form = new FormData();
      form.append('file', file);
      form.append('documentType', type);
      const res = await API.post(`/dsr/${record._id}/attachments`, form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: uploadPercent(onPercent) });
      onAdded(res.data.data);
      return res.data.data;
    }, { onProgress: setProgress, messageOf: (err) => errMsg(err, 'The document could not be added.') });
    setProgress(null);
    if (uploaded.length) notify.success(uploaded.length === 1 ? `${uploaded[0].originalName} added.` : `${uploaded.length} documents added.`);
    if (!failed.length) return close();
    failed.forEach((f) => notify.error(f.message));
    setFiles([]);
    return setError(failed.map((f) => f.message).join(' '));
  };

  if (!open) {
    return (
      <button type="button" className="btn-secondary mt-3" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden="true" /> Add document
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4" aria-label="Add document">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <label className="label" htmlFor="late-doc-type">Document type</label>
          <select id="late-doc-type" className="select w-full sm:w-96" value={type} disabled={Boolean(progress)} onChange={(e) => setType(e.target.value)}>
            <option value="">Choose a type…</option>
            {addableDocumentTypes(record.status).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
        </div>
        <label className={`btn-secondary relative cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 ${progress ? 'pointer-events-none opacity-50' : ''}`}>
          <Upload className="h-4 w-4" aria-hidden="true" /> Choose files
          <input type="file" className="sr-only" multiple disabled={Boolean(progress)} accept={ATTACHMENT_ACCEPT} onChange={choose} aria-label="Choose files" />
        </label>
      </div>
      <p className="break-words text-helper text-slate-600">{files.length ? files.map((f) => f.name).join(', ') : `No file chosen. ${ATTACHMENT_FORMATS} up to 10 MB each.`}</p>
      <p className="text-caption text-slate-500">A document cannot be changed or removed once it is added. If a file is wrong, add the correct one; both stay. Every addition is recorded in the audit log.</p>
      {error && <p role="alert" className="text-helper font-medium text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary px-4 py-2" disabled={!type || !files.length || Boolean(progress)}>
          <span aria-live="polite">{progress ? progressLabel(progress) : 'Add to DSR'}</span>
        </button>
        <button type="button" className="btn-secondary" disabled={Boolean(progress)} onClick={close}>Cancel</button>
      </div>
    </form>
  );
};

export default AddDocument;
