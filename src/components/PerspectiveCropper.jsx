import React, { useEffect, useRef, useState } from 'react';
import { RotateCw, Maximize2, Check, X, Sparkles, Spline } from 'lucide-react';
import {
  rotateImage,
  warpPerspective,
  warpMorphedQuad,
  detectDocumentMesh,
} from '../utils/scannerEngine';

const DEFAULT_CORNERS = [
  { x: 0.08, y: 0.08 }, // TL
  { x: 0.92, y: 0.08 }, // TR
  { x: 0.92, y: 0.92 }, // BR
  { x: 0.08, y: 0.92 }, // BL
];

function defaultEdgePoints(c) {
  return [
    [{ x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 }], // Top: TL -> TR
    [{ x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 }], // Right: TR -> BR
    [{ x: (c[3].x + c[2].x) / 2, y: (c[3].y + c[2].y) / 2 }], // Bottom: BL -> BR
    [{ x: (c[0].x + c[3].x) / 2, y: (c[0].y + c[3].y) / 2 }], // Left: TL -> BL
  ];
}

const FULL_CORNERS = [
  { x: 0.0, y: 0.0 },
  { x: 1.0, y: 0.0 },
  { x: 1.0, y: 1.0 },
  { x: 0.0, y: 1.0 },
];

const LOUPE_SIZE = 96;

function distPointToSeg(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { dist: Math.hypot(p.x - a.x, p.y - a.y), proj: a };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { dist: Math.hypot(p.x - proj.x, p.y - proj.y), proj };
}

export default function PerspectiveCropper({
  imageSrc,
  queuedCount = 0,
  onConfirm,
  onConfirmAndNext,
  onCancel,
}) {
  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const loupeCanvasRef = useRef(null);

  const [workingSrc, setWorkingSrc] = useState(imageSrc);
  const [corners, setCorners] = useState(DEFAULT_CORNERS);
  // 4 arrays of interior bend points: [top, right, bottom, left]
  const [edgePoints, setEdgePoints] = useState(() => defaultEdgePoints(DEFAULT_CORNERS));
  const [morphMode, setMorphMode] = useState(true);
  // dragTarget: { type: 'corner', idx } | { type: 'edge', edgeIdx, ptIdx } | null
  const [dragTarget, setDragTarget] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const [processing, setProcessing] = useState(false);

  async function runAutoDetect(src, isCancelled = () => false) {
    setDetecting(true);
    try {
      const mesh = await detectDocumentMesh(src);
      if (!isCancelled() && mesh?.corners?.length === 4) {
        setCorners(mesh.corners);
        if (mesh.midpoints?.length === 4) {
          setEdgePoints([
            [mesh.midpoints[0]],
            [mesh.midpoints[1]],
            [mesh.midpoints[2]],
            [mesh.midpoints[3]],
          ]);
        } else {
          setEdgePoints(defaultEdgePoints(mesh.corners));
        }
      }
    } finally {
      if (!isCancelled()) setDetecting(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setWorkingSrc(imageSrc);
    setCorners(DEFAULT_CORNERS);
    setEdgePoints(defaultEdgePoints(DEFAULT_CORNERS));
    runAutoDetect(imageSrc, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  const activePoint =
    dragTarget === null
      ? null
      : dragTarget.type === 'corner'
      ? corners[dragTarget.idx]
      : edgePoints[dragTarget.edgeIdx]?.[dragTarget.ptIdx] || null;

  useEffect(() => {
    if (!activePoint) return;
    const canvas = loupeCanvasRef.current;
    const img = imgRef.current;
    const container = containerRef.current;
    if (!canvas || !img || !container || !img.naturalWidth) return;

    const rect = container.getBoundingClientRect();
    if (!rect.width) return;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

    const cx = activePoint.x * img.naturalWidth;
    const cy = activePoint.y * img.naturalHeight;
    const srcSize = Math.max(24, (LOUPE_SIZE / 2) * (img.naturalWidth / rect.width));
    const half = srcSize / 2;

    const sx0 = cx - half;
    const sy0 = cy - half;
    const csx0 = Math.max(0, sx0);
    const csy0 = Math.max(0, sy0);
    const csx1 = Math.min(img.naturalWidth, cx + half);
    const csy1 = Math.min(img.naturalHeight, cy + half);

    if (csx1 > csx0 && csy1 > csy0) {
      const scale = LOUPE_SIZE / srcSize;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        img,
        csx0,
        csy0,
        csx1 - csx0,
        csy1 - csy0,
        (csx0 - sx0) * scale,
        (csy0 - sy0) * scale,
        (csx1 - csx0) * scale,
        (csy1 - csy0) * scale
      );
    }
  }, [activePoint, workingSrc]);

  function getEdgeChain(edgeIdx) {
    if (edgeIdx === 0) return [corners[0], ...edgePoints[0], corners[1]];
    if (edgeIdx === 1) return [corners[1], ...edgePoints[1], corners[2]];
    if (edgeIdx === 2) return [corners[3], ...edgePoints[2], corners[2]];
    return [corners[0], ...edgePoints[3], corners[3]];
  }

  function handlePointerMove(e) {
    if (!dragTarget) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (dragTarget.type === 'corner') {
      setCorners((prev) => prev.map((c, i) => (i === dragTarget.idx ? { x, y } : c)));
    } else {
      setEdgePoints((prev) =>
        prev.map((arr, ei) =>
          ei === dragTarget.edgeIdx
            ? arr.map((pt, pi) => (pi === dragTarget.ptIdx ? { x, y } : pt))
            : arr
        )
      );
    }
  }

  function handlePointerUp() {
    setDragTarget(null);
  }

  // Click anywhere near an edge in Morph mode to insert a new bend point right there (MS Paint style)
  function handleStageClick(e) {
    if (!morphMode || dragTarget) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clickPt = {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };

    let bestEdge = -1;
    let bestSegIdx = 0;
    let bestDist = Infinity;
    let bestProj = clickPt;

    for (let ei = 0; ei < 4; ei++) {
      const chain = getEdgeChain(ei);
      for (let si = 0; si < chain.length - 1; si++) {
        const { dist, proj } = distPointToSeg(clickPt, chain[si], chain[si + 1]);
        if (dist < bestDist) {
          bestDist = dist;
          bestEdge = ei;
          bestSegIdx = si;
          bestProj = proj;
        }
      }
    }

    // Only insert if clicked within ~22px of an edge line
    if (bestEdge !== -1 && bestDist * Math.max(rect.width, rect.height) < 24) {
      setEdgePoints((prev) =>
        prev.map((arr, ei) => {
          if (ei !== bestEdge) return arr;
          const next = [...arr];
          next.splice(bestSegIdx, 0, bestProj);
          return next;
        })
      );
    }
  }

  function removeEdgePoint(edgeIdx, ptIdx, e) {
    e.preventDefault();
    e.stopPropagation();
    setEdgePoints((prev) =>
      prev.map((arr, ei) => (ei === edgeIdx ? arr.filter((_, pi) => pi !== ptIdx) : arr))
    );
  }

  async function handleRotate() {
    setProcessing(true);
    try {
      const rotated = await rotateImage(workingSrc, 90);
      setWorkingSrc(rotated);
      await runAutoDetect(rotated);
    } finally {
      setProcessing(false);
    }
  }

  async function handleConfirm(addMore = false) {
    setProcessing(true);
    try {
      const warped = morphMode
        ? await warpMorphedQuad(workingSrc, corners, edgePoints)
        : await warpPerspective(workingSrc, corners);
      if (addMore && onConfirmAndNext) {
        onConfirmAndNext(warped);
      } else {
        onConfirm(warped);
      }
    } finally {
      setProcessing(false);
    }
  }

  // Build closed SVG polygon path around TL -> Top -> TR -> Right -> BR -> Bottom(rev) -> BL -> Left(rev)
  const fullLoop = morphMode
    ? [
        corners[0],
        ...edgePoints[0],
        corners[1],
        ...edgePoints[1],
        corners[2],
        ...[...edgePoints[2]].reverse(),
        corners[3],
        ...[...edgePoints[3]].reverse(),
      ]
    : corners;

  const svgPath =
    fullLoop
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x * 100} ${p.y * 100}`)
      .join(' ') + ' Z';

  const loupeBelow = activePoint ? activePoint.y < 0.25 : false;

  return (
    <div
      className="modal-backdrop dark"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="cropper-shell">
        <div className="cropper-header">
          <button className="icon-btn-dark" onClick={onCancel}>
            <X size={20} />
          </button>
          <div>
            <h3>{morphMode ? 'Morph & Flatten Page' : 'Adjust Page Corners'}</h3>
            <small>
              {detecting
                ? 'Detecting page edges...'
                : morphMode
                ? 'Drag dots to bend sides • Click any edge to add a bend • Double-click dot to remove'
                : 'Drag the 4 corners to align document edges'}
            </small>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onConfirmAndNext && (
              <button
                className="btn-secondary-dark"
                onClick={() => handleConfirm(true)}
                disabled={processing || detecting}
              >
                + Next Page
              </button>
            )}
            <button
              className="btn-accent"
              onClick={() => handleConfirm(false)}
              disabled={processing || detecting}
            >
              <Check size={16} />{' '}
              {processing
                ? 'Flattening...'
                : queuedCount > 0
                ? `Done (${queuedCount + 1})`
                : 'Done'}
            </button>
          </div>
        </div>

        <div className="cropper-stage">
          <div className="cropper-image-wrap" ref={containerRef} onClick={handleStageClick}>
            <img ref={imgRef} src={workingSrc} alt="Crop target" draggable={false} />
            <svg className="cropper-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d={svgPath} className="crop-polygon" />
            </svg>

            {detecting && (
              <div className="cropper-detecting-pill">Detecting page...</div>
            )}

            {corners.map((c, idx) => (
              <div
                key={`c-${idx}`}
                className={`crop-handle ${
                  dragTarget?.type === 'corner' && dragTarget.idx === idx ? 'active' : ''
                }`}
                style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDragTarget({ type: 'corner', idx });
                }}
              />
            ))}

            {morphMode &&
              edgePoints.map((arr, ei) =>
                arr.map((pt, pi) => (
                  <div
                    key={`e-${ei}-${pi}`}
                    className={`crop-handle-mid ${
                      dragTarget?.type === 'edge' &&
                      dragTarget.edgeIdx === ei &&
                      dragTarget.ptIdx === pi
                        ? 'active'
                        : ''
                    }`}
                    style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                    title="Drag to bend • Double-click to remove"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => removeEdgePoint(ei, pi, e)}
                    onContextMenu={(e) => removeEdgePoint(ei, pi, e)}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      setDragTarget({ type: 'edge', edgeIdx: ei, ptIdx: pi });
                    }}
                  />
                ))
              )}

            {activePoint && (
              <div
                className={`crop-loupe ${loupeBelow ? 'below' : 'above'}`}
                style={{
                  left: `${activePoint.x * 100}%`,
                  top: `${activePoint.y * 100}%`,
                }}
              >
                <canvas
                  ref={loupeCanvasRef}
                  width={LOUPE_SIZE}
                  height={LOUPE_SIZE}
                  className="crop-loupe-canvas"
                />
                <div className="crop-loupe-crosshair" />
              </div>
            )}
          </div>
        </div>

        <div className="cropper-toolbar" style={{ flexWrap: 'wrap' }}>
          <button
            className={`tool-chip-dark ${morphMode ? 'active-chip' : ''}`}
            onClick={() => setMorphMode((v) => !v)}
          >
            <Spline size={16} /> {morphMode ? 'Morph Edges' : '4-Pt Flat'}
          </button>
          <button
            className="tool-chip-dark"
            onClick={handleRotate}
            disabled={processing || detecting}
          >
            <RotateCw size={16} /> Rotate 90°
          </button>
          <button
            className="tool-chip-dark"
            onClick={() => runAutoDetect(workingSrc)}
            disabled={processing || detecting}
          >
            <Sparkles size={16} /> Auto Detect
          </button>
          <button
            className="tool-chip-dark"
            onClick={() => {
              setCorners(FULL_CORNERS);
              setEdgePoints(defaultEdgePoints(FULL_CORNERS));
            }}
          >
            <Maximize2 size={16} /> Full Image
          </button>
        </div>
      </div>
    </div>
  );
}
