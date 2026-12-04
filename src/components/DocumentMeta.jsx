import React from 'react';
import { fileTypeLabel, documentTypeLabel } from '../lib/attachments';
import { fmtDateTimeIndia } from '../lib/format';

// The line under a document's name in a read-only list: what it is, who uploaded it and when (India time), and whether it arrived after submission.
const DocumentMeta = ({ document }) => (
  <span className="block whitespace-normal text-caption font-normal text-slate-500">
    {documentTypeLabel(document.documentType)} · {fileTypeLabel(document.originalName)}
    {document.uploadedBy?.name && <> · Uploaded by {document.uploadedBy.name}</>}
    {document.createdAt && <> · {fmtDateTimeIndia(document.createdAt)} IST</>}
    {document.addedAfterSubmit && <>{' '}<span className="badge bg-amber-50 font-medium text-amber-800 ring-1 ring-inset ring-amber-200">Added after submit</span></>}
  </span>
);

export default DocumentMeta;
