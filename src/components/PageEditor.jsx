import React, { useEffect, useState } from 'react';
import {
  RotateCw,
  PenTool,
  Check,
  X,
  Sliders,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  FILTER_PRESETS,
  applyScanFilter,
  rotateImage,
  stampSignatureOnImage,
} from '../utils/scannerEngine';
import SignatureModal from './SignatureModal';

export default function PageEditor({
  page,
  savedSignatures,
  onSaveSignature,
  onSavePage,
  onCancel,
}) {
  const [baseUrl, setBaseUrl] = useState(page.originalUrl);
  const [previewUrl, setPreviewUrl] = useState(page.editedUrl || page.originalUrl);
  const [filter, setFilter] = useState(page.filter || 'magic');
  const [brightness, setBrightness] = useState(page.brightness || 0);
  const [contrast, setContrast] = useState(page.contrast || 0);
  const [whiteCutoff, setWhiteCutoff] = useState(page.whiteCutoff ?? 198);
  const [sharpness, setSharpness] = useState(page.sharpness ?? 0.4);
  const [vibrance, setVibrance] = useState(page.vibrance ?? 1.3);
  const [bwSensitivity, setBwSensitivity] = useState(page.bwSensitivity ?? 0.24);
  const [activeTab, setActiveTab] = useState('filters'); // 'filters' | 'adjust'
  const [showSigModal, setShowSigModal] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProcessing(true);
    applyScanFilter(baseUrl, filter, brightness, contrast, {
      whiteCutoff,
      sharpness,
      vibrance,
      bwSensitivity,
    })
      .then((res) => {
        if (!cancelled) setPreviewUrl(res);
      })
      .finally(() => {
        if (!cancelled) setProcessing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [baseUrl, filter, brightness, contrast, whiteCutoff, sharpness, vibrance, bwSensitivity]);

  async function handleRotate() {
    setProcessing(true);
    try {
      const rotated = await rotateImage(baseUrl, 90);
      setBaseUrl(rotated);
    } finally {
      setProcessing(false);
    }
  }

  async function handleApplySignature(sigDataUrl) {
    setShowSigModal(false);
    setProcessing(true);
    try {
      const stamped = await stampSignatureOnImage(baseUrl, sigDataUrl, {
        x: 0.6,
        y: 0.78,
        width: 0.3,
      });
      setBaseUrl(stamped);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="modal-backdrop dark">
      <div className="editor-shell">
        <div className="cropper-header">
          <button className="icon-btn-dark" onClick={onCancel}>
            <X size={20} />
          </button>
          <div>
            <h3>Enhance & Edit Page</h3>
            <small>{processing ? 'Enhancing document...' : 'Ready'}</small>
          </div>
          <button
            className="btn-accent"
            disabled={processing}
            onClick={() =>
              onSavePage({
                ...page,
                originalUrl: baseUrl,
                editedUrl: previewUrl,
                filter,
                brightness,
                contrast,
                whiteCutoff,
                sharpness,
                vibrance,
                bwSensitivity,
              })
            }
          >
            <Check size={16} /> Save Page
          </button>
        </div>

        <div className="editor-body">
          <div className="editor-preview-pane">
            <img
              src={previewUrl}
              alt="Page preview"
              className={`editor-preview-img ${processing ? 'is-loading' : ''}`}
            />
            {processing && (
              <div className="editor-loading-badge">
                <Loader2 size={16} className="spin" />
                <span>Applying enhancement...</span>
              </div>
            )}
          </div>

          <div className="editor-side-panel">
            <div className="editor-tabs">
              <button
                className={activeTab === 'filters' ? 'active' : ''}
                onClick={() => setActiveTab('filters')}
              >
                <Sparkles size={15} /> Filters
              </button>
              <button
                className={activeTab === 'adjust' ? 'active' : ''}
                onClick={() => setActiveTab('adjust')}
              >
                <Sliders size={15} /> Adjust
              </button>
            </div>

            {activeTab === 'filters' && (
              <div className="filter-grid">
                {FILTER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className={`filter-card ${filter === p.id ? 'active' : ''}`}
                    onClick={() => setFilter(p.id)}
                  >
                    <div className={`filter-swatch swatch-${p.id}`} />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'adjust' && (
              <div className="adjust-panel">
                <label className="slider-row">
                  <div>
                    <span>Brightness</span>
                    <strong>{brightness}</strong>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                  />
                </label>

                <label className="slider-row">
                  <div>
                    <span>Contrast / Ink Depth</span>
                    <strong>{contrast}</strong>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                  />
                </label>

                {filter === 'magic' && (
                  <>
                    <label className="slider-row">
                      <div>
                        <span>Paper White Cutoff</span>
                        <strong>{whiteCutoff}</strong>
                      </div>
                      <input
                        type="range"
                        min={155}
                        max={230}
                        value={whiteCutoff}
                        onChange={(e) => setWhiteCutoff(Number(e.target.value))}
                      />
                    </label>

                    <label className="slider-row">
                      <div>
                        <span>Ink Vibrancy</span>
                        <strong>{vibrance.toFixed(2)}×</strong>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={2.0}
                        step={0.05}
                        value={vibrance}
                        onChange={(e) => setVibrance(Number(e.target.value))}
                      />
                    </label>
                  </>
                )}

                {filter === 'bw' && (
                  <label className="slider-row">
                    <div>
                      <span>B&amp;W Sensitivity</span>
                      <strong>{bwSensitivity.toFixed(2)}</strong>
                    </div>
                    <input
                      type="range"
                      min={0.08}
                      max={0.45}
                      step={0.01}
                      value={bwSensitivity}
                      onChange={(e) => setBwSensitivity(Number(e.target.value))}
                    />
                  </label>
                )}

                {(filter === 'magic' || filter === 'grayscale') && (
                  <label className="slider-row">
                    <div>
                      <span>Sharpness</span>
                      <strong>{Math.round(sharpness * 100)}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sharpness}
                      onChange={(e) => setSharpness(Number(e.target.value))}
                    />
                  </label>
                )}

                <button
                  className="btn-secondary-dark full-w"
                  onClick={() => {
                    setBrightness(0);
                    setContrast(0);
                    setWhiteCutoff(198);
                    setSharpness(0.4);
                    setVibrance(1.3);
                    setBwSensitivity(0.24);
                  }}
                >
                  Reset All
                </button>
              </div>
            )}

            <div className="editor-quick-actions">
              <button className="tool-chip-dark" onClick={handleRotate} disabled={processing}>
                <RotateCw size={15} /> Rotate 90°
              </button>
              <button
                className="tool-chip-dark"
                onClick={() => setShowSigModal(true)}
                disabled={processing}
              >
                <PenTool size={15} /> Add Signature
              </button>
            </div>
          </div>
        </div>
      </div>

      {showSigModal && (
        <SignatureModal
          savedSignatures={savedSignatures}
          onSaveSignature={onSaveSignature}
          onApplySignature={handleApplySignature}
          onClose={() => setShowSigModal(false)}
        />
      )}
    </div>
  );
}
