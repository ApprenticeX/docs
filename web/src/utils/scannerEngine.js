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
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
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
  return simplifyOpen(chain1).slice(0, -1).concat(simplifyOpen(chain2).slice(0, -1));
}

function orderQuadCorners(pts) {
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

    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Strongly penalize colorful/patterned backgrounds (e.g. bedsheets, desks)
      gray[p] = Math.max(0, Math.min(255, Math.round(lum - sat * 0.95)));
    }

    const thresh = Math.max(95, otsuThreshold(gray));
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) binary[i] = gray[i] >= thresh ? 1 : 0;

    // Open (erode 2 -> dilate 2) to break thin bridges to background patterns, then close (dilate 3 -> erode 3) to fill text
    const opened = morphOp(morphOp(binary, w, h, 2, false), w, h, 2, true);
    const closed = morphOp(morphOp(opened, w, h, 3, true), w, h, 3, false);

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
        if (comp.length > bestComp.length) bestComp = comp;
      }
    }

    const areaRatio = bestComp.length / (w * h);
    if (areaRatio < 0.08 || areaRatio > 0.98) return fallback;

    const hull = convexHull(bestComp);
    if (hull.length < 4) return fallback;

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
      let tl = hull[0], tr = hull[0], br = hull[0], bl = hull[0];
      for (const p of hull) {
        if (p.x + p.y < tl.x + tl.y) tl = p;
        if (p.x - p.y > tr.x - tr.y) tr = p;
        if (p.x + p.y > br.x + br.y) br = p;
        if (p.x - p.y < bl.x - bl.y) bl = p;
      }
      bestQuad = [tl, tr, br, bl];
    }

    return orderQuadCorners(bestQuad).map((p) => ({
      x: Math.max(0.01, Math.min(0.99, p.x / (w - 1))),
      y: Math.max(0.01, Math.min(0.99, p.y / (h - 1))),
    }));
  } catch {
    return fallback;
  }
}

/**
 * Detect 4 corners AND 4 edge midpoints (for folded/curved pages) from the paper contour.
 */
export async function detectDocumentMesh(src) {
  const corners = await detectDocumentCorners(src);
  const midpoints = [
    { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 }, // Top
    { x: (corners[1].x + corners[2].x) / 2, y: (corners[1].y + corners[2].y) / 2 }, // Right
    { x: (corners[2].x + corners[3].x) / 2, y: (corners[2].y + corners[3].y) / 2 }, // Bottom
    { x: (corners[3].x + corners[0].x) / 2, y: (corners[3].y + corners[0].y) / 2 }, // Left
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

    // Sample along each edge normal near its midpoint to snap to folded/curved paper boundary
    const searchEdgeMid = (a, b, defaultMid) => {
      const mx = defaultMid.x * w;
      const my = defaultMid.y * h;
      const dx = (b.x - a.x) * w;
      const dy = (b.y - a.y) * h;
      const len = Math.hypot(dx, dy);
      if (len < 10) return defaultMid;
      // Unit normal pointing outward/inward
      const nx = -dy / len;
      const ny = dx / len;

      let bestShift = 0;
      let bestGrad = -1;
      const maxShift = Math.round(Math.min(w, h) * 0.14);

      for (let s = -maxShift; s <= maxShift; s++) {
        const px = Math.round(mx + nx * s);
        const py = Math.round(my + ny * s);
        const px2 = Math.round(mx + nx * (s + 2));
        const py2 = Math.round(my + ny * (s + 2));
        if (px < 1 || px >= w - 1 || py < 1 || py >= h - 1) continue;
        if (px2 < 1 || px2 >= w - 1 || py2 < 1 || py2 >= h - 1) continue;

        const i1 = (py * w + px) * 4;
        const i2 = (py2 * w + px2) * 4;
        const l1 = 0.299 * data[i1] + 0.587 * data[i1 + 1] + 0.114 * data[i1 + 2];
        const l2 = 0.299 * data[i2] + 0.587 * data[i2 + 1] + 0.114 * data[i2 + 2];
        const grad = Math.abs(l1 - l2);
        if (grad > bestGrad && grad > 18) {
          bestGrad = grad;
          bestShift = s;
        }
      }

      return {
        x: Math.max(0.01, Math.min(0.99, (mx + nx * bestShift) / (w - 1))),
        y: Math.max(0.01, Math.min(0.99, (my + ny * bestShift) / (h - 1))),
      };
    };

    return {
      corners,
      midpoints: [
        searchEdgeMid(corners[0], corners[1], midpoints[0]),
        searchEdgeMid(corners[1], corners[2], midpoints[1]),
        searchEdgeMid(corners[2], corners[3], midpoints[2]),
        searchEdgeMid(corners[3], corners[0], midpoints[3]),
      ],
    };
  } catch {
    return { corners, midpoints };
  }
}

/**
 * Coons Patch warp for folded/curved pages defined by 4 corners + 4 edge midpoints.
 */
export async function warpCurvedMesh(src, corners, midpoints) {
  const img = await loadImage(src);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const P00 = { x: corners[0].x * sw, y: corners[0].y * sh };
  const P10 = { x: corners[1].x * sw, y: corners[1].y * sh };
  const P11 = { x: corners[2].x * sw, y: corners[2].y * sh };
  const P01 = { x: corners[3].x * sw, y: corners[3].y * sh };

  const Mtop = { x: midpoints[0].x * sw, y: midpoints[0].y * sh };
  const Mright = { x: midpoints[1].x * sw, y: midpoints[1].y * sh };
  const Mbot = { x: midpoints[2].x * sw, y: midpoints[2].y * sh };
  const Mleft = { x: midpoints[3].x * sw, y: midpoints[3].y * sh };

  // Quadratic Bezier control points so curve passes through midpoint at t=0.5
  const ctrl = (a, b, m) => ({
    x: 2 * m.x - 0.5 * (a.x + b.x),
    y: 2 * m.y - 0.5 * (a.y + b.y),
  });
  const Ctop = ctrl(P00, P10, Mtop);
  const Cright = ctrl(P10, P11, Mright);
  const Cbot = ctrl(P01, P11, Mbot);
  const Cleft = ctrl(P00, P01, Mleft);

  const bezier = (a, c, b, t) => {
    const mt = 1 - t;
    return {
      x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
      y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y,
    };
  };

  const topW = Math.hypot(P10.x - P00.x, P10.y - P00.y);
  const botW = Math.hypot(P11.x - P01.x, P11.y - P01.y);
  const leftH = Math.hypot(P01.x - P00.x, P01.y - P00.y);
  const rightH = Math.hypot(P11.x - P10.x, P11.y - P10.y);

  let dstW = Math.round(Math.max(topW, botW));
  let dstH = Math.round(Math.max(leftH, rightH));
  const maxDim = 1800;
  if (dstW > maxDim || dstH > maxDim) {
    const s = maxDim / Math.max(dstW, dstH);
    dstW = Math.round(dstW * s);
    dstH = Math.round(dstH * s);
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

  for (let py = 0; py < dstH; py++) {
    const v = py / Math.max(1, dstH - 1);
    const L = bezier(P00, Cleft, P01, v);
    const R = bezier(P10, Cright, P11, v);

    for (let px = 0; px < dstW; px++) {
      const u = px / Math.max(1, dstW - 1);
      const T = bezier(P00, Ctop, P10, u);
      const B = bezier(P01, Cbot, P11, u);

      const bx = (1 - u) * (1 - v) * P00.x + u * (1 - v) * P10.x + (1 - u) * v * P01.x + u * v * P11.x;
      const by = (1 - u) * (1 - v) * P00.y + u * (1 - v) * P10.y + (1 - u) * v * P01.y + u * v * P11.y;

      const sx = (1 - v) * T.x + v * B.x + (1 - u) * L.x + u * R.x - bx;
      const sy = (1 - v) * T.y + v * B.y + (1 - u) * L.y + u * R.y - by;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (py * dstW + px) * 4;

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
        dData[dstIdx] = dData[dstIdx + 1] = dData[dstIdx + 2] = dData[dstIdx + 3] = 255;
      }
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.94);
}

/**
 * Coons Patch warp for a morphed quad where each of the 4 sides can have arbitrary bend points.
 * edgePoints: [topPts[], rightPts[], bottomPts[], leftPts[]] (interior points only, ordered TL->TR, TR->BR, BL->BR, TL->BL)
 */
export async function warpMorphedQuad(src, corners, edgePoints) {
  const img = await loadImage(src);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const toPx = (p) => ({ x: p.x * sw, y: p.y * sh });
  const P00 = toPx(corners[0]); // TL
  const P10 = toPx(corners[1]); // TR
  const P11 = toPx(corners[2]); // BR
  const P01 = toPx(corners[3]); // BL

  const topChain = [P00, ...(edgePoints[0] || []).map(toPx), P10];
  const rightChain = [P10, ...(edgePoints[1] || []).map(toPx), P11];
  const botChain = [P01, ...(edgePoints[2] || []).map(toPx), P11];
  const leftChain = [P00, ...(edgePoints[3] || []).map(toPx), P01];

  // Build arc-length-parameterized lookup table (256 samples) for each chain
  const buildLUT = (chain, samples = 256) => {
    const cumLen = [0];
    for (let i = 1; i < chain.length; i++) {
      cumLen.push(cumLen[i - 1] + Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y));
    }
    const total = cumLen[cumLen.length - 1] || 1;
    const lutX = new Float32Array(samples);
    const lutY = new Float32Array(samples);
    let seg = 0;
    for (let s = 0; s < samples; s++) {
      const target = (s / (samples - 1)) * total;
      while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) seg++;
      const segLen = cumLen[seg + 1] - cumLen[seg] || 1;
      const t = Math.max(0, Math.min(1, (target - cumLen[seg]) / segLen));
      lutX[s] = chain[seg].x + (chain[seg + 1].x - chain[seg].x) * t;
      lutY[s] = chain[seg].y + (chain[seg + 1].y - chain[seg].y) * t;
    }
    return { lutX, lutY, samples, total };
  };

  const topLUT = buildLUT(topChain);
  const rightLUT = buildLUT(rightChain);
  const botLUT = buildLUT(botChain);
  const leftLUT = buildLUT(leftChain);

  const sampleLUT = (lut, t) => {
    const f = Math.max(0, Math.min(1, t)) * (lut.samples - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(lut.samples - 1, i0 + 1);
    const d = f - i0;
    return {
      x: lut.lutX[i0] * (1 - d) + lut.lutX[i1] * d,
      y: lut.lutY[i0] * (1 - d) + lut.lutY[i1] * d,
    };
  };

  let dstW = Math.round(Math.max(topLUT.total, botLUT.total));
  let dstH = Math.round(Math.max(leftLUT.total, rightLUT.total));
  const maxDim = 1800;
  if (dstW > maxDim || dstH > maxDim) {
    const s = maxDim / Math.max(dstW, dstH);
    dstW = Math.round(dstW * s);
    dstH = Math.round(dstH * s);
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

  // Precompute top/bot along u
  const topPts = new Array(dstW);
  const botPts = new Array(dstW);
  for (let px = 0; px < dstW; px++) {
    const u = px / Math.max(1, dstW - 1);
    topPts[px] = sampleLUT(topLUT, u);
    botPts[px] = sampleLUT(botLUT, u);
  }

  for (let py = 0; py < dstH; py++) {
    // 0.5% inset trims off dark 2-3px paper-edge shadow/background strips
    const v = 0.005 + (py / Math.max(1, dstH - 1)) * 0.99;
    const L = sampleLUT(leftLUT, v);
    const R = sampleLUT(rightLUT, v);

    for (let px = 0; px < dstW; px++) {
      const u = 0.005 + (px / Math.max(1, dstW - 1)) * 0.99;
      const T = topPts[px];
      const B = botPts[px];

      const bx = (1 - u) * (1 - v) * P00.x + u * (1 - v) * P10.x + (1 - u) * v * P01.x + u * v * P11.x;
      const by = (1 - u) * (1 - v) * P00.y + u * (1 - v) * P10.y + (1 - u) * v * P01.y + u * v * P11.y;

      const sx = Math.max(0, Math.min(sw - 1.001, (1 - v) * T.x + v * B.x + (1 - u) * L.x + u * R.x - bx));
      const sy = Math.max(0, Math.min(sh - 1.001, (1 - v) * T.y + v * B.y + (1 - u) * L.y + u * R.y - by));

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (py * dstW + px) * 4;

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
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.94);
}

/**
 * Extract an arbitrary closed polygon region onto a clean white page canvas.
 */
export async function warpCustomPolygon(src, points) {
  if (!points || points.length < 3) return src;
  const img = await loadImage(src);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const pxPts = points.map((p) => ({ x: p.x * sw, y: p.y * sh }));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pxPts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const boxW = Math.max(40, Math.round(maxX - minX));
  const boxH = Math.max(40, Math.round(maxY - minY));
  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(boxW, boxH));
  const dstW = Math.max(40, Math.round(boxW * scale));
  const dstH = Math.max(40, Math.round(boxH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');

  // Clean white background outside the traced polygon
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dstW, dstH);

  ctx.save();
  ctx.beginPath();
  pxPts.forEach((p, idx) => {
    const dx = (p.x - minX) * scale;
    const dy = (p.y - minY) * scale;
    if (idx === 0) ctx.moveTo(dx, dy);
    else ctx.lineTo(dx, dy);
  });
  ctx.closePath();
  ctx.clip();

  ctx.drawImage(img, minX, minY, boxW, boxH, 0, 0, dstW, dstH);
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.94);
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
    const vv = 0.005 * dstH + v * 0.99;
    for (let u = 0; u < dstW; u++) {
      const uu = 0.005 * dstW + u * 0.99;
      const denom = H[6] * uu + H[7] * vv + H[8];
      const sx = Math.max(0, Math.min(sw - 1.001, (H[0] * uu + H[1] * vv + H[2]) / denom));
      const sy = Math.max(0, Math.min(sh - 1.001, (H[3] * uu + H[4] * vv + H[5]) / denom));

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (v * dstW + u) * 4;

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
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.94);
}

// ---------------------------------------------------------------------------
// 3. MORPHOLOGICAL BACKGROUND ESTIMATION + SAUVOLA B&W + MAGIC COLOR
// ---------------------------------------------------------------------------

export const FILTER_PRESETS = [
  { id: 'magic', label: 'Magic Color' },
  { id: 'bw', label: 'Doc Clean' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'original', label: 'Original' },
];

/**
 * O(N) Separable 1D Sliding-Window Maximum Filter (ignores dark ink, recovers paper lighting).
 */
function slidingMax2D(src, w, h, radius) {
  const temp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const deque = new Int32Array(Math.max(w, h));

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let head = 0;
    let tail = 0;
    for (let x = 0; x < w + radius; x++) {
      if (x < w) {
        const val = src[rowOff + x];
        while (tail > head && src[rowOff + deque[tail - 1]] <= val) tail--;
        deque[tail++] = x;
      }
      const outX = x - radius;
      if (outX >= 0) {
        if (deque[head] < outX - radius) head++;
        temp[rowOff + outX] = src[rowOff + deque[head]];
      }
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let head = 0;
    let tail = 0;
    for (let y = 0; y < h + radius; y++) {
      if (y < h) {
        const val = temp[y * w + x];
        while (tail > head && temp[deque[tail - 1] * w + x] <= val) tail--;
        deque[tail++] = y;
      }
      const outY = y - radius;
      if (outY >= 0) {
        if (deque[head] < outY - radius) head++;
        dst[outY * w + x] = temp[deque[head] * w + x];
      }
    }
  }

  return dst;
}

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

function computeIntegralSq(arr, w, h) {
  const integral = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const v = arr[rowOff + x];
      rowSum += v * v;
      integral[rowOff + x] = rowSum + (y > 0 ? integral[rowOff - w + x] : 0);
    }
  }
  return integral;
}

function boxStatsFromIntegral(int1, int2, w, h, x, y, radius) {
  const x1 = Math.max(0, x - radius);
  const y1 = Math.max(0, y - radius);
  const x2 = Math.min(w - 1, x + radius);
  const y2 = Math.min(h - 1, y + radius);
  const count = (x2 - x1 + 1) * (y2 - y1 + 1);

  let s1 = int1[y2 * w + x2];
  if (x1 > 0) s1 -= int1[y2 * w + (x1 - 1)];
  if (y1 > 0) s1 -= int1[(y1 - 1) * w + x2];
  if (x1 > 0 && y1 > 0) s1 += int1[(y1 - 1) * w + (x1 - 1)];
  const mean = s1 / count;

  if (!int2) return { mean, std: 0 };

  let s2 = int2[y2 * w + x2];
  if (x1 > 0) s2 -= int2[y2 * w + (x1 - 1)];
  if (y1 > 0) s2 -= int2[(y1 - 1) * w + x2];
  if (x1 > 0 && y1 > 0) s2 += int2[(y1 - 1) * w + (x1 - 1)];
  const variance = Math.max(0, s2 / count - mean * mean);
  return { mean, std: Math.sqrt(variance) };
}

/**
 * Estimate smooth paper background via 4x-downscaled morphological dilation + bilinear upsampling.
 * Produces a silky-smooth illumination field in <15ms without halos or blotches.
 */
function estimatePaperBackground(channel, w, h) {
  const ds = 4;
  const sw = Math.max(16, Math.floor(w / ds));
  const sh = Math.max(16, Math.floor(h / ds));
  const small = new Float32Array(sw * sh);

  for (let sy = 0; sy < sh; sy++) {
    const y = Math.min(h - 1, sy * ds);
    for (let sx = 0; sx < sw; sx++) {
      const x = Math.min(w - 1, sx * ds);
      small[sy * sw + sx] = channel[y * w + x];
    }
  }

  const dilateRad = Math.max(6, Math.round(Math.max(sw, sh) / 24));
  const dilated = slidingMax2D(small, sw, sh, dilateRad);
  const smoothInt = computeIntegral(dilated, sw, sh);
  const smoothRad = Math.max(5, Math.round(dilateRad * 0.85));
  const smallBg = new Float32Array(sw * sh);

  for (let sy = 0; sy < sh; sy++) {
    for (let sx = 0; sx < sw; sx++) {
      smallBg[sy * sw + sx] = boxStatsFromIntegral(smoothInt, null, sw, sh, sx, sy, smoothRad).mean;
    }
  }

  // Bilinear upsample back to full resolution
  const bg = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / Math.max(1, h - 1)) * (sh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const dy = fy - y0;

    for (let x = 0; x < w; x++) {
      const fx = (x / Math.max(1, w - 1)) * (sw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const dx = fx - x0;

      const v00 = smallBg[y0 * sw + x0];
      const v10 = smallBg[y0 * sw + x1];
      const v01 = smallBg[y1 * sw + x0];
      const v11 = smallBg[y1 * sw + x1];

      bg[y * w + x] =
        v00 * (1 - dx) * (1 - dy) +
        v10 * dx * (1 - dy) +
        v01 * (1 - dx) * dy +
        v11 * dx * dy;
    }
  }
  return bg;
}

/**
 * Fast 3x3 unsharp mask on a grayscale or RGB buffer to keep text edges razor sharp.
 */
function applyUnsharpMask(data, w, h, amount = 0.35) {
  const copy = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[i + c];
        const avg =
          (copy[i - 4 + c] + copy[i + 4 + c] + copy[i - w * 4 + c] + copy[i + w * 4 + c]) * 0.25;
        const val = center + amount * (center - avg);
        data[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
  }
}

/**
 * Apply researched document enhancement:
 * - 'magic': Morphological paper-bg division + ink-preserving gamma (1.28) + soft white roll-off + unsharp mask
 * - 'bw': Morphological paper-bg division + Sauvola adaptive binarization (m * [1 + k * (s/128 - 1)])
 * - 'grayscale': Morphological paper-bg division + ink-preserving contrast
 * - 'original': Unmodified + brightness/contrast
 */
export async function applyScanFilter(
  src,
  filterId = 'magic',
  brightness = 0,
  contrast = 0,
  options = {}
) {
  const {
    whiteCutoff = 198,
    sharpness = 0.4,
    vibrance = 1.3,
    bwSensitivity = 0.24,
  } = options;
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
    const lumArr = new Float32Array(n);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      lumArr[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }

    const bgL = estimatePaperBackground(lumArr, w, h);

    // Pivot at paper-ink boundary (~198):
    // >= pivot smoothly brightens to pure white paper (255), never blackish!
    // < pivot deepens ink contrast cleanly while preserving ink colors.
    const pivot = whiteCutoff - brightness * 0.45;
    const inkGain = Math.max(1.2, 2.2 + contrast * 0.02);

    for (let p = 0; p < n; p++) {
      const i = p * 4;
      const origLum = Math.max(1, lumArr[p]);
      const normLum = Math.min(255, Math.max(0, (origLum / Math.max(24, bgL[p])) * 250));

      let targetLum;
      if (normLum >= pivot + 26) {
        targetLum = 255;
      } else if (normLum >= pivot) {
        // Smooth ramp from pivot -> 255 so paper is crisp white without hard edges
        const t = (normLum - pivot) / 26;
        targetLum = pivot + t * (255 - pivot);
      } else {
        targetLum = Math.max(0, pivot - (pivot - normLum) * inkGain);
      }

      const scale = targetLum / origLum;
      let r = data[i] * scale;
      let g = data[i + 1] * scale;
      let b = data[i + 2] * scale;

      if (normLum < pivot + 26) {
        const avg = (r + g + b) / 3;
        r = avg + (r - avg) * vibrance;
        g = avg + (g - avg) * vibrance;
        b = avg + (b - avg) * vibrance;
      }

      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
    }

    if (sharpness > 0) applyUnsharpMask(data, w, h, sharpness);
  } else if (filterId === 'bw' || filterId === 'grayscale') {
    const gray = new Float32Array(n);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }

    const bg = estimatePaperBackground(gray, w, h);
    const norm = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      norm[p] = Math.min(255, Math.max(0, (gray[p] / Math.max(24, bg[p])) * 252));
    }

    if (filterId === 'grayscale') {
      const gamma = Math.max(0.7, 1.3 - brightness * 0.006);
      const cFactor = (259 * (contrast + 12 + 255)) / (255 * (259 - (contrast + 12)));
      for (let p = 0; p < n; p++) {
        let v = norm[p] >= 238 ? 255 : Math.pow(norm[p] / 255, gamma) * 255;
        v = Math.max(0, Math.min(255, cFactor * (v - 128) + 128));
        const i = p * 4;
        data[i] = data[i + 1] = data[i + 2] = v;
      }
      if (sharpness > 0) applyUnsharpMask(data, w, h, Math.min(1, sharpness * 0.85));
    } else {
      // True Sauvola Adaptive Thresholding on morphological-normalized paper
      const int1 = computeIntegral(norm, w, h);
      const int2 = computeIntegralSq(norm, w, h);
      const winRad = Math.max(10, Math.round(Math.max(w, h) / 60));
      const k = Math.max(0.06, Math.min(0.48, bwSensitivity - brightness * 0.002 + contrast * 0.001));

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          const { mean, std } = boxStatsFromIntegral(int1, int2, w, h, x, y, winRad);
          const thresh = mean * (1 + k * (std / 128 - 1));
          const diff = norm[p] - thresh;

          let v;
          if (diff >= 8) v = 255;
          else if (diff <= -10) v = 12;
          else v = Math.round(((diff + 10) / 18) * 243 + 12);

          const i = p * 4;
          data[i] = data[i + 1] = data[i + 2] = v;
        }
      }
    }
  } else {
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
 * mode: 'save' (download) | 'share' (native OS / Android share sheet with fallback to download)
 */
export async function exportDocumentToPdf(
  doc,
  { pageSize = 'fit', quality = 0.85, includeHeader = false, fileName = '', mode = 'save' } = {}
) {
  const pages = doc.pages || [];
  if (pages.length === 0) return { shared: false };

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
    const margin = includeHeader && pageSize !== 'fit' ? 12 : 0;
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
      pdf.text(fileName.trim() || doc.title || 'Document', margin, 7);
      pdf.text(`Page ${i + 1} of ${pages.length}`, pdfW - margin, pdfH - 4, { align: 'right' });
    }

    pdf.addImage(compressedUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  }

  const rawName = fileName.trim() || doc.title || `Scan-${new Date().toISOString().slice(0, 10)}`;
  const safeName = rawName.replace(/[^a-z0-9_\-\s]/gi, '').trim() || 'document';

  if (mode === 'share' && navigator.share) {
    const blob = pdf.output('blob');
    const file = new File([blob], `${safeName}.pdf`, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: safeName });
        return { shared: true };
      } catch (err) {
        if (err?.name === 'AbortError') return { shared: false, cancelled: true };
      }
    }
  }

  pdf.save(`${safeName}.pdf`);
  return { shared: false, saved: true };
}
