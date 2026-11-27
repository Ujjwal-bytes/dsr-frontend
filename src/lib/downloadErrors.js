// Pure helpers for authenticated file downloads (lib/download.js). Kept free of axios and the DOM so they can be tested with node --test.

// Downloads ask for a Blob, so an error response's JSON body ({ success, message }) arrives as a Blob too. Returns the parsed body, or null.
export const readErrorBody = async (data) => {
  if (!data) return null;
  try {
    if (typeof data === 'string') return JSON.parse(data);
    if (typeof data.text === 'function') return JSON.parse(await data.text());
    return typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
};

// The one 404 whose server wording is shown as is: the row exists but its file is gone (backend attachmentController FILE_MISSING).
const FILE_MISSING = /no longer available on the server/i;

// What the user is told, by HTTP status. Server wording is shown only where it is written for users; nothing names a path or internal detail.
export const downloadErrorMessage = (status, serverMessage) => {
  if (!status) return 'Cannot reach the server. Check your connection and try again.';
  if (status === 401) return 'Your session has expired. Sign in again, then download the document.';
  if (status === 403) return 'You do not have access to this document.';
  if (status === 404) {
    return serverMessage && FILE_MISSING.test(serverMessage)
      ? serverMessage
      : 'This document could not be found. It may have been removed: refresh the page and try again.';
  }
  if (status >= 500) return 'The server could not send the file. Please try again in a moment.';
  return serverMessage || 'The download failed. Please try again.';
};

// The file name from a Content-Disposition header. The UTF-8 form (filename*=) wins: for a non-ASCII name the plain filename= is only an ASCII stand-in.
export const filenameFromDisposition = (header, fallback = 'download') => {
  const h = header || '';
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(h);
  if (star) {
    try { return decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')); } catch { /* malformed: try the plain form */ }
  }
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(h);
  const name = plain ? (plain[1] ?? plain[2] ?? '').trim() : '';
  return name || fallback;
};

// Runs at most one task per key at a time: a second call while the first is still running gets the same promise (a double click downloads once).
export const singleFlight = () => {
  const running = new Map();
  return (key, task) => {
    if (running.has(key)) return running.get(key);
    const p = Promise.resolve().then(task).finally(() => running.delete(key));
    running.set(key, p);
    return p;
  };
};
