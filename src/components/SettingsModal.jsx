import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  HardDrive,
  Monitor,
  Moon,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { applyAppTheme, DEFAULT_SETTINGS } from '../utils/settings';

const THEME_OPTIONS = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

const READER_BG_OPTIONS = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

const READER_GAP_OPTIONS = [
  { value: 'compact', label: 'Compact / Manga' },
  { value: 'normal', label: 'Standard' },
];

const SCANNER_FILTER_OPTIONS = [
  { value: 'magic', label: 'Magic Color' },
  { value: 'bw', label: 'Doc Clean (B&W)' },
  { value: 'grayscale', label: 'Grayscale' },
  { value: 'original', label: 'Original' },
];

export default function SettingsModal({ settings, onUpdateSettings, docCount = 0, onClose }) {
  const current = { ...DEFAULT_SETTINGS, ...settings };
  const [storageText, setStorageText] = useState('Calculating...');

  useEffect(() => {
    let cancelled = false;
    async function estimateStorage() {
      if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
        if (!cancelled) setStorageText('Unavailable');
        return;
      }
      try {
        const estimate = await navigator.storage.estimate();
        const usedMb = ((estimate.usage || 0) / (1024 * 1024)).toFixed(2);
        if (!cancelled) {
          setStorageText(`${usedMb} MB used`);
        }
      } catch {
        if (!cancelled) setStorageText('Unavailable');
      }
    }
    estimateStorage();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const updateField = (key, value) => {
    const next = { ...current, [key]: value };
    if (key === 'appTheme') {
      applyAppTheme(value);
    }
    onUpdateSettings?.(next);
  };

  const handleReset = () => {
    const defaults = { ...DEFAULT_SETTINGS };
    applyAppTheme(defaults.appTheme);
    onUpdateSettings?.(defaults);
  };

  return (
    <div
      className="settings-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <div className="settings-title-wrap">
            <Settings size={19} />
            <h3 id="settings-modal-title">Settings</h3>
          </div>
          <button
            type="button"
            className="settings-close-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="settings-body">
          {/* Appearance */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <Sun size={14} />
              Appearance
            </h4>
            <div className="settings-card">
              <div className="settings-row-stack">
                <div className="settings-label-group">
                  <span className="settings-label">App Theme</span>
                  <span className="settings-desc">
                    Choose Light, Dark, or follow your device system theme.
                  </span>
                </div>
                <div className="settings-segmented" role="radiogroup" aria-label="App Theme">
                  {THEME_OPTIONS.map(({ value, label, Icon }) => {
                    const active = current.appTheme === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`settings-seg-btn ${active ? 'active' : ''}`}
                        onClick={() => updateField('appTheme', value)}
                      >
                        <Icon size={14} />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* PDF & Manga Reader */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <BookOpen size={14} />
              PDF &amp; Manga Reader
            </h4>
            <div className="settings-card">
              <div className="settings-row-stack">
                <div className="settings-label-group">
                  <span className="settings-label">Default Background</span>
                  <span className="settings-desc">Canvas backdrop when opening PDFs.</span>
                </div>
                <div
                  className="settings-segmented"
                  role="radiogroup"
                  aria-label="Reader Default Background"
                >
                  {READER_BG_OPTIONS.map(({ value, label }) => {
                    const active = current.readerDefaultBg === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`settings-seg-btn ${active ? 'active' : ''}`}
                        onClick={() => updateField('readerDefaultBg', value)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-row-stack">
                <div className="settings-label-group">
                  <span className="settings-label">Page Spacing</span>
                  <span className="settings-desc">
                    Compact keeps manga &amp; webtoon panels seamless.
                  </span>
                </div>
                <div className="settings-segmented" role="radiogroup" aria-label="Page Spacing">
                  {READER_GAP_OPTIONS.map(({ value, label }) => {
                    const active = current.readerGap === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`settings-seg-btn ${active ? 'active' : ''}`}
                        onClick={() => updateField('readerGap', value)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-label-group">
                  <span className="settings-label">Keep Screen Awake</span>
                  <span className="settings-desc">
                    Prevent display sleep while reading documents.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={current.readerKeepAwake}
                  aria-label="Keep Screen Awake while reading"
                  className={`settings-switch ${current.readerKeepAwake ? 'on' : ''}`}
                  onClick={() => updateField('readerKeepAwake', !current.readerKeepAwake)}
                >
                  <span className="settings-switch-thumb" />
                </button>
              </div>
            </div>
          </section>

          {/* Document Scanner */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <Camera size={14} />
              Document Scanner
            </h4>
            <div className="settings-card">
              <div className="settings-row-stack">
                <div className="settings-label-group">
                  <span className="settings-label">Default Filter</span>
                  <span className="settings-desc">
                    Automatically applied after cropping a scanned page.
                  </span>
                </div>
                <div className="settings-chip-grid" role="radiogroup" aria-label="Default Filter">
                  {SCANNER_FILTER_OPTIONS.map(({ value, label }) => {
                    const active = current.scannerDefaultFilter === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`settings-chip-btn ${active ? 'active' : ''}`}
                        onClick={() => updateField('scannerDefaultFilter', value)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-label-group">
                  <span className="settings-label">Auto-detect document corners</span>
                  <span className="settings-desc">
                    Automatically locate page edges when opening the cropper.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={current.scannerAutoDetect}
                  aria-label="Auto-detect document corners"
                  className={`settings-switch ${current.scannerAutoDetect ? 'on' : ''}`}
                  onClick={() => updateField('scannerAutoDetect', !current.scannerAutoDetect)}
                >
                  <span className="settings-switch-thumb" />
                </button>
              </div>
            </div>
          </section>

          {/* Storage & Privacy */}
          <section className="settings-section">
            <h4 className="settings-section-title">
              <HardDrive size={14} />
              Storage &amp; Privacy
            </h4>
            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-label-group">
                  <span className="settings-label">Local Storage</span>
                  <span className="settings-desc">
                    {docCount} {docCount === 1 ? 'document' : 'documents'} saved on device
                  </span>
                </div>
                <span className="settings-label">{storageText}</span>
              </div>
            </div>

            <div className="settings-privacy-banner">
              <ShieldCheck size={18} style={{ flexShrink: 0 }} />
              <span>100% Local &amp; Offline — Zero Cloud Uploads</span>
            </div>

            <div className="settings-footer-row">
              <button type="button" className="settings-reset-btn" onClick={handleReset}>
                <RotateCcw size={14} />
                Reset Settings to Default
              </button>
              <span className="settings-version">FolioPDF v1.0.0</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
