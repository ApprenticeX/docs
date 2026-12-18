# AGENTS.md — DocScan Project Context

## Overview
**DocScan** is a 100% local, privacy-first Document & PDF Scanner built with **React + Vite** (`web/`) and wrapped for Android with **Capacitor** (`web/android/`).
- **Zero cloud uploads / zero telemetry:** All image processing, cropping, filtering, signature stamping, storage (`localStorage`), and PDF generation happen strictly on-device.
- **GitHub Remote:** `https://github.com/ApprenticeX/docs.git` (`main` branch).
- **IMPORTANT:** Do **not** run `git commit` or `git push` unless the user explicitly asks, to avoid triggering unnecessary GitHub Actions runs.

---

## Directory Structure
- `web/` — Main React + Vite application and Capacitor Android project.
  - `web/src/App.jsx` — App shell, sidebar/mobile nav, folders (`All Documents`, `Receipts`, `IDs & Cards`, `Notes`), Favorites, Trash, Merge Docs, and continuous multi-page scan session (`sessionPages`).
  - `web/src/utils/scannerEngine.js` — Core computer-vision & PDF engine:
    - `detectDocumentCorners` & `detectDocumentMesh` (Otsu + saturation penalty + morphological open/close + largest component + convex hull + Douglas-Peucker + edge-normal gradient snap).
    - `warpPerspective` (4-point homography) & `warpMorphedQuad` (Coons Patch flattening for arbitrary bendable multi-point edges).
    - `estimatePaperBackground` (4× downscaled separable sliding-window max filter + integral smoothing + bilinear upsample).
    - `applyScanFilter`:
      - `magic`: Single-luminance background division + paper-ink pivot curve (`whiteCutoff`, `vibrance`, `sharpness`, `brightness`, `contrast`) + 3×3 unsharp mask.
      - `bw`: Morphological paper-bg division + **Sauvola adaptive thresholding** (`bwSensitivity`).
      - `grayscale` & `original`.
    - `stampSignatureOnImage` & `exportDocumentToPdf` (`jsPDF`, defaults to `Fit to Scan (Zero Margins)`, optional custom `fileName`, and `mode: 'save' | 'share'` using `navigator.share`).
  - `web/src/components/CameraScanner.jsx` — `getUserMedia` viewfinder, hardware flashlight/torch toggle (`applyConstraints`), alignment grid, `Document` / `ID Card` / `Multi-Page` modes, image import, sample doc (`/assets/doc_demo.jpg`).
  - `web/src/components/PerspectiveCropper.jsx` — `Morph Edges` (MS Paint–style bendable sides: click edge to add bend point, double-click/right-click to remove, Coons Patch flatten) & `4-Pt Flat` mode, 2× magnifying loupe, `Rotate 90°`, `Auto Detect`, `+ Next Page`.
  - `web/src/components/PageEditor.jsx` — Filter presets + `Adjust` tab exposing live CV parameters (`Brightness`, `Contrast / Ink Depth`, `Paper White Cutoff`, `Ink Vibrancy`, `B&W Sensitivity`, `Sharpness`) + `Rotate 90°` + Signature stamping.
  - `web/src/components/DocumentViewer.jsx` — Multi-page viewer, reorder/add/delete pages, notes, and unified `Export / Share` modal (optional filename, page size, compression, `Save on Device` / `Share`).
  - `web/src/components/SignatureModal.jsx` — Draw signature on canvas or type using fonts in `web/public/assets/signature_fonts/`.
  - `web/src/components/Logo.jsx` — Custom SVG DocScan logo.
  - `web/src/utils/storage.js` — `localStorage` persistence (`docscanner_docs_v1`, `docscanner_sigs_v1`).
- `base/` — Original extracted Android APK reference (ignored via `.gitignore`, not needed for web or Android builds).
- `.github/workflows/build-apk.yml` — Cloud Android APK build workflow (Node 24, Java 21, `npm ci`, `npm run build`, `npx cap sync android`, `./gradlew assembleDebug` → `DocScan-Android-Debug-APK` artifact).

---

## Common Commands
- **Run web dev server:** `cd web; npm run dev`
- **Build web app:** `cd web; npm run build`
- **Sync Capacitor Android:** `cd web; npx cap sync android`

---

## User Working Style & Preferences
- **Direct & No-Fluff:** Prefers fast, working, real implementations over lengthy explanations or filler. Expect blunt, high-signal feedback (often with screenshots) when something looks wrong—diagnose the root cause immediately and fix it.
- **No Fake / Placeholder Features:** Do not add dummy tabs or unimplemented features (e.g., fake OCR, unused feature tours, broken QR modes). Only ship core features that genuinely work end-to-end.
- **100% Local & Privacy-First:** Building a free, offline-first alternative to cloud-uploading scanner apps. Never introduce cloud uploads, telemetry, or external tracking.
- **Visual & Interactive Tuning:** Prefers testing live in the browser (`npm run dev`) and having tunable parameters exposed in the UI (`Adjust` tab) rather than hidden magic numbers.
- **Token/Context Discipline:** Avoid reading raw images from `base/` into context unless strictly needed.
- **Git Discipline:** **Never** `git commit` or `git push` unless explicitly instructed—the user tests locally first and pushes only when ready to trigger the GitHub Actions APK build.

---

## Current Project State (What's Done So Far)
- **Pushed to GitHub (`main`):** Initial React + Vite + Capacitor Android setup and `.github/workflows/build-apk.yml` (Node 24 + Java 21) — cloud APK build confirmed working.
- **Completed Locally (Uncommitted — waiting for user's go-ahead to push):**
  - Rebuilt `scannerEngine.js` with 4× downscaled morphological dilation paper-background estimation, ink-preserving `Magic Color` pivot curve, and Sauvola adaptive B&W (`Doc Clean`).
  - Added `Adjust` tab live parameter sliders (`Paper White Cutoff`, `Ink Vibrancy`, `B&W Sensitivity`, `Sharpness`, `Brightness`, `Contrast`).
  - Added `Morph Edges` (MS Paint–style bendable sides with Coons Patch flattening) alongside `4-Pt Flat`, 2× magnifying loupe, flashlight/torch toggle, and `+ Next Page` continuous multi-page capture.
  - Defaulted PDF export to `Fit to Scan (Zero Margins)` with header/footer off by default, and unified `Export / Share` modal (optional filename + `Save on Device` / native OS `Share`).
