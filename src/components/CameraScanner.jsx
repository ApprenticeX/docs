import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Grid,
  RefreshCw,
  Check,
  X,
  FileText,
  CreditCard,
  Layers,
  Sparkles,
  Zap,
  ZapOff,
} from 'lucide-react';

const SCAN_MODES = [
  { id: 'doc', label: 'Document', icon: FileText },
  { id: 'id', label: 'ID Card', icon: CreditCard },
  { id: 'batch', label: 'Multi-Page', icon: Layers },
];

export default function CameraScanner({
  queuedCount = 0,
  onCaptureSingle,
  onCaptureBatch,
  onFinishSession,
  onClose,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [mode, setMode] = useState(queuedCount > 0 ? 'batch' : 'doc');
  const [facingMode, setFacingMode] = useState('environment');
  const [showGrid, setShowGrid] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      setCameraError('');
      setCameraReady(false);
      setTorchOn(false);
      setTorchSupported(false);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API is unavailable in this browser context. Use Upload Image or Try Sample.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        const caps = videoTrack?.getCapabilities?.();
        if (caps && 'torch' in caps && caps.torch) {
          setTorchSupported(true);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch (err) {
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access or upload an image below.'
            : 'No active camera detected. You can upload an image or test with our Sample Document.'
        );
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [facingMode]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  function handleSnap() {
    if (!videoRef.current || !cameraReady) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    onCaptureSingle(dataUrl, mode);
  }

  function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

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
        onCaptureSingle(urls[0], mode);
      } else {
        onCaptureBatch(urls);
      }
    });
    e.target.value = '';
  }

  function handleUseSample() {
    onCaptureSingle('/assets/doc_demo.jpg', mode);
  }

  return (
    <div className="scanner-overlay">
      <div className="scanner-topbar">
        <button className="icon-btn-dark" onClick={onClose} title="Close Camera">
          <X size={20} />
        </button>
        <div className="scanner-title">
          <span>
            {queuedCount > 0 ? `Scanning Page ${queuedCount + 1}` : 'Smart Page Scanner'}
          </span>
        </div>
        <div className="scanner-top-actions">
          <button
            className={`icon-btn-dark ${torchOn ? 'active' : ''}`}
            onClick={toggleTorch}
            disabled={!torchSupported}
            title={torchSupported ? 'Toggle Flashlight' : 'Flashlight unavailable on this camera'}
            style={{ opacity: torchSupported ? 1 : 0.4 }}
          >
            {torchOn ? <Zap size={18} /> : <ZapOff size={18} />}
          </button>
          <button
            className={`icon-btn-dark ${showGrid ? 'active' : ''}`}
            onClick={() => setShowGrid((g) => !g)}
            title="Toggle Alignment Grid"
          >
            <Grid size={18} />
          </button>
          <button
            className="icon-btn-dark"
            onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
            title="Switch Camera"
          >
            <RefreshCw size={18} />
          </button>
        </div>
      </div>

      <div className="scanner-viewport">
        {!cameraError ? (
          <>
            <video ref={videoRef} playsInline muted className="scanner-video" />
            {showGrid && (
              <div className={`scanner-grid ${mode === 'id' ? 'id-frame' : ''}`}>
                <div className="corner tl" />
                <div className="corner tr" />
                <div className="corner bl" />
                <div className="corner br" />
              </div>
            )}
          </>
        ) : (
          <div className="camera-fallback">
            <Camera size={48} className="fallback-icon" />
            <h3>Camera Preview Unavailable</h3>
            <p>{cameraError}</p>
            <div className="fallback-actions">
              <button className="btn-primary" onClick={() => fileInputRef.current?.click()}>
                <Upload size={16} /> Upload Page Image
              </button>
              <button className="btn-secondary-dark" onClick={handleUseSample}>
                <Sparkles size={16} /> Try Sample Document
              </button>
            </div>
          </div>
        )}
      </div>

      {queuedCount > 0 && (
        <div className="batch-strip">
          <span className="muted-text" style={{ color: '#e2e8f0' }}>
            {queuedCount} page{queuedCount > 1 ? 's' : ''} captured in this document
          </span>
          <button className="btn-accent" onClick={onFinishSession}>
            <Check size={16} /> Finish & Enhance ({queuedCount})
          </button>
        </div>
      )}

      <div className="scanner-controls">
        <div className="mode-pills">
          {SCAN_MODES.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                className={`mode-pill ${mode === m.id ? 'active' : ''}`}
                onClick={() => setMode(m.id)}
              >
                <Icon size={14} />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="shutter-row">
          <button className="side-action-btn" onClick={() => fileInputRef.current?.click()}>
            <Upload size={20} />
            <span>Import</span>
          </button>

          <button
            className="shutter-btn"
            onClick={handleSnap}
            disabled={!cameraReady}
            title="Capture Page"
          >
            <div className="shutter-inner" />
          </button>

          <button className="side-action-btn" onClick={handleUseSample}>
            <Sparkles size={20} />
            <span>Sample</span>
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={handleFileUpload}
      />
    </div>
  );
}
