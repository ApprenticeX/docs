import React, { useEffect, useState } from 'react';
import {
  X,
  Layers,
  FilePlus2,
  Hash,
  Droplets,
  RotateCcw,
  RotateCw,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Download,
  CheckSquare,
  Square,
  Upload,
  Loader2,
} from 'lucide-react';
import {
  loadPdfDocument,
  renderPdfThumbnail,
  applyPageOperations,
  mergePdfBytes,
  addPageNumbersToPdf,
  addWatermarkToPdf,
} from '../utils/pdfEngine';

const TABS = [
  { id: 'organize', label: 'Organize Pages', icon: Layers },
  { id: 'merge', label: 'Merge PDFs', icon: FilePlus2 },
  { id: 'numbers', label: 'Page Numbers', icon: Hash },
  { id: 'watermark', label: 'Watermark', icon: Droplets },
];

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PdfToolsModal({ pdfBytes, fileName = 'document.pdf', onApplyPdfBytes, onClose }) {
  const [activeTab, setActiveTab] = useState('organize');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Tab 1: Organize Pages
  const [thumbnails, setThumbnails] = useState({});
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [pages, setPages] = useState([]); // [{ uid, originalIndex, rotationDelta, selected }]

  // Tab 2: Merge PDFs
  const [mergeFiles, setMergeFiles] = useState([]); // [{ id, name, size, bytes, pageCount }]

  // Tab 3: Page Numbers
  const [numPosition, setNumPosition] = useState('bottom-center');
  const [numFormat, setNumFormat] = useState('Page {n} of {total}');
  const [numStartFrom, setNumStartFrom] = useState(1);
  const [numFontSize, setNumFontSize] = useState(11);

  // Tab 4: Watermark
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmStyle, setWmStyle] = useState('diagonal');
  const [wmOpacity, setWmOpacity] = useState(0.18);
  const [wmFontSize, setWmFontSize] = useState(52);
  const [wmColor, setWmColor] = useState('#64748b');

  // Load PDF thumbnails on mount / pdfBytes change
  useEffect(() => {
    let cancelled = false;
    async function initPages() {
      if (!pdfBytes) return;
      setLoadingThumbs(true);
      setError('');
      try {
        const { pdfDoc, numPages } = await loadPdfDocument(pdfBytes);
        if (cancelled) return;

        const initialPages = Array.from({ length: numPages }, (_, i) => ({
          uid: `p_${i}_${Date.now()}`,
          originalIndex: i,
          rotationDelta: 0,
          selected: false,
        }));
        setPages(initialPages);

        const thumbMap = {};
        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          if (cancelled) break;
          thumbMap[pageNum - 1] = await renderPdfThumbnail(pdfDoc, pageNum, 180);
          if (!cancelled) {
            setThumbnails((prev) => ({ ...prev, [pageNum - 1]: thumbMap[pageNum - 1] }));
          }
        }
        if (typeof pdfDoc?.destroy === 'function') await pdfDoc.destroy();
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Failed to load PDF pages.');
      } finally {
        if (!cancelled) setLoadingThumbs(false);
      }
    }
    initPages();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // Organize actions
  const rotatePage = (uid, delta) => {
    setPages((prev) =>
      prev.map((p) => (p.uid === uid ? { ...p, rotationDelta: (p.rotationDelta + delta) % 360 } : p))
    );
  };

  const movePage = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicatePage = (idx) => {
    setPages((prev) => {
      const src = prev[idx];
      const copy = {
        ...src,
        uid: `p_${src.originalIndex}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        selected: false,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const deletePage = (uid) => {
    if (pages.length <= 1) return;
    setPages((prev) => prev.filter((p) => p.uid !== uid));
  };

  const toggleSelect = (uid) => {
    setPages((prev) => prev.map((p) => (p.uid === uid ? { ...p, selected: !p.selected } : p)));
  };

  const selectedPages = pages.filter((p) => p.selected);

  const handleExtractDownload = async () => {
    if (selectedPages.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const ops = selectedPages.map((p) => ({
        originalIndex: p.originalIndex,
        rotationDelta: p.rotationDelta,
      }));
      const extractedBytes = await applyPageOperations(pdfBytes, ops);
      const blob = new Blob([extractedBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const baseName = fileName.replace(/\.pdf$/i, '');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_extracted_${selectedPages.length}p.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || 'Failed to extract selected pages.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyOrganize = async () => {
    if (pages.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const ops = pages.map((p) => ({
        originalIndex: p.originalIndex,
        rotationDelta: p.rotationDelta,
      }));
      const newBytes = await applyPageOperations(pdfBytes, ops);
      onApplyPdfBytes(newBytes, `Organized PDF (${pages.length} page${pages.length === 1 ? '' : 's'})`);
    } catch (err) {
      setError(err?.message || 'Failed to apply page changes.');
    } finally {
      setBusy(false);
    }
  };

  // Merge actions
  const handlePickMergeFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    setError('');
    try {
      const loaded = [];
      for (const file of files) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const { pdfDoc, numPages } = await loadPdfDocument(bytes);
        if (typeof pdfDoc?.destroy === 'function') await pdfDoc.destroy();
        loaded.push({
          id: `${file.name}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          size: bytes.byteLength,
          bytes,
          pageCount: numPages,
        });
      }
      setMergeFiles((prev) => [...prev, ...loaded]);
    } catch (err) {
      setError(err?.message || 'One or more selected files could not be read as a PDF.');
    } finally {
      setBusy(false);
    }
  };

  const removeMergeFile = (id) => {
    setMergeFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleApplyMerge = async () => {
    if (mergeFiles.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const list = [pdfBytes, ...mergeFiles.map((f) => f.bytes)];
      const newBytes = await mergePdfBytes(list);
      const addedPages = mergeFiles.reduce((sum, f) => sum + f.pageCount, 0);
      onApplyPdfBytes(
        newBytes,
        `Merged ${mergeFiles.length} PDF${mergeFiles.length === 1 ? '' : 's'} (+${addedPages} pages)`
      );
    } catch (err) {
      setError(err?.message || 'Failed to merge PDFs.');
    } finally {
      setBusy(false);
    }
  };

  // Page Numbers action
  const handleApplyPageNumbers = async () => {
    setBusy(true);
    setError('');
    try {
      const newBytes = await addPageNumbersToPdf(pdfBytes, {
        position: numPosition,
        format: numFormat,
        startFrom: Math.max(1, Number(numStartFrom) || 1),
        fontSize: Math.max(7, Math.min(32, Number(numFontSize) || 11)),
      });
      onApplyPdfBytes(newBytes, 'Added page numbers');
    } catch (err) {
      setError(err?.message || 'Failed to add page numbers.');
    } finally {
      setBusy(false);
    }
  };

  // Watermark action
  const handleApplyWatermark = async () => {
    if (!wmText.trim()) {
      setError('Please enter watermark text.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const newBytes = await addWatermarkToPdf(pdfBytes, {
        text: wmText.trim(),
        position: wmStyle,
        opacity: wmOpacity,
        fontSize: Number(wmFontSize) || 52,
        angle: wmStyle === 'center' ? 0 : 45,
        color: wmColor,
      });
      onApplyPdfBytes(newBytes, `Added "${wmText.trim()}" watermark`);
    } catch (err) {
      setError(err?.message || 'Failed to add watermark.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        className="modal-card"
        style={{
          maxWidth: 820,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Layers size={18} style={{ color: 'var(--primary)' }} />
            <h3>PDF Tools</h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>({fileName})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close PDF Tools"
            style={{
              padding: 6,
              borderRadius: 8,
              color: 'var(--text-muted)',
              display: 'inline-flex',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 20px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface-2)',
            overflowX: 'auto',
          }}
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setError('');
                  setActiveTab(tab.id);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '8px 14px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 13.5,
                  fontWeight: active ? 600 : 500,
                  background: active ? 'var(--primary-soft)' : 'transparent',
                  color: active ? 'var(--primary-dark)' : 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>
          {error && (
            <div
              style={{
                marginBottom: 14,
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(239, 68, 68, 0.1)',
                color: 'var(--danger)',
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          {/* TAB 1: ORGANIZE PAGES */}
          {activeTab === 'organize' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 14,
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {pages.length} page{pages.length === 1 ? '' : 's'}
                  {loadingThumbs ? ' • Rendering thumbnails...' : ''}
                  {selectedPages.length > 0 ? ` • ${selectedPages.length} selected` : ''}
                </span>
                {selectedPages.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleExtractDownload}
                    disabled={busy}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12.5,
                      padding: '7px 12px',
                    }}
                  >
                    <Download size={14} />
                    Extract Selected as New Download ({selectedPages.length})
                  </button>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
                  gap: 14,
                }}
              >
                {pages.map((page, idx) => {
                  const thumb = thumbnails[page.originalIndex];
                  return (
                    <div
                      key={page.uid}
                      style={{
                        border: page.selected
                          ? '2px solid var(--primary)'
                          : '1px solid var(--border)',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface-2)',
                        padding: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelect(page.uid)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            color: page.selected ? 'var(--primary-dark)' : 'var(--text)',
                          }}
                          title="Select page for extraction"
                        >
                          {page.selected ? <CheckSquare size={15} /> : <Square size={15} />}
                          Page {idx + 1}
                        </button>
                        {page.rotationDelta !== 0 && (
                          <span style={{ fontSize: 11, color: 'var(--primary-dark)' }}>
                            {((page.rotationDelta % 360) + 360) % 360}°
                          </span>
                        )}
                      </div>

                      <div
                        onClick={() => toggleSelect(page.uid)}
                        style={{
                          height: 150,
                          background: '#fff',
                          borderRadius: 6,
                          border: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          cursor: 'pointer',
                        }}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Page ${idx + 1}`}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '100%',
                              objectFit: 'contain',
                              transform: `rotate(${page.rotationDelta}deg)`,
                              transition: 'transform 0.15s ease',
                            }}
                          />
                        ) : (
                          <Loader2 size={20} style={{ color: 'var(--text-muted)' }} />
                        )}
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 2,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => rotatePage(page.uid, -90)}
                          title="Rotate Left"
                          style={iconBtnStyle}
                        >
                          <RotateCcw size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotatePage(page.uid, 90)}
                          title="Rotate Right"
                          style={iconBtnStyle}
                        >
                          <RotateCw size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePage(idx, -1)}
                          disabled={idx === 0}
                          title="Move Up"
                          style={{ ...iconBtnStyle, opacity: idx === 0 ? 0.35 : 1 }}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePage(idx, 1)}
                          disabled={idx === pages.length - 1}
                          title="Move Down"
                          style={{ ...iconBtnStyle, opacity: idx === pages.length - 1 ? 0.35 : 1 }}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicatePage(idx)}
                          title="Duplicate Page"
                          style={iconBtnStyle}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePage(page.uid)}
                          disabled={pages.length <= 1}
                          title="Delete Page"
                          style={{
                            ...iconBtnStyle,
                            color: pages.length <= 1 ? 'var(--text-muted)' : 'var(--danger)',
                            opacity: pages.length <= 1 ? 0.35 : 1,
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: MERGE PDFs */}
          {activeTab === 'merge' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
                Select one or more PDF files from your device to append after <strong>{fileName}</strong>.
                All merging happens 100% locally in your browser.
              </p>

              <label
                style={{
                  border: '2px dashed var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: '24px 16px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Upload size={22} style={{ color: 'var(--primary)' }} />
                <span style={{ fontSize: 14, fontWeight: 600 }}>Choose PDF files to append</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Supports selecting multiple .pdf files at once
                </span>
                <input
                  type="file"
                  accept="application/pdf"
                  multiple
                  onChange={handlePickMergeFiles}
                  style={{ display: 'none' }}
                />
              </label>

              {mergeFiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {mergeFiles.map((f, idx) => (
                    <div
                      key={f.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {idx + 1}. {f.name}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {f.pageCount} page{f.pageCount === 1 ? '' : 's'} • {formatBytes(f.size)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeMergeFile(f.id)}
                        style={{ color: 'var(--danger)', padding: 6 }}
                        title="Remove file"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PAGE NUMBERS */}
          {activeTab === 'numbers' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={fieldColStyle}>
                <label style={labelStyle}>Position</label>
                <select
                  value={numPosition}
                  onChange={(e) => setNumPosition(e.target.value)}
                  style={inputStyle}
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-right">Top Right</option>
                </select>
              </div>

              <div style={fieldColStyle}>
                <label style={labelStyle}>Format</label>
                <select
                  value={numFormat}
                  onChange={(e) => setNumFormat(e.target.value)}
                  style={inputStyle}
                >
                  <option value="{n}">1</option>
                  <option value="Page {n}">Page 1</option>
                  <option value="Page {n} of {total}">Page 1 of N</option>
                </select>
              </div>

              <div style={fieldColStyle}>
                <label style={labelStyle}>Start Number</label>
                <input
                  type="number"
                  min={1}
                  value={numStartFrom}
                  onChange={(e) => setNumStartFrom(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div style={fieldColStyle}>
                <label style={labelStyle}>Font Size (pt)</label>
                <input
                  type="number"
                  min={7}
                  max={32}
                  value={numFontSize}
                  onChange={(e) => setNumFontSize(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>
          )}

          {/* TAB 4: WATERMARK */}
          {activeTab === 'watermark' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={fieldColStyle}>
                <label style={labelStyle}>Watermark Text</label>
                <input
                  type="text"
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                  placeholder="e.g. CONFIDENTIAL, DRAFT, DO NOT DISTRIBUTE"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={fieldColStyle}>
                  <label style={labelStyle}>Style</label>
                  <select
                    value={wmStyle}
                    onChange={(e) => setWmStyle(e.target.value)}
                    style={inputStyle}
                  >
                    <option value="diagonal">Diagonal</option>
                    <option value="center">Center</option>
                    <option value="tiled">Tiled</option>
                  </select>
                </div>

                <div style={fieldColStyle}>
                  <label style={labelStyle}>Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="color"
                      value={wmColor}
                      onChange={(e) => setWmColor(e.target.value)}
                      style={{
                        width: 44,
                        height: 36,
                        padding: 2,
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        cursor: 'pointer',
                      }}
                    />
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{wmColor}</span>
                  </div>
                </div>

                <div style={fieldColStyle}>
                  <label style={labelStyle}>Opacity ({Math.round(wmOpacity * 100)}%)</label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.01}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(parseFloat(e.target.value))}
                  />
                </div>

                <div style={fieldColStyle}>
                  <label style={labelStyle}>Font Size ({wmFontSize} pt)</label>
                  <input
                    type="range"
                    min={20}
                    max={96}
                    step={2}
                    value={wmFontSize}
                    onChange={(e) => setWmFontSize(parseInt(e.target.value, 10))}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>

          {activeTab === 'organize' && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleApplyOrganize}
              disabled={busy || pages.length === 0}
            >
              {busy ? 'Applying...' : 'Apply Changes'}
            </button>
          )}

          {activeTab === 'merge' && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleApplyMerge}
              disabled={busy || mergeFiles.length === 0}
            >
              {busy ? 'Merging...' : `Merge ${mergeFiles.length} PDF${mergeFiles.length === 1 ? '' : 's'}`}
            </button>
          )}

          {activeTab === 'numbers' && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleApplyPageNumbers}
              disabled={busy}
            >
              {busy ? 'Applying...' : 'Add Page Numbers'}
            </button>
          )}

          {activeTab === 'watermark' && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleApplyWatermark}
              disabled={busy || !wmText.trim()}
            >
              {busy ? 'Applying...' : 'Apply Watermark'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const iconBtnStyle = {
  padding: 5,
  borderRadius: 6,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--text-muted)',
  background: 'var(--surface)',
  border: '1px solid var(--border)',
};

const fieldColStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const labelStyle = {
  fontSize: 12.5,
  fontWeight: 600,
  color: 'var(--text-muted)',
};

const inputStyle = {
  padding: '9px 12px',
  borderRadius: 'var(--radius-sm)',
  border: '1px solid var(--border)',
  background: 'var(--surface)',
  fontSize: 13.5,
};
