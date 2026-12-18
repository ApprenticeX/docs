import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  X,
  Download,
  Edit3,
  ChevronUp,
  ChevronDown,
  Loader2,
  Sun,
  Moon,
} from 'lucide-react';
import { loadPdfDocument, renderPdfPage } from '../utils/pdfEngine';
import './PdfReader.css';

function ReaderPage({ pdfDoc, pageNumber, zoom, defaultBaseSize, registerRef, searchMatches, currentMatchIdx }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [pageBaseSize, setPageBaseSize] = useState(null);
  const [isVisible, setIsVisible] = useState(pageNumber <= 3);

  useEffect(() => {
    registerRef(pageNumber, wrapRef.current);
    return () => registerRef(pageNumber, null);
  }, [pageNumber, registerRef]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setIsVisible(true);
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Measure this specific page's natural (scale: 1) dimensions once
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    pdfDoc.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const vp = page.getViewport({ scale: 1 });
      setPageBaseSize((prev) =>
        prev && Math.abs(prev.width - vp.width) < 0.5 && Math.abs(prev.height - vp.height) < 0.5
          ? prev
          : { width: vp.width, height: vp.height }
      );
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    if (!pdfDoc || !isVisible || !canvasRef.current) return;
    let cancelled = false;
    renderPdfPage(pdfDoc, pageNumber, canvasRef.current, zoom)
      .catch((err) => {
        if (!cancelled) console.error(`Error rendering page ${pageNumber}:`, err);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoom, isVisible]);

  const base = pageBaseSize || defaultBaseSize;
  const displaySize = {
    width: base.width * zoom,
    height: base.height * zoom,
  };
  const pageMatches = searchMatches.filter((m) => m.pageNumber === pageNumber);

  return (
    <div
      ref={wrapRef}
      data-page={pageNumber}
      className="manga-page-card"
      style={{ width: displaySize.width, height: displaySize.height }}
    >
      <canvas
        ref={canvasRef}
        className="pdf-page-canvas"
        style={{ width: '100%', height: '100%' }}
      />
      {pageMatches.length > 0 && (
        <div className="pdf-overlay-layer">
          {pageMatches.map((m, i) => (
            <div
              key={`${pageNumber}_m_${i}`}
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
        </div>
      )}
    </div>
  );
}

export default function PdfReader({
  doc,
  pdfBytes,
  settings,
  onBack,
  onOpenEditor,
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(1.0);
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const [darkBackdrop, setDarkBackdrop] = useState(() => settings?.readerDefaultBg !== 'light');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(-1);
  const [loading, setLoading] = useState(true);

  const viewportRef = useRef(null);
  const stackRef = useRef(null);
  const pageRefs = useRef(new Map());
  const searchInputRef = useRef(null);
  const pinchRef = useRef(null);
  const pendingScrollRef = useRef(null);
  const needsInitialAlignRef = useRef(false);

  const computeIdealZoom = useCallback((vpWidth) => {
    const el = viewportRef.current;
    if (!el || !vpWidth) return 1.0;
    const isMobile = window.innerWidth <= 768;
    // Account for .manga-pages-stack horizontal padding (8px on mobile, 24px on desktop) + scrollbar margin
    const padX = isMobile ? 12 : 36;
    const availW = Math.max(200, el.clientWidth - padX);
    const targetW = isMobile ? availW : Math.min(900, availW);
    return Number(Math.min(2.5, Math.max(0.05, targetW / vpWidth)).toFixed(3));
  }, []);

  const applyZoomWithAnchor = useCallback(
    (nextZoomRaw, clientX = null, clientY = null) => {
      const nextZoom = Number(Math.min(4.0, Math.max(0.05, nextZoomRaw)).toFixed(3));
      const el = viewportRef.current;
      if (el && nextZoom !== zoom) {
        const rect = el.getBoundingClientRect();
        const vx = clientX !== null ? clientX - rect.left : el.clientWidth / 2;
        const vy = clientY !== null ? clientY - rect.top : el.clientHeight / 2;
        const ratio = nextZoom / zoom;
        pendingScrollRef.current = {
          left: Math.max(0, (el.scrollLeft + vx) * ratio - vx),
          top: Math.max(0, (el.scrollTop + vy) * ratio - vy),
        };
      }
      setZoom(nextZoom);
    },
    [zoom]
  );

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    if (needsInitialAlignRef.current && !loading && pdfDoc) {
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      el.scrollTop = 0;
      needsInitialAlignRef.current = false;
      pendingScrollRef.current = null;
      return;
    }

    const pending = pendingScrollRef.current;
    if (pending) {
      if (pending.centerHorizontal) {
        el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      } else {
        el.scrollLeft = pending.left;
      }
      el.scrollTop = pending.top;
      pendingScrollRef.current = null;
    }
  }, [loading, pdfDoc, zoom]);

  const handleFitWidth = useCallback(async () => {
    const el = viewportRef.current;
    if (!el) return;
    const isMobile = window.innerWidth <= 768;
    const availW = Math.max(200, el.clientWidth - (isMobile ? 12 : 36));
    let pageW = baseSize.width || 612;
    if (pdfDoc) {
      try {
        const page = await pdfDoc.getPage(currentPage);
        pageW = page.getViewport({ scale: 1 }).width;
      } catch {
        // fallback to baseSize.width
      }
    }
    const nextZoom = Number(Math.min(4.0, Math.max(0.05, availW / pageW)).toFixed(3));
    if (nextZoom === zoom) {
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
      return;
    }
    const ratio = nextZoom / zoom;
    pendingScrollRef.current = {
      left: 0,
      top: Math.max(0, el.scrollTop * ratio),
      centerHorizontal: true,
    };
    setZoom(nextZoom);
  }, [pdfDoc, currentPage, baseSize.width, zoom]);

  const stepZoom = useCallback(
    (factor) => {
      applyZoomWithAnchor(zoom * factor);
    },
    [zoom, applyZoomWithAnchor]
  );

  const handleTouchStart = useCallback(
    (e) => {
      if (e.touches.length === 2 && viewportRef.current) {
        const el = viewportRef.current;
        const rect = el.getBoundingClientRect();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
        const midY = (t0.clientY + t1.clientY) / 2 - rect.top;
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        pinchRef.current = {
          startDist: Math.max(10, dist),
          startZoom: zoom,
          startScrollLeft: el.scrollLeft,
          startScrollTop: el.scrollTop,
          contentX: el.scrollLeft + midX,
          contentY: el.scrollTop + midY,
          lastMidX: midX,
          lastMidY: midY,
          lastScale: 1,
        };
      }
    },
    [zoom]
  );

  const handleTouchMove = useCallback((e) => {
    if (e.touches.length === 2 && pinchRef.current && viewportRef.current && stackRef.current) {
      e.preventDefault();
      const p = pinchRef.current;
      const rect = viewportRef.current.getBoundingClientRect();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const curMidX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const curMidY = (t0.clientY + t1.clientY) / 2 - rect.top;
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);

      const rawScale = dist / p.startDist;
      const clampedZoom = Math.min(4.0, Math.max(0.05, p.startZoom * rawScale));
      const r = clampedZoom / p.startZoom;

      const tx = p.startScrollLeft + curMidX - p.contentX * r;
      const ty = p.startScrollTop + curMidY - p.contentY * r;

      stackRef.current.style.transformOrigin = '0 0';
      stackRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${r})`;

      p.lastMidX = curMidX;
      p.lastMidY = curMidY;
      p.lastScale = r;
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    const p = pinchRef.current;
    if (!p) return;
    pinchRef.current = null;
    if (stackRef.current) {
      stackRef.current.style.transform = '';
      stackRef.current.style.transformOrigin = '';
    }
    const nextZoom = Number(Math.min(4.0, Math.max(0.05, p.startZoom * p.lastScale)).toFixed(3));
    if (nextZoom !== zoom) {
      const ratio = nextZoom / p.startZoom;
      pendingScrollRef.current = {
        left: Math.max(0, p.contentX * ratio - p.lastMidX),
        top: Math.max(0, p.contentY * ratio - p.lastMidY),
      };
      setZoom(nextZoom);
    }
  }, [zoom]);

  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    loadPdfDocument(pdfBytes)
      .then(async ({ pdfDoc: loaded, numPages: count }) => {
        if (cancelled) return;
        const firstPage = await loaded.getPage(1);
        const vp1 = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;
        const initialZoom = computeIdealZoom(vp1.width);
        needsInitialAlignRef.current = true;
        pendingScrollRef.current = null;
        setPdfDoc(loaded);
        setNumPages(count);
        setCurrentPage(1);
        setPageInput('1');
        setBaseSize({ width: vp1.width, height: vp1.height });
        setZoom(initialZoom);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load PDF:', err);
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, computeIdealZoom]);

  // Keep screen awake while reading if enabled in Settings
  useEffect(() => {
    if (!settings?.readerKeepAwake || !navigator.wakeLock?.request) return;
    let wakeLock = null;
    let cancelled = false;
    navigator.wakeLock
      .request('screen')
      .then((lock) => {
        if (cancelled) lock.release().catch(() => {});
        else wakeLock = lock;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      wakeLock?.release().catch(() => {});
    };
  }, [settings?.readerKeepAwake]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  const registerPageRef = useCallback((pageNum, el) => {
    if (el) pageRefs.current.set(pageNum, el);
    else pageRefs.current.delete(pageNum);
  }, []);

  const handleScroll = useCallback(() => {
    const container = viewportRef.current;
    if (!container) return;
    const mid = container.scrollTop + container.clientHeight * 0.35;
    let closest = 1;
    let bestDist = Infinity;
    pageRefs.current.forEach((el, pNum) => {
      const dist = Math.abs(el.offsetTop - mid);
      if (dist < bestDist) {
        bestDist = dist;
        closest = pNum;
      }
    });
    setCurrentPage(closest);
    setPageInput(String(closest));
  }, []);

  const scrollToPage = useCallback(
    (p) => {
      const clamped = Math.min(Math.max(1, p), numPages || 1);
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      const el = pageRefs.current.get(clamped);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [numPages]
  );

  // Search
  useEffect(() => {
    if (!pdfDoc || !searchQuery.trim()) return;
    let cancelled = false;
    const q = searchQuery.trim().toLowerCase();
    const timer = setTimeout(async () => {
      const matches = [];
      for (let p = 1; p <= numPages; p++) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const tc = await page.getTextContent();
          for (const item of tc.items || []) {
            const str = item.str || '';
            if (!str || !str.toLowerCase().includes(q)) continue;
            const tx = item.transform;
            const [vx, vy] = vp.convertToViewportPoint(tx[4], tx[5]);
            const fs = Math.hypot(tx[2], tx[3]) || 12;
            matches.push({
              pageNumber: p,
              x: vx,
              y: vy - fs,
              width: item.width || str.length * fs * 0.55,
              height: fs * 1.15,
              globalIdx: matches.length,
            });
          }
        } catch {
          // ignore
        }
      }
      if (!cancelled) {
        setSearchMatches(matches);
        if (matches.length > 0) {
          setCurrentMatchIdx(0);
          scrollToPage(matches[0].pageNumber);
        } else {
          setCurrentMatchIdx(-1);
        }
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfDoc, numPages, searchQuery, scrollToPage]);

  const jumpToMatch = (delta) => {
    if (!searchMatches.length) return;
    const next = (currentMatchIdx + delta + searchMatches.length) % searchMatches.length;
    setCurrentMatchIdx(next);
    scrollToPage(searchMatches[next].pageNumber);
  };

  const handleDownload = () => {
    if (!pdfBytes) return;
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(doc?.title || 'document').replace(/\.pdf$/i, '')}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`simple-reader ${darkBackdrop ? 'dark-bg' : 'light-bg'}`}>
      {/* Normal, always-visible slim top bar */}
      <header className="simple-reader-bar">
        <div className="simple-bar-left">
          <button type="button" className="simple-btn" onClick={onBack} title="Back">
            <ArrowLeft size={18} />
          </button>
          <span className="simple-title" title={doc?.title}>
            {doc?.title || 'PDF'}
          </span>
        </div>

        <div className="simple-bar-center">
          <input
            type="text"
            className="simple-page-input"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={() => {
              const p = parseInt(pageInput, 10);
              if (!Number.isNaN(p)) scrollToPage(p);
              else setPageInput(String(currentPage));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const p = parseInt(pageInput, 10);
                if (!Number.isNaN(p)) scrollToPage(p);
              }
            }}
            aria-label="Page number"
          />
          <span className="simple-page-total">/ {numPages || 1}</span>
        </div>

        <div className="simple-bar-right">
          {searchOpen ? (
            <div className="simple-search">
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Find..."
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
                  <span className="simple-search-cnt">
                    {searchMatches.length ? `${currentMatchIdx + 1}/${searchMatches.length}` : '0'}
                  </span>
                  <button type="button" className="simple-btn sm" onClick={() => jumpToMatch(-1)}>
                    <ChevronUp size={14} />
                  </button>
                  <button type="button" className="simple-btn sm" onClick={() => jumpToMatch(1)}>
                    <ChevronDown size={14} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="simple-btn sm"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                  setSearchMatches([]);
                }}
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="simple-btn"
              onClick={() => {
                setSearchOpen(true);
                setTimeout(() => searchInputRef.current?.focus(), 0);
              }}
              title="Search"
            >
              <Search size={17} />
            </button>
          )}

          <button
            type="button"
            className="simple-btn"
            onClick={() => stepZoom(0.8)}
            title="Zoom out"
          >
            <ZoomOut size={17} />
          </button>
          <button
            type="button"
            className="simple-btn"
            onClick={handleFitWidth}
            title="Fit width"
          >
            <Maximize2 size={16} />
          </button>
          <button
            type="button"
            className="simple-btn"
            onClick={() => stepZoom(1.25)}
            title="Zoom in"
          >
            <ZoomIn size={17} />
          </button>

          <button
            type="button"
            className="simple-btn"
            onClick={() => setDarkBackdrop((d) => !d)}
            title="Toggle background"
          >
            {darkBackdrop ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button type="button" className="simple-btn hide-xs" onClick={handleDownload} title="Download PDF">
            <Download size={17} />
          </button>

          {onOpenEditor && (
            <button type="button" className="simple-edit-btn" onClick={onOpenEditor} title="Edit PDF">
              <Edit3 size={15} />
              <span>Edit</span>
            </button>
          )}
        </div>
      </header>

      {/* Tap viewport to toggle HUD (great for manga reading on phone) */}
      <main
        ref={viewportRef}
        className="simple-reader-viewport"
        onScroll={handleScroll}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {loading ? (
          <div className="simple-loading">
            <Loader2 size={28} className="spin" />
            <span>Opening PDF...</span>
          </div>
        ) : (
          <div
            ref={stackRef}
            className={`manga-pages-stack ${settings?.readerGap === 'normal' ? 'gap-normal' : ''}`}
          >
            {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
              <ReaderPage
                key={p}
                pdfDoc={pdfDoc}
                pageNumber={p}
                zoom={zoom}
                defaultBaseSize={baseSize}
                registerRef={registerPageRef}
                searchMatches={searchMatches}
                currentMatchIdx={currentMatchIdx}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
