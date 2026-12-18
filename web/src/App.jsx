import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Folder,
  Star,
  Trash2,
  Search,
  LayoutGrid,
  List,
  Upload,
  Plus,
  Sparkles,
  FileText,
  RotateCcw,
  Layers,
} from 'lucide-react';
import {
  DEFAULT_FOLDERS,
  loadDocuments,
  saveDocuments,
  loadSignatures,
  saveSignatures,
} from './utils/storage';
import { applyScanFilter } from './utils/scannerEngine';
import Logo from './components/Logo';
import CameraScanner from './components/CameraScanner';
import PerspectiveCropper from './components/PerspectiveCropper';
import PageEditor from './components/PageEditor';
import DocumentViewer from './components/DocumentViewer';
import './App.css';

export default function App() {
  const [docs, setDocs] = useState(loadDocuments);
  const [savedSignatures, setSavedSignatures] = useState(loadSignatures);

  const [nav, setNav] = useState('docs'); // 'docs' | 'favorites' | 'trash'
  const [selectedFolder, setSelectedFolder] = useState('All Documents');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [openDocId, setOpenDocId] = useState(null);

  // Scan / Edit pipeline state
  const [showCamera, setShowCamera] = useState(false);
  const [cropTarget, setCropTarget] = useState(null); // { src, targetDocId }
  const [editTarget, setEditTarget] = useState(null); // { docId, pageIdx, page, isNew }
  const [targetDocForNewPage, setTargetDocForNewPage] = useState(null);
  const [sessionPages, setSessionPages] = useState([]);

  const quickUploadRef = useRef(null);

  useEffect(() => {
    saveDocuments(docs);
  }, [docs]);

  useEffect(() => {
    saveSignatures(savedSignatures);
  }, [savedSignatures]);

  const openDoc = useMemo(
    () => docs.find((d) => d.id === openDocId) || null,
    [docs, openDocId]
  );

  const filteredDocs = useMemo(() => {
    return docs.filter((d) => {
      if (nav === 'trash') return d.trashed;
      if (d.trashed) return false;
      if (nav === 'favorites' && !d.favorite) return false;
      if (nav === 'docs' && selectedFolder !== 'All Documents' && d.folder !== selectedFolder) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inTitle = d.title.toLowerCase().includes(q);
        const inTags = (d.tags || []).some((t) => t.toLowerCase().includes(q));
        const inNotes = (d.notes || '').toLowerCase().includes(q);
        return inTitle || inTags || inNotes;
      }
      return true;
    });
  }, [docs, nav, selectedFolder, searchQuery]);

  function handleSaveSignature(sigDataUrl) {
    setSavedSignatures((prev) => [sigDataUrl, ...prev.slice(0, 7)]);
  }

  function handleUpdateDoc(updated) {
    setDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }

  function handleMoveToTrash(docId, e) {
    e.stopPropagation();
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, trashed: true } : d)));
    if (openDocId === docId) setOpenDocId(null);
  }

  function handleRestore(docId, e) {
    e.stopPropagation();
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, trashed: false } : d)));
  }

  function handlePermanentDelete(docId, e) {
    e.stopPropagation();
    setDocs((prev) => prev.filter((d) => d.id !== docId));
  }

  function handleCaptureSingle(imageSrc) {
    setShowCamera(false);
    setCropTarget({ src: imageSrc, targetDocId: targetDocForNewPage });
  }

  async function handleCaptureBatch(imageUrls) {
    setShowCamera(false);
    if (!imageUrls.length) return;

    const processedPages = await Promise.all(
      imageUrls.map(async (url, i) => {
        const enhanced = await applyScanFilter(url, 'magic', 0, 0);
        return {
          id: `page-${Date.now()}-${i}`,
          originalUrl: url,
          editedUrl: enhanced,
          filter: 'magic',
          brightness: 0,
          contrast: 0,
        };
      })
    );

    if (targetDocForNewPage) {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === targetDocForNewPage
            ? { ...d, pages: [...d.pages, ...processedPages], updatedAt: new Date().toISOString() }
            : d
        )
      );
      setTargetDocForNewPage(null);
    } else {
      const newDoc = {
        id: `doc-${Date.now()}`,
        title: `Batch Scan ${new Date().toLocaleDateString()}`,
        folder: selectedFolder === 'All Documents' ? 'Notes' : selectedFolder,
        tags: ['Batch'],
        favorite: false,
        trashed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        notes: '',
        pages: processedPages,
      };
      setDocs((prev) => [newDoc, ...prev]);
      setOpenDocId(newDoc.id);
    }
  }

  function handleCropAndNext(croppedUrl) {
    const newPage = {
      id: `page-${Date.now()}-${sessionPages.length}`,
      originalUrl: croppedUrl,
      editedUrl: croppedUrl,
      filter: 'magic',
      brightness: 0,
      contrast: 0,
    };
    setSessionPages((prev) => [...prev, newPage]);
    setCropTarget(null);
    setShowCamera(true);
  }

  async function finalizeSessionPages(extraCroppedUrl = null) {
    const targetDocId = cropTarget?.targetDocId ?? targetDocForNewPage;
    setCropTarget(null);
    setShowCamera(false);

    const allRaw = [...sessionPages];
    if (extraCroppedUrl) {
      allRaw.push({
        id: `page-${Date.now()}-${allRaw.length}`,
        originalUrl: extraCroppedUrl,
        editedUrl: extraCroppedUrl,
        filter: 'magic',
        brightness: 0,
        contrast: 0,
      });
    }
    setSessionPages([]);
    if (allRaw.length === 0) return;

    // If only 1 page total, open PageEditor directly for fine-tuning
    if (allRaw.length === 1) {
      setEditTarget({
        docId: targetDocId,
        pageIdx: -1,
        page: allRaw[0],
        isNew: true,
      });
      return;
    }

    // Multiple pages: enhance all with Magic Color and open in DocumentViewer
    const enhancedPages = await Promise.all(
      allRaw.map(async (p) => ({
        ...p,
        editedUrl: await applyScanFilter(p.originalUrl, 'magic', 0, 0),
      }))
    );

    if (targetDocId) {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === targetDocId
            ? { ...d, pages: [...d.pages, ...enhancedPages], updatedAt: new Date().toISOString() }
            : d
        )
      );
      setTargetDocForNewPage(null);
    } else {
      const newDoc = {
        id: `doc-${Date.now()}`,
        title: `Scan ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        folder: selectedFolder === 'All Documents' ? 'Notes' : selectedFolder,
        tags: ['Scanned'],
        favorite: false,
        trashed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        notes: '',
        pages: enhancedPages,
      };
      setDocs((prev) => [newDoc, ...prev]);
      setOpenDocId(newDoc.id);
      setNav('docs');
      setTargetDocForNewPage(null);
    }
  }

  function handleCropConfirm(croppedUrl) {
    finalizeSessionPages(croppedUrl);
  }

  function handleSaveEditedPage(savedPage) {
    if (!editTarget) return;
    const { docId, pageIdx, isNew } = editTarget;
    setEditTarget(null);
    setTargetDocForNewPage(null);

    if (isNew && !docId) {
      const newDoc = {
        id: `doc-${Date.now()}`,
        title: `Scan ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        folder: selectedFolder === 'All Documents' ? 'Notes' : selectedFolder,
        tags: ['Scanned'],
        favorite: false,
        trashed: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        notes: '',
        pages: [savedPage],
      };
      setDocs((prev) => [newDoc, ...prev]);
      setOpenDocId(newDoc.id);
      setNav('docs');
    } else if (isNew && docId) {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? { ...d, pages: [...d.pages, savedPage], updatedAt: new Date().toISOString() }
            : d
        )
      );
    } else {
      setDocs((prev) =>
        prev.map((d) => {
          if (d.id !== docId) return d;
          const nextPages = d.pages.map((p, idx) => (idx === pageIdx ? savedPage : p));
          return { ...d, pages: nextPages, updatedAt: new Date().toISOString() };
        })
      );
    }
  }

  function handleQuickImport(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    Promise.all(
      files.map(
        (file) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(file);
          })
      )
    ).then((urls) => {
      if (urls.length === 1) {
        handleCaptureSingle(urls[0]);
      } else {
        handleCaptureBatch(urls);
      }
    });
    e.target.value = '';
  }

  function handleMergeAllVisible() {
    const active = docs.filter((d) => !d.trashed);
    if (active.length < 2) return;
    const mergedPages = active.flatMap((d) =>
      d.pages.map((p, i) => ({ ...p, id: `merged-${Date.now()}-${d.id}-${i}` }))
    );
    const mergedDoc = {
      id: `doc-${Date.now()}`,
      title: `Merged PDF (${mergedPages.length} pages)`,
      folder: 'All Documents',
      tags: ['Merged'],
      favorite: false,
      trashed: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notes: `Merged from ${active.length} documents.`,
      pages: mergedPages,
    };
    setDocs((prev) => [mergedDoc, ...prev]);
    setNav('docs');
    setOpenDocId(mergedDoc.id);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={36} />
          <div>
            <h1>DocScan</h1>
            <span>Smart Scanner</span>
          </div>
        </div>

        <button
          className="btn-primary scan-cta"
          onClick={() => {
            setTargetDocForNewPage(null);
            setShowCamera(true);
          }}
        >
          <Camera size={18} /> New Scan
        </button>

        <nav className="side-nav">
          <button
            className={`nav-item ${nav === 'docs' && !openDoc ? 'active' : ''}`}
            onClick={() => {
              setNav('docs');
              setOpenDocId(null);
            }}
          >
            <FileText size={17} /> Documents
            <span className="count-pill">{docs.filter((d) => !d.trashed).length}</span>
          </button>

          <button
            className={`nav-item ${nav === 'favorites' && !openDoc ? 'active' : ''}`}
            onClick={() => {
              setNav('favorites');
              setOpenDocId(null);
            }}
          >
            <Star size={17} /> Favorites
          </button>

          <button
            className={`nav-item ${nav === 'trash' && !openDoc ? 'active' : ''}`}
            onClick={() => {
              setNav('trash');
              setOpenDocId(null);
            }}
          >
            <Trash2 size={17} /> Trash
            {docs.some((d) => d.trashed) && (
              <span className="count-pill">{docs.filter((d) => d.trashed).length}</span>
            )}
          </button>
        </nav>

        <div className="folder-section">
          <span className="folder-heading">Folders</span>
          {DEFAULT_FOLDERS.map((f) => (
            <button
              key={f}
              className={`folder-item ${nav === 'docs' && selectedFolder === f && !openDoc ? 'active' : ''}`}
              onClick={() => {
                setNav('docs');
                setSelectedFolder(f);
                setOpenDocId(null);
              }}
            >
              <Folder size={15} /> {f}
            </button>
          ))}
        </div>
      </aside>

      <div className="main-column">
        {!openDoc && (
          <header className="topbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search scans, tags, or notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="topbar-actions">
              {docs.filter((d) => !d.trashed).length >= 2 && (
                <button
                  className="btn-secondary"
                  onClick={handleMergeAllVisible}
                  title="Merge all active documents into one PDF"
                >
                  <Layers size={16} /> Merge Docs
                </button>
              )}

              <button
                className="btn-secondary"
                onClick={() => quickUploadRef.current?.click()}
              >
                <Upload size={16} /> Import Image
              </button>

              <div className="view-toggle">
                <button
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                  title="Grid View"
                >
                  <LayoutGrid size={16} />
                </button>
                <button
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => setViewMode('list')}
                  title="List View"
                >
                  <List size={16} />
                </button>
              </div>
            </div>
          </header>
        )}

        <main className="content-area">
          {openDoc ? (
            <DocumentViewer
              doc={openDoc}
              onBack={() => setOpenDocId(null)}
              onUpdateDoc={handleUpdateDoc}
              onAddPage={() => {
                setTargetDocForNewPage(openDoc.id);
                setShowCamera(true);
              }}
              onEditPage={(pageIdx) =>
                setEditTarget({
                  docId: openDoc.id,
                  pageIdx,
                  page: openDoc.pages[pageIdx],
                  isNew: false,
                })
              }
            />
          ) : (
            <div className="library-page">
              <div className="library-head">
                <h2>
                  {nav === 'favorites'
                    ? 'Favorite Scans'
                    : nav === 'trash'
                    ? 'Trash'
                    : selectedFolder}
                </h2>
                <span className="muted-text">{filteredDocs.length} documents</span>
              </div>

              {filteredDocs.length === 0 ? (
                <div className="empty-state">
                  <FileText size={44} className="empty-icon" />
                  <h3>No documents here yet</h3>
                  <p>Capture a page with your camera or import an image to start scanning.</p>
                  {nav !== 'trash' && (
                    <div className="empty-actions">
                      <button
                        className="btn-primary"
                        onClick={() => {
                          setTargetDocForNewPage(null);
                          setShowCamera(true);
                        }}
                      >
                        <Camera size={16} /> Open Camera Scanner
                      </button>
                      <button
                        className="btn-secondary"
                        onClick={() => handleCaptureSingle('/assets/doc_demo.jpg')}
                      >
                        <Sparkles size={16} /> Try Sample Document
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className={viewMode === 'grid' ? 'docs-grid' : 'docs-list'}>
                  {filteredDocs.map((d) => {
                    const thumb = d.pages?.[0]?.editedUrl || d.pages?.[0]?.originalUrl;
                    return (
                      <div
                        key={d.id}
                        className="doc-card"
                        onClick={() => !d.trashed && setOpenDocId(d.id)}
                      >
                        <div className="doc-thumb">
                          {thumb ? (
                            <img src={thumb} alt={d.title} />
                          ) : (
                            <FileText size={32} />
                          )}
                          <span className="page-badge">{d.pages?.length || 0}p</span>
                        </div>
                        <div className="doc-meta">
                          <div className="doc-title-row">
                            <h4>{d.title}</h4>
                            {d.favorite && !d.trashed && (
                              <Star size={14} className="fav-star" fill="currentColor" />
                            )}
                          </div>
                          <small>
                            {d.folder} • {new Date(d.updatedAt).toLocaleDateString()}
                          </small>
                        </div>
                        <div className="doc-card-actions">
                          {d.trashed ? (
                            <>
                              <button
                                className="icon-btn"
                                title="Restore"
                                onClick={(e) => handleRestore(d.id, e)}
                              >
                                <RotateCcw size={15} />
                              </button>
                              <button
                                className="icon-btn danger"
                                title="Delete Forever"
                                onClick={(e) => handlePermanentDelete(d.id, e)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          ) : (
                            <button
                              className="icon-btn"
                              title="Move to Trash"
                              onClick={(e) => handleMoveToTrash(d.id, e)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Bar */}
      <div className="mobile-fab-bar">
        <button onClick={() => setNav('docs')}>
          <FileText size={18} />
          <span>Docs</span>
        </button>
        <button
          className="fab-scan"
          onClick={() => {
            setTargetDocForNewPage(null);
            setShowCamera(true);
          }}
        >
          <Plus size={22} />
        </button>
        <button onClick={() => setNav('favorites')}>
          <Star size={18} />
          <span>Favorites</span>
        </button>
      </div>

      <input
        ref={quickUploadRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={handleQuickImport}
      />

      {showCamera && (
        <CameraScanner
          queuedCount={sessionPages.length}
          onCaptureSingle={handleCaptureSingle}
          onCaptureBatch={handleCaptureBatch}
          onFinishSession={() => finalizeSessionPages(null)}
          onClose={() => {
            setShowCamera(false);
            setTargetDocForNewPage(null);
            setSessionPages([]);
          }}
        />
      )}

      {cropTarget && (
        <PerspectiveCropper
          imageSrc={cropTarget.src}
          queuedCount={sessionPages.length}
          onConfirm={handleCropConfirm}
          onConfirmAndNext={handleCropAndNext}
          onCancel={() => {
            setCropTarget(null);
            setTargetDocForNewPage(null);
            setSessionPages([]);
          }}
        />
      )}

      {editTarget && (
        <PageEditor
          page={editTarget.page}
          savedSignatures={savedSignatures}
          onSaveSignature={handleSaveSignature}
          onSavePage={handleSaveEditedPage}
          onCancel={() => {
            setEditTarget(null);
            setTargetDocForNewPage(null);
          }}
        />
      )}
    </div>
  );
}
