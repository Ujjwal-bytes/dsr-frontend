// DSR documents: which files can be attached and when one can be deleted (pure, unit-tested). The server applies the same rules and stays
// authoritative (backend/src/controllers/attachmentController.js).

export const ATTACHMENT_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.csv'];
export const ATTACHMENT_ACCEPT = ATTACHMENT_EXTENSIONS.join(',');
export const ATTACHMENT_FORMATS = 'PDF, JPG, PNG, WEBP, DOC, DOCX, XLS, XLSX, CSV';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const extensionOf = (name = '') => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
};

// The problem with a chosen file, or '' when it can be sent.
export const attachmentProblem = (file) => {
  if (!ATTACHMENT_EXTENSIONS.includes(extensionOf(file?.name))) return `${file?.name || 'This file'} cannot be attached. Allowed formats: ${ATTACHMENT_FORMATS}.`;
  if (file.size > MAX_ATTACHMENT_BYTES) return `${file.name} is larger than 10 MB and cannot be attached.`;
  return '';
};

// The document categories, in display order. Supporting Documents are stored as the existing OTHER type, so older OTHER uploads appear with them.
export const DOCUMENT_CATEGORIES = [
  { type: 'REVENUE_DOCUMENT', label: 'Revenue Document', item: 'Revenue Document' },
  { type: 'COLLECTION_SLIP', label: 'Collection Slips', item: 'Collection Slip' },
  { type: 'CREDIT_CARD_SLIP', label: 'Credit Card Slips', item: 'Credit Card Slip' },
  { type: 'OTHER', label: 'Supporting Documents', item: 'Supporting Document' },
];

export const documentTypeLabel = (type) => DOCUMENT_CATEGORIES.find((c) => c.type === type)?.item || 'Document';

// What can be added after a DSR is submitted: every type except the Revenue Document, which is locked.
export const SUPPORTING_DOCUMENT_TYPES = [
  { type: 'COLLECTION_SLIP', label: 'Collection Slip (cash deposit slip)' },
  { type: 'CREDIT_CARD_SLIP', label: 'Credit Card Slip (card settlement)' },
  { type: 'OTHER', label: 'Supporting Document (UPI, other)' },
];

// What can be added to a DSR in a given status: SUBMITTED every supporting type; LOCKED, PARTIALLY_POSTED and POSTED only the slips (Collection Slip, Credit Card Slip). The server
// refuses anything else (attachmentController addDocumentAfterSubmit).
export const POSTED_ADDABLE_TYPES = ['COLLECTION_SLIP', 'CREDIT_CARD_SLIP'];
export const SLIPS_ONLY_STATUSES = ['LOCKED', 'PARTIALLY_POSTED', 'POSTED'];
export const addableDocumentTypes = (status) => (SLIPS_ONLY_STATUSES.includes(status)
  ? SUPPORTING_DOCUMENT_TYPES.filter((t) => POSTED_ADDABLE_TYPES.includes(t.type))
  : SUPPORTING_DOCUMENT_TYPES);

// Documents by category for display: only the categories that hold something, in order, each document once.
export const groupDocuments = (documents = []) => DOCUMENT_CATEGORIES
  .map((c) => ({ ...c, documents: documents.filter((d) => d.documentType === c.type) }))
  .filter((c) => c.documents.length > 0);

// Uploads files one at a time, one request per file, so each is validated on its own: a refused or failed file never affects the others, and files
// already stored stay stored. `send(file, onPercent)` returns the stored document. Resolves with { uploaded, failed: [{ name, message }] } and never rejects.
export const uploadEach = async (files, send, { onProgress = () => {}, messageOf = (err) => err.message } = {}) => {
  const uploaded = [];
  const failed = [];
  for (const [index, file] of files.entries()) {
    const problem = attachmentProblem(file);
    if (problem) {
      failed.push({ name: file.name, message: problem });
      continue;
    }
    const report = (percent) => onProgress({ current: index + 1, total: files.length, percent });
    report(0);
    try {
      uploaded.push(await send(file, report));
    } catch (err) {
      failed.push({ name: file.name, message: `${file.name}: ${messageOf(err)}` });
    }
  }
  return { uploaded, failed };
};

// axios onUploadProgress -> whole percent.
export const uploadPercent = (onPercent) => (event) => onPercent(event.total ? Math.round((event.loaded * 100) / event.total) : 0);

// "Uploading 2 of 3 · 40%", or without the count for a single file.
export const progressLabel = ({ current, total, percent }) => `Uploading${total > 1 ? ` ${current} of ${total}` : ''} · ${percent}%`;

// The file type shown next to a document, from its name ("Sales.xlsx" -> "XLSX").
export const fileTypeLabel = (name) => extensionOf(name).slice(1).toUpperCase() || 'File';

// Why a document cannot be deleted right now, or '' when it can. A saved DSR must keep its Revenue Document, so it has to be replaced instead (an
// older DSR holding two may drop the spare). An upload not linked to a DSR yet can always be removed: submission still needs a Revenue Document.
export const deleteBlockReason = (documents = [], document) => {
  if (document.documentType !== 'REVENUE_DOCUMENT' || !document.dsrRecordId) return '';
  const revenueDocuments = documents.filter((d) => d.documentType === 'REVENUE_DOCUMENT').length;
  return revenueDocuments > 1 ? '' : 'Required: use Replace to swap this file.';
};

// Corporate Checker, DSR not posted (the server says so: `documentsDeletable` on the DSR detail): the documents that can be deleted. Every one except
// the last Revenue Document, which a DSR always needs. The server applies the same rules (attachmentController checkerDeleteDocument).
export const checkerDeletableIds = (documentsDeletable, documents = []) => {
  if (!documentsDeletable) return new Set();
  const revenue = documents.filter((d) => d.documentType === 'REVENUE_DOCUMENT');
  return new Set(documents.filter((d) => d.documentType !== 'REVENUE_DOCUMENT' || revenue.length > 1).map((d) => String(d._id)));
};
export const DELETE_REASON_MAX = 500;
