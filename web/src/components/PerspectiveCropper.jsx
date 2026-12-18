import React, { useEffect, useRef, useState } from 'react';
import { RotateCw, Maximize2, Check, X, Sparkles } from 'lucide-react';
import {
  rotateImage,
  warpPerspective,
  detectDocumentCorners,
} from '../utils/scannerEngine';

const DEFAULT_CORNERS = [
  { x: 0.08, y: 0.08 }, // TL
  { x: 0.92, y: 0.08 }, // TR
  { x: 0.92, y: 0.92 }, // BR
  { x: 0.08, y: 0.92 }, // BL
];

const FULL_CORNERS = [
  { x: 0.0, y: 0.0 },
  { x: 1.0, y: 0.0 },
  { x: 1.0, y: 1.0 },
  { x: 0.0, y: 1.0 },
];

const LOUPE_SIZE = 96;

export default function PerspectiveCropper({ imageSrc, onConfirm, onCancel }) {
  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const loupeCanvasRef = useRef(null);

  const [workingSrc, setWorkingSrc] = useState(imageSrc);
  const [corners, setCorners] = useState(DEFAULT_CORNERS);
  const [draggingIdx, setDraggingIdx] = useState(null);
  const [detecting, setDetecting] = useState(false);
  const [processing, setProcessing] = useState(false);

  async function runAutoDetect(src, isCancelled = () => false) {
    setDetecting(true);
    try {
      const detected = await detectDocumentCorners(src);
      if (!isCancelled() && Array.isArray(detected) && detected.length === 4) {
        setCorners(detected);
      }
    } finally {
      if (!isCancelled()) {
        setDetecting(false);
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    setWorkingSrc(imageSrc);
    setCorners(DEFAULT_CORNERS);
    runAutoDetect(imageSrc, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  useEffect(() => {
    if (draggingIdx === null) return;
    const canvas = loupeCanvasRef.current;
    const img = imgRef.current;
    const container = containerRef.current;
    if (!canvas || !img || !container || !img.naturalWidth) return;

    const rect = container.getBoundingClientRect();
    if (!rect.width) return;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

    const c = corners[draggingIdx];
    const cx = c.x * img.naturalWidth;
    const cy = c.y * img.naturalHeight;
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
  }, [draggingIdx, corners, workingSrc]);

  function updateCornerFromPointer(clientX, clientY, idx) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    setCorners((prev) => prev.map((c, i) => (i === idx ? { x, y } : c)));
  }

  function handlePointerMove(e) {
    if (draggingIdx === null) return;
    updateCornerFromPointer(e.clientX, e.clientY, draggingIdx);
  }

  function handlePointerUp() {
    setDraggingIdx(null);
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

  async function handleConfirm() {
    setProcessing(true);
    try {
      const warped = await warpPerspective(workingSrc, corners);
      onConfirm(warped);
    } finally {
      setProcessing(false);
    }
  }

  const polyPoints = corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ');
  const activeCorner = draggingIdx !== null ? corners[draggingIdx] : null;
  const loupeBelow = activeCorner ? activeCorner.y < 0.25 : false;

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
            <h3>Adjust Page Corners</h3>
            <small>
              {detecting
                ? 'Detecting page...'
                : 'Drag the 4 handles to align document edges'}
            </small>
          </div>
          <button
            className="btn-accent"
            onClick={handleConfirm}
            disabled={processing || detecting}
          >
            <Check size={16} /> {processing ? 'Cropping...' : 'Next'}
          </button>
        </div>

        <div className="cropper-stage">
          <div className="cropper-image-wrap" ref={containerRef}>
            <img ref={imgRef} src={workingSrc} alt="Crop target" draggable={false} />
            <svg className="cropper-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polygon points={polyPoints} className="crop-polygon" />
            </svg>

            {detecting && (
              <div className="cropper-detecting-pill">Detecting page...</div>
            )}

            {corners.map((c, idx) => (
              <div
                key={idx}
                className={`crop-handle ${draggingIdx === idx ? 'active' : ''}`}
                style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDraggingIdx(idx);
                }}
              />
            ))}

            {activeCorner && (
              <div
                className={`crop-loupe ${loupeBelow ? 'below' : 'above'}`}
                style={{
                  left: `${activeCorner.x * 100}%`,
                  top: `${activeCorner.y * 100}%`,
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

        <div className="cropper-toolbar">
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
            onClick={() => setCorners(FULL_CORNERS)}
            disabled={processing || detecting}
          >
            <Maximize2 size={16} /> Full Image
          </button>
        </div>
      </div>
    </div>
  );
}
