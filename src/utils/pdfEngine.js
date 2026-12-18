import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * Clone caller bytes into an independent Uint8Array so pdfjs worker transfer
 * never detaches the caller's underlying ArrayBuffer.
 */
function cloneBytes(pdfBytes) {
  if (pdfBytes instanceof Uint8Array) {
    return pdfBytes.slice();
  }
  return new Uint8Array(pdfBytes).slice();
}

/**
 * Convert { r, g, b } (0..1) or hex string (#rrggbb) into pdf-lib rgb().
 */
function toPdfRgb(color, fallback = { r: 0, g: 0, b: 0 }) {
  if (!color) {
    return rgb(fallback.r, fallback.g, fallback.b);
  }
  if (typeof color === 'string') {
    const clean = color.replace('#', '').trim();
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16) / 255;
      const g = parseInt(clean.slice(2, 4), 16) / 255;
      const b = parseInt(clean.slice(4, 6), 16) / 255;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return rgb(r, g, b);
      }
    }
    return rgb(fallback.r, fallback.g, fallback.b);
  }
  const r = Number.isFinite(color.r) ? Math.min(1, Math.max(0, color.r)) : fallback.r;
  const g = Number.isFinite(color.g) ? Math.min(1, Math.max(0, color.g)) : fallback.g;
  const b = Number.isFinite(color.b) ? Math.min(1, Math.max(0, color.b)) : fallback.b;
  return rgb(r, g, b);
}

/**
 * Sanitize text for pdf-lib StandardFonts (WinAnsi encoding) so unsupported
 * Unicode glyphs never throw during PDF export.
 */
function sanitizeWinAnsi(text) {
  if (text == null) return '';
  const replaced = String(text)
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ');

  let out = '';
  for (let i = 0; i < replaced.length; i++) {
    const code = replaced.charCodeAt(i);
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff)
    ) {
      out += replaced[i];
    } else {
      out += '?';
    }
  }
  return out;
}

function drawSafeText(page, text, options) {
  const safe = sanitizeWinAnsi(text);
  try {
    page.drawText(safe, options);
  } catch {
    // Fallback stripping any non-ASCII if WinAnsi still rejects a character
    const asciiOnly = safe.replace(/[^\x20-\x7E\n\r\t]/g, '?');
    page.drawText(asciiOnly, options);
  }
}

function resolveEmbeddedFont(fonts, fontName = '') {
  const name = String(fontName).toLowerCase();
  if (name.includes('courier') || name.includes('mono')) return fonts.courier;
  if (name.includes('times') || name.includes('serif')) return fonts.times;
  if (name.includes('bold')) return fonts.helveticaBold;
  if (name.includes('italic') || name.includes('oblique')) return fonts.helveticaOblique;
  return fonts.helvetica;
}

/**
 * 1. Load a PDF document with pdfjs-dist without detaching caller's buffer.
 */
export async function loadPdfDocument(pdfBytes) {
  const cloned = cloneBytes(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: cloned });
  const pdfDoc = await loadingTask.promise;
  return { pdfDoc, numPages: pdfDoc.numPages };
}

const canvasRenderTasks = new WeakMap();

/**
 * 2. Render a PDF page onto a <canvas> with HiDPI support.
 */
export async function renderPdfPage(pdfDoc, pageNumber, canvas, scale = 1.5) {
  const prev = canvasRenderTasks.get(canvas);
  if (prev) {
    try {
      prev.cancel();
      await prev.promise.catch(() => {});
    } catch {
      // ignore cancellation errors
    }
  }

  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  // Cap backing-store dimensions so zooming far in on mobile/HiDPI never exceeds GPU limits (black canvas)
  const MAX_DIM = 4096;
  const MAX_PIXELS = 12_000_000;
  let effectiveDpr = rawDpr;
  if (viewport.width * effectiveDpr > MAX_DIM) {
    effectiveDpr = MAX_DIM / Math.max(1, viewport.width);
  }
  if (viewport.height * effectiveDpr > MAX_DIM) {
    effectiveDpr = MAX_DIM / Math.max(1, viewport.height);
  }
  const totalPixels = viewport.width * viewport.height * effectiveDpr * effectiveDpr;
  if (totalPixels > MAX_PIXELS) {
    effectiveDpr = Math.sqrt(MAX_PIXELS / Math.max(1, viewport.width * viewport.height));
  }
  effectiveDpr = Math.max(0.25, effectiveDpr);

  canvas.width = Math.max(1, Math.floor(viewport.width * effectiveDpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * effectiveDpr));
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const transform = effectiveDpr !== 1 ? [effectiveDpr, 0, 0, effectiveDpr, 0, 0] : undefined;
  const renderTask = page.render({ canvas, viewport, transform });
  canvasRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } catch (err) {
    if (err?.name === 'RenderingCancelledException') {
      return null;
    }
    throw err;
  } finally {
    if (canvasRenderTasks.get(canvas) === renderTask) {
      canvasRenderTasks.delete(canvas);
    }
  }

  return {
    viewport,
    width: viewport.width,
    height: viewport.height,
  };
}

/**
 * 3. Render a small JPEG thumbnail dataURL for a PDF page.
 */
export async function renderPdfThumbnail(pdfDoc, pageNumber, targetWidth = 180) {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = targetWidth / Math.max(1, baseViewport.width);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * 4. Extract text runs with both viewport (top-left) and native PDF (bottom-left) coords.
 */
export async function extractPageTextRuns(pdfPage, viewport) {
  const textContent = await pdfPage.getTextContent();
  const runs = [];
  const items = textContent.items || [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item.str !== 'string' || item.str.trim() === '') {
      continue;
    }

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontSize = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 12;
    const width = (item.width || 0) * viewport.scale;
    const height = item.height > 0 ? item.height * viewport.scale : fontSize;
    const x = tx[4];
    const y = tx[5] - height * 0.85;

    const pdfX = item.transform[4];
    const pdfY = item.transform[5];
    const pdfFontSize =
      Math.hypot(item.transform[2], item.transform[3]) ||
      Math.hypot(item.transform[0], item.transform[1]) ||
      12;
    const pdfWidth = item.width || 0;
    const pdfHeight = item.height > 0 ? item.height : pdfFontSize;

    runs.push({
      id: `tr_${i}`,
      str: item.str,
      x,
      y,
      width,
      height,
      fontSize,
      fontName: item.fontName || '',
      pdfX,
      pdfY,
      pdfWidth,
      pdfHeight,
      pdfFontSize,
    });
  }

  return runs;
}

/**
 * 5. Sample background paper color around a bounding box on the rendered canvas.
 */
export function sampleBackgroundColor(canvas, x, y, width, height, scale = 1) {
  const fallback = { r: 1, g: 1, b: 1 };
  if (!canvas || !canvas.width || !canvas.height) return fallback;

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;

    const cssW = parseFloat(canvas.style.width) || canvas.width;
    const cssH = parseFloat(canvas.style.height) || canvas.height;
    const dprX = canvas.width / cssW;
    const dprY = canvas.height / cssH;

    const px = Math.round(x * scale * dprX);
    const py = Math.round(y * scale * dprY);
    const pw = Math.max(1, Math.round(width * scale * dprX));
    const ph = Math.max(1, Math.round(height * scale * dprY));

    if (px + pw < 0 || py + ph < 0 || px >= canvas.width || py >= canvas.height) {
      return fallback;
    }

    const pad = 2;
    const sx = Math.max(0, px - pad);
    const sy = Math.max(0, py - pad);
    const ex = Math.min(canvas.width - 1, px + pw + pad);
    const ey = Math.min(canvas.height - 1, py + ph + pad);
    const sw = Math.max(1, ex - sx + 1);
    const sh = Math.max(1, ey - sy + 1);

    const imgData = ctx.getImageData(sx, sy, sw, sh).data;
    const samples = [];

    const pushPixel = (lx, ly) => {
      const idx = (ly * sw + lx) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      samples.push({ r, g, b, lum });
    };

    // Sample top & bottom border rows
    for (let lx = 0; lx < sw; lx += Math.max(1, Math.floor(sw / 12))) {
      pushPixel(lx, 0);
      pushPixel(lx, sh - 1);
    }
    // Sample left & right border cols
    for (let ly = 0; ly < sh; ly += Math.max(1, Math.floor(sh / 6))) {
      pushPixel(0, ly);
      pushPixel(sw - 1, ly);
    }

    if (samples.length === 0) return fallback;

    // Use brightest 50% of perimeter pixels to avoid ink bleed
    samples.sort((a, b) => b.lum - a.lum);
    const topHalf = samples.slice(0, Math.max(1, Math.ceil(samples.length / 2)));
    const avg = topHalf.reduce(
      (acc, p) => {
        acc.r += p.r;
        acc.g += p.g;
        acc.b += p.b;
        return acc;
      },
      { r: 0, g: 0, b: 0 }
    );

    return {
      r: avg.r / topHalf.length / 255,
      g: avg.g / topHalf.length / 255,
      b: avg.b / topHalf.length / 255,
    };
  } catch {
    return fallback;
  }
}

/**
 * 6. Export edited PDF with text redactions/replacements, added text, highlights,
 *    freehand drawings, and sticky notes.
 */
export async function exportEditedPdf(
  originalPdfBytes,
  { textEdits = [], addedTexts = [], highlights = [], drawings = [], notes = [] } = {}
) {
  const pdfDoc = await PDFDocument.load(cloneBytes(originalPdfBytes));
  const fonts = {
    helvetica: await pdfDoc.embedFont(StandardFonts.Helvetica),
    helveticaBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    helveticaOblique: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    times: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    courier: await pdfDoc.embedFont(StandardFonts.Courier),
  };

  const pages = pdfDoc.getPages();
  const getPage = (pageIndex) => pages[pageIndex] || null;

  // 1) In-place text edits (redact background + draw replacement text)
  for (const edit of textEdits) {
    const page = getPage(edit.pageIndex);
    if (!page) continue;

    const bgColor = toPdfRgb(edit.bgColor, { r: 1, g: 1, b: 1 });
    const textColor = toPdfRgb(edit.color, { r: 0, g: 0, b: 0 });
    const pdfH = Math.max(6, edit.pdfHeight || edit.pdfFontSize || 12);
    const pdfW = Math.max(4, edit.pdfWidth || 20);

    page.drawRectangle({
      x: edit.pdfX - 1,
      y: edit.pdfY - pdfH * 0.22,
      width: pdfW + 2,
      height: pdfH * 1.15,
      color: bgColor,
    });

    if (edit.newText && edit.newText.trim() !== '') {
      const font = resolveEmbeddedFont(fonts, edit.fontName);
      drawSafeText(page, edit.newText, {
        x: edit.pdfX,
        y: edit.pdfY,
        size: edit.pdfFontSize || pdfH,
        font,
        color: textColor,
      });
    }
  }

  // 2) Highlights, underlines, strikethroughs
  for (const hl of highlights) {
    const page = getPage(hl.pageIndex);
    if (!page) continue;

    const color = toPdfRgb(hl.color, { r: 1, g: 0.92, b: 0.23 });
    const type = hl.type || 'highlight';

    if (type === 'highlight') {
      page.drawRectangle({
        x: hl.pdfX,
        y: hl.pdfY,
        width: hl.pdfW,
        height: hl.pdfH,
        color,
        opacity: hl.opacity ?? 0.35,
      });
    } else if (type === 'underline') {
      page.drawLine({
        start: { x: hl.pdfX, y: hl.pdfY },
        end: { x: hl.pdfX + hl.pdfW, y: hl.pdfY },
        thickness: Math.max(1, (hl.pdfH || 10) * 0.1),
        color,
        opacity: hl.opacity ?? 0.9,
      });
    } else if (type === 'strike') {
      const midY = hl.pdfY + (hl.pdfH || 10) * 0.45;
      page.drawLine({
        start: { x: hl.pdfX, y: midY },
        end: { x: hl.pdfX + hl.pdfW, y: midY },
        thickness: Math.max(1, (hl.pdfH || 10) * 0.1),
        color,
        opacity: hl.opacity ?? 0.9,
      });
    }
  }

  // 3) Freehand drawings
  for (const drawing of drawings) {
    const page = getPage(drawing.pageIndex);
    if (!page || !Array.isArray(drawing.points) || drawing.points.length < 2) continue;

    const color = toPdfRgb(drawing.color, { r: 0.05, g: 0.55, b: 0.9 });
    const thickness = drawing.strokeWidth || 2;

    for (let i = 1; i < drawing.points.length; i++) {
      const prev = drawing.points[i - 1];
      const curr = drawing.points[i];
      page.drawLine({
        start: { x: prev.pdfX, y: prev.pdfY },
        end: { x: curr.pdfX, y: curr.pdfY },
        thickness,
        color,
      });
    }
  }

  // 4) Added freeform texts
  for (const item of addedTexts) {
    const page = getPage(item.pageIndex);
    if (!page || !item.text) continue;

    const font = resolveEmbeddedFont(fonts, item.fontName);
    const color = toPdfRgb(item.color, { r: 0.06, g: 0.09, b: 0.16 });
    drawSafeText(page, item.text, {
      x: item.pdfX,
      y: item.pdfY,
      size: item.fontSize || 14,
      font,
      color,
    });
  }

  // 5) Sticky notes
  for (const note of notes) {
    const page = getPage(note.pageIndex);
    if (!page) continue;

    const badgeColor = toPdfRgb(note.color, { r: 0.98, g: 0.8, b: 0.18 });
    const text = sanitizeWinAnsi(note.text || '');
    const boxW = Math.min(200, Math.max(90, text.length * 5.2 + 20));
    const boxH = text ? 34 : 18;

    page.drawRectangle({
      x: note.pdfX,
      y: note.pdfY - boxH,
      width: boxW,
      height: boxH,
      color: badgeColor,
      opacity: 0.92,
      borderColor: rgb(0.65, 0.45, 0.05),
      borderWidth: 0.8,
    });

    if (text) {
      drawSafeText(page, text.slice(0, 64), {
        x: note.pdfX + 6,
        y: note.pdfY - 14,
        size: 8.5,
        font: fonts.helvetica,
        color: rgb(0.15, 0.12, 0.05),
        maxWidth: boxW - 12,
      });
    }
  }

  return await pdfDoc.save();
}

/**
 * 7. Reorder, duplicate, delete, and rotate pages via pageOps:
 *    [{ originalIndex, rotationDelta }]
 */
export async function applyPageOperations(pdfBytes, pageOps) {
  const srcDoc = await PDFDocument.load(cloneBytes(pdfBytes));
  const newDoc = await PDFDocument.create();

  const indices = pageOps.map((op) => op.originalIndex);
  const copiedPages = await newDoc.copyPages(srcDoc, indices);

  copiedPages.forEach((page, idx) => {
    const delta = pageOps[idx]?.rotationDelta || 0;
    const origRot = page.getRotation().angle || 0;
    const nextRot = (((origRot + delta) % 360) + 360) % 360;
    page.setRotation(degrees(nextRot));
    newDoc.addPage(page);
  });

  return await newDoc.save();
}

/**
 * 8. Merge multiple PDFs into a single Uint8Array.
 */
export async function mergePdfBytes(pdfBytesList) {
  const merged = await PDFDocument.create();
  for (const bytes of pdfBytesList) {
    const doc = await PDFDocument.load(cloneBytes(bytes));
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    copied.forEach((page) => merged.addPage(page));
  }
  return await merged.save();
}

/**
 * 9. Stamp page numbers onto every page of a PDF.
 */
export async function addPageNumbersToPdf(
  pdfBytes,
  {
    position = 'bottom-center',
    format = 'Page {n} of {total}',
    startFrom = 1,
    fontSize = 11,
    color = { r: 0.25, g: 0.25, b: 0.3 },
  } = {}
) {
  const pdfDoc = await PDFDocument.load(cloneBytes(pdfBytes));
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const total = pages.length;
  const pdfColor = toPdfRgb(color, { r: 0.25, g: 0.25, b: 0.3 });
  const margin = 28;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const n = startFrom + idx;
    const label = format
      .replace(/\{n\}/g, String(n))
      .replace(/\{total\}/g, String(total));

    const textWidth = font.widthOfTextAtSize(sanitizeWinAnsi(label), fontSize);

    let x = (width - textWidth) / 2;
    let y = margin;

    if (position.includes('left')) {
      x = margin;
    } else if (position.includes('right')) {
      x = width - textWidth - margin;
    }

    if (position.startsWith('top')) {
      y = height - margin - fontSize;
    }

    drawSafeText(page, label, {
      x,
      y,
      size: fontSize,
      font,
      color: pdfColor,
    });
  });

  return await pdfDoc.save();
}

/**
 * 10. Stamp a text watermark ('diagonal' | 'center' | 'tiled') across all pages.
 */
export async function addWatermarkToPdf(
  pdfBytes,
  {
    text = 'CONFIDENTIAL',
    opacity = 0.18,
    fontSize = 52,
    angle = 45,
    color = { r: 0.4, g: 0.4, b: 0.45 },
    position = 'diagonal',
  } = {}
) {
  const pdfDoc = await PDFDocument.load(cloneBytes(pdfBytes));
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pdfColor = toPdfRgb(color, { r: 0.4, g: 0.4, b: 0.45 });
  const safeText = sanitizeWinAnsi(text || 'CONFIDENTIAL');
  const textWidth = font.widthOfTextAtSize(safeText, fontSize);

  const pages = pdfDoc.getPages();

  for (const page of pages) {
    const { width, height } = page.getSize();

    if (position === 'tiled') {
      const stepX = Math.max(160, textWidth * 1.35);
      const stepY = Math.max(140, fontSize * 3.2);
      const rad = (angle * Math.PI) / 180;
      for (let gx = -width * 0.25; gx < width * 1.15; gx += stepX) {
        for (let gy = -height * 0.15; gy < height * 1.15; gy += stepY) {
          drawSafeText(page, safeText, {
            x: gx - (textWidth / 2) * Math.cos(rad),
            y: gy - (textWidth / 2) * Math.sin(rad),
            size: fontSize,
            font,
            color: pdfColor,
            opacity,
            rotate: degrees(angle),
          });
        }
      }
    } else if (position === 'center') {
      drawSafeText(page, safeText, {
        x: (width - textWidth) / 2,
        y: (height - fontSize) / 2,
        size: fontSize,
        font,
        color: pdfColor,
        opacity,
      });
    } else {
      const rad = (angle * Math.PI) / 180;
      drawSafeText(page, safeText, {
        x: width / 2 - (textWidth / 2) * Math.cos(rad),
        y: height / 2 - (textWidth / 2) * Math.sin(rad),
        size: fontSize,
        font,
        color: pdfColor,
        opacity,
        rotate: degrees(angle),
      });
    }
  }

  return await pdfDoc.save();
}

/**
 * Helper to convert arbitrary image dataURL to PNG Uint8Array via offscreen canvas.
 */
async function dataUrlToPngBytes(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error('Failed to encode image as PNG'));
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Failed to load image dataURL'));
    img.src = dataUrl;
  });
}

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * 11. Convert an array of image dataURLs into a Uint8Array PDF fitted to each image's aspect ratio.
 */
export async function createPdfFromImageUrls(imageUrls) {
  const pdfDoc = await PDFDocument.create();

  for (const url of imageUrls) {
    if (!url) continue;
    let embedded;
    if (url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg')) {
      embedded = await pdfDoc.embedJpg(dataUrlToUint8Array(url));
    } else if (url.startsWith('data:image/png')) {
      embedded = await pdfDoc.embedPng(dataUrlToUint8Array(url));
    } else {
      const pngBytes = await dataUrlToPngBytes(url);
      embedded = await pdfDoc.embedPng(pngBytes);
    }

    const page = pdfDoc.addPage([embedded.width, embedded.height]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: embedded.width,
      height: embedded.height,
    });
  }

  return await pdfDoc.save();
}
