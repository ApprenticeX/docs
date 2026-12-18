import React, { useEffect, useRef, useState } from 'react';
import { PenTool, Type, Trash2, Check, X } from 'lucide-react';

const SIGNATURE_FONTS = [
  { id: 'SigAmanda', label: 'Amanda' },
  { id: 'SigArty', label: 'Arty' },
  { id: 'SigBestlife', label: 'Bestlife' },
  { id: 'SigDelafield', label: 'Delafield' },
  { id: 'SigBellandha', label: 'Bellandha' },
];

const PEN_COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#047857'];

export default function SignatureModal({ savedSignatures = [], onSaveSignature, onApplySignature, onClose }) {
  const [tab, setTab] = useState('draw'); // 'draw' | 'type' | 'saved'
  const [penColor, setPenColor] = useState('#0f172a');
  const [penSize, setPenSize] = useState(3);
  const [typedText, setTypedText] = useState('Alex Morgan');
  const [selectedFont, setSelectedFont] = useState(SIGNATURE_FONTS[0].id);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (tab !== 'draw' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, [tab]);

  function getPoint(e) {
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function startDraw(e) {
    drawingRef.current = true;
    const ctx = canvasRef.current.getContext('2d');
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function moveDraw(e) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function endDraw() {
    drawingRef.current = false;
  }

  function clearCanvas() {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  }

  function generateTypedSignatureDataUrl() {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 220;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = penColor;
    ctx.font = `76px "${selectedFont}", cursive`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedText || 'Signature', c.width / 2, c.height / 2);
    return c.toDataURL('image/png');
  }

  function handleConfirm() {
    let dataUrl = '';
    if (tab === 'draw') {
      dataUrl = canvasRef.current.toDataURL('image/png');
    } else if (tab === 'type') {
      dataUrl = generateTypedSignatureDataUrl();
    }
    if (!dataUrl) return;
    onSaveSignature?.(dataUrl);
    onApplySignature(dataUrl);
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card sig-modal">
        <div className="modal-header">
          <h3>Signature Studio</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sig-tabs">
          <button className={tab === 'draw' ? 'active' : ''} onClick={() => setTab('draw')}>
            <PenTool size={15} /> Draw
          </button>
          <button className={tab === 'type' ? 'active' : ''} onClick={() => setTab('type')}>
            <Type size={15} /> Type (Fonts)
          </button>
          {savedSignatures.length > 0 && (
            <button className={tab === 'saved' ? 'active' : ''} onClick={() => setTab('saved')}>
              Saved ({savedSignatures.length})
            </button>
          )}
        </div>

        {tab === 'draw' && (
          <div className="sig-body">
            <div className="sig-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={640}
                height={240}
                className="sig-canvas"
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
              />
              <span className="sig-hint">Sign above using mouse or touch</span>
            </div>
            <div className="sig-controls">
              <div className="color-dots">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`color-dot ${penColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setPenColor(c)}
                  />
                ))}
              </div>
              <label className="range-inline">
                <span>Stroke</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={penSize}
                  onChange={(e) => setPenSize(Number(e.target.value))}
                />
              </label>
              <button className="btn-ghost" onClick={clearCanvas}>
                <Trash2 size={15} /> Clear
              </button>
            </div>
          </div>
        )}

        {tab === 'type' && (
          <div className="sig-body">
            <input
              type="text"
              className="text-input"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Type your name..."
            />
            <div className="sig-preview-box" style={{ fontFamily: `"${selectedFont}", cursive`, color: penColor }}>
              {typedText || 'Signature'}
            </div>
            <div className="font-pills">
              {SIGNATURE_FONTS.map((f) => (
                <button
                  key={f.id}
                  className={`font-pill ${selectedFont === f.id ? 'active' : ''}`}
                  style={{ fontFamily: `"${f.id}", cursive` }}
                  onClick={() => setSelectedFont(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="color-dots">
              {PEN_COLORS.map((c) => (
                <button
                  key={c}
                  className={`color-dot ${penColor === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setPenColor(c)}
                />
              ))}
            </div>
          </div>
        )}

        {tab === 'saved' && (
          <div className="saved-sigs-grid">
            {savedSignatures.map((sig, i) => (
              <button key={i} className="saved-sig-item" onClick={() => onApplySignature(sig)}>
                <img src={sig} alt={`Signature ${i + 1}`} />
              </button>
            ))}
          </div>
        )}

        {tab !== 'saved' && (
          <div className="modal-footer">
            <button className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary" onClick={handleConfirm}>
              <Check size={16} /> Stamp on Page
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
