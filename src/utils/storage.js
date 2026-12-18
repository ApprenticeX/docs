const DOCS_KEY = 'docscanner_docs_v1';
const SIGS_KEY = 'docscanner_sigs_v1';

export const DEFAULT_FOLDERS = ['All Documents', 'Receipts', 'IDs & Cards', 'Notes'];

export const INITIAL_DOCS = [
  {
    id: 'demo-doc-1',
    title: 'Sample Invoice & Receipt',
    folder: 'Receipts',
    tags: ['Invoice', 'Demo'],
    favorite: true,
    trashed: false,
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    notes: 'Sample document from app assets. Try Auto-Detect crop, Magic Color filter, signature stamp, or PDF export.',
    pages: [
      {
        id: 'demo-page-1',
        originalUrl: '/assets/doc_demo.jpg',
        editedUrl: '/assets/doc_demo.jpg',
        filter: 'original',
        brightness: 0,
        contrast: 0,
      },
      {
        id: 'demo-page-2',
        originalUrl: '/assets/sample_scan.webp',
        editedUrl: '/assets/sample_scan.webp',
        filter: 'original',
        brightness: 0,
        contrast: 0,
      },
    ],
  },
];

export function loadDocuments() {
  try {
    const raw = localStorage.getItem(DOCS_KEY);
    if (!raw) return INITIAL_DOCS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_DOCS;
  } catch {
    return INITIAL_DOCS;
  }
}

export function saveDocuments(docs) {
  try {
    localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
  } catch (e) {
    console.warn('Could not persist all documents to localStorage (quota):', e);
  }
}

export function loadSignatures() {
  try {
    const raw = localStorage.getItem(SIGS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSignatures(sigs) {
  try {
    localStorage.setItem(SIGS_KEY, JSON.stringify(sigs));
  } catch (e) {
    console.warn('Could not persist signatures:', e);
  }
}
