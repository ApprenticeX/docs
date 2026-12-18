import React, { useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  Plus,
  Trash2,
  Star,
  ChevronLeft,
  ChevronRight,
  FileText,
  SlidersHorizontal,
  Share2,
  X,
} from 'lucide-react';
import { exportDocumentToPdf } from '../utils/scannerEngine';

export default function DocumentViewer({
  doc,
  onBack,
  onUpdateDoc,
  onEditPage,
  onAddPage,
  onConvertToPdf,
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(doc.title);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [pdfPageSize, setPdfPageSize] = useState('fit');
  const [pdfQuality, setPdfQuality] = useState(0.82);
  const [pdfHeader, setPdfHeader] = useState(false);
  const [exportName, setExportName] = useState('');
  const [exporting, setExporting] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const pages = doc.pages || [];
  const safeIdx = Math.min(activeIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safeIdx];

  function commitTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== doc.title) {
      onUpdateDoc({ ...doc, title: trimmed, updatedAt: new Date().toISOString() });
    }
  }

  function movePage(from, to) {
    if (to < 0 || to >= pages.length) return;
    const next = [...pages];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onUpdateDoc({ ...doc, pages: next, updatedAt: new Date().toISOString() });
    setActiveIdx(to);
  }

  function deletePage(idx) {
    if (pages.length <= 1) return;
    const next = pages.filter((_, i) => i !== idx);
    onUpdateDoc({ ...doc, pages: next, updatedAt: new Date().toISOString() });
    setActiveIdx(Math.max(0, idx - 1));
  }

  async function handleExportPdf(mode = 'save') {
    setExporting(true);
    try {
      await exportDocumentToPdf(doc, {
        pageSize: pdfPageSize,
        quality: pdfQuality,
        includeHeader: pdfHeader,
        fileName: exportName,
        mode,
      });
      setShowPdfModal(false);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="viewer-wrap">
      <div className="viewer-header">
        <div className="viewer-left">
          <button className="btn-ghost" onClick={onBack}>
            <ArrowLeft size={18} /> Back
          </button>
          {editingTitle ? (
            <input
              className="title-edit-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => e.key === 'Enter' && commitTitle()}
              autoFocus
            />
          ) : (
            <h2 className="viewer-title" onClick={() => setEditingTitle(true)} title="Click to rename">
              {doc.title}
              <Edit3 size={14} className="muted-icon" />
            </h2>
          )}
        </div>

        <div className="viewer-actions">
          <button
            className={`icon-btn ${doc.favorite ? 'fav-active' : ''}`}
            onClick={() =>
              onUpdateDoc({ ...doc, favorite: !doc.favorite, updatedAt: new Date().toISOString() })
            }
            title="Toggle Favorite"
          >
            <Star size={18} fill={doc.favorite ? 'currentColor' : 'none'} />
          </button>
          <button className="btn-secondary" onClick={() => setShowNotes((s) => !s)}>
            <FileText size={16} /> Notes
          </button>
          <button className="btn-secondary" onClick={onAddPage}>
            <Plus size={16} /> Add Page
          </button>
          {onConvertToPdf && (
            <button
              className="btn-secondary"
              onClick={onConvertToPdf}
              title="Open in FolioPDF Reader & Editor (Annotate, Watermark, Page Numbers)"
            >
              <FileText size={16} /> Edit as PDF
            </button>
          )}
          <button className="btn-primary" onClick={() => setShowPdfModal(true)}>
            <Share2 size={16} /> Export / Share
          </button>
        </div>
      </div>

      <div className="viewer-main">
        <div className="viewer-canvas-area">
          {currentPage ? (
            <>
              <div className="viewer-page-frame">
                <img
                  src={currentPage.editedUrl || currentPage.originalUrl}
                  alt={`Page ${safeIdx + 1}`}
                />
              </div>

              <div className="viewer-page-bar">
                <button
                  className="btn-ghost"
                  disabled={safeIdx === 0}
                  onClick={() => movePage(safeIdx, safeIdx - 1)}
                  title="Move Page Left"
                >
                  <ChevronLeft size={16} /> Move Left
                </button>
                <span className="page-counter">
                  Page {safeIdx + 1} of {pages.length}
                </span>
                <button
                  className="btn-ghost"
                  disabled={safeIdx === pages.length - 1}
                  onClick={() => movePage(safeIdx, safeIdx + 1)}
                  title="Move Page Right"
                >
                  Move Right <ChevronRight size={16} />
                </button>
                <div className="bar-divider" />
                <button className="btn-primary-sm" onClick={() => onEditPage(safeIdx)}>
                  <SlidersHorizontal size={14} /> Edit / Sign / Filter
                </button>
                {pages.length > 1 && (
                  <button
                    className="btn-danger-sm"
                    onClick={() => deletePage(safeIdx)}
                    title="Delete Page"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <p>No pages in this document.</p>
          )}
        </div>

        {showNotes && (
          <aside className="viewer-side-drawer">
            <div className="drawer-head">
              <h4>Document Notes</h4>
              <button className="icon-btn" onClick={() => setShowNotes(false)}>
                <X size={16} />
              </button>
            </div>
            <label className="drawer-label">Notes</label>
            <textarea
              className="drawer-textarea"
              value={doc.notes || ''}
              onChange={(e) =>
                onUpdateDoc({ ...doc, notes: e.target.value, updatedAt: new Date().toISOString() })
              }
              placeholder="Add notes about this document..."
            />
          </aside>
        )}
      </div>

      <div className="thumb-strip">
        {pages.map((p, idx) => (
          <button
            key={p.id}
            className={`thumb-card ${idx === safeIdx ? 'active' : ''}`}
            onClick={() => setActiveIdx(idx)}
          >
            <img src={p.editedUrl || p.originalUrl} alt={`Thumb ${idx + 1}`} />
            <span>{idx + 1}</span>
          </button>
        ))}
        <button className="thumb-add" onClick={onAddPage}>
          <Plus size={20} />
          <span>Add</span>
        </button>
      </div>

      {showPdfModal && (
        <div className="modal-backdrop">
          <div className="modal-card pdf-modal">
            <div className="modal-header">
              <h3>Export &amp; Share PDF ({pages.length}p)</h3>
              <button className="icon-btn" onClick={() => setShowPdfModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="pdf-form">
              <label className="form-field">
                <span>File Name (Optional)</span>
                <input
                  type="text"
                  className="text-input"
                  value={exportName}
                  onChange={(e) => setExportName(e.target.value)}
                  placeholder={doc.title || 'scanned-document'}
                />
              </label>

              <label className="form-field">
                <span>Page Size</span>
                <select value={pdfPageSize} onChange={(e) => setPdfPageSize(e.target.value)}>
                  <option value="fit">Fit to Scan (Zero Margins)</option>
                  <option value="a4">A4 (Standard)</option>
                  <option value="letter">US Letter</option>
                </select>
              </label>

              <label className="form-field">
                <span>Compression Quality</span>
                <select
                  value={pdfQuality}
                  onChange={(e) => setPdfQuality(Number(e.target.value))}
                >
                  <option value={0.95}>High Quality (Larger file)</option>
                  <option value={0.82}>Balanced (Recommended)</option>
                  <option value={0.5}>Compact (Small file size)</option>
                </select>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={pdfHeader}
                  onChange={(e) => setPdfHeader(e.target.checked)}
                />
                <span>Include document title header &amp; page numbers</span>
              </label>
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setShowPdfModal(false)}>
                Cancel
              </button>
              <button
                className="btn-secondary"
                onClick={() => handleExportPdf('save')}
                disabled={exporting}
              >
                <Download size={16} /> {exporting ? 'Working...' : 'Save on Device'}
              </button>
              <button
                className="btn-primary"
                onClick={() => handleExportPdf('share')}
                disabled={exporting}
              >
                <Share2 size={16} /> {exporting ? 'Working...' : 'Share'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
