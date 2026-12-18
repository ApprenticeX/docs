const DB_NAME = 'foliopdf_db';
const STORE_NAME = 'pdfs';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
  });
}

function toUint8Array(bytes) {
  if (bytes instanceof Uint8Array) {
    return bytes;
  }
  if (bytes instanceof ArrayBuffer) {
    return new Uint8Array(bytes);
  }
  if (ArrayBuffer.isView(bytes)) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  throw new TypeError('Expected Uint8Array or ArrayBuffer for PDF bytes.');
}

/**
 * Persist a PDF byte buffer in IndexedDB under the given document ID.
 * @param {string} id
 * @param {Uint8Array | ArrayBuffer} bytes
 * @returns {Promise<void>}
 */
export async function savePdfBlob(id, bytes) {
  const data = toUint8Array(bytes);
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save PDF blob.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('PDF save transaction aborted.'));
    };

    store.put(data, id);
  });
}

/**
 * Load a PDF byte buffer from IndexedDB by document ID.
 * @param {string} id
 * @returns {Promise<Uint8Array | null>}
 */
export async function loadPdfBlob(id) {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);

    req.onsuccess = () => {
      const result = req.result;
      if (!result) {
        resolve(null);
        return;
      }
      resolve(toUint8Array(result));
    };

    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to load PDF blob.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('PDF load transaction aborted.'));
    };
  });
}

/**
 * Delete a stored PDF byte buffer from IndexedDB by document ID.
 * @param {string} id
 * @returns {Promise<void>}
 */
export async function deletePdfBlob(id) {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete PDF blob.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('PDF delete transaction aborted.'));
    };

    store.delete(id);
  });
}
