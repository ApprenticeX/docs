import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Star,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  X,
  PanelLeft,
  SlidersHorizontal,
  Save,
  Download,
  MousePointer,
  Type,
  Highlighter,
  Underline,
  Strikethrough,
  Pen,
  PlusSquare,
  StickyNote,
  Undo2,
  Trash2,
  Loader2,
  BookOpen,
} from 'lucide-react';
import {
  loadPdfDocument,
  renderPdfPage,
  renderPdfThumbnail,
  extractPageTextRuns,
  sampleBackgroundColor,
  exportEditedPdf,
} from '../utils/pdfEngine';
import PdfToolsModal from './PdfToolsModal';
import './PdfReader.css';

const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#67e8f9', '#f9a8d4'];
const DRAW_COLORS = ['#0f172a', '#ef4444', '#0ea5e9', '#10b981'];

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function PdfEditor({
  doc,
  pdfBytes,
  onBack,
  onSwitchToReader,
  onUpdatePdfBytes,
  onRenameDoc,
  onToggleFavorite,
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(1.1);
  const [viewportSize, setViewportSize] = useState({ width: 612, height: 792 });
  const [readingTheme, setReadingTheme] = useState('normal');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 900 : true
  );
  const [thumbnails, setThumbnails] = useState({});

  // Tool state
  const [activeTool, setActiveTool] = useState('select');
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0]);
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);

  // Edits & annotations
  const [textEdits, setTextEdits] = useState([]);
  const [addedTexts, setAddedTexts] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [drawings, setDrawings] = useState([]);
  const [notes, setNotes] = useState([]);
  const [undoStack, setUndoStack] = useState([]);

  // Interactive editing state
  const [pageTextRuns, setPageTextRuns] = useState([]);
  const [editingRun, setEditingRun] = useState(null);
  const [addingTextAt, setAddingTextAt] = useState(null);
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [dragRect, setDragRect] = useState(null);
  const [currentStroke, setCurrentStroke] = useState(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(-1);

  // Title editing & UI state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(doc?.title || 'Untitled PDF');
  const [showToolsModal, setShowToolsModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const viewportRef = useRef(null);
  const baseViewportRef = useRef(null);
  const inlineInputRef = useRef(null);
  const addTextInputRef = useRef(null);

  const hasUnsavedEdits = useMemo(
    () =>
      textEdits.length > 0 ||
      addedTexts.length > 0 ||
      highlights.length > 0 ||
      drawings.length > 0 ||
      notes.length > 0,
    [textEdits, addedTexts, highlights, drawings, notes]
  );

  // Load PDF document when pdfBytes changes
  useEffect(() => {
    let cancelled = false;
    if (!pdfBytes) return undefined;

    Promise.resolve().then(() => {
      if (cancelled) return;
      setIsLoading(true);
      setStatusMsg('Loading PDF...');
      setThumbnails({});
    });

    loadPdfDocument(pdfBytes)
      .then(({ pdfDoc: loaded, numPages: total }) => {
        if (cancelled) return;
        setPdfDoc(loaded);
        setNumPages(total);
        setCurrentPage((prev) => {
          const next = Math.min(Math.max(1, prev), total || 1);
          setPageInput(String(next));
          return next;
        });
        setStatusMsg('');
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load PDF:', err);
        setStatusMsg('Failed to load PDF');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // Render current page + extract text runs
  useEffect(() => {
    let cancelled = false;
    if (!pdfDoc || !canvasRef.current) return undefined;

    const renderCurrent = async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        baseViewportRef.current = baseVp;
        setViewportSize({ width: baseVp.width, height: baseVp.height });

        await renderPdfPage(pdfDoc, currentPage, canvasRef.current, zoom);
        if (cancelled) return;

        const runs = await extractPageTextRuns(page, baseVp);
        if (!cancelled) {
          setPageTextRuns(runs || []);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Error rendering PDF page:', err);
        }
      }
    };

    renderCurrent();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, zoom]);

  // Lazily render thumbnails for sidebar
  useEffect(() => {
    let cancelled = false;
    if (!pdfDoc || !sidebarOpen || numPages === 0) return undefined;

    const renderThumbs = async () => {
      for (let p = 1; p <= numPages; p += 1) {
        if (cancelled) break;
        if (thumbnails[p]) continue;
        try {
          const url = await renderPdfThumbnail(pdfDoc, p, 140);
          if (!cancelled && url) {
            setThumbnails((prev) => ({ ...prev, [p]: url }));
          }
        } catch {
          // Ignore individual thumbnail errors
        }
      }
    };

    renderThumbs();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, sidebarOpen, numPages, thumbnails]);

  // Focus inline inputs when opened
  const editingRunId = editingRun?.run?.id;
  useEffect(() => {
    if (editingRunId && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [editingRunId]);

  useEffect(() => {
    if (addingTextAt && addTextInputRef.current) {
      addTextInputRef.current.focus();
    }
  }, [addingTextAt]);

  // Search across all pages using pdfDoc.getPage(i).getTextContent()
  useEffect(() => {
    let cancelled = false;
    const q = searchQuery.trim().toLowerCase();
    if (!pdfDoc || !q) {
      return undefined;
    }

    const timer = setTimeout(async () => {
      const found = [];
      for (let p = 1; p <= numPages; p += 1) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          for (const item of content.items) {
            if (!item.str) continue;
            if (item.str.toLowerCase().includes(q)) {
              const t = item.transform;
              const vpt = vp.transform;
              const tx = vpt[0] * t[4] + vpt[2] * t[5] + vpt[4];
              const ty = vpt[1] * t[4] + vpt[3] * t[5] + vpt[5];
              const fh = Math.hypot(t[2], t[3]) || item.height || 12;
              found.push({
                pageNumber: p,
                str: item.str,
                x: tx,
                y: ty - fh,
                width: Math.max(8, item.width || item.str.length * fh * 0.5),
                height: fh * 1.2,
              });
            }
          }
        } catch {
          // Skip page on search error
        }
      }
      if (!cancelled) {
        setSearchMatches(found);
        if (found.length > 0) {
          setCurrentMatchIdx(0);
          setCurrentPage(found[0].pageNumber);
          setPageInput(String(found[0].pageNumber));
        } else {
          setCurrentMatchIdx(-1);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfDoc, numPages, searchQuery]);

  const jumpToMatch = useCallback(
    (delta) => {
      if (searchMatches.length === 0) return;
      const next = (currentMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setCurrentMatchIdx(next);
      setCurrentPage(searchMatches[next].pageNumber);
      setPageInput(String(searchMatches[next].pageNumber));
    },
    [searchMatches, currentMatchIdx]
  );

  // Coordinate helpers (1x viewport space <-> PDF points)
  const toPdfPoint = useCallback((x1x, y1x) => {
    const vp = baseViewportRef.current;
    if (!vp) return { pdfX: x1x, pdfY: y1x };
    const [pdfX, pdfY] = vp.convertToPdfPoint(x1x, y1x);
    return { pdfX, pdfY };
  }, []);

  const toPdfRect = useCallback((x1x, y1x, w1x, h1x) => {
    const vp = baseViewportRef.current;
    if (!vp) return { pdfX: x1x, pdfY: y1x, pdfWidth: w1x, pdfHeight: h1x };
    const [x1, y1] = vp.convertToPdfPoint(x1x, y1x);
    const [x2, y2] = vp.convertToPdfPoint(x1x + w1x, y1x + h1x);
    return {
      pdfX: Math.min(x1, x2),
      pdfY: Math.min(y1, y2),
      pdfWidth: Math.abs(x2 - x1),
      pdfHeight: Math.abs(y2 - y1),
    };
  }, []);

  const getPointer1x = useCallback(
    (e) => {
      const el = stageRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: Math.max(0, Math.min(viewportSize.width, (clientX - rect.left) / zoom)),
        y: Math.max(0, Math.min(viewportSize.height, (clientY - rect.top) / zoom)),
      };
    },
    [zoom, viewportSize]
  );

  // Navigation & Zoom
  const goToPage = (p) => {
    const clamped = Math.min(Math.max(1, p), numPages || 1);
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    setEditingRun(null);
    setAddingTextAt(null);
    setActiveNoteId(null);
  };

  const handlePageInputCommit = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleFitWidth = () => {
    if (!viewportRef.current || !viewportSize.width) return;
    const available = viewportRef.current.clientWidth - 48;
    if (available > 100) {
      setZoom(Number(Math.min(2.5, Math.max(0.4, available / viewportSize.width)).toFixed(2)));
    }
  };

  // Title rename
  const commitTitle = () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== doc?.title) {
      onRenameDoc?.(trimmed);
    } else {
      setTitleDraft(doc?.title || 'Untitled PDF');
    }
  };

  // In-place text edit handlers
  const handleStartEditRun = (run) => {
    const existing = textEdits.find(
      (te) => te.pageNumber === currentPage && te.id === run.id
    );
    let bgColor = { r: 1, g: 1, b: 1 };
    if (canvasRef.current) {
      try {
        bgColor = sampleBackgroundColor(
          canvasRef.current,
          run.x,
          run.y,
          run.width,
          run.height,
          zoom
        );
      } catch {
        // Fallback to white background
      }
    }
    setEditingRun({
      run,
      value: existing ? existing.newStr : run.str,
      bgColor,
    });
  };

  const commitInlineTextEdit = () => {
    if (!editingRun) return;
    const { run, value, bgColor } = editingRun;
    const prevItem = textEdits.find(
      (te) => te.pageNumber === currentPage && te.id === run.id
    );

    if (value !== run.str) {
      const entry = {
        id: run.id,
        pageNumber: currentPage,
        originalStr: run.str,
        newStr: value,
        x: run.x,
        y: run.y,
        width: run.width,
        height: run.height,
        fontSize: run.fontSize,
        fontName: run.fontName,
        pdfX: run.pdfX,
        pdfY: run.pdfY,
        pdfWidth: run.pdfWidth,
        pdfHeight: run.pdfHeight,
        pdfFontSize: run.pdfFontSize,
        bgColor,
        textColor: '#0f172a',
      };
      setTextEdits((prev) => {
        const filtered = prev.filter(
          (te) => !(te.pageNumber === currentPage && te.id === run.id)
        );
        return [...filtered, entry];
      });
      setUndoStack((prev) => [
        ...prev,
        { kind: 'textEdit', id: run.id, pageNumber: currentPage, prevItem: prevItem || null },
      ]);
    } else if (prevItem) {
      // Reverted back to original string
      setTextEdits((prev) =>
        prev.filter((te) => !(te.pageNumber === currentPage && te.id === run.id))
      );
    }
    setEditingRun(null);
  };

  // Add text commit
  const commitAddedText = () => {
    if (!addingTextAt) return;
    const text = addingTextAt.value.trim();
    if (text) {
      const id = makeId('txt');
      const fontSize = 14;
      const { pdfX, pdfY } = toPdfPoint(addingTextAt.x, addingTextAt.y + fontSize);
      const item = {
        id,
        pageNumber: currentPage,
        text,
        x: addingTextAt.x,
        y: addingTextAt.y,
        fontSize,
        color: drawColor,
        pdfX,
        pdfY,
        pdfFontSize: fontSize,
      };
      setAddedTexts((prev) => [...prev, item]);
      setUndoStack((prev) => [...prev, { kind: 'addedText', id, pageNumber: currentPage }]);
    }
    setAddingTextAt(null);
  };

  // Stage pointer handlers for highlight, underline, strikethrough, draw, addText, note
  const handleStagePointerDown = (e) => {
    if (activeTool === 'select' || activeTool === 'editText') return;
    if (e.target.closest('.pdf-note-pin') || e.target.closest('.pdf-note-popover')) return;
    if (e.target.closest('.pdf-inline-text-input')) return;

    const pt = getPointer1x(e);

    if (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikethrough') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragRect({
        startX: pt.x,
        startY: pt.y,
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
      });
    } else if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setCurrentStroke({ points: [pt] });
    } else if (activeTool === 'addText') {
      e.preventDefault();
      setAddingTextAt({ x: pt.x, y: pt.y, value: '' });
    } else if (activeTool === 'note') {
      const id = makeId('note');
      const { pdfX, pdfY } = toPdfPoint(pt.x, pt.y);
      const newNote = {
        id,
        pageNumber: currentPage,
        text: '',
        x: pt.x,
        y: pt.y,
        pdfX,
        pdfY,
        createdAt: Date.now(),
      };
      setNotes((prev) => [...prev, newNote]);
      setUndoStack((prev) => [...prev, { kind: 'note', id, pageNumber: currentPage }]);
      setActiveNoteId(id);
    }
  };

  const handleStagePointerMove = (e) => {
    if (dragRect) {
      const pt = getPointer1x(e);
      const x = Math.min(dragRect.startX, pt.x);
      const y = Math.min(dragRect.startY, pt.y);
      const width = Math.abs(pt.x - dragRect.startX);
      const height = Math.abs(pt.y - dragRect.startY);
      setDragRect({ ...dragRect, x, y, width, height });
    } else if (currentStroke) {
      const pt = getPointer1x(e);
      setCurrentStroke((prev) =>
        prev ? { points: [...prev.points, pt] } : null
      );
    }
  };

  const handleStagePointerUp = () => {
    if (dragRect) {
      if (dragRect.width > 4 && dragRect.height > 4) {
        const id = makeId('hl');
        const pdfRect = toPdfRect(dragRect.x, dragRect.y, dragRect.width, dragRect.height);
        const item = {
          id,
          pageNumber: currentPage,
          type: activeTool,
          color: highlightColor,
          x: dragRect.x,
          y: dragRect.y,
          width: dragRect.width,
          height: dragRect.height,
          ...pdfRect,
        };
        setHighlights((prev) => [...prev, item]);
        setUndoStack((prev) => [...prev, { kind: 'highlight', id, pageNumber: currentPage }]);
      }
      setDragRect(null);
    } else if (currentStroke) {
      if (currentStroke.points.length > 1) {
        const id = makeId('draw');
        const pdfPoints = currentStroke.points.map((p) => {
          const { pdfX, pdfY } = toPdfPoint(p.x, p.y);
          return { x: pdfX, y: pdfY };
        });
        const item = {
          id,
          pageNumber: currentPage,
          color: drawColor,
          strokeWidth,
          points: currentStroke.points,
          pdfPoints,
        };
        setDrawings((prev) => [...prev, item]);
        setUndoStack((prev) => [...prev, { kind: 'drawing', id, pageNumber: currentPage }]);
      }
      setCurrentStroke(null);
    }
  };

  // Undo & Clear Page Edits
  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));

    if (last.kind === 'textEdit') {
      setTextEdits((prev) => {
        const without = prev.filter(
          (item) => !(item.id === last.id && item.pageNumber === last.pageNumber)
        );
        return last.prevItem ? [...without, last.prevItem] : without;
      });
    } else if (last.kind === 'addedText') {
      setAddedTexts((prev) => prev.filter((item) => item.id !== last.id));
    } else if (last.kind === 'highlight') {
      setHighlights((prev) => prev.filter((item) => item.id !== last.id));
    } else if (last.kind === 'drawing') {
      setDrawings((prev) => prev.filter((item) => item.id !== last.id));
    } else if (last.kind === 'note') {
      setNotes((prev) => prev.filter((item) => item.id !== last.id));
      if (activeNoteId === last.id) setActiveNoteId(null);
    }
  };

  const handleClearPageEdits = () => {
    setTextEdits((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setAddedTexts((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setHighlights((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setDrawings((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setNotes((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setUndoStack((prev) => prev.filter((item) => item.pageNumber !== currentPage));
    setEditingRun(null);
    setAddingTextAt(null);
    setActiveNoteId(null);
  };

  // Build payload matching pdfEngine.exportEditedPdf schema
  const buildExportPayload = () => ({
    textEdits: textEdits.map((te) => ({
      pageIndex: te.pageNumber - 1,
      pdfX: te.pdfX,
      pdfY: te.pdfY,
      pdfWidth: te.pdfWidth,
      pdfHeight: te.pdfHeight,
      pdfFontSize: te.pdfFontSize,
      newText: te.newStr,
      bgColor: te.bgColor,
      color: te.textColor,
      fontName: te.fontName,
    })),
    addedTexts: addedTexts.map((at) => ({
      pageIndex: at.pageNumber - 1,
      pdfX: at.pdfX,
      pdfY: at.pdfY,
      text: at.text,
      fontSize: at.pdfFontSize || at.fontSize,
      color: at.color,
    })),
    highlights: highlights.map((hl) => ({
      pageIndex: hl.pageNumber - 1,
      pdfX: hl.pdfX,
      pdfY: hl.pdfY,
      pdfW: hl.pdfWidth,
      pdfH: hl.pdfHeight,
      color: hl.color,
      type: hl.type === 'strikethrough' ? 'strike' : hl.type,
    })),
    drawings: drawings.map((dr) => ({
      pageIndex: dr.pageNumber - 1,
      points: (dr.pdfPoints || []).map((p) => ({ pdfX: p.x, pdfY: p.y })),
      color: dr.color,
      strokeWidth: dr.strokeWidth,
    })),
    notes: notes.map((n) => ({
      pageIndex: n.pageNumber - 1,
      pdfX: n.pdfX,
      pdfY: n.pdfY,
      text: n.text,
      color: '#fde047',
    })),
  });

  // Save & Download
  const handleSave = async () => {
    if (!pdfBytes || isSaving) return;
    setIsSaving(true);
    setStatusMsg('Saving edits to PDF...');
    try {
      const newBytes = await exportEditedPdf(pdfBytes, buildExportPayload());
      const { pdfDoc: updatedDoc, numPages: updatedCount } = await loadPdfDocument(newBytes);
      const thumbUrl = await renderPdfThumbnail(updatedDoc, 1, 180);
      await onUpdatePdfBytes?.(newBytes, updatedCount, thumbUrl);

      setTextEdits([]);
      setAddedTexts([]);
      setHighlights([]);
      setDrawings([]);
      setNotes([]);
      setUndoStack([]);
      setStatusMsg('Saved');
      setTimeout(() => setStatusMsg(''), 1800);
    } catch (err) {
      console.error('Failed to save PDF edits:', err);
      setStatusMsg('Save failed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = async () => {
    if (!pdfBytes) return;
    setStatusMsg('Preparing download...');
    try {
      const bytesToDownload = hasUnsavedEdits
        ? await exportEditedPdf(pdfBytes, buildExportPayload())
        : pdfBytes;

      const blob = new Blob([bytesToDownload], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = (doc?.title || 'document').replace(/\.pdf$/i, '');
      a.href = url;
      a.download = `${safeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg('');
    } catch (err) {
      console.error('Download failed:', err);
      setStatusMsg('Download failed');
    }
  };

  const handleApplyToolsBytes = async (newBytes) => {
    try {
      const { pdfDoc: updatedDoc, numPages: updatedCount } = await loadPdfDocument(newBytes);
      const thumbUrl = await renderPdfThumbnail(updatedDoc, 1, 180);
      await onUpdatePdfBytes?.(newBytes, updatedCount, thumbUrl);
      setTextEdits([]);
      setAddedTexts([]);
      setHighlights([]);
      setDrawings([]);
      setNotes([]);
      setUndoStack([]);
      setCurrentPage(1);
      setShowToolsModal(false);
    } catch (err) {
      console.error('Failed to apply PDF tool changes:', err);
    }
  };

  // Current page filtered items
  const pageEdits = useMemo(
    () => textEdits.filter((item) => item.pageNumber === currentPage),
    [textEdits, currentPage]
  );
  const pageAddedTexts = useMemo(
    () => addedTexts.filter((item) => item.pageNumber === currentPage),
    [addedTexts, currentPage]
  );
  const pageHighlights = useMemo(
    () => highlights.filter((item) => item.pageNumber === currentPage),
    [highlights, currentPage]
  );
  const pageDrawings = useMemo(
    () => drawings.filter((item) => item.pageNumber === currentPage),
    [drawings, currentPage]
  );
  const pageNotes = useMemo(
    () => notes.filter((item) => item.pageNumber === currentPage),
    [notes, currentPage]
  );
  const pageSearchMatches = useMemo(
    () =>
      searchMatches
        .map((m, idx) => ({ ...m, globalIdx: idx }))
        .filter((m) => m.pageNumber === currentPage),
    [searchMatches, currentPage]
  );

  const stageWidth = viewportSize.width * zoom;
  const stageHeight = viewportSize.height * zoom;

  const overlayCursorClass =
    activeTool === 'draw' ||
    activeTool === 'highlight' ||
    activeTool === 'underline' ||
    activeTool === 'strikethrough' ||
    activeTool === 'note'
      ? 'cursor-crosshair'
      : activeTool === 'addText' || activeTool === 'editText'
        ? 'cursor-text'
        : '';

  const isOverlayInteractive = activeTool !== 'select';

  return (
    <div className="pdf-reader">
      {/* Top Toolbar */}
      <header className="pdf-topbar">
        <div className="pdf-topbar-group">
          <button
            type="button"
            className="pdf-icon-btn"
            onClick={onBack}
            title="Back to library"
          >
            <ArrowLeft size={17} />
            <span className="pdf-btn-label">Back</span>
          </button>

          <button
            type="button"
            className={`pdf-icon-btn ${sidebarOpen ? 'active' : ''}`}
            onClick={() => setSidebarOpen((v) => !v)}
            title="Toggle page thumbnails"
          >
            <PanelLeft size={17} />
          </button>

          <div className="pdf-title-wrap">
            {isEditingTitle ? (
              <input
                type="text"
                className="pdf-title-input"
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(doc?.title || 'Untitled PDF');
                    setIsEditingTitle(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className="pdf-title-btn"
                onClick={() => {
                  setTitleDraft(doc?.title || 'Untitled PDF');
                  setIsEditingTitle(true);
                }}
                title="Click to rename document"
              >
                {doc?.title || 'Untitled PDF'}
              </button>
            )}
          </div>

          <button
            type="button"
            className={`pdf-icon-btn ${doc?.favorite ? 'star-active' : ''}`}
            onClick={onToggleFavorite}
            title={doc?.favorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star size={17} fill={doc?.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Center Navigation, Zoom & Theme */}
        <div className="pdf-topbar-group">
          <div className="pdf-page-nav">
            <button
              type="button"
              className="pdf-icon-btn"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
              title="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="text"
              className="pdf-page-input"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={handlePageInputCommit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePageInputCommit();
              }}
              aria-label="Current page"
            />
            <span className="pdf-page-total">/ {numPages || 1}</span>
            <button
              type="button"
              className="pdf-icon-btn"
              disabled={currentPage >= numPages}
              onClick={() => goToPage(currentPage + 1)}
              title="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="pdf-zoom-group">
            <button
              type="button"
              className="pdf-icon-btn"
              onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
              title="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="pdf-zoom-label"
              onClick={() => setZoom(1.0)}
              title="Reset to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="pdf-icon-btn"
              onClick={() => setZoom((z) => Math.min(3.0, Number((z + 0.15).toFixed(2))))}
              title="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="pdf-icon-btn"
              onClick={handleFitWidth}
              title="Fit page width"
            >
              <Maximize2 size={14} />
            </button>
          </div>

          <div className="pdf-theme-group" role="group" aria-label="Reading theme">
            {['normal', 'sepia', 'dark'].map((mode) => (
              <button
                key={mode}
                type="button"
                className={`pdf-theme-btn ${readingTheme === mode ? 'active' : ''}`}
                onClick={() => setReadingTheme(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Right Search, Tools, Save, Download */}
        <div className="pdf-topbar-group">
          <div className="pdf-search-box">
            <Search size={14} color="var(--text-muted)" />
            <input
              type="text"
              className="pdf-search-input"
              placeholder="Search in PDF..."
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (!val.trim()) {
                  setSearchMatches([]);
                  setCurrentMatchIdx(-1);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') jumpToMatch(e.shiftKey ? -1 : 1);
              }}
            />
            {searchQuery && (
              <>
                <span className="pdf-search-count">
                  {searchMatches.length > 0
                    ? `${currentMatchIdx + 1}/${searchMatches.length}`
                    : '0/0'}
                </span>
                <button
                  type="button"
                  className="pdf-icon-btn"
                  style={{ height: 24, padding: '0 4px' }}
                  onClick={() => jumpToMatch(-1)}
                  disabled={searchMatches.length === 0}
                  title="Previous match"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  className="pdf-icon-btn"
                  style={{ height: 24, padding: '0 4px' }}
                  onClick={() => jumpToMatch(1)}
                  disabled={searchMatches.length === 0}
                  title="Next match"
                >
                  <ChevronRight size={13} />
                </button>
                <button
                  type="button"
                  className="pdf-icon-btn"
                  style={{ height: 24, padding: '0 4px' }}
                  onClick={() => {
                    setSearchQuery('');
                    setSearchMatches([]);
                    setCurrentMatchIdx(-1);
                  }}
                  title="Clear search"
                >
                  <X size={13} />
                </button>
              </>
            )}
          </div>

          {onSwitchToReader && (
            <button
              type="button"
              className="pdf-icon-btn"
              onClick={onSwitchToReader}
              title="Back to clean Reader view"
            >
              <BookOpen size={15} />
              <span className="pdf-btn-label">Reader</span>
            </button>
          )}

          <button
            type="button"
            className="pdf-icon-btn"
            onClick={() => setShowToolsModal(true)}
            title="Organize & PDF Tools"
          >
            <SlidersHorizontal size={16} />
            <span className="pdf-btn-label">Organize & Tools</span>
          </button>

          <button
            type="button"
            className={`pdf-icon-btn ${hasUnsavedEdits ? 'primary' : ''}`}
            disabled={isSaving || !hasUnsavedEdits}
            onClick={handleSave}
            title="Commit edits into PDF"
          >
            {isSaving ? <Loader2 size={15} /> : <Save size={15} />}
            <span className="pdf-btn-label">Save</span>
            {hasUnsavedEdits && !isSaving && <span className="pdf-dirty-dot" />}
          </button>

          <button
            type="button"
            className="pdf-icon-btn"
            onClick={handleDownload}
            title="Download PDF"
          >
            <Download size={15} />
            <span className="pdf-btn-label">Download PDF</span>
          </button>
        </div>
      </header>

      {/* Tool Ribbon (Secondary Bar) */}
      <div className="pdf-ribbon">
        <div className="pdf-ribbon-tools">
          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'select' ? 'active' : ''}`}
            onClick={() => setActiveTool('select')}
          >
            <MousePointer size={14} />
            Select / Read
          </button>

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'editText' ? 'active' : ''}`}
            onClick={() => setActiveTool('editText')}
          >
            <Type size={14} />
            Edit Text
          </button>

          <div className="pdf-divider" />

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'highlight' ? 'active' : ''}`}
            onClick={() => setActiveTool('highlight')}
          >
            <Highlighter size={14} />
            Highlight
          </button>

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'underline' ? 'active' : ''}`}
            onClick={() => setActiveTool('underline')}
          >
            <Underline size={14} />
            Underline
          </button>

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'strikethrough' ? 'active' : ''}`}
            onClick={() => setActiveTool('strikethrough')}
          >
            <Strikethrough size={14} />
            Strikethrough
          </button>

          <div className="pdf-divider" />

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'draw' ? 'active' : ''}`}
            onClick={() => setActiveTool('draw')}
          >
            <Pen size={14} />
            Draw / Pen
          </button>

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'addText' ? 'active' : ''}`}
            onClick={() => setActiveTool('addText')}
          >
            <PlusSquare size={14} />
            Add Text
          </button>

          <button
            type="button"
            className={`pdf-tool-btn ${activeTool === 'note' ? 'active' : ''}`}
            onClick={() => setActiveTool('note')}
          >
            <StickyNote size={14} />
            Sticky Note
          </button>
        </div>

        <div className="pdf-ribbon-options">
          {(activeTool === 'highlight' ||
            activeTool === 'underline' ||
            activeTool === 'strikethrough') && (
            <div className="pdf-swatch-group" title="Highlight color">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`pdf-swatch ${highlightColor === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setHighlightColor(c)}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          )}

          {(activeTool === 'draw' || activeTool === 'addText') && (
            <div className="pdf-swatch-group" title="Ink color">
              {DRAW_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`pdf-swatch ${drawColor === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setDrawColor(c)}
                  aria-label={`Ink ${c}`}
                />
              ))}
            </div>
          )}

          {activeTool === 'draw' && (
            <select
              className="pdf-stroke-select"
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              aria-label="Stroke width"
            >
              <option value={2}>Thin (2px)</option>
              <option value={3}>Medium (3px)</option>
              <option value={5}>Bold (5px)</option>
              <option value={8}>Marker (8px)</option>
            </select>
          )}

          <div className="pdf-divider" />

          <button
            type="button"
            className="pdf-tool-btn"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo last edit"
          >
            <Undo2 size={14} />
            Undo
          </button>

          <button
            type="button"
            className="pdf-tool-btn danger"
            onClick={handleClearPageEdits}
            title="Clear edits on current page"
          >
            <Trash2 size={14} />
            Clear Page Edits
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="pdf-workspace">
        {/* Collapsible Thumbnail Sidebar */}
        <aside className={`pdf-sidebar ${sidebarOpen ? '' : 'collapsed'}`}>
          <div className="pdf-sidebar-header">
            <span>Pages ({numPages})</span>
            <button
              type="button"
              className="pdf-icon-btn"
              style={{ height: 24, padding: '0 4px' }}
              onClick={() => setSidebarOpen(false)}
              title="Close sidebar"
            >
              <X size={14} />
            </button>
          </div>
          <div className="pdf-thumb-list">
            {Array.from({ length: numPages }, (_, idx) => idx + 1).map((p) => (
              <button
                key={p}
                type="button"
                className={`pdf-thumb-item ${p === currentPage ? 'active' : ''}`}
                onClick={() => goToPage(p)}
              >
                {thumbnails[p] ? (
                  <img
                    src={thumbnails[p]}
                    alt={`Page ${p}`}
                    className="pdf-thumb-img"
                  />
                ) : (
                  <div className="pdf-thumb-placeholder">Page {p}</div>
                )}
                <span className="pdf-thumb-num">{p}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Main Canvas Viewport */}
        <main
          ref={viewportRef}
          className={`pdf-viewport theme-${readingTheme}`}
        >
          {(isLoading || statusMsg) && (
            <div className="pdf-status-banner">
              {isLoading && <Loader2 size={14} />}
              <span>{statusMsg || 'Loading...'}</span>
            </div>
          )}

          <div
            ref={stageRef}
            className={`pdf-stage-wrapper theme-${readingTheme}`}
            style={{
              width: stageWidth,
              height: stageHeight,
            }}
          >
            <canvas
              ref={canvasRef}
              className="pdf-page-canvas"
              style={{
                width: stageWidth,
                height: stageHeight,
              }}
            />

            {/* Overlay Layer */}
            <div
              className={`pdf-overlay-layer ${
                isOverlayInteractive ? 'interactive' : ''
              } ${overlayCursorClass}`}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
            >
              {/* Search match highlights */}
              {pageSearchMatches.map((m, idx) => (
                <div
                  key={`sm_${idx}`}
                  className={`pdf-search-highlight ${
                    m.globalIdx === currentMatchIdx ? 'current' : ''
                  }`}
                  style={{
                    left: m.x * zoom,
                    top: m.y * zoom,
                    width: m.width * zoom,
                    height: m.height * zoom,
                  }}
                />
              ))}

              {/* Highlights, Underlines, Strikethroughs */}
              {pageHighlights.map((hl) => {
                if (hl.type === 'underline') {
                  return (
                    <div
                      key={hl.id}
                      className="pdf-annot-rect pdf-annot-underline"
                      style={{
                        left: hl.x * zoom,
                        top: hl.y * zoom,
                        width: hl.width * zoom,
                        height: hl.height * zoom,
                        borderBottomColor: hl.color,
                      }}
                    />
                  );
                }
                if (hl.type === 'strikethrough') {
                  return (
                    <div
                      key={hl.id}
                      className="pdf-annot-rect"
                      style={{
                        left: hl.x * zoom,
                        top: hl.y * zoom,
                        width: hl.width * zoom,
                        height: hl.height * zoom,
                      }}
                    >
                      <div
                        className="pdf-annot-strike"
                        style={{ backgroundColor: hl.color }}
                      />
                    </div>
                  );
                }
                return (
                  <div
                    key={hl.id}
                    className="pdf-annot-rect pdf-annot-highlight"
                    style={{
                      left: hl.x * zoom,
                      top: hl.y * zoom,
                      width: hl.width * zoom,
                      height: hl.height * zoom,
                      backgroundColor: hl.color,
                    }}
                  />
                );
              })}

              {/* Live drag rect preview */}
              {dragRect && (
                <div
                  className="pdf-annot-rect pdf-annot-highlight"
                  style={{
                    left: dragRect.x * zoom,
                    top: dragRect.y * zoom,
                    width: dragRect.width * zoom,
                    height: dragRect.height * zoom,
                    backgroundColor: highlightColor,
                    opacity: 0.6,
                  }}
                />
              )}

              {/* Freehand drawings SVG */}
              <svg
                className="pdf-draw-svg"
                viewBox={`0 0 ${viewportSize.width} ${viewportSize.height}`}
                preserveAspectRatio="none"
              >
                {pageDrawings.map((d) => (
                  <polyline
                    key={d.id}
                    fill="none"
                    stroke={d.color}
                    strokeWidth={d.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={d.points.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                ))}
                {currentStroke && currentStroke.points.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={drawColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={currentStroke.points.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                )}
              </svg>

              {/* Live preview of committed in-place text edits */}
              {pageEdits.map((te) => {
                if (editingRun?.run?.id === te.id) return null;
                const bg = te.bgColor
                  ? `rgb(${Math.round(te.bgColor.r * 255)}, ${Math.round(te.bgColor.g * 255)}, ${Math.round(te.bgColor.b * 255)})`
                  : '#ffffff';
                return (
                  <div
                    key={te.id}
                    className="pdf-text-edit-preview"
                    style={{
                      left: te.x * zoom,
                      top: te.y * zoom,
                      minWidth: te.width * zoom,
                      height: te.height * zoom,
                      fontSize: te.fontSize * zoom,
                      backgroundColor: bg,
                      color: te.textColor || '#0f172a',
                    }}
                  >
                    {te.newStr}
                  </div>
                );
              })}

              {/* Interactive text-run hitboxes when Edit Text tool is active */}
              {activeTool === 'editText' &&
                pageTextRuns.map((run) => {
                  const isEdited = pageEdits.some((te) => te.id === run.id);
                  return (
                    <div
                      key={run.id}
                      className={`pdf-text-hitbox ${isEdited ? 'edited' : ''}`}
                      style={{
                        left: run.x * zoom,
                        top: run.y * zoom,
                        width: Math.max(10, run.width * zoom),
                        height: Math.max(10, run.height * zoom),
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartEditRun(run);
                      }}
                      title="Click to edit text in-place"
                    />
                  );
                })}

              {/* Inline in-place text editor input */}
              {editingRun && (
                <input
                  ref={inlineInputRef}
                  type="text"
                  className="pdf-inline-text-input"
                  value={editingRun.value}
                  style={{
                    left: editingRun.run.x * zoom,
                    top: editingRun.run.y * zoom,
                    width: Math.max(
                      editingRun.run.width * zoom + 20,
                      editingRun.value.length * editingRun.run.fontSize * zoom * 0.62
                    ),
                    height: Math.max(18, editingRun.run.height * zoom),
                    fontSize: editingRun.run.fontSize * zoom,
                    backgroundColor: editingRun.bgColor
                      ? `rgb(${Math.round(editingRun.bgColor.r * 255)}, ${Math.round(editingRun.bgColor.g * 255)}, ${Math.round(editingRun.bgColor.b * 255)})`
                      : '#ffffff',
                  }}
                  onChange={(e) =>
                    setEditingRun((prev) =>
                      prev ? { ...prev, value: e.target.value } : null
                    )
                  }
                  onBlur={commitInlineTextEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineTextEdit();
                    } else if (e.key === 'Escape') {
                      setEditingRun(null);
                    }
                  }}
                />
              )}

              {/* Added texts */}
              {pageAddedTexts.map((at) => (
                <div
                  key={at.id}
                  className="pdf-added-text"
                  style={{
                    left: at.x * zoom,
                    top: at.y * zoom,
                    fontSize: at.fontSize * zoom,
                    color: at.color,
                  }}
                  onClick={(e) => {
                    if (activeTool === 'addText') {
                      e.stopPropagation();
                      setAddedTexts((prev) => prev.filter((item) => item.id !== at.id));
                      setAddingTextAt({ x: at.x, y: at.y, value: at.text });
                    }
                  }}
                  title={activeTool === 'addText' ? 'Click to edit text' : undefined}
                >
                  {at.text}
                </div>
              ))}

              {/* Inline Add Text input */}
              {addingTextAt && (
                <input
                  ref={addTextInputRef}
                  type="text"
                  className="pdf-inline-text-input"
                  placeholder="Type text..."
                  value={addingTextAt.value}
                  style={{
                    left: addingTextAt.x * zoom,
                    top: addingTextAt.y * zoom,
                    fontSize: 14 * zoom,
                    color: drawColor,
                    backgroundColor: '#ffffff',
                    minWidth: 140,
                  }}
                  onChange={(e) =>
                    setAddingTextAt((prev) =>
                      prev ? { ...prev, value: e.target.value } : null
                    )
                  }
                  onBlur={commitAddedText}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitAddedText();
                    } else if (e.key === 'Escape') {
                      setAddingTextAt(null);
                    }
                  }}
                />
              )}

              {/* Sticky Notes */}
              {pageNotes.map((note) => {
                const isOpen = activeNoteId === note.id;
                return (
                  <React.Fragment key={note.id}>
                    <button
                      type="button"
                      className="pdf-note-pin"
                      style={{
                        left: note.x * zoom,
                        top: note.y * zoom,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveNoteId(isOpen ? null : note.id);
                      }}
                      title={note.text || 'Sticky note'}
                    >
                      <StickyNote size={13} />
                    </button>

                    {isOpen && (
                      <div
                        className="pdf-note-popover"
                        style={{
                          left: Math.min(stageWidth - 240, Math.max(8, note.x * zoom + 14)),
                          top: Math.min(stageHeight - 130, Math.max(8, note.y * zoom - 10)),
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <textarea
                          className="pdf-note-textarea"
                          placeholder="Write a note..."
                          value={note.text}
                          autoFocus
                          onChange={(e) => {
                            const val = e.target.value;
                            setNotes((prev) =>
                              prev.map((n) =>
                                n.id === note.id ? { ...n, text: val } : n
                              )
                            );
                          }}
                        />
                        <div className="pdf-note-actions">
                          <button
                            type="button"
                            className="pdf-note-btn delete"
                            onClick={() => {
                              setNotes((prev) => prev.filter((n) => n.id !== note.id));
                              setActiveNoteId(null);
                            }}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="pdf-note-btn save"
                            onClick={() => setActiveNoteId(null)}
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </main>
      </div>

      {/* Organize & Tools Modal */}
      {showToolsModal && (
        <PdfToolsModal
          pdfBytes={pdfBytes}
          fileName={`${(doc?.title || 'document').replace(/\.pdf$/i, '')}.pdf`}
          onApplyPdfBytes={handleApplyToolsBytes}
          onClose={() => setShowToolsModal(false)}
        />
      )}
    </div>
  );
}
