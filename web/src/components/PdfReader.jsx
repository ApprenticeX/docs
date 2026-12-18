import React, { useState, useEffect, useRef, useCallback } from 'react';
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

function ReaderPage({ pdfDoc, pageNumber, zoom, registerRef, searchMatches, currentMatchIdx }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [renderedSize, setRenderedSize] = useState(null);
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

  // Measure this specific page's natural aspect ratio immediately
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    pdfDoc.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const vp = page.getViewport({ scale: zoom });
      setRenderedSize((prev) =>
        prev && Math.abs(prev.width - vp.width) < 0.5 && Math.abs(prev.height - vp.height) < 0.5
          ? prev
          : { width: vp.width, height: vp.height }
      );
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoom]);

  useEffect(() => {
    if (!pdfDoc || !isVisible || !canvasRef.current) return;
    let cancelled = false;
    renderPdfPage(pdfDoc, pageNumber, canvasRef.current, zoom)
      .then((res) => {
        if (!cancelled && res?.viewport) {
          setRenderedSize({ width: res.viewport.width, height: res.viewport.height });
        }
      })
      .catch((err) => {
        if (!cancelled) console.error(`Error rendering page ${pageNumber}:`, err);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, zoom, isVisible]);

  const displaySize = renderedSize || { width: 320, height: 450 };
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
  onBack,
  onOpenEditor,
}) {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [zoom, setZoom] = useState(1.0);
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const [darkBackdrop, setDarkBackdrop] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(-1);
  const [loading, setLoading] = useState(true);

  const viewportRef = useRef(null);
  const pageRefs = useRef(new Map());
  const searchInputRef = useRef(null);
  const pinchRef = useRef(null);

  const computeIdealZoom = useCallback((vpWidth) => {
    const el = viewportRef.current;
    if (!el || !vpWidth) return 1.0;
    const isMobile = window.innerWidth <= 768;
    const availW = Math.max(200, el.clientWidth - (isMobile ? 8 : 48));
    const targetW = isMobile ? availW : Math.min(860, availW);
    return Number(Math.min(2.5, Math.max(0.05, targetW / vpWidth)).toFixed(3));
  }, []);

  const stepZoom = useCallback((factor) => {
    setZoom((z) => Number(Math.min(4.0, Math.max(0.05, z * factor)).toFixed(3)));
  }, []);

  const handleTouchStart = useCallback((e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startZoom: zoom };
    }
  }, [zoom]);

  const handleTouchMove = useCallback((e) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchRef.current.dist > 10) {
        const next = pinchRef.current.startZoom * (dist / pinchRef.current.dist);
        setZoom(Number(Math.min(4.0, Math.max(0.05, next)).toFixed(3)));
      }
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    pinchRef.current = null;
  }, []);

  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    loadPdfDocument(pdfBytes)
      .then(async ({ pdfDoc: loaded, numPages: count }) => {
        if (cancelled) return;
        const firstPage = await loaded.getPage(1);
        const vp1 = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;
        setPdfDoc(loaded);
        setNumPages(count);
        setCurrentPage(1);
        setPageInput('1');
        setBaseSize({ width: vp1.width, height: vp1.height });
        setZoom(computeIdealZoom(vp1.width));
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
            onClick={() => setZoom(computeIdealZoom(baseSize.width))}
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
            className="simple-btn hide-xs"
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
      >
        {loading ? (
          <div className="simple-loading">
            <Loader2 size={28} className="spin" />
            <span>Opening PDF...</span>
          </div>
        ) : (
          <div className="manga-pages-stack">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
              <ReaderPage
                key={p}
                pdfDoc={pdfDoc}
                pageNumber={p}
                zoom={zoom}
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
