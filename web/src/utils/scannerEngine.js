import { jsPDF } from 'jspdf';

/**
 * Load an image URL/dataURL into an HTMLImageElement.
 */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Rotate an image dataURL by 90, 180, or 270 degrees clockwise.
 */
export async function rotateImage(src, degrees = 90) {
  const img = await loadImage(src);
  const norm = ((degrees % 360) + 360) % 360;
  if (norm === 0) return src;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (norm === 90 || norm === 270) {
    canvas.width = img.naturalHeight;
    canvas.height = img.naturalWidth;
  } else {
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
  }

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas.toDataURL('image/jpeg', 0.94);
}

// ---------------------------------------------------------------------------
// 1. AUTOMATIC DOCUMENT CORNER DETECTION
// ---------------------------------------------------------------------------

function otsuThreshold(gray) {
  const hist = new Int32Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[gray[i]]++;
  }
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  return threshold;
}

function morphOp(mask, w, h, radius, isDilate) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = isDilate ? 0 : 1;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const p = mask[ny * w + nx];
          if (isDilate && p === 1) {
            val = 1;
            break;
          }
          if (!isDilate && p === 0) {
            val = 0;
            break;
          }
        }
        if ((isDilate && val === 1) || (!isDilate && val === 0)) break;
      }
      out[y * w + x] = val;
    }
  }
  return out;
}

function convexHull(points) {
  if (points.length <= 3) return points;
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function pointLineDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / Math.sqrt(lenSq);
}

function douglasPeuckerClosed(pts, eps) {
  if (pts.length <= 4) return pts;
  // Find two farthest points to split closed loop cleanly
  let maxD = -1;
  let idxA = 0;
  let idxB = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2;
      if (d > maxD) {
        maxD = d;
        idxA = i;
        idxB = j;
      }
    }
  }

  function simplifyOpen(arr) {
    if (arr.length <= 2) return arr;
    let dmax = 0;
    let index = 0;
    for (let i = 1; i < arr.length - 1; i++) {
      const d = pointLineDist(arr[i], arr[0], arr[arr.length - 1]);
      if (d > dmax) {
        index = i;
        dmax = d;
      }
    }
    if (dmax > eps) {
      const left = simplifyOpen(arr.slice(0, index + 1));
      const right = simplifyOpen(arr.slice(index));
      return left.slice(0, -1).concat(right);
    }
    return [arr[0], arr[arr.length - 1]];
  }

  const chain1 = pts.slice(idxA, idxB + 1);
  const chain2 = pts.slice(idxB).concat(pts.slice(0, idxA + 1));
  const s1 = simplifyOpen(chain1);
  const s2 = simplifyOpen(chain2);
  return s1.slice(0, -1).concat(s2.slice(0, -1));
}

function orderQuadCorners(pts) {
  // Sort by centroid angle, then rotate so TL (min x+y) is index 0 -> TL, TR, BR, BL
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const clockwise = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  let tlIdx = 0;
  let minSum = Infinity;
  clockwise.forEach((p, i) => {
    if (p.x + p.y < minSum) {
      minSum = p.x + p.y;
      tlIdx = i;
    }
  });
  return [
    clockwise[tlIdx],
    clockwise[(tlIdx + 1) % 4],
    clockwise[(tlIdx + 2) % 4],
    clockwise[(tlIdx + 3) % 4],
  ];
}

/**
 * Automatically detect the 4 corners of a document page in an image.
 * Returns normalized [{x,y}, {x,y}, {x,y}, {x,y}] in [TL, TR, BR, BL] order.
 */
export async function detectDocumentCorners(src) {
  const fallback = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
  ];

  try {
    const img = await loadImage(src);
    const maxDim = 260;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(40, Math.round(img.naturalWidth * scale));
    const h = Math.max(40, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // Paper-likeness score: high luminance & low color saturation
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      gray[p] = Math.max(0, Math.min(255, Math.round(lum - sat * 0.25)));
    }

    const thresh = otsuThreshold(gray);
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) {
      binary[i] = gray[i] >= thresh ? 1 : 0;
    }

    // Morphological closing (dilate then erode) to fill text holes inside the page
    const closed = morphOp(morphOp(binary, w, h, 3, true), w, h, 3, false);

    // Find largest connected component
    const visited = new Uint8Array(w * h);
    let bestComp = [];
    const queue = new Int32Array(w * h);

    for (let i = 0; i < w * h; i++) {
      if (closed[i] === 1 && !visited[i]) {
        let head = 0;
        let tail = 0;
        queue[tail++] = i;
        visited[i] = 1;
        const comp = [];

        while (head < tail) {
          const idx = queue[head++];
          const cx = idx % w;
          const cy = (idx - cx) / w;
          comp.push({ x: cx, y: cy });

          if (cx > 0 && closed[idx - 1] === 1 && !visited[idx - 1]) {
            visited[idx - 1] = 1;
            queue[tail++] = idx - 1;
          }
          if (cx < w - 1 && closed[idx + 1] === 1 && !visited[idx + 1]) {
            visited[idx + 1] = 1;
            queue[tail++] = idx + 1;
          }
          if (cy > 0 && closed[idx - w] === 1 && !visited[idx - w]) {
            visited[idx - w] = 1;
            queue[tail++] = idx - w;
          }
          if (cy < h - 1 && closed[idx + w] === 1 && !visited[idx + w]) {
            visited[idx + w] = 1;
            queue[tail++] = idx + w;
          }
        }

        if (comp.length > bestComp.length) {
          bestComp = comp;
        }
      }
    }

    const areaRatio = bestComp.length / (w * h);
    if (areaRatio < 0.1 || areaRatio > 0.96) {
      return fallback;
    }

    const hull = convexHull(bestComp);
    if (hull.length < 4) return fallback;

    // Binary search epsilon for Douglas-Peucker to simplify hull to 4 corners
    let lo = 1;
    let hi = Math.max(w, h) * 0.4;
    let bestQuad = null;

    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) / 2;
      const approx = douglasPeuckerClosed(hull, mid);
      if (approx.length === 4) {
        bestQuad = approx;
        break;
      } else if (approx.length > 4) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    if (!bestQuad) {
      // Fallback to extreme-diagonal hull vertices
      let tl = hull[0], tr = hull[0], br = hull[0], bl = hull[0];
      for (const p of hull) {
        if (p.x + p.y < tl.x + tl.y) tl = p;
        if (p.x - p.y > tr.x - tr.y) tr = p;
        if (p.x + p.y > br.x + br.y) br = p;
        if (p.x - p.y < bl.x - bl.y) bl = p;
      }
      bestQuad = [tl, tr, br, bl];
    }

    const ordered = orderQuadCorners(bestQuad).map((p) => ({
      x: Math.max(0.01, Math.min(0.99, p.x / (w - 1))),
      y: Math.max(0.01, Math.min(0.99, p.y / (h - 1))),
    }));

    return ordered;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// 2. PERSPECTIVE WARP (HOMOGRAPHY)
// ---------------------------------------------------------------------------

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) maxRow = row;
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];
    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) continue;

    for (let j = col; j <= n; j++) M[col][j] /= pivot;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function computeInverseHomography(srcPts, dstW, dstH) {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = dstPts[i];
    const { x, y } = srcPts[i];
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }
  const h = solveLinearSystem(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export async function warpPerspective(src, corners) {
  const img = await loadImage(src);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const srcPts = corners.map((c) => ({ x: c.x * sw, y: c.y * sh }));

  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  let dstW = Math.round(Math.max(topW, botW));
  let dstH = Math.round(Math.max(leftH, rightH));

  const maxDim = 1800;
  if (dstW > maxDim || dstH > maxDim) {
    const scale = maxDim / Math.max(dstW, dstH);
    dstW = Math.round(dstW * scale);
    dstH = Math.round(dstH * scale);
  }
  dstW = Math.max(120, dstW);
  dstH = Math.max(120, dstH);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(img, 0, 0);
  const sData = sCtx.getImageData(0, 0, sw, sh).data;

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = dstW;
  dstCanvas.height = dstH;
  const dCtx = dstCanvas.getContext('2d');
  const dImg = dCtx.createImageData(dstW, dstH);
  const dData = dImg.data;

  const H = computeInverseHomography(srcPts, dstW, dstH);

  for (let v = 0; v < dstH; v++) {
    for (let u = 0; u < dstW; u++) {
      const denom = H[6] * u + H[7] * v + H[8];
      const sx = (H[0] * u + H[1] * v + H[2]) / denom;
      const sy = (H[3] * u + H[4] * v + H[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (v * dstW + u) * 4;

      if (x0 >= 0 && x0 < sw - 1 && y0 >= 0 && y0 < sh - 1) {
        const dx = sx - x0;
        const dy = sy - y0;
        const w00 = (1 - dx) * (1 - dy);
        const w10 = dx * (1 - dy);
        const w01 = (1 - dx) * dy;
        const w11 = dx * dy;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        dData[dstIdx] = sData[i00] * w00 + sData[i10] * w10 + sData[i01] * w01 + sData[i11] * w11;
        dData[dstIdx + 1] = sData[i00 + 1] * w00 + sData[i10 + 1] * w10 + sData[i01 + 1] * w01 + sData[i11 + 1] * w11;
        dData[dstIdx + 2] = sData[i00 + 2] * w00 + sData[i10 + 2] * w10 + sData[i01 + 2] * w01 + sData[i11 + 2] * w11;
        dData[dstIdx + 3] = 255;
      } else {
        dData[dstIdx] = 255;
        dData[dstIdx + 1] = 255;
        dData[dstIdx + 2] = 255;
        dData[dstIdx + 3] = 255;
      }
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.94);
}

// ---------------------------------------------------------------------------
// 3. ILLUMINATION-NORMALIZED DOCUMENT ENHANCEMENT (SHADOW REMOVAL + SAUVOLA)
// ---------------------------------------------------------------------------

export const FILTER_PRESETS = [
  { id: 'magic', label: 'Magic Color' },
  { id: 'bw', label: 'Doc Clean' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'original', label: 'Original' },
];

function computeIntegral(arr, w, h) {
  const integral = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      rowSum += arr[rowOff + x];
      integral[rowOff + x] = rowSum + (y > 0 ? integral[rowOff - w + x] : 0);
    }
  }
  return integral;
}

function localMeanFromIntegral(integral, w, h, x, y, radius) {
  const x1 = Math.max(0, x - radius);
  const y1 = Math.max(0, y - radius);
  const x2 = Math.min(w - 1, x + radius);
  const y2 = Math.min(h - 1, y + radius);
  const count = (x2 - x1 + 1) * (y2 - y1 + 1);

  let sum = integral[y2 * w + x2];
  if (x1 > 0) sum -= integral[y2 * w + (x1 - 1)];
  if (y1 > 0) sum -= integral[(y1 - 1) * w + x2];
  if (x1 > 0 && y1 > 0) sum += integral[(y1 - 1) * w + (x1 - 1)];
  return sum / count;
}

/**
 * Apply real document enhancement:
 * - 'magic': Per-channel illumination division + white-point snap + ink contrast + unsharp
 * - 'bw': Illumination division + adaptive local thresholding (shadow-proof crisp B&W)
 * - 'grayscale': Illumination-normalized clean grayscale
 * - 'original': Unmodified + brightness/contrast
 */
export async function applyScanFilter(src, filterId = 'magic', brightness = 0, contrast = 0) {
  const img = await loadImage(src);
  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  if (filterId === 'original' && brightness === 0 && contrast === 0) {
    return src;
  }

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const n = w * h;

  if (filterId === 'magic') {
    const rArr = new Float32Array(n);
    const gArr = new Float32Array(n);
    const bArr = new Float32Array(n);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      rArr[p] = data[i];
      gArr[p] = data[i + 1];
      bArr[p] = data[i + 2];
    }
    const rInt = computeIntegral(rArr, w, h);
    const gInt = computeIntegral(gArr, w, h);
    const bInt = computeIntegral(bArr, w, h);
    const bgRad = Math.max(18, Math.round(Math.max(w, h) / 22));

    const cFactor = (259 * (contrast + 22 + 255)) / (255 * (259 - (contrast + 22)));

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const i = p * 4;

        const bgR = localMeanFromIntegral(rInt, w, h, x, y, bgRad);
        const bgG = localMeanFromIntegral(gInt, w, h, x, y, bgRad);
        const bgB = localMeanFromIntegral(bInt, w, h, x, y, bgRad);

        let r = (rArr[p] / (bgR + 8)) * 246;
        let g = (gArr[p] / (bgG + 8)) * 246;
        let b = (bArr[p] / (bgB + 8)) * 246;

        // Snap near-white paper to pure white
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 218) {
          r = g = b = 255;
        } else {
          // Boost ink saturation & contrast
          const avg = (r + g + b) / 3;
          r = avg + (r - avg) * 1.3;
          g = avg + (g - avg) * 1.3;
          b = avg + (b - avg) * 1.3;

          r = cFactor * (r + brightness - 128) + 128;
          g = cFactor * (g + brightness - 128) + 128;
          b = cFactor * (b + brightness - 128) + 128;
        }

        data[i] = Math.max(0, Math.min(255, r));
        data[i + 1] = Math.max(0, Math.min(255, g));
        data[i + 2] = Math.max(0, Math.min(255, b));
      }
    }
  } else if (filterId === 'bw' || filterId === 'grayscale') {
    const gray = new Float32Array(n);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const bgInt = computeIntegral(gray, w, h);
    const bgRad = Math.max(18, Math.round(Math.max(w, h) / 24));

    const norm = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const bg = localMeanFromIntegral(bgInt, w, h, x, y, bgRad);
        norm[p] = Math.min(255, Math.max(0, (gray[p] / (bg + 6)) * 248));
      }
    }

    if (filterId === 'grayscale') {
      const cFactor = (259 * (contrast + 15 + 255)) / (255 * (259 - (contrast + 15)));
      for (let p = 0; p < n; p++) {
        let v = norm[p] > 224 ? 255 : cFactor * (norm[p] + brightness - 128) + 128;
        v = Math.max(0, Math.min(255, v));
        const i = p * 4;
        data[i] = data[i + 1] = data[i + 2] = v;
      }
    } else {
      // Adaptive local threshold on illumination-normalized image
      const normInt = computeIntegral(norm, w, h);
      const winRad = Math.max(9, Math.round(Math.max(w, h) / 55));
      const offset = 11 - brightness * 0.25 + contrast * 0.12;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          const localMean = localMeanFromIntegral(normInt, w, h, x, y, winRad);
          const thresh = localMean - offset;
          const diff = norm[p] - thresh;

          // Soft anti-aliased transition so text is crisp, not jagged
          let v;
          if (diff >= 10) v = 255;
          else if (diff <= -14) v = 14;
          else v = Math.round(((diff + 14) / 24) * 241 + 14);

          const i = p * 4;
          data[i] = data[i + 1] = data[i + 2] = v;
        }
      }
    }
  } else {
    // Original + brightness/contrast
    const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.max(0, Math.min(255, cFactor * (data[i] + brightness - 128) + 128));
      data[i + 1] = Math.max(0, Math.min(255, cFactor * (data[i + 1] + brightness - 128) + 128));
      data[i + 2] = Math.max(0, Math.min(255, cFactor * (data[i + 2] + brightness - 128) + 128));
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Stamp a transparent signature PNG onto a page image.
 */
export async function stampSignatureOnImage(pageSrc, sigSrc, { x = 0.62, y = 0.78, width = 0.28 } = {}) {
  const [pageImg, sigImg] = await Promise.all([loadImage(pageSrc), loadImage(sigSrc)]);
  const canvas = document.createElement('canvas');
  canvas.width = pageImg.naturalWidth;
  canvas.height = pageImg.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(pageImg, 0, 0);

  const drawW = canvas.width * width;
  const aspect = sigImg.naturalHeight / Math.max(1, sigImg.naturalWidth);
  const drawH = drawW * aspect;
  ctx.drawImage(sigImg, canvas.width * x, canvas.height * y, drawW, drawH);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Export a multi-page document to PDF using jsPDF.
 */
export async function exportDocumentToPdf(doc, { pageSize = 'a4', quality = 0.85, includeHeader = false } = {}) {
  const pages = doc.pages || [];
  if (pages.length === 0) return;

  const firstImg = await loadImage(pages[0].editedUrl || pages[0].originalUrl);
  const isFirstLandscape = firstImg.naturalWidth > firstImg.naturalHeight;

  const pdf = new jsPDF({
    orientation: isFirstLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: pageSize === 'fit' ? [firstImg.naturalWidth * 0.2645, firstImg.naturalHeight * 0.2645] : pageSize,
  });

  for (let i = 0; i < pages.length; i++) {
    const src = pages[i].editedUrl || pages[i].originalUrl;
    const img = await loadImage(src);

    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const compressedUrl = c.toDataURL('image/jpeg', quality);

    const orientation = img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait';
    if (i > 0) {
      if (pageSize === 'fit') {
        pdf.addPage([img.naturalWidth * 0.2645, img.naturalHeight * 0.2645], orientation);
      } else {
        pdf.addPage(pageSize, orientation);
      }
    }

    const pdfW = pdf.internal.pageSize.getWidth();
    const pdfH = pdf.internal.pageSize.getHeight();
    const margin = pageSize === 'fit' ? 0 : includeHeader ? 12 : 6;
    const availW = pdfW - margin * 2;
    const availH = pdfH - margin * 2;

    const ratio = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
    const drawW = img.naturalWidth * ratio;
    const drawH = img.naturalHeight * ratio;
    const offsetX = (pdfW - drawW) / 2;
    const offsetY = (pdfH - drawH) / 2;

    if (includeHeader && pageSize !== 'fit') {
      pdf.setFontSize(9);
      pdf.setTextColor(120);
      pdf.text(doc.title, margin, 7);
      pdf.text(`Page ${i + 1} of ${pages.length}`, pdfW - margin, pdfH - 4, { align: 'right' });
    }

    pdf.addImage(compressedUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  }

  const safeName = (doc.title || 'scanned-document').replace(/[^a-z0-9_\-\s]/gi, '').trim() || 'document';
  pdf.save(`${safeName}.pdf`);
}
