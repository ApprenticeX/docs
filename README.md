# FolioPDF

**FolioPDF** is a 100% local, privacy-first **PDF Reader, PDF Editor, and Document Scanner** built with **React + Vite** and wrapped for Android with **Capacitor** (`android/`).

All PDF rendering, in-place text editing, annotations, image enhancement, signature stamping, storage (`localStorage` + `IndexedDB`), and PDF exports run strictly on-device with **zero cloud uploads and zero telemetry**.

---

## Features

### 1. Distraction-Free PDF & Manga Reader
- **Continuous Vertical Scroll** with lazy `IntersectionObserver` rendering for fast performance on multi-page PDFs and manga chapters.
- **60fps Pinch-to-Zoom & Focal Anchoring** — smooth GPU-transformed pinch zoom that zooms where your fingers are, with backing-store caps so high zoom never blacks out on mobile.
- **Fit-to-Width Centering** — adapts naturally to both portrait pages and wide horizontal double-page manga spreads.
- **Dark / Light Backdrop**, cross-page text search (`Ctrl+F`), and page jump (`1 / N`).
- **Android "Open With" & Share Integration** — tap any `.pdf` on your phone to open it directly in FolioPDF.

### 2. Full PDF Editor & Annotator
- **In-Place PDF Text Editing** — click directly on native PDF text runs to edit text in-place with automatic background-color sampling and `pdf-lib` redaction/replacement.
- **Annotations** — Highlight, Underline, Strikethrough, Freehand Pen, Add Text Boxes, and Sticky Notes with Undo & Save.
- **PDF Page Organizer & Tools** — Reorder, rotate, duplicate, delete, or extract pages; merge multiple PDFs; add customizable page numbers and watermarks.

### 3. Smart Document Scanner
- **Live Camera Scanner** with torch/flashlight toggle, alignment grid, `Document` / `ID Card` / `Multi-Page` modes.
- **Perspective Cropping** — 4-point homography + bendable `Morph Edges` (Coons Patch flattening), 2× magnifying loupe, and automatic edge detection.
- **Scan Filters & Live Tuning** — `Magic Color`, `Doc Clean` (Sauvola adaptive B&W), `Grayscale`, `Original`, plus live sliders and on-device signature stamping.

---

## Project Structure

```text
├── src/
│   ├── App.jsx                 # App shell, library, folders, Android intent & settings wiring
│   ├── components/
│   │   ├── PdfReader.jsx       # Distraction-free PDF & manga reader
│   │   ├── PdfEditor.jsx       # In-place text editor & annotation workspace
│   │   ├── PdfToolsModal.jsx   # Page organizer, merge, page numbers, watermark
│   │   ├── CameraScanner.jsx   # Camera viewfinder & multi-page capture
│   │   ├── PerspectiveCropper.jsx
│   │   ├── PageEditor.jsx      # Scan filters, adjust sliders, signatures
│   │   ├── DocumentViewer.jsx  # Scanned doc viewer & PDF export
│   │   └── SettingsModal.jsx   # App theme, reader/scanner defaults & local storage stats
│   └── utils/
│       ├── pdfEngine.js        # pdfjs-dist + pdf-lib engine
│       ├── pdfStorage.js       # IndexedDB binary PDF storage
│       ├── scannerEngine.js    # Computer-vision & jsPDF engine
│       ├── settings.js         # Local preferences & theme persistence
│       └── storage.js          # Document & signature metadata storage
├── android/                    # Capacitor Android project
├── public/                     # Static assets & signature fonts
└── .github/workflows/build-apk.yml
```

---

## Development

```bash
# Install dependencies
npm install

# Run local dev server (http://localhost:5173)
npm run dev

# Lint & production build
npm run lint
npm run build

# Sync web bundle to Android
npx cap sync android
```

Android Debug APKs are built automatically on push to `main` via GitHub Actions (`.github/workflows/build-apk.yml`).
