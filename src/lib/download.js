import API from './api';
import { downloadErrorMessage, filenameFromDisposition, readErrorBody, singleFlight } from './downloadErrors';

const once = singleFlight();

// A failed request becomes an Error whose message is written for the user (see downloadErrorMessage); `status` keeps the HTTP status.
const toUserError = async (err) => {
  const res = err?.response;
  const body = await readErrorBody(res?.data);
  const error = new Error(downloadErrorMessage(res?.status, body?.message));
  error.status = res?.status;
  return error;
};

// Authenticated file download (attachments, report exports). The bearer token is attached by the axios interceptor. The same request while one is
// still running is not sent again.
export const downloadFile = (url, params, fallbackName = 'download') => once(JSON.stringify([url, params || null]), async () => {
  let res;
  try {
    res = await API.get(url, { params, responseType: 'blob' });
  } catch (err) {
    throw await toUserError(err);
  }
  const name = filenameFromDisposition(res.headers['content-disposition'], fallbackName);
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(href), 10000);
});

// One DSR document, saved under its original name.
export const downloadAttachment = (attachment) => downloadFile(`/attachments/${attachment._id}/download`, undefined, attachment.originalName);
