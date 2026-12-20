/**
 * Procedural Canvas 2D PBR textures & Studio Softbox IBL Environment Map.
 * Zero external image dependencies — crisp editorial typography lets you verify
 * UV orientation, wrapCover alignment, and page curvature directly in 3D.
 */
import * as THREE from 'three';
import { BookMaterialSet } from '../book/meshBuilder';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function addLinenGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.04): void {
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(0,0,0,${alpha * 1.1})`;
  for (let x = 0; x < w; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFrontDesign(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, accent = '#d4a853', bgTop = '#1c2b3d', bgBot = '#121d2b'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();

  const grad = ctx.createLinearGradient(x0, y0, x0 + w * 0.4, y0 + h);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, w, h);

  // Subtle geometric border
  const pad = w * 0.075;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(2, w * 0.003);
  ctx.strokeRect(x0 + pad, y0 + pad, w - pad * 2, h - pad * 2);
  ctx.globalAlpha = 0.25;
  ctx.strokeRect(x0 + pad * 1.25, y0 + pad * 1.25, w - pad * 2.5, h - pad * 2.5);
  ctx.globalAlpha = 1;

  // Top label
  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(w * 0.032)}px "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('COMPUTATIONAL BOOKBINDING', x0 + w * 0.5, y0 + h * 0.14);

  // Main title
  ctx.fillStyle = '#f4efe6';
  ctx.font = `700 ${Math.round(w * 0.095)}px Georgia, "Times New Roman", serif`;
  ctx.fillText('PARAMETRIC', x0 + w * 0.5, y0 + h * 0.245);
  ctx.fillText('BOOK', x0 + w * 0.5, y0 + h * 0.325);

  // Subtitle
  ctx.fillStyle = 'rgba(244,239,230,0.72)';
  ctx.font = `400 ${Math.round(w * 0.033)}px "Inter", system-ui, sans-serif`;
  ctx.fillText('Cubic Bézier Solvers & DOF Constraints', x0 + w * 0.5, y0 + h * 0.385);

  // Stylized Bezier cross-section emblem in the center
  const cx = x0 + w * 0.5;
  const cy = y0 + h * 0.58;
  const r = w * 0.28;

  // Fine grid circle
  ctx.strokeStyle = 'rgba(212, 168, 83, 0.18)';
  ctx.lineWidth = Math.max(1.5, w * 0.002);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
  ctx.stroke();

  // Layered open-book Bezier fan emblem
  for (let i = 0; i < 7; i++) {
    const f = i / 6;
    ctx.strokeStyle = i === 6 ? accent : `rgba(212, 168, 83, ${0.22 + f * 0.55})`;
    ctx.lineWidth = i === 6 ? Math.max(3, w * 0.005) : Math.max(1.5, w * 0.0022);
    // Left page arch
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.28 - f * r * 0.22);
    ctx.bezierCurveTo(
      cx - r * 0.12,
      cy - r * (0.2 + f * 0.55),
      cx - r * 0.6,
      cy - r * (0.1 + f * 0.15),
      cx - r * (0.95 - f * 0.08),
      cy + r * (0.28 - f * 0.28),
    );
    ctx.stroke();
    // Right page arch
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.28 - f * r * 0.22);
    ctx.bezierCurveTo(
      cx + r * 0.12,
      cy - r * (0.2 + f * 0.55),
      cx + r * 0.6,
      cy - r * (0.1 + f * 0.15),
      cx + r * (0.95 - f * 0.08),
      cy + r * (0.28 - f * 0.28),
    );
    ctx.stroke();
  }

  // Spine arch beneath emblem
  ctx.strokeStyle = '#f4efe6';
  ctx.lineWidth = Math.max(2.5, w * 0.004);
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r * 0.34);
  ctx.lineTo(cx - r * 0.18, cy + r * 0.34);
  ctx.bezierCurveTo(cx - r * 0.18, cy + r * 0.44, cx + r * 0.18, cy + r * 0.44, cx + r * 0.18, cy + r * 0.34);
  ctx.lineTo(cx + r, cy + r * 0.34);
  ctx.stroke();

  // Bottom colophon
  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(w * 0.028)}px ui-monospace, Consolas, monospace`;
  ctx.fillText('SOLVERS A–F  ·  21 PRESETS  ·  MT19937(100)', x0 + w * 0.5, y0 + h * 0.855);
  ctx.fillStyle = 'rgba(244,239,230,0.55)';
  ctx.font = `500 ${Math.round(w * 0.026)}px "Inter", system-ui, sans-serif`;
  ctx.fillText('OPENMOCKUP · 3D STUDIO ENGINE', x0 + w * 0.5, y0 + h * 0.895);

  ctx.restore();
}

function drawSpineDesign(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, accent = '#d4a853', bg = '#162333'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();

  ctx.fillStyle = bg;
  ctx.fillRect(x0, y0, w, h);

  // Decorative foil bands at top & bottom of spine
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.75;
  const bandH = h * 0.008;
  ctx.fillRect(x0 + w * 0.12, y0 + h * 0.08, w * 0.76, bandH);
  ctx.fillRect(x0 + w * 0.12, y0 + h * 0.10, w * 0.76, bandH * 0.5);
  ctx.fillRect(x0 + w * 0.12, y0 + h * 0.88, w * 0.76, bandH * 0.5);
  ctx.fillRect(x0 + w * 0.12, y0 + h * 0.90, w * 0.76, bandH);
  ctx.globalAlpha = 1;

  // Vertical spine title (rotated +90 deg so readable top-to-bottom)
  ctx.translate(x0 + w * 0.5, y0 + h * 0.5);
  ctx.rotate(Math.PI * 0.5);
  ctx.fillStyle = '#f4efe6';
  ctx.font = `700 ${Math.round(Math.min(w * 0.42, h * 0.036))}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PARAMETRIC BOOK  ·  GEOMETRY ENGINE', 0, 0);

  ctx.restore();
}

function drawBackDesign(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, accent = '#d4a853', bgTop = '#192738', bgBot = '#111b28'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();

  const grad = ctx.createLinearGradient(x0, y0, x0, y0 + h);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, w, h);

  const pad = w * 0.1;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(2, w * 0.0025);
  ctx.strokeRect(x0 + pad * 0.75, y0 + pad * 0.75, w - pad * 1.5, h - pad * 1.5);
  ctx.globalAlpha = 1;

  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(w * 0.034)}px "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('MATHEMATICAL SPECIFICATION', x0 + pad * 1.2, y0 + h * 0.18);

  ctx.fillStyle = 'rgba(244,239,230,0.82)';
  ctx.font = `400 ${Math.round(w * 0.028)}px Georgia, serif`;
  const lines = [
    '7-Layer Degree-of-Freedom Reduction:',
    '• Solver A: Arc-length bisection (tol 1e-4)',
    '• Solver B: 1D vertical-shift page landing',
    '• Solver C: Spine weight partitioning',
    '• Solver D: Curved-spine tangent snapping',
    '• Solver E: Joint groove width compensation',
    '• Solver F: Perimeter-conserved dust jacket',
  ];
  lines.forEach((line, i) => {
    ctx.fillText(line, x0 + pad * 1.2, y0 + h * (0.25 + i * 0.048));
  });

  // Clean ISBN barcode box bottom-right
  const bx = x0 + w * 0.56;
  const by = y0 + h * 0.76;
  const bw = w * 0.28;
  const bh = h * 0.105;
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = '#141921';
  let curX = bx + bw * 0.08;
  const barW = (bw * 0.84) / 34;
  for (let i = 0; i < 34; i++) {
    const thick = ((i * 7 + 3) % 5) < 2 ? 1.4 : 0.7;
    if (i % 2 === 0 || (i * 11) % 7 === 0) {
      ctx.fillRect(curX, by + bh * 0.12, barW * thick * 0.7, bh * 0.64);
    }
    curX += barW;
  }
  ctx.font = `600 ${Math.round(w * 0.021)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('ISBN 978-0-595-BEZIER', bx + bw * 0.5, by + bh * 0.91);

  ctx.restore();
}

function createFrontTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1536, 2304);
  drawFrontDesign(ctx, 0, 0, 1536, 2304);
  addLinenGrain(ctx, 1536, 2304, 0.032);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function createSpineTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(384, 2304);
  drawSpineDesign(ctx, 0, 0, 384, 2304);
  addLinenGrain(ctx, 384, 2304, 0.032);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function createBackTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1536, 2304);
  drawBackDesign(ctx, 0, 0, 1536, 2304);
  addLinenGrain(ctx, 1536, 2304, 0.032);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/** Seamless continuous [Back | Spine | Front] 3K+ wrapCover texture for crisp 4K close-up rendering */
function createWrapCoverTexture(): THREE.CanvasTexture {
  const W = 3072;
  const H = 1920;
  const [c, ctx] = makeCanvas(W, H);
  const spineFrac = 3.0 / (2 * 15.0 + 3.0); // matches default 15 : 3 : 15
  const sideW = Math.round(W * (1 - spineFrac) * 0.5);
  const spineW = W - sideW * 2;

  drawBackDesign(ctx, 0, 0, sideW, H, '#e5b869', '#1e2f42', '#121d2b');
  drawSpineDesign(ctx, sideW, 0, spineW, H, '#e5b869', '#182738');
  drawFrontDesign(ctx, sideW + spineW, 0, sideW, H, '#e5b869', '#1e2f42', '#121d2b');

  // Continuous golden horizon band spanning Back -> Spine -> Front to demonstrate wrapCover continuity!
  ctx.strokeStyle = 'rgba(229, 184, 105, 0.72)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.71);
  ctx.bezierCurveTo(W * 0.25, H * 0.65, W * 0.75, H * 0.77, W, H * 0.71);
  ctx.stroke();

  addLinenGrain(ctx, W, H, 0.028);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/** Architectural terracotta/ivory Dust Jacket texture [Back Flap | Back | Spine | Front | Front Flap] */
function createDustJacketTexture(): THREE.CanvasTexture {
  const W = 3072;
  const H = 1536;
  const [c, ctx] = makeCanvas(W, H);

  ctx.fillStyle = '#efe7d6';
  ctx.fillRect(0, 0, W, H);

  // Segments proportional to typical 48cm jacket: ~[6 | 15 | 3 | 15 | 6]
  const flapW = Math.round(W * 0.14);
  const coverW = Math.round(W * 0.32);
  const spineW = W - 2 * flapW - 2 * coverW;

  // Front & Back jacket panels (terracotta architectural editorial)
  drawBackDesign(ctx, flapW, 0, coverW, H, '#f4efe6', '#8f3f2c', '#6c2c1d');
  drawSpineDesign(ctx, flapW + coverW, 0, spineW, H, '#f4efe6', '#7a3323');
  drawFrontDesign(ctx, flapW + coverW + spineW, 0, coverW, H, '#f4efe6', '#9a4531', '#6e2e1e');

  // Flaps (warm ivory with crisp dark typography)
  ctx.fillStyle = '#2d241f';
  ctx.font = '700 33px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FRONT FLAP', W - flapW + 36, 225);
  ctx.font = '400 25px Georgia, serif';
  ctx.fillStyle = '#4f433a';
  ['Perimeter-conserved', '7-segment dust jacket', 'with 0.001 cm wrap', 'clearance & auto flap', 'trimming (Solver F).'].forEach(
    (t, i) => ctx.fillText(t, W - flapW + 36, 315 + i * 48),
  );

  ctx.fillStyle = '#2d241f';
  ctx.font = '700 33px "Inter", sans-serif';
  ctx.fillText('COLOPHON', 36, 225);
  ctx.font = '400 25px Georgia, serif';
  ctx.fillStyle = '#4f433a';
  ['Parametric 3D book', 'and packaging mockup', 'engine powered by', 'Three.js, WebGL2 &', 'openMockup Studio.'].forEach(
    (t, i) => ctx.fillText(t, 36, 315 + i * 48),
  );

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/** Realistic typeset book page textures (Left Page 142 & Right Page 143) */
function createPageTexture(side: 'left' | 'right'): THREE.CanvasTexture {
  const W = 1024;
  const H = 1440;
  const [c, ctx] = makeCanvas(W, H);

  // Archival warm paper base
  ctx.fillStyle = '#f6f0e4';
  ctx.fillRect(0, 0, W, H);

  // Subtle gutter shading (right edge for left page, left edge for right page)
  const gutterGrad =
    side === 'left'
      ? ctx.createLinearGradient(W * 0.78, 0, W, 0)
      : ctx.createLinearGradient(0, 0, W * 0.22, 0);
  if (side === 'left') {
    gutterGrad.addColorStop(0, 'rgba(60,48,35,0)');
    gutterGrad.addColorStop(1, 'rgba(60,48,35,0.14)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(W * 0.78, 0, W * 0.22, H);
  } else {
    gutterGrad.addColorStop(0, 'rgba(60,48,35,0.14)');
    gutterGrad.addColorStop(1, 'rgba(60,48,35,0)');
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(0, 0, W * 0.22, H);
  }

  const mL = side === 'left' ? 110 : 145;
  const mR = side === 'left' ? 145 : 110;
  const textW = W - mL - mR;

  // Running header
  ctx.fillStyle = '#7a6f61';
  ctx.font = '600 20px "Inter", sans-serif';
  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.fillText(
    side === 'left' ? 'CHAPTER IV  ·  DEGREE-OF-FREEDOM CONSTRAINTS' : 'INEXTENSIBLE PAPER & FORE-EDGE CREEP',
    side === 'left' ? mL : W - mR,
    92,
  );
  ctx.strokeStyle = 'rgba(122, 111, 97, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(mL, 112);
  ctx.lineTo(W - mR, 112);
  ctx.stroke();

  if (side === 'left') {
    ctx.fillStyle = '#1f2329';
    ctx.textAlign = 'left';
    ctx.font = '700 44px Georgia, serif';
    ctx.fillText('4.2  Arc-Length Conservation', mL, 195);

    ctx.fillStyle = '#33302b';
    ctx.font = '400 25px Georgia, serif';
    const body1 = [
      'A physical sheet of paper resists stretching along its cross-section.',
      'Rather than asking designers to place hundreds of control vertices,',
      'each page block is defined solely by two boundary cubic Bézier',
      'curves C₀ and C₁ anchored to a partitioned spine curve S(t).',
      '',
      'For leaf index i ∈ [0, N−1], a linear homotopy M(t) blends C₀',
      'and C₁, snaps its spine anchor and exit tangent vector (p₂ − p₁)',
      'onto the curved spine, and executes binary arc-length bisection:',
    ];
    body1.forEach((line, i) => ctx.fillText(line, mL, 265 + i * 42));

    // Formula callout card
    ctx.fillStyle = '#ece4d3';
    ctx.fillRect(mL, 625, textW, 138);
    ctx.fillStyle = '#8b2635';
    ctx.fillRect(mL, 625, 8, 138);
    ctx.fillStyle = '#1e252e';
    ctx.font = '600 26px ui-monospace, Consolas, monospace';
    ctx.fillText('L( sub(M_i, 0, t*) ) = W_page − Δ_adj', mL + 36, 682);
    ctx.fillStyle = '#5c5348';
    ctx.font = '400 22px ui-monospace, Consolas, monospace';
    ctx.fillText('tol = 1e-4  ·  N_leaves = max(16, ⌊L(S)·ρ⌋)', mL + 36, 728);

    ctx.fillStyle = '#33302b';
    ctx.font = '400 25px Georgia, serif';
    const body2 = [
      'Because inner spread pages climb a steeper gutter arch than outer',
      'pages resting near the board, enforcing equal arc length W_page',
      'automatically retracts inner fore-edges—reproducing authentic',
      'bookbinding Creep without any ad-hoc manual offset curves.',
      '',
      'When Complex Leaves mode is enabled, a deterministic Mersenne',
      'Twister MT19937 (seed = 100) perturbs internal sheets along both',
      'fore-edge tangent and Z-height while pinning outermost pages to 0.',
    ];
    body2.forEach((line, i) => ctx.fillText(line, mL, 835 + i * 42));
  } else {
    // Right page: crisp technical blueprint illustration + table
    ctx.fillStyle = '#1f2329';
    ctx.textAlign = 'left';
    ctx.font = '700 38px Georgia, serif';
    ctx.fillText('Fig. 4.3  SpreadMiddle Cross-Section', mL, 190);

    // Diagram frame
    const dx = mL;
    const dy = 230;
    const dw = textW;
    const dh = 460;
    ctx.fillStyle = '#ece5d6';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeStyle = '#c5baa5';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, dw, dh);

    // Subtle grid inside figure
    ctx.strokeStyle = 'rgba(80,70,58,0.08)';
    ctx.lineWidth = 1;
    for (let gx = dx + 40; gx < dx + dw; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, dy);
      ctx.lineTo(gx, dy + dh);
      ctx.stroke();
    }
    for (let gy = dy + 40; gy < dy + dh; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(dx, gy);
      ctx.lineTo(dx + dw, gy);
      ctx.stroke();
    }

    // Draw open book cross-section curves in diagram
    const cx = dx + dw * 0.5;
    const baseY = dy + dh * 0.78;
    // Covers
    ctx.strokeStyle = '#1c2b3d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(dx + 45, baseY);
    ctx.lineTo(cx - 58, baseY - 22);
    ctx.bezierCurveTo(cx - 58, baseY, cx + 58, baseY, cx + 58, baseY - 22);
    ctx.lineTo(dx + dw - 45, baseY);
    ctx.stroke();

    // Headband arch
    ctx.strokeStyle = '#8b2635';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 54, baseY - 26);
    ctx.bezierCurveTo(cx, baseY - 90, cx, baseY - 90, cx + 54, baseY - 26);
    ctx.stroke();

    // Sampled leaves showing creep
    for (let k = 0; k < 8; k++) {
      const f = k / 7;
      ctx.strokeStyle = k === 7 ? '#b8532a' : `rgba(45, 76, 114, ${0.35 + f * 0.5})`;
      ctx.lineWidth = k === 7 ? 3.2 : 1.6;
      const sx = cx - 48 * (1 - f);
      const sy = baseY - 30 - f * 40;
      const ex = dx + 68 + f * 38;
      const ey = baseY - 14 - f * 80;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx, sy - 60 - f * 95, cx - 140, ey - 30, ex, ey);
      ctx.stroke();
      // Mirror right
      ctx.beginPath();
      ctx.moveTo(cx + (cx - sx), sy);
      ctx.bezierCurveTo(cx + (cx - sx), sy - 60 - f * 95, cx + 140, ey - 30, dx + dw - (ex - dx), ey);
      ctx.stroke();
    }

    ctx.fillStyle = '#5a5045';
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText('Hollow-back arch (4T/15), Pythagorean cover landing & fore-edge Creep.', mL, dy + dh + 38);

    // Summary parameter table
    const ty = 785;
    ctx.fillStyle = '#1f2329';
    ctx.font = '700 24px "Inter", sans-serif';
    ctx.fillText('Binding Mechanics Comparison', mL, ty);

    const rows = [
      ['Type', 'Spine / Fold', 'Special Damping / Trim'],
      ['HardCover', 'Rigid arch + Headband', 'Joint groove + Dust jacket'],
      ['Paperback', '2-seg concave soft spine', 'Thick-book damping s₁, s₂'],
      ['Magazine', 'Saddle fold + 2 Staples', 'h_arch = min(1, 2/T²) & X-trim'],
    ];
    rows.forEach((r, idx) => {
      const ry = ty + 46 + idx * 62;
      if (idx === 0) {
        ctx.fillStyle = '#e5dccb';
        ctx.fillRect(mL, ry - 32, textW, 48);
      }
      ctx.fillStyle = idx === 0 ? '#1c2b3d' : '#3a352e';
      ctx.font = idx === 0 ? '700 20px "Inter", sans-serif' : '400 21px Georgia, serif';
      ctx.fillText(r[0], mL + 12, ry);
      ctx.fillText(r[1], mL + 175, ry);
      ctx.fillText(r[2], mL + 440, ry);
      ctx.strokeStyle = 'rgba(122,111,97,0.28)';
      ctx.beginPath();
      ctx.moveTo(mL, ry + 18);
      ctx.lineTo(W - mR, ry + 18);
      ctx.stroke();
    });

    ctx.fillStyle = '#33302b';
    ctx.font = '400 24px Georgia, serif';
    ctx.fillText('Every preset reduces dozens of 3D mesh degrees of freedom into', mL, 1110);
    ctx.fillText('a compact set of physical dimensions (W, H, T, t_c) that stay', mL, 1150);
    ctx.fillText('guaranteed watertight, grounded, and printable across all ranges.', mL, 1190);
  }

  // Page folio at bottom
  ctx.fillStyle = '#6f6558';
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = side === 'left' ? 'left' : 'right';
  ctx.fillText(side === 'left' ? '142' : '143', side === 'left' ? mL : W - mR, H - 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

/** Deterministic PRNG for procedural paper fibers & page stack signatures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural Book Block Leaves PBR texture set (Albedo + Tangent Normal + Roughness).
 *
 * Multi-scale clustered page signature structure designed to stay crisp under WebGL trilinear mipmaps:
 *  - Macro bookbinding signature seams (~14 irregular groups) that stay crisp even at 3/4 view distance
 *  - Mid-frequency uneven sheet bundles (~46 organic clusters across block thickness)
 *  - High-frequency individual sheet micro-edges (~150 leaves) for zoomed-in & open-book close-ups
 *  - Front/back cover contact AO recesses at u ≈ 0 and u ≈ 1
 *  - Seamless periodic guillotine-cut fiber variation along v (height)
 *  - Phase-locked tangent-space NormalMap + RoughnessMap (satin sheared paper crests vs matte crevices)
 */
function createLeavesPbrMaps(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 256;
  const rng = mulberry32(0x50617065);

  // 1. Build 1D multi-scale paper height profile h1d[x] in [0, 1] (1 = raised bright paper crest, 0 = deep dark crevice)
  const h1d = new Float32Array(W);
  h1d.fill(1.0);

  // Layer A: Macro bookbinding signature seams (~16 irregular folds across thickness — survive mipmap L3/L4!)
  const sigPositions: number[] = [];
  let cursor = 18 + rng() * 12;
  while (cursor < W - 18) {
    sigPositions.push(cursor);
    cursor += 24 + rng() * 18;
  }
  for (const sx of sigPositions) {
    const halfW = 2.2 + rng() * 1.9;
    const depth = 0.56 + rng() * 0.26;
    const x0 = Math.max(0, Math.floor(sx - halfW * 2.2));
    const x1 = Math.min(W - 1, Math.ceil(sx + halfW * 2.2));
    for (let x = x0; x <= x1; x++) {
      const d = (x - sx) / halfW;
      const groove = Math.exp(-d * d * 1.65) * depth;
      h1d[x] = Math.max(0.03, h1d[x] - groove);
    }
  }

  // Layer B: Mid-frequency uneven sheet bundle crevices (~56 organic clusters)
  cursor = 6 + rng() * 5;
  while (cursor < W - 6) {
    const halfW = 1.0 + rng() * 1.15;
    const depth = 0.28 + rng() * 0.34;
    const x0 = Math.max(0, Math.floor(cursor - halfW * 2.1));
    const x1 = Math.min(W - 1, Math.ceil(cursor + halfW * 2.1));
    for (let x = x0; x <= x1; x++) {
      const d = (x - cursor) / halfW;
      const groove = Math.exp(-d * d * 2.0) * depth;
      h1d[x] = Math.max(0.03, h1d[x] - groove);
    }
    cursor += 6.2 + rng() * 6.2;
  }

  // Layer C: Fine individual sheet micro-steps (~165 leaves for close-up inspection)
  const leafTone = new Float32Array(W);
  let curSheetTint = 0;
  let sheetStep = 0;
  for (let x = 0; x < W; x++) {
    if (sheetStep <= 0) {
      sheetStep = 2 + Math.floor(rng() * 3);
      // Individual sheet warm/cool paper variation (real editorial paper sheets vary slightly in ivory tone)
      curSheetTint = (rng() - 0.5) * 0.18;
      // Sharp micro-gap between consecutive sheets
      h1d[x] = Math.max(0.02, h1d[x] - (0.18 + rng() * 0.18));
    }
    leafTone[x] = curSheetTint;
    sheetStep--;
  }

  // Layer D: Crisp cover-to-pageblock contact recess shadows at outer edges (u ≈ 0 & u ≈ 1)
  for (let x = 0; x < 12; x++) {
    const k = 1 - x / 12;
    const ao = k * k * 0.56;
    h1d[x] = Math.max(0.02, h1d[x] - ao);
    h1d[W - 1 - x] = Math.max(0.02, h1d[W - 1 - x] - ao);
  }

  // 2. Build seamless 2D heightfield H2D[y * W + x] with gentle vertical paper-edge wobble & fine cut fiber
  const h2d = new Float32Array(W * H);
  // Precompute per-column vertical phase for organic paper-edge depth drift (periodic over H!)
  const colPhase1 = new Float32Array(W);
  const colPhase2 = new Float32Array(W);
  const colAmp = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    colPhase1[x] = rng() * Math.PI * 2;
    colPhase2[x] = rng() * Math.PI * 2;
    colAmp[x] = 0.025 + rng() * 0.045;
  }

  for (let y = 0; y < H; y++) {
    const ty = (y / H) * Math.PI * 2;
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const drift =
        (Math.sin(ty * 2 + colPhase1[x]) * 0.6 + Math.sin(ty * 5 + colPhase2[x]) * 0.4) * colAmp[x];
      const fiber = (rng() - 0.5) * 0.045;
      h2d[rowOff + x] = Math.min(1, Math.max(0, h1d[x] + drift + fiber));
    }
  }

  // 3. Render Albedo, Tangent-Space NormalMap, and RoughnessMap in lockstep
  const [albedoC, albedoCtx] = makeCanvas(W, H);
  const [normalC, normalCtx] = makeCanvas(W, H);
  const [roughC, roughCtx] = makeCanvas(W, H);

  const albedoImg = albedoCtx.createImageData(W, H);
  const normalImg = normalCtx.createImageData(W, H);
  const roughImg = roughCtx.createImageData(W, H);

  const aData = albedoImg.data;
  const nData = normalImg.data;
  const rData = roughImg.data;

  const slopeStrengthX = 6.8;
  const slopeStrengthY = 0.7;

  for (let y = 0; y < H; y++) {
    const yPrev = (y - 1 + H) % H;
    const yNext = (y + 1) % H;
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const p4 = idx * 4;
      const h = h2d[idx];

      // Albedo: crisp archival ivory paper crests (#f7f3ea) -> physical shadowed inter-signature crevices (#625b50)
      // Keeps paper looking bright white while giving unmistakable sheet separation under ACES/AgX highlight compression!
      const lit = Math.pow(h, 1.12);
      const tint = leafTone[x] * 26;
      const r = Math.min(255, Math.max(0, Math.round(98 + lit * 149 + tint)));
      const g = Math.min(255, Math.max(0, Math.round(91 + lit * 152 + tint * 0.92)));
      const b = Math.min(255, Math.max(0, Math.round(80 + lit * 154 + tint * 0.74)));
      aData[p4] = r;
      aData[p4 + 1] = g;
      aData[p4 + 2] = b;
      aData[p4 + 3] = 255;

      // Tangent-space normal from heightfield central differences (tileable in both U and V)
      const xPrev = (x - 1 + W) % W;
      const xNext = (x + 1) % W;
      const dHdx = (h2d[rowOff + xNext] - h2d[rowOff + xPrev]) * slopeStrengthX;
      const dHdy = (h2d[yNext * W + x] - h2d[yPrev * W + x]) * slopeStrengthY;
      let nx = -dHdx;
      let ny = -dHdy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      nData[p4] = Math.round((nx * 0.5 + 0.5) * 255);
      nData[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nData[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nData[p4 + 3] = 255;

      // Roughness: smooth guillotine-trimmed crests (~0.46) vs deeply occluded matte grooves (~0.96)
      const roughVal = Math.round((0.96 - lit * 0.50) * 255);
      rData[p4] = roughVal;
      rData[p4 + 1] = roughVal;
      rData[p4 + 2] = roughVal;
      rData[p4 + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;

  const normalMap = new THREE.CanvasTexture(normalC);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 16;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 16;

  return { map, normalMap, roughnessMap };
}

/**
 * Procedural Paper Fiber Roughness / Micro-Bump texture for matte coated & uncoated
 * book covers and pages.
 */
function createPaperFiberTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const rng = mulberry32(0x46696272);
  const img = ctx.createImageData(S, S);
  const d = img.data;

  // Low-frequency subtle paper cloud + high-frequency pulp grain
  const grid = 32;
  const coarse = new Float32Array(grid * grid);
  for (let i = 0; i < coarse.length; i++) coarse[i] = rng();

  const sampleCoarse = (u: number, v: number): number => {
    const gx = u * grid;
    const gy = v * grid;
    const x0 = Math.floor(gx) % grid;
    const y0 = Math.floor(gy) % grid;
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const c00 = coarse[y0 * grid + x0];
    const c10 = coarse[y0 * grid + x1];
    const c01 = coarse[y1 * grid + x0];
    const c11 = coarse[y1 * grid + x1];
    return (c00 * (1 - sx) + c10 * sx) * (1 - sy) + (c01 * (1 - sx) + c11 * sx) * sy;
  };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const p4 = (y * S + x) * 4;
      const cloud = sampleCoarse(x / S, y / S);
      const fine = rng();
      // Neutral bright paper grain profile (~222 +/- 16)
      const val = Math.min(255, Math.max(170, Math.round(202 + cloud * 26 + fine * 18)));
      d[p4] = val;
      d[p4 + 1] = val;
      d[p4 + 2] = val;
      d[p4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle short paper pulp fibers
  ctx.strokeStyle = 'rgba(180, 180, 180, 0.22)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 420; i++) {
    const x0 = rng() * S;
    const y0 = rng() * S;
    const ang = rng() * Math.PI * 2;
    const len = 4 + rng() * 9;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  return tex;
}

/** Woven burgundy & cream diagonal headband cloth texture */
function createHeadbandTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b2635';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#ede3cc';
  for (let i = -256; i < 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 14, 0);
    ctx.lineTo(i + 14 + 256, 256);
    ctx.lineTo(i + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  addLinenGrain(ctx, 256, 256, 0.08);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/** Vibrant Collector's Edition Stepback Inner Front Artwork Plate (exposed along right strip when front cover is trimmed) */
function createStepbackPageTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1536;
  const [c, ctx] = makeCanvas(W, H);

  // Rich crimson-burgundy editorial background with warm gold foil accents
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#7c1d2e');
  grad.addColorStop(0.55, '#591422');
  grad.addColorStop(1, '#360b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Distinct warm ivory & gold Stepback Reveal Band along the right 30% fore-edge strip
  const stripX = Math.round(W * 0.72);
  const stripGrad = ctx.createLinearGradient(stripX, 0, W, H);
  stripGrad.addColorStop(0, '#f3e5c8');
  stripGrad.addColorStop(0.5, '#e8d2a6');
  stripGrad.addColorStop(1, '#d8b77a');
  ctx.fillStyle = stripGrad;
  ctx.fillRect(stripX, 0, W - stripX, H);

  // Crisp foil divider stripe right along the stepback step edge
  ctx.fillStyle = '#d4a853';
  ctx.fillRect(stripX - 10, 0, 12, H);
  ctx.fillStyle = '#360b14';
  ctx.fillRect(stripX + 18, 48, 3, H - 96);

  // Vertical collector's band typography on the exposed right strip (visible even when Closed!)
  ctx.save();
  ctx.translate(stripX + (W - stripX) * 0.55, H * 0.5);
  ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = '#4a101c';
  ctx.font = '700 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STEPBACK COLLECTOR PLATE  ·  INNER COVER', 0, -24);
  ctx.fillStyle = '#8b2635';
  ctx.font = '600 22px ui-monospace, Consolas, monospace';
  ctx.fillText('DIE-CUT FRONT REVEAL  ·  FULL-BLEED ARTWORK', 0, 26);
  ctx.restore();

  // Geometric sunburst emblem spanning across the inner plate into the exposed right strip
  const cx = W * 0.62;
  const cy = H * 0.5;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
    ctx.lineTo(cx + Math.cos(a) * 320, cy + Math.sin(a) * 320);
    ctx.stroke();
  }
  ctx.strokeStyle = '#d4a853';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 170, 0, Math.PI * 2);
  ctx.stroke();

  // Inner plate title (visible when short front cover lifts open!)
  ctx.fillStyle = '#f6ebd4';
  ctx.textAlign = 'left';
  ctx.font = '700 66px Georgia, serif';
  ctx.fillText('STEPBACK', 76, 230);
  ctx.fillText('EDITION', 76, 308);
  ctx.fillStyle = '#e8c47a';
  ctx.font = '600 24px "Inter", sans-serif';
  ctx.fillText('OPENMOCKUP · STEPBACK EDITION', 76, 368);

  // Ornamental gold medallions top & bottom of exposed right strip
  for (const my of [150, H - 150]) {
    ctx.fillStyle = '#7c1d2e';
    ctx.beginPath();
    ctx.arc(stripX + (W - stripX) * 0.55, my, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#f3e5c8';
    ctx.font = '700 32px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', stripX + (W - stripX) * 0.55, my + 2);
  }

  addLinenGrain(ctx, W, H, 0.03);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBookMaterials(): BookMaterialSet {
  const frontTex = createFrontTexture();
  const spineTex = createSpineTexture();
  const backTex = createBackTexture();
  const wrapTex = createWrapCoverTexture();
  const djTex = createDustJacketTexture();
  const page1Tex = createPageTexture('left');
  const page2Tex = createPageTexture('right');
  const stepbackTex = createStepbackPageTexture();
  const leavesPbr = createLeavesPbrMaps();
  const paperFiberTex = createPaperFiberTexture();
  const hbTex = createHeadbandTexture();

  return {
    frontCover: new THREE.MeshStandardMaterial({
      map: frontTex,
      roughnessMap: paperFiberTex,
      roughness: 0.66,
      metalness: 0.04,
    }),
    backCover: new THREE.MeshStandardMaterial({
      map: backTex,
      roughnessMap: paperFiberTex,
      roughness: 0.66,
      metalness: 0.04,
    }),
    spine: new THREE.MeshStandardMaterial({
      map: spineTex,
      roughnessMap: paperFiberTex,
      roughness: 0.66,
      metalness: 0.04,
    }),
    wrapCover: new THREE.MeshStandardMaterial({
      map: wrapTex,
      roughnessMap: paperFiberTex,
      roughness: 0.62,
      metalness: 0.04,
    }),
    coverInner: new THREE.MeshStandardMaterial({
      color: 0xe6dfd1,
      roughnessMap: paperFiberTex,
      roughness: 0.88,
      metalness: 0.0,
    }),
    coverEdge: new THREE.MeshStandardMaterial({ color: 0x1a2736, roughness: 0.68, metalness: 0.04 }),
    headband: new THREE.MeshStandardMaterial({ map: hbTex, roughness: 0.78, metalness: 0.0 }),
    dustJacket: new THREE.MeshStandardMaterial({ map: djTex, roughness: 0.36, metalness: 0.04 }),
    dustJacketInner: new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.72, metalness: 0.0 }),
    page1: new THREE.MeshStandardMaterial({
      map: page1Tex,
      roughnessMap: paperFiberTex,
      bumpMap: paperFiberTex,
      bumpScale: 0.015,
      roughness: 0.9,
      metalness: 0.0,
    }),
    page2: new THREE.MeshStandardMaterial({
      map: page2Tex,
      roughnessMap: paperFiberTex,
      bumpMap: paperFiberTex,
      bumpScale: 0.015,
      roughness: 0.9,
      metalness: 0.0,
    }),
    stepbackFront: new THREE.MeshStandardMaterial({ map: stepbackTex, roughness: 0.54, metalness: 0.08 }),
    invisiblePage: new THREE.MeshStandardMaterial({
      color: 0xf1eadb,
      roughnessMap: paperFiberTex,
      bumpMap: paperFiberTex,
      bumpScale: 0.014,
      roughness: 0.9,
      metalness: 0.0,
    }),
    leaves: new THREE.MeshStandardMaterial({
      map: leavesPbr.map,
      normalMap: leavesPbr.normalMap,
      normalScale: new THREE.Vector2(1.45, 0.35),
      roughnessMap: leavesPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    }),
    staple: new THREE.MeshStandardMaterial({ color: 0xd4dae0, roughness: 0.22, metalness: 0.92 }),
  };
}

/**
 * Procedural equirectangular studio softbox environment texture (IBL lighting rig).
 * Combines overhead diffused softbox, warm key reflector, cool rim strip, and dark floor bounce.
 */
export function createStudioEnvironmentTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const [c, ctx] = makeCanvas(W, H);

  // Smooth studio cyclorama vertical gradient (cool top -> neutral horizon -> dark studio floor)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#303b4a');
  bg.addColorStop(0.45, '#4c5563');
  bg.addColorStop(0.54, '#252930');
  bg.addColorStop(1.0, '#121418');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const drawSoftbox = (cx: number, cy: number, rx: number, ry: number, color: string): void => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Main overhead studio softbox
  drawSoftbox(W * 0.5, H * 0.14, W * 0.34, H * 0.14, 'rgba(255, 252, 245, 0.96)');
  // Warm right key panel
  drawSoftbox(W * 0.24, H * 0.34, W * 0.14, H * 0.16, 'rgba(255, 241, 220, 0.85)');
  // Cool left rim strip light
  drawSoftbox(W * 0.78, H * 0.32, W * 0.11, H * 0.18, 'rgba(210, 228, 255, 0.78)');
  // Subtle front fill bounce
  drawSoftbox(W * 0.5, H * 0.44, W * 0.22, H * 0.08, 'rgba(235, 240, 248, 0.38)');

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
