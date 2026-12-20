/**
 * Complete procedural PBR material library for all openMockup model families.
 * Extends BookMaterialSet with packaging carton, corrugated flute, foil pouch,
 * cosmetic tube, conical label, soda can, glass/liquid, gallery canvas, disc & device shaders.
 */
import * as THREE from 'three';
import { BookMaterialSet } from '../book/meshBuilder';
import { createBookMaterials } from '../scene/textures';

export interface StudioMaterialLibrary {
  book: BookMaterialSet;
  // Boxes & Dielines
  cartonOuter: THREE.MeshStandardMaterial;
  cartonInner: THREE.MeshStandardMaterial;
  cartonFlute: THREE.MeshStandardMaterial;
  cartonFluteVertical: THREE.MeshStandardMaterial;
  cartonAccent: THREE.MeshStandardMaterial;
  // Flexibles & Bags
  pouchFront: THREE.MeshStandardMaterial;
  pouchBack: THREE.MeshStandardMaterial;
  pouchSeal: THREE.MeshStandardMaterial;
  paperBag: THREE.MeshStandardMaterial;
  ropeHandle: THREE.MeshStandardMaterial;
  toteFront: THREE.MeshStandardMaterial;
  toteBack: THREE.MeshStandardMaterial;
  toteBody: THREE.MeshStandardMaterial;
  toteStrap: THREE.MeshStandardMaterial;
  // Badges & Merch Hardware
  badgeFront: THREE.MeshPhysicalMaterial;
  badgeMetal: THREE.MeshStandardMaterial;
  // Pharma & Containers
  glassClear: THREE.MeshPhysicalMaterial;
  glassAmber: THREE.MeshPhysicalMaterial;
  liquidSerum: THREE.MeshPhysicalMaterial;
  liquidWine: THREE.MeshPhysicalMaterial;
  tubeLabel: THREE.MeshStandardMaterial;
  tubeCrimp: THREE.MeshStandardMaterial;
  capGlossWhite: THREE.MeshStandardMaterial;
  capMatteBlack: THREE.MeshStandardMaterial;
  foilSilver: THREE.MeshStandardMaterial;
  pvcBlister: THREE.MeshPhysicalMaterial;
  pillA: THREE.MeshStandardMaterial;
  pillB: THREE.MeshStandardMaterial;
  // Food, Cans & Labels
  canLabel: THREE.MeshStandardMaterial;
  aluminum: THREE.MeshStandardMaterial;
  conicalLabel: THREE.MeshStandardMaterial;
  yogurtCup: THREE.MeshStandardMaterial;
  yogurtFoil: THREE.MeshStandardMaterial;
  bucketWhite: THREE.MeshStandardMaterial;
  woodPallet: THREE.MeshStandardMaterial;
  // CAD & ShrinkWrap
  cadCeramic: THREE.MeshStandardMaterial;
  cadBrass: THREE.MeshStandardMaterial;
  shrinkFilm: THREE.MeshPhysicalMaterial;
  // Stationery, Binders, Cards, Canvas, Single Sheet
  paperSheetFront: THREE.MeshStandardMaterial;
  paperSheetBack: THREE.MeshStandardMaterial;
  paperSheetEdge: THREE.MeshStandardMaterial;
  galleryCanvas: THREE.MeshStandardMaterial;
  canvasBack: THREE.MeshStandardMaterial;
  brochureFront: THREE.MeshStandardMaterial;
  brochureBack: THREE.MeshStandardMaterial;
  easelFront: THREE.MeshStandardMaterial;
  cardBoard: THREE.MeshStandardMaterial;
  binderMetal: THREE.MeshStandardMaterial;
  binderPlastic: THREE.MeshStandardMaterial;
  // Media, Branding, Devices & Primitives
  bluRayBlue: THREE.MeshPhysicalMaterial;
  jewelClear: THREE.MeshPhysicalMaterial;
  discData: THREE.MeshStandardMaterial;
  discLabel: THREE.MeshStandardMaterial;
  ceramicMug: THREE.MeshStandardMaterial;
  coffeeCup: THREE.MeshStandardMaterial;
  deviceBody: THREE.MeshStandardMaterial;
  deviceScreen: THREE.MeshPhysicalMaterial;
  phoneScreen: THREE.MeshPhysicalMaterial;
  deviceGlass: THREE.MeshPhysicalMaterial;
  primitivePrimary: THREE.MeshStandardMaterial;
  primitiveSecondary: THREE.MeshStandardMaterial;
}

function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTex(c: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  return t;
}

function makeCanvasWeaveBumpTex(repeatX = 10, repeatY = 10): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = mkCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  // Heavyweight 14oz cotton canvas basket-weave warp & weft heightfield
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cellX = (x / 4) | 0;
      const cellY = (y / 4) | 0;
      const fx = (x % 4) / 4;
      const fy = (y % 4) / 4;
      const warpOver = ((cellX + cellY) & 1) === 0;
      const ridgeX = Math.sin(fx * Math.PI);
      const ridgeY = Math.sin(fy * Math.PI);
      const hash = Math.sin(cellX * 12.9898 + cellY * 78.233) * 43758.5453;
      const slub = (hash - Math.floor(hash) - 0.5) * 0.16;
      const h = (warpOver ? 0.58 * ridgeX + 0.28 * ridgeY : 0.28 * ridgeX + 0.58 * ridgeY) + 0.14 + slub;
      const v = Math.max(0, Math.min(255, Math.round(h * 255)));
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

function makeWebbingBumpTex(repeatX = 3, repeatY = 26): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = mkCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  // Classic herringbone cotton strap webbing
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const chevron = Math.abs(x - size * 0.5);
      const twill = Math.sin(((y + chevron * 1.25) / 6) * Math.PI * 2) * 0.35;
      const rib = Math.sin((x / 4) * Math.PI * 2) * 0.15;
      const v = Math.max(0, Math.min(255, Math.round((0.55 + twill + rib) * 255)));
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

function makeToteFrontTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1120);
  // Natural unbleached heavy cotton canvas base
  const bg = ctx.createLinearGradient(0, 0, 1024, 1120);
  bg.addColorStop(0, '#f0e9dc');
  bg.addColorStop(1, '#e6dccb');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 1120);

  // Subtle cotton seed flecks & weave grain
  for (let i = 0; i < 2400; i++) {
    const x = (i * 7919) % 1024;
    const y = (i * 104729) % 1120;
    ctx.fillStyle = i % 5 === 0 ? 'rgba(110, 88, 62, 0.09)' : 'rgba(165, 145, 118, 0.06)';
    ctx.fillRect(x, y, i % 7 === 0 ? 3 : 2, 2);
  }

  // Screen-printed editorial tote graphic centered inside printable zone
  const cx = 512;
  const cy = 515;

  // Fine Bauhaus architectural arch in deep studio navy
  ctx.strokeStyle = '#24344d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 210, cy + 165);
  ctx.lineTo(cx - 210, cy - 35);
  ctx.arc(cx, cy - 35, 210, Math.PI, 0, false);
  ctx.lineTo(cx + 210, cy + 165);
  ctx.closePath();
  ctx.stroke();

  // Warm terracotta sun disc inside arch
  ctx.fillStyle = '#c85d3c';
  ctx.beginPath();
  ctx.arc(cx, cy - 55, 86, 0, Math.PI * 2);
  ctx.fill();

  // Overlapping cobalt studio horizon sweep
  ctx.fillStyle = '#264473';
  ctx.beginPath();
  ctx.moveTo(cx - 178, cy + 132);
  ctx.quadraticCurveTo(cx - 45, cy - 18, cx + 178, cy + 88);
  ctx.lineTo(cx + 178, cy + 132);
  ctx.closePath();
  ctx.fill();

  // Crisp editorial typography below graphic
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1f2d42';
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('OPENMOCKUP', cx, cy + 252);
  ctx.fillStyle = 'rgba(31, 45, 66, 0.72)';
  ctx.font = '600 22px "Inter", sans-serif';
  ctx.fillText('ATELIER · 14OZ ORGANIC COTTON TOTE', cx, cy + 298);

  return toTex(c);
}

function makeBadgeFrontTex(): THREE.CanvasTexture {
  const size = 1024;
  const [c, ctx] = mkCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Collector-edition midnight cobalt radial enamel backdrop
  const bg = ctx.createRadialGradient(cx - 90, cy - 110, 40, cx, cy, 512);
  bg.addColorStop(0, '#2d58a8');
  bg.addColorStop(0.62, '#1a3260');
  bg.addColorStop(1, '#101f3d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Outer warm champagne gold collector ring
  ctx.strokeStyle = '#e7c47a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 412, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(231, 196, 122, 0.48)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 386, 0, Math.PI * 2);
  ctx.stroke();

  // Radial precision watch-dial ticks around the perimeter
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const major = i % 4 === 0;
    ctx.strokeStyle = major ? 'rgba(231, 196, 122, 0.85)' : 'rgba(231, 196, 122, 0.35)';
    ctx.lineWidth = major ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (major ? 344 : 356), Math.sin(a) * (major ? 344 : 356));
    ctx.lineTo(Math.cos(a) * 374, Math.sin(a) * 374);
    ctx.stroke();
  }
  ctx.restore();

  // Central geometric studio emblem cleanly spaced with zero text overlap
  ctx.fillStyle = '#e7c47a';
  ctx.beginPath();
  ctx.arc(cx, cy - 155, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(231, 196, 122, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 115, cy - 92);
  ctx.lineTo(cx + 115, cy - 92);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 92px Georgia, serif';
  ctx.fillText('STUDIO', cx, cy + 12);

  ctx.fillStyle = '#e7c47a';
  ctx.font = '600 32px "Inter", sans-serif';
  ctx.fillText('OPENMOCKUP · 58MM', cx, cy + 78);

  // Clean decorative studio curve positioned neatly below subtitle
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.86)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy + 54, 128, Math.PI * 0.24, Math.PI * 0.76);
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 236, 255, 0.78)';
  ctx.font = '500 22px ui-monospace, monospace';
  ctx.fillText('EDITION NO. 01', cx, cy + 258);

  return toTex(c);
}

function makePaperSheetFrontTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1448);
  // Subtle archival cotton paper gradient
  const bg = ctx.createLinearGradient(0, 0, 1024, 1448);
  bg.addColorStop(0, '#fcfaf5');
  bg.addColorStop(1, '#f3efe6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 1448);

  // Fine subtle cotton grain speckles
  ctx.fillStyle = 'rgba(130, 118, 98, 0.035)';
  for (let i = 0; i < 1800; i++) {
    const x = ((i * 7919) % 1024);
    const y = ((i * 104729) % 1448);
    ctx.fillRect(x, y, 2, 2);
  }

  // Swiss editorial hairline border & corner crop ticks
  ctx.strokeStyle = 'rgba(38, 60, 96, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 72, 880, 1304);

  // Header metadata row
  ctx.fillStyle = '#31507e';
  ctx.font = '600 24px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('OPENMOCKUP · ARCHIVAL PRINT SHEET', 112, 142);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(49, 80, 126, 0.65)';
  ctx.font = '500 22px ui-monospace, monospace';
  ctx.fillText('ISO A4 · 210 × 297 MM', 912, 142);

  // Editorial navy poster centerpiece block
  const cardG = ctx.createLinearGradient(112, 210, 912, 960);
  cardG.addColorStop(0, '#2c466e');
  cardG.addColorStop(1, '#1d304e');
  ctx.fillStyle = cardG;
  ctx.fillRect(112, 200, 800, 740);

  // Fine gold architectural framing inside block
  ctx.strokeStyle = 'rgba(232, 198, 130, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(142, 230, 740, 680);

  // Sweeping parametric curve emblem
  ctx.strokeStyle = '#e8c682';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(512, 570, 185, Math.PI * 0.12, Math.PI * 1.48);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(130, 188, 255, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(310, 680);
  ctx.bezierCurveTo(420, 420, 620, 440, 730, 320);
  ctx.stroke();

  // Headline inside centerpiece
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText('SINGLE SHEET', 512, 815);
  ctx.fillStyle = '#e8c682';
  ctx.font = '500 24px "Inter", sans-serif';
  ctx.fillText('PARAMETRIC FOUR-CORNER CURL · BLANK MATTE BACK', 512, 868);

  // Editorial lower caption columns
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 30px Georgia, serif';
  ctx.fillText('Developable Cylindrical Paper Geometry', 112, 1032);
  ctx.fillStyle = '#475569';
  ctx.font = '400 23px "Inter", sans-serif';
  ctx.fillText('Independent Top-Left, Top-Right, Bottom-Left & Bottom-Right curl controls.', 112, 1084);
  ctx.fillText('Upload custom artwork to the Front slot — the Back face stays pure blank paper.', 112, 1124);

  // Subtle horizontal rule & specimen footer
  ctx.strokeStyle = 'rgba(38, 60, 96, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 1190);
  ctx.lineTo(912, 1190);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '500 21px ui-monospace, monospace';
  ctx.fillText('FRONT FACE · 300 GSM UNCOATED COTTON', 112, 1252);
  ctx.textAlign = 'right';
  ctx.fillText('NON-BLEED SOLID MESH', 912, 1252);

  // Color swatch bars bottom-left
  const swatches = ['#2c466e', '#5a8fd8', '#e8c682', '#d97706', '#e2ded4'];
  swatches.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(112 + idx * 54, 1286, 40, 26);
  });

  return toTex(c);
}

function makeCartonTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1024);
  const g = ctx.createLinearGradient(0, 0, 1024, 1024);
  g.addColorStop(0, '#1f364d');
  g.addColorStop(1, '#122234');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.strokeStyle = 'rgba(232,185,90,0.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, 940, 940);
  // Crisp geometric packaging motif
  ctx.fillStyle = '#e8b95a';
  ctx.font = '700 68px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ECMA CARTON', 512, 340);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 32px "Inter", sans-serif';
  ctx.fillText('2D DIELINE -> 3D KINEMATIC FOLD', 512, 415);
  ctx.strokeStyle = 'rgba(125,211,252,0.4)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(512, 620, 150, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 620, 95, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(226,232,240,0.65)';
  ctx.font = '500 24px ui-monospace, monospace';
  ctx.fillText('CYLINDRICAL CREASE FILLET · N = 32θ/2π', 512, 870);
  return toTex(c);
}

function makeFluteTex(vertical = false): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(vertical ? 64 : 256, vertical ? 256 : 64);
  ctx.fillStyle = '#a88356';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#6b4f2f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  if (!vertical) {
    for (let x = 0; x <= 256; x += 2) {
      const y = 32 + Math.sin((x / 256) * Math.PI * 16) * 20;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    for (let y = 0; y <= 256; y += 2) {
      const x = 32 + Math.sin((y / 256) * Math.PI * 16) * 20;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  return toTex(c, vertical ? 1 : 4, vertical ? 4 : 1);
}

function makePouchTex(side: 'front' | 'back'): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1400);
  const g = ctx.createLinearGradient(0, 0, 0, 1400);
  g.addColorStop(0, '#2a4d3e');
  g.addColorStop(0.55, '#1d372c');
  g.addColorStop(1, '#12241d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1400);

  // Diagonal cream editorial band
  ctx.fillStyle = '#f1e7d2';
  ctx.beginPath();
  ctx.moveTo(0, 420);
  ctx.lineTo(1024, 340);
  ctx.lineTo(1024, 830);
  ctx.lineTo(0, 910);
  ctx.closePath();
  ctx.fill();

  if (side === 'front') {
    ctx.fillStyle = '#d49a45';
    ctx.font = '700 32px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SINGLE ORIGIN · SOFT BODY PHYSICS', 512, 230);

    ctx.fillStyle = '#182b23';
    ctx.font = '700 92px Georgia, serif';
    ctx.fillText('ROASTERY', 512, 575);
    ctx.font = '600 40px "Inter", sans-serif';
    ctx.fillStyle = '#8b4a2b';
    ctx.fillText('FLEXIBLE POUCH ENGINE', 512, 650);
    ctx.fillStyle = '#33423a';
    ctx.font = '500 26px ui-monospace, monospace';
    ctx.fillText('kLST = 0.5 · kBend = 0.1 · t ∈ [0, 5s]', 512, 740);

    ctx.fillStyle = '#e5dcc7';
    ctx.font = '600 30px "Inter", sans-serif';
    ctx.fillText('NET WT 250g · INFLATION VOLUME SIM', 512, 1140);
  } else {
    ctx.fillStyle = '#1d3229';
    ctx.font = '700 42px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NUTRITION & SIMULATION SPECS', 140, 520);
    ctx.font = '400 28px Georgia, serif';
    [
      '• Zero-gravity pressure inflation',
      '• Midpoint heat-seal seam welding',
      '• Deterministic seed wrinkle noise',
      '• Smooth bicubic surface subdivision',
      '• 40° sharp crease normal split',
    ].forEach((l, i) => ctx.fillText(l, 140, 595 + i * 50));
  }
  return toTex(c);
}

function makeSealRibTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(256, 256);
  ctx.fillStyle = '#244134';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 0, 4, 256);
  }
  return toTex(c, 4, 4);
}

function makeTubeTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1024);
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, '#f4efe6');
  g.addColorStop(0.75, '#ebe2d3');
  g.addColorStop(1, '#dfd2be');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle sage minimalist cosmetic stripe
  ctx.fillStyle = '#3d6357';
  ctx.fillRect(0, 180, 1024, 120);
  ctx.fillStyle = '#f5f0e6';
  ctx.font = '700 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('DERMA · PERIMETER MORPH', 512, 256);

  ctx.fillStyle = '#23322d';
  ctx.font = '700 58px Georgia, serif';
  ctx.fillText('BOTANICAL BALM', 512, 480);
  ctx.fillStyle = '#5c6e67';
  ctx.font = '500 26px ui-monospace, monospace';
  ctx.fillText('a(α) = (1-α)R + α(π/2)R', 512, 560);
  ctx.fillText('256-SEG ARC-LENGTH UV', 512, 608);
  ctx.fillStyle = '#3d6357';
  ctx.fillRect(362, 680, 300, 5);
  ctx.fillStyle = '#475550';
  ctx.font = '600 26px "Inter", sans-serif';
  ctx.fillText('75 ml e  ·  2.5 FL.OZ', 512, 750);
  return toTex(c);
}

function makeCanTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 768);
  const g = ctx.createLinearGradient(0, 0, 1024, 768);
  g.addColorStop(0, '#0f2847');
  g.addColorStop(0.5, '#194e7a');
  g.addColorStop(1, '#0b1e36');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 768);

  // Dynamic citrus wave
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(0, 480);
  ctx.bezierCurveTo(300, 340, 700, 580, 1024, 420);
  ctx.lineTo(1024, 768);
  ctx.lineTo(0, 768);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 84px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPARKLING', 512, 270);
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText('YUZU TONIC · 330 ML', 512, 355);
  ctx.fillStyle = '#111827';
  ctx.font = '700 28px ui-monospace, monospace';
  ctx.fillText('ALUMINUM DOUBLE-SEAM CAN', 512, 620);
  return toTex(c);
}

function makeConicalLabelTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 512);
  const g = ctx.createLinearGradient(0, 0, 1024, 0);
  g.addColorStop(0, '#9a3412');
  g.addColorStop(0.5, '#c2410c');
  g.addColorStop(1, '#9a3412');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  // Crisp horizontal & vertical reference grid so zero distortion on cone wrap is unmistakable!
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 1024; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
  }
  ctx.fillStyle = '#fff7ed';
  ctx.font = '700 66px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('CONICAL FRUSTUM WRAP', 512, 235);
  ctx.fillStyle = '#fed7aa';
  ctx.font = '600 30px ui-monospace, monospace';
  ctx.fillText('Ls = √(H² + (Rt - Rb)²)  ·  ZERO DISTORTION', 512, 315);
  return toTex(c);
}

function makeGalleryCanvasTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1024, 1024);
  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, 1024, 1024);
  // Bold Bauhaus composition extending all the way to the bleed edges so gallery wrap is super clear!
  const shapes: [string, number, number, number, number][] = [
    ['#e76f51', 0, 0, 520, 480],
    ['#2a9d8f', 520, 0, 504, 620],
    ['#e9c46a', 0, 480, 620, 544],
    ['#264653', 620, 620, 404, 404],
  ];
  for (const [col, x, y, w, h] of shapes) {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = '#f4f1de';
  ctx.beginPath();
  ctx.arc(512, 512, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#121826';
  ctx.beginPath();
  ctx.arc(512, 512, 145, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f1de';
  ctx.font = '700 32px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('W+2T+(π-4)r', 512, 522);
  // Subtle canvas weave
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 1024; i += 6) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
  }
  return toTex(c);
}

function makeWoodPalletTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(512, 512);
  ctx.fillStyle = '#b99362';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 3) {
    const wave = Math.sin(y * 0.08) * 14 + Math.cos(y * 0.23) * 6;
    ctx.fillStyle = `rgba(92, 62, 32, ${0.08 + ((y * 13) % 10) * 0.01})`;
    ctx.fillRect(0, y, 512, 2 + (wave > 6 ? 1 : 0));
  }
  return toTex(c, 2, 2);
}

function makeDiscLabelTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(512, 512);
  ctx.fillStyle = '#172554';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.arc(256, 256, 200, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 32px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OPTICAL EDITION', 256, 150);
  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 22px ui-monospace, monospace';
  ctx.fillText('HD · 4K ARCHIVE', 256, 385);
  return toTex(c);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function makePhoneScreenTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(768, 1664);
  const bg = ctx.createLinearGradient(0, 0, 768, 1664);
  bg.addColorStop(0, '#0c1220');
  bg.addColorStop(0.45, '#13203b');
  bg.addColorStop(1, '#090e19');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 1664);

  // Soft studio ambient glow orbs behind glass cards
  const orb1 = ctx.createRadialGradient(180, 340, 20, 180, 340, 360);
  orb1.addColorStop(0, 'rgba(56, 130, 246, 0.42)');
  orb1.addColorStop(1, 'rgba(56, 130, 246, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, 768, 1664);

  const orb2 = ctx.createRadialGradient(620, 1080, 20, 620, 1080, 340);
  orb2.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
  orb2.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, 768, 1664);

  // Status bar
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.font = '600 30px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 64, 92);
  ctx.textAlign = 'right';
  ctx.fillText('5G  100%', 704, 92);

  // Header brand badge
  ctx.textAlign = 'left';
  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 24px ui-monospace, monospace';
  ctx.fillText('OPENMOCKUP · MOBILE UI', 56, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 62px "Inter", sans-serif';
  ctx.fillText('Studio Suite', 56, 286);

  // Hero glass showcase card
  const heroG = ctx.createLinearGradient(56, 340, 712, 820);
  heroG.addColorStop(0, '#2563eb');
  heroG.addColorStop(1, '#1e3a8a');
  drawRoundedRectPath(ctx, 56, 340, 656, 470, 42);
  ctx.fillStyle = heroG;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Layered 2D->3D graphic inside hero card
  drawRoundedRectPath(ctx, 128, 430, 165, 215, 24);
  ctx.fillStyle = 'rgba(147, 197, 253, 0.45)';
  ctx.fill();
  drawRoundedRectPath(ctx, 204, 410, 185, 240, 26);
  ctx.fillStyle = 'rgba(219, 234, 254, 0.72)';
  ctx.fill();
  drawRoundedRectPath(ctx, 286, 392, 200, 264, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(386, 512, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = '600 32px "Inter", sans-serif';
  ctx.fillText('Real-Time 3D Mockup', 96, 738);
  ctx.fillStyle = 'rgba(219, 234, 254, 0.8)';
  ctx.font = '400 24px "Inter", sans-serif';
  ctx.fillText('Upload any PNG / JPG UI screenshot', 96, 778);

  // Two clean metric tiles
  for (let i = 0; i < 2; i++) {
    const x = 56 + i * 342;
    drawRoundedRectPath(ctx, x, 856, 314, 236, 34);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = i === 0 ? '#60a5fa' : '#fbbf24';
    ctx.font = '700 54px "Inter", sans-serif';
    ctx.fillText(i === 0 ? '4K' : '60fps', x + 32, 958);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 26px "Inter", sans-serif';
    ctx.fillText(i === 0 ? 'Retina Render' : 'Live Studio', x + 32, 1018);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '400 21px "Inter", sans-serif';
    ctx.fillText(i === 0 ? 'HDRI + Softbox' : 'Zero Bleed UV', x + 32, 1056);
  }

  // Lower activity list card
  drawRoundedRectPath(ctx, 56, 1134, 656, 370, 36);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();

  const rows = [
    ['Lighting Preset', 'Studio Softbox · 5600K', '#38bdf8'],
    ['Camera Lens', '50mm · f/2.8 Shallow', '#a78bfa'],
    ['Export Output', 'Transparent PNG · AgX', '#34d399'],
  ];
  rows.forEach(([title, sub, dot], idx) => {
    const y = 1218 + idx * 106;
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(108, y - 6, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 28px "Inter", sans-serif';
    ctx.fillText(title, 146, y - 8);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '400 22px "Inter", sans-serif';
    ctx.fillText(sub, 146, y + 24);
  });

  // Home indicator pill
  drawRoundedRectPath(ctx, 254, 1612, 260, 12, 6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fill();

  return toTex(c);
}

function makeDesktopScreenTex(): THREE.CanvasTexture {
  const [c, ctx] = mkCanvas(1600, 1000);
  const bg = ctx.createLinearGradient(0, 0, 1600, 1000);
  bg.addColorStop(0, '#0b101d');
  bg.addColorStop(0.55, '#131d36');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1600, 1000);

  // Subtle ambient studio blue/amber glow
  const g1 = ctx.createRadialGradient(420, 320, 40, 420, 320, 620);
  g1.addColorStop(0, 'rgba(37, 99, 235, 0.34)');
  g1.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 1600, 1000);

  const g2 = ctx.createRadialGradient(1280, 740, 40, 1280, 740, 520);
  g2.addColorStop(0, 'rgba(245, 158, 11, 0.2)');
  g2.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 1600, 1000);

  // Top sleek desktop menu bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, 1600, 54);
  ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(36 + i * 24, 27, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.font = '600 20px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('openMockup Studio', 124, 34);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
  ctx.font = '500 18px "Inter", sans-serif';
  ctx.fillText('Scene   Lighting   Materials   Export', 348, 34);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.fillText('AgX · 4K   10:09', 1556, 34);

  // Left editorial hero copy
  ctx.textAlign = 'left';
  ctx.fillStyle = '#60a5fa';
  ctx.font = '600 22px ui-monospace, monospace';
  ctx.fillText('LIVE STUDIO · REAL-TIME PBR', 96, 198);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 76px "Inter", sans-serif';
  ctx.fillText('Design in 2D.', 96, 294);
  ctx.fillStyle = '#93c5fd';
  ctx.fillText('Stage in 3D.', 96, 384);

  ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
  ctx.font = '400 26px "Inter", sans-serif';
  ctx.fillText('Drop your website, app UI, or branding screenshot', 96, 456);
  ctx.fillText('directly onto the Screen slot for instant studio renders.', 96, 496);

  // CTA pill button
  drawRoundedRectPath(ctx, 96, 548, 260, 64, 16);
  ctx.fillStyle = '#2563eb';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 24px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Launch Studio', 226, 588);

  // Right interactive dashboard preview card
  drawRoundedRectPath(ctx, 840, 134, 670, 560, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Smooth neon wave chart inside card
  const waveG = ctx.createLinearGradient(880, 220, 1460, 520);
  waveG.addColorStop(0, 'rgba(59, 130, 246, 0.45)');
  waveG.addColorStop(1, 'rgba(59, 130, 246, 0.02)');
  ctx.beginPath();
  ctx.moveTo(886, 540);
  ctx.bezierCurveTo(1010, 290, 1140, 440, 1265, 260);
  ctx.bezierCurveTo(1350, 175, 1410, 310, 1465, 230);
  ctx.lineTo(1465, 540);
  ctx.closePath();
  ctx.fillStyle = waveG;
  ctx.fill();

  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(886, 540);
  ctx.bezierCurveTo(1010, 290, 1140, 440, 1265, 260);
  ctx.bezierCurveTo(1350, 175, 1410, 310, 1465, 230);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 28px "Inter", sans-serif';
  ctx.fillText('Render Output Metrics', 886, 198);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 44px "Inter", sans-serif';
  ctx.fillText('3840 × 2160', 886, 636);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
  ctx.font = '500 22px "Inter", sans-serif';
  ctx.fillText('4K Studio HD · AgX Filmic · 2× SSAA', 1170, 632);

  // Bottom 3 clean feature cards
  const cols = [
    ['HDRI Softbox', '5 Studio Presets + Custom .hdr'],
    ['3D Light Nodes', 'Area Softbox · Spot · Omni'],
    ['Zero-Bleed UV', 'Exact Rounded Screen Mapping'],
  ];
  cols.forEach(([h, p], i) => {
    const x = 96 + i * 484;
    drawRoundedRectPath(ctx, x, 756, 446, 168, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 26px "Inter", sans-serif';
    ctx.fillText(h, x + 30, 822);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '400 21px "Inter", sans-serif';
    ctx.fillText(p, x + 30, 868);
  });

  return toTex(c);
}

let cachedAntiGlareNormal: THREE.CanvasTexture | null = null;

/**
 * Strictly periodic 256×256 isotropic micro-etched glass normal map for Anti-Glare / Nano-Texture
 * and Matte Paper-Feel display coatings (zero tile seams, smooth micro-facet highlight diffusion).
 */
export function getAntiGlareNormalTex(): THREE.CanvasTexture {
  if (cachedAntiGlareNormal) return cachedAntiGlareNormal;

  const size = 256;
  const mask = size - 1;
  const raw = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      raw[y * size + x] = ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    }
  }

  // One periodic 3×3 Gaussian-like pass removes pixel-aliasing sparkle while keeping crisp etched micro-grain
  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      smooth[y * size + x] =
        (raw[ym * size + xm] + 2 * raw[ym * size + x] + raw[ym * size + xp] +
          2 * raw[y * size + xm] + 4 * raw[y * size + x] + 2 * raw[y * size + xp] +
          raw[yp * size + xm] + 2 * raw[yp * size + x] + raw[yp * size + xp]) / 16;
    }
  }

  const [canvas, ctx] = mkCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const slopeScale = 4.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      const dx = (smooth[y * size + xp] - smooth[y * size + xm]) * slopeScale;
      const dy = (smooth[yp * size + x] - smooth[ym * size + x]) * slopeScale;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedAntiGlareNormal = tex;
  return tex;
}

export function createStudioMaterials(): StudioMaterialLibrary {
  const book = createBookMaterials();
  const canvasWeaveBump = makeCanvasWeaveBumpTex(9, 10);
  const webbingBump = makeWebbingBumpTex(3, 24);
  const desktopScreenTex = makeDesktopScreenTex();
  const phoneScreenTex = makePhoneScreenTex();
  return {
    book,
    cartonOuter: new THREE.MeshStandardMaterial({ map: makeCartonTex(), roughness: 0.56, metalness: 0.04 }),
    cartonInner: new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.85, metalness: 0.0 }),
    cartonFlute: new THREE.MeshStandardMaterial({ map: makeFluteTex(false), roughness: 0.9, metalness: 0.0 }),
    cartonFluteVertical: new THREE.MeshStandardMaterial({ map: makeFluteTex(true), roughness: 0.9, metalness: 0.0 }),
    cartonAccent: new THREE.MeshStandardMaterial({ color: 0x22384f, roughness: 0.52, metalness: 0.06 }),

    pouchFront: new THREE.MeshStandardMaterial({ map: makePouchTex('front'), roughness: 0.34, metalness: 0.22 }),
    pouchBack: new THREE.MeshStandardMaterial({ map: makePouchTex('back'), roughness: 0.34, metalness: 0.22 }),
    pouchSeal: new THREE.MeshStandardMaterial({ map: makeSealRibTex(), roughness: 0.42, metalness: 0.28 }),
    paperBag: new THREE.MeshStandardMaterial({ color: 0xc59d6d, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide }),
    ropeHandle: new THREE.MeshStandardMaterial({ color: 0x7c5a37, roughness: 0.92, metalness: 0.0 }),
    toteFront: new THREE.MeshStandardMaterial({
      map: makeToteFrontTex(),
      bumpMap: canvasWeaveBump,
      bumpScale: 0.12,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.FrontSide,
    }),
    toteBack: new THREE.MeshStandardMaterial({
      color: 0xe2d6c1,
      bumpMap: canvasWeaveBump,
      bumpScale: 0.12,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.FrontSide,
    }),
    toteBody: new THREE.MeshStandardMaterial({
      color: 0xded1ba,
      bumpMap: canvasWeaveBump,
      bumpScale: 0.12,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    toteStrap: new THREE.MeshStandardMaterial({
      color: 0xd9cbb3,
      bumpMap: webbingBump,
      bumpScale: 0.11,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    badgeFront: new THREE.MeshPhysicalMaterial({
      map: makeBadgeFrontTex(),
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.95,
      side: THREE.FrontSide,
    }),
    badgeMetal: new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      roughness: 0.22,
      metalness: 0.94,
      side: THREE.DoubleSide,
    }),

    glassClear: new THREE.MeshPhysicalMaterial({
      color: 0xeef7ff,
      roughness: 0.06,
      metalness: 0.0,
      transmission: 0.88,
      thickness: 0.6,
      ior: 1.5,
      transparent: true,
      opacity: 1,
    }),
    glassAmber: new THREE.MeshPhysicalMaterial({
      color: 0xb45309,
      roughness: 0.1,
      metalness: 0.0,
      transmission: 0.72,
      thickness: 0.6,
      ior: 1.52,
      transparent: true,
      opacity: 0.95,
    }),
    liquidSerum: new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.6,
      ior: 1.36,
      transparent: true,
      opacity: 0.9,
    }),
    liquidWine: new THREE.MeshPhysicalMaterial({
      color: 0x7f1d1d,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.45,
      ior: 1.34,
      transparent: true,
      opacity: 0.95,
    }),
    tubeLabel: new THREE.MeshStandardMaterial({ map: makeTubeTex(), roughness: 0.38, metalness: 0.08 }),
    tubeCrimp: new THREE.MeshStandardMaterial({ color: 0xdfd3bf, roughness: 0.48, metalness: 0.12 }),
    capGlossWhite: new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.22, metalness: 0.04 }),
    capMatteBlack: new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.48, metalness: 0.08 }),
    foilSilver: new THREE.MeshStandardMaterial({ color: 0xd5dce4, roughness: 0.28, metalness: 0.88 }),
    pvcBlister: new THREE.MeshPhysicalMaterial({
      color: 0xf0f8ff,
      roughness: 0.12,
      metalness: 0.0,
      transmission: 0.78,
      ior: 1.48,
      transparent: true,
      opacity: 0.88,
    }),
    pillA: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.26, metalness: 0.02 }),
    pillB: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.02 }),

    canLabel: new THREE.MeshStandardMaterial({ map: makeCanTex(), roughness: 0.26, metalness: 0.42 }),
    aluminum: new THREE.MeshStandardMaterial({ color: 0xd9dfe6, roughness: 0.2, metalness: 0.92 }),
    conicalLabel: new THREE.MeshStandardMaterial({ map: makeConicalLabelTex(), roughness: 0.46, metalness: 0.04, side: THREE.DoubleSide }),
    yogurtCup: new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.32, metalness: 0.04, side: THREE.DoubleSide }),
    yogurtFoil: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.24, metalness: 0.72, side: THREE.DoubleSide }),
    bucketWhite: new THREE.MeshStandardMaterial({ color: 0xf1f3f6, roughness: 0.36, metalness: 0.04, side: THREE.DoubleSide }),
    woodPallet: new THREE.MeshStandardMaterial({ map: makeWoodPalletTex(), roughness: 0.88, metalness: 0.0 }),

    cadCeramic: new THREE.MeshStandardMaterial({ color: 0xe8e2d5, roughness: 0.28, metalness: 0.04, side: THREE.DoubleSide }),
    cadBrass: new THREE.MeshStandardMaterial({ color: 0xd4a853, roughness: 0.24, metalness: 0.86 }),
    shrinkFilm: (() => {
      // Clear polyolefin shrink film optics: very low diffuse albedo (no chalky grey veil!)
      // paired with strong specular/clearcoat softbox reflections + crisp Fresnel grazing edges.
      const m = new THREE.MeshPhysicalMaterial({
        color: 0x16283a,
        roughness: 0.045,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.035,
        reflectivity: 1.0,
        ior: 1.54,
        envMapIntensity: 2.35,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          #include <opaque_fragment>
          {
            vec3 nView = normalize(vNormal);
            vec3 vDir = normalize(vViewPosition);
            float ndv = abs(dot(nView, vDir));
            float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.8);
            float specPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
            // Luminous crisp icy-white grazing silhouette + pure specular sheen without grey diffuse haze
            gl_FragColor.rgb += vec3(0.72, 0.88, 1.0) * (fresnel * 0.48);
            gl_FragColor.a = clamp(0.04 + 0.54 * fresnel + 0.55 * smoothstep(0.14, 1.15, specPeak), 0.04, 0.84);
          }
          `,
        );
      };
      m.customProgramCacheKey = () => 'shrink-film-fresnel-v2';
      return m;
    })(),

    paperSheetFront: new THREE.MeshStandardMaterial({
      map: makePaperSheetFrontTex(),
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.FrontSide,
    }),
    // Dedicated blank uncoated matte paper back (strictly FrontSide, map: null -> ZERO bleed-through!)
    paperSheetBack: new THREE.MeshStandardMaterial({
      color: 0xf6f4ef,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.FrontSide,
    }),
    paperSheetEdge: new THREE.MeshStandardMaterial({
      color: 0xeae5da,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.FrontSide,
    }),
    galleryCanvas: new THREE.MeshStandardMaterial({ map: makeGalleryCanvasTex(), roughness: 0.78, metalness: 0.02 }),
    canvasBack: new THREE.MeshStandardMaterial({ color: 0xd8c3a5, roughness: 0.88, metalness: 0.0 }),
    brochureFront: book.frontCover,
    brochureBack: book.page2,
    easelFront: book.frontCover,
    cardBoard: new THREE.MeshStandardMaterial({ color: 0xded5c5, roughness: 0.84, metalness: 0.0 }),
    binderMetal: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.9 }),
    binderPlastic: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.08 }),

    bluRayBlue: new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8,
      roughness: 0.16,
      metalness: 0.04,
      transmission: 0.55,
      ior: 1.49,
      transparent: true,
      opacity: 0.9,
    }),
    jewelClear: new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      roughness: 0.1,
      metalness: 0.02,
      transmission: 0.82,
      ior: 1.5,
      transparent: true,
      opacity: 0.88,
    }),
    discData: new THREE.MeshStandardMaterial({ color: 0xc7d2fe, roughness: 0.14, metalness: 0.94 }),
    discLabel: new THREE.MeshStandardMaterial({ map: makeDiscLabelTex(), roughness: 0.32, metalness: 0.12 }),
    ceramicMug: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.18, metalness: 0.04 }),
    coffeeCup: new THREE.MeshStandardMaterial({ map: makeConicalLabelTex(), roughness: 0.72, metalness: 0.02 }),
    deviceBody: new THREE.MeshStandardMaterial({ color: 0x2b313c, roughness: 0.28, metalness: 0.78 }),
    deviceScreen: new THREE.MeshPhysicalMaterial({
      map: desktopScreenTex,
      emissiveMap: desktopScreenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.44,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 0.94,
      clearcoatRoughness: 0.045,
      reflectivity: 0.95,
    }),
    phoneScreen: new THREE.MeshPhysicalMaterial({
      map: phoneScreenTex,
      emissiveMap: phoneScreenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.44,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 0.94,
      clearcoatRoughness: 0.045,
      reflectivity: 0.95,
    }),
    deviceGlass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0.0, transmission: 0.7, transparent: true, opacity: 0.35 }),
    primitivePrimary: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.32, metalness: 0.25 }),
    primitiveSecondary: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.55 }),
  };
}

/** Toggle wireframe across every material in StudioMaterialLibrary */
export function setLibraryWireframe(lib: StudioMaterialLibrary, wireframe: boolean): void {
  for (const m of Object.values(lib.book)) {
    m.wireframe = wireframe;
  }
  for (const [k, v] of Object.entries(lib)) {
    if (k === 'book') continue;
    (v as THREE.Material & { wireframe?: boolean }).wireframe = wireframe;
  }
}
