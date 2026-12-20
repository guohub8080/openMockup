/**
 * Unified Live 2D Engineering Blueprint Canvas Renderer + Interactive Expandable
 * 2D Cubic Bezier Book Curve Editor (Hardcover / Paperback / Magazine).
 *
 * - Non-book models (Boxes, Cans, ConicalLabel, Tubes, ShrinkWrap, Canvas):
 *   Renders crisp read-only 2D CAD engineering blueprint with metric grid & scale bar.
 * - Book models (Hardcover, Paperback, Magazine, Stepback, Paperback Round Corners):
 *   Adds an expandable CAD Curve Editor (340x185 <-> 560x380) with direct mouse dragging
 *   of anchor points & cubic tangent handles, rigid board circle rotation,
 *   page block Split, Merge, Delete Block, +Node (De Casteljau S-curve),
 *   -Node, Block Weight slider, and Reset!
 */
import {
  CurveHandleInfo,
  CurveTargetId,
  ManualBookGraph,
  addNodeToTarget,
  clampCurveTarget,
  deleteBlockInGraph,
  deleteNodeFromTarget,
  deserializeMultiCurve,
  getCurveHandles,
  getTargetSegments,
  isRigidHardCoverTarget,
  mergeBlockInGraph,
  moveGraphHandle,
  setBlockWeightInGraph,
  splitBlockInGraph,
} from '../book/manualGraph';
import { Vec2 } from '../book/bezier';
import { Blueprint2DScene } from '../models/types';

export interface BlueprintEditorCallbacks {
  onGraphChange(nextGraph: ManualBookGraph): void;
  onGraphReset(): void;
  onRequestClose?(): void;
}

interface ViewportTransform {
  cssW: number;
  cssH: number;
  scale: number;
  cxWorld: number;
  cyWorld: number;
  cxScreen: number;
  cyScreen: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function avgCurveY(segs: { p1: Vec2; p2: Vec2; p3: Vec2; p4: Vec2 }[]): number {
  if (!segs || segs.length === 0) return 0;
  let sum = 0;
  for (const s of segs) sum += s.p1.y + s.p2.y + s.p3.y + s.p4.y;
  return sum / (segs.length * 4);
}

/** Return whichever side (0 or 1) of block `b` is visually higher in +Y */
function upperSideOfBlock(graph: ManualBookGraph, blockIndex: number): 0 | 1 {
  const b = graph.blocks[blockIndex];
  if (!b) return 0;
  return avgCurveY(b.curve0) >= avgCurveY(b.curve1) ? 0 : 1;
}
function sameTarget(a: CurveTargetId, b: CurveTargetId): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'blockCurve' && b.kind === 'blockCurve') {
    return a.blockIndex === b.blockIndex && a.side === b.side;
  }
  return true;
}

function targetColor(target: CurveTargetId): string {
  if (target.kind === 'frontCover') return '#38bdf8';
  if (target.kind === 'backCover') return '#60a5fa';
  if (target.kind === 'spine') return '#f59e0b';
  const palette = ['#fb7185', '#34d399', '#facc15', '#c084fc', '#fb923c', '#2dd4bf'];
  return palette[(target.blockIndex * 2 + target.side) % palette.length];
}

export class BlueprintRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly headerEl: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly canvasWrapEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly statusTagEl: HTMLElement;
  private readonly fitBtn: HTMLButtonElement;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRaf = 0;

  private lastScene: Blueprint2DScene | null = null;
  private selectedTarget: CurveTargetId = { kind: 'blockCurve', blockIndex: 0, side: 1 };
  private selectedHandleIdx: number | null = null;
  private hoveredHandleIdx: number | null = null;

  private draggingHandleIdx: number | null = null;
  private dragGraphSnapshot: ManualBookGraph | null = null;
  private lockedViewport: ViewportTransform | null = null;
  private activeViewport: ViewportTransform | null = null;
  private dragCoordHint = '';

  constructor(
    private readonly cardEl: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks?: BlueprintEditorCallbacks,
  ) {
    this.ctx = canvas.getContext('2d')!;

    // Build docked header & CAD toolbar inside #bottom-dock above the canvas
    this.headerEl = document.createElement('div');
    this.headerEl.className = 'bp-header';
    this.headerEl.innerHTML = `
      <div class="bp-header-left">
        <span class="bp-title-pill" id="bp-title-pill">2D Engineering Blueprint</span>
        <span class="bp-status-tag hidden" id="bp-status-tag"></span>
      </div>
      <div class="bp-header-right">
        <button type="button" class="bp-mini-btn bp-fit-btn hidden" title="Auto-fit 2D view">Fit</button>
        <button type="button" class="bp-mini-btn" id="bp-close-btn" title="Close 2D Dock">×</button>
      </div>
    `;
    this.titleEl = this.headerEl.querySelector('#bp-title-pill')!;
    this.statusTagEl = this.headerEl.querySelector('#bp-status-tag')!;
    this.fitBtn = this.headerEl.querySelector('.bp-fit-btn') as HTMLButtonElement;
    const closeBtn = this.headerEl.querySelector('#bp-close-btn') as HTMLButtonElement;

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'bp-toolbar hidden';

    // Insert header & toolbar before the canvas wrapper
    this.canvasWrapEl = document.createElement('div');
    this.canvasWrapEl.className = 'bp-canvas-wrap';
    this.canvas.parentElement?.insertBefore(this.headerEl, this.canvas);
    this.canvas.parentElement?.insertBefore(this.toolbarEl, this.canvas);
    this.canvas.parentElement?.insertBefore(this.canvasWrapEl, this.canvas);
    this.canvasWrapEl.appendChild(this.canvas);

    this.fitBtn.addEventListener('click', () => {
      this.lockedViewport = null;
      if (this.lastScene) this.render(this.lastScene);
    });
    closeBtn.addEventListener('click', () => {
      this.callbacks?.onRequestClose?.();
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
        this.resizeRaf = requestAnimationFrame(() => {
          this.resizeRaf = 0;
          if (this.lastScene && !this.cardEl.classList.contains('hidden')) {
            if (this.draggingHandleIdx === null) this.lockedViewport = null;
            this.render(this.lastScene);
          }
        });
      });
      this.resizeObserver.observe(this.canvasWrapEl);
    }

    this.bindCanvasEvents();
  }

  dispose(): void {
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.canvas.parentElement === this.canvasWrapEl) {
      this.cardEl.appendChild(this.canvas);
    }
    this.headerEl.remove();
    this.toolbarEl.remove();
    this.canvasWrapEl.remove();
  }

  resetViewport(): void {
    this.lockedViewport = null;
    if (this.lastScene && !this.cardEl.classList.contains('hidden')) {
      this.render(this.lastScene);
    }
  }

  private getCanvasPoint(e: PointerEvent | MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private screenToWorld(sx: number, sy: number, vp: ViewportTransform): Vec2 {
    return {
      x: vp.cxWorld + (sx - vp.cxScreen) / vp.scale,
      y: vp.cyWorld - (sy - vp.cyScreen) / vp.scale,
    };
  }

  private worldToScreen(pt: Vec2, vp: ViewportTransform): { x: number; y: number } {
    return {
      x: vp.cxScreen + (pt.x - vp.cxWorld) * vp.scale,
      y: vp.cyScreen - (pt.y - vp.cyWorld) * vp.scale,
    };
  }

  private hitTestHandle(sx: number, sy: number, graph: ManualBookGraph, vp: ViewportTransform): CurveHandleInfo | null {
    const handles = getCurveHandles(graph, this.selectedTarget);
    let best: CurveHandleInfo | null = null;
    let bestDist = 14; // generous 14px grab radius
    for (const h of handles) {
      if (h.hidden || h.locked) continue;
      const sp = this.worldToScreen(h.pos, vp);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private hitTestCurve(sx: number, sy: number, graph: ManualBookGraph, vp: ViewportTransform): { target: CurveTargetId; segIndex: number } | null {
    const candidates: CurveTargetId[] = [];
    for (let i = 0; i < graph.blocks.length; i++) {
      candidates.push({ kind: 'blockCurve', blockIndex: i, side: 0 });
      candidates.push({ kind: 'blockCurve', blockIndex: i, side: 1 });
    }
    candidates.push({ kind: 'frontCover' }, { kind: 'backCover' }, { kind: 'spine' });

    let bestTarget: CurveTargetId | null = null;
    let bestSeg = 0;
    let bestDist = 11;

    for (const cand of candidates) {
      const segs = getTargetSegments(graph, cand);
      if (!segs || segs.length === 0) continue;
      const mc = deserializeMultiCurve(segs);
      for (let s = 0; s < mc.segments.length; s++) {
        const seg = mc.segments[s];
        const steps = 18;
        for (let k = 0; k <= steps; k++) {
          const sp = this.worldToScreen(seg.get(k / steps), vp);
          const d = Math.hypot(sp.x - sx, sp.y - sy);
          if (d < bestDist) {
            bestDist = d;
            bestTarget = cand;
            bestSeg = s;
          }
        }
      }
    }
    return bestTarget ? { target: bestTarget, segIndex: bestSeg } : null;
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      const graph = this.lastScene?.bookGraph;
      const vp = this.activeViewport;
      if (!graph || !vp || !this.callbacks) return;

      const pt = this.getCanvasPoint(e);
      const hitH = this.hitTestHandle(pt.x, pt.y, graph, vp);
      if (hitH) {
        e.preventDefault();
        e.stopPropagation();
        this.draggingHandleIdx = hitH.index;
        this.selectedHandleIdx = hitH.index;
        this.dragGraphSnapshot = graph;
        this.lockedViewport = { ...vp };
        this.canvas.setPointerCapture(e.pointerId);
        this.canvas.style.cursor = 'grabbing';
        this.render(this.lastScene!);
        return;
      }

      // Click directly on any curve to select it
      const hitC = this.hitTestCurve(pt.x, pt.y, graph, vp);
      if (hitC) {
        e.preventDefault();
        e.stopPropagation();
        this.selectedTarget = hitC.target;
        this.selectedHandleIdx = null;
        this.syncToolbar();
        this.render(this.lastScene!);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const graph = this.lastScene?.bookGraph;
      const vp = this.lockedViewport ?? this.activeViewport;
      if (!graph || !vp) return;
      const pt = this.getCanvasPoint(e);

      if (this.draggingHandleIdx !== null && this.dragGraphSnapshot && this.callbacks) {
        e.preventDefault();
        const worldPos = this.screenToWorld(pt.x, pt.y, vp);
        const nextGraph = moveGraphHandle(
          this.dragGraphSnapshot,
          this.selectedTarget,
          this.draggingHandleIdx,
          worldPos,
          this.lastScene?.bookBoardWidth,
        );
        this.dragGraphSnapshot = nextGraph;
        const rigid = isRigidHardCoverTarget(nextGraph, this.selectedTarget);
        this.dragCoordHint = rigid
          ? `Rigid Board (L=${(this.lastScene?.bookBoardWidth ?? 15).toFixed(1)} cm) · (${worldPos.x.toFixed(2)}, ${worldPos.y.toFixed(2)})`
          : `Handle #${this.draggingHandleIdx} · (${worldPos.x.toFixed(2)}, ${worldPos.y.toFixed(2)} cm)`;
        this.callbacks.onGraphChange(nextGraph);
        return;
      }

      // Hover feedback
      const hitH = this.hitTestHandle(pt.x, pt.y, graph, vp);
      const nextHover = hitH ? hitH.index : null;
      this.canvas.style.cursor = hitH ? 'grab' : 'crosshair';
      if (nextHover !== this.hoveredHandleIdx) {
        this.hoveredHandleIdx = nextHover;
        this.render(this.lastScene!);
      }
    });

    const endDrag = (e: PointerEvent): void => {
      if (this.draggingHandleIdx !== null) {
        this.draggingHandleIdx = null;
        this.dragGraphSnapshot = null;
        this.dragCoordHint = '';
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
        this.canvas.style.cursor = 'crosshair';
        if (this.lastScene) this.render(this.lastScene);
      }
    };

    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    // Double-click on a segment -> exact De Casteljau +Node (addHandler)!
    this.canvas.addEventListener('dblclick', (e) => {
      const graph = this.lastScene?.bookGraph;
      const vp = this.activeViewport;
      if (!graph || !vp || !this.callbacks) return;
      const pt = this.getCanvasPoint(e);
      const hitC = this.hitTestCurve(pt.x, pt.y, graph, vp);
      if (hitC) {
        this.selectedTarget = hitC.target;
        const { graph: nextGraph, insertedHandleIndex } = addNodeToTarget(graph, hitC.target, hitC.segIndex);
        if (insertedHandleIndex !== null) {
          this.selectedHandleIdx = insertedHandleIndex;
          this.callbacks.onGraphChange(nextGraph);
        }
      }
    });
  }

  private emitGraph(nextGraph: ManualBookGraph): void {
    this.selectedTarget = clampCurveTarget(nextGraph, this.selectedTarget);
    this.callbacks?.onGraphChange(nextGraph);
  }

  private syncToolbar(): void {
    const graph = this.lastScene?.bookGraph;
    if (!graph) {
      this.titleEl.textContent = this.lastScene?.title || '2D Engineering Blueprint';
      this.statusTagEl.classList.add('hidden');
      this.fitBtn.classList.add('hidden');
      this.toolbarEl.classList.add('hidden');
      this.cardEl.classList.remove('book-editor-mode');
      return;
    }

    this.selectedTarget = clampCurveTarget(graph, this.selectedTarget);
    this.titleEl.textContent = '2D Bezier Curve Editor';
    this.statusTagEl.classList.remove('hidden');
    this.fitBtn.classList.remove('hidden');
    this.toolbarEl.classList.remove('hidden');
    this.cardEl.classList.add('book-editor-mode');

    const activeSegs = getTargetSegments(graph, this.selectedTarget) ?? [];
    this.statusTagEl.textContent = `${graph.blocks.length} Blk · ${activeSegs.length} Seg`;

    const rigidHC = isRigidHardCoverTarget(graph, this.selectedTarget);
    const activeBlockIdx = this.selectedTarget.kind === 'blockCurve' ? this.selectedTarget.blockIndex : 0;
    const activeBlock = graph.blocks[activeBlockIdx];

    this.toolbarEl.innerHTML = '';

    // Row 1: Target selector pills
    const pillRow = document.createElement('div');
    pillRow.className = 'bp-pill-row';

    const pillTargets: { target: CurveTargetId; label: string }[] = [
      { target: { kind: 'frontCover' }, label: 'Front' },
      { target: { kind: 'backCover' }, label: 'Back' },
      { target: { kind: 'spine' }, label: 'Spine' },
    ];
    for (let i = 0; i < graph.blocks.length; i++) {
      const topSide = upperSideOfBlock(graph, i);
      const botSide: 0 | 1 = topSide === 0 ? 1 : 0;
      pillTargets.push({ target: { kind: 'blockCurve', blockIndex: i, side: topSide }, label: `B${i + 1}·Top` });
      pillTargets.push({ target: { kind: 'blockCurve', blockIndex: i, side: botSide }, label: `B${i + 1}·Bot` });
    }

    for (const item of pillTargets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bp-target-pill${sameTarget(item.target, this.selectedTarget) ? ' active' : ''}`;
      btn.dataset.bpTarget =
        item.target.kind === 'blockCurve'
          ? `blk-${item.target.blockIndex}-${item.target.side}`
          : item.target.kind;
      const swatch = `<span class="bp-swatch" style="background:${targetColor(item.target)}"></span>`;
      btn.innerHTML = `${swatch}${item.label}`;
      btn.addEventListener('click', () => {
        this.selectedTarget = item.target;
        this.selectedHandleIdx = null;
        this.syncToolbar();
        if (this.lastScene) this.render(this.lastScene);
      });
      pillRow.appendChild(btn);
    }
    this.toolbarEl.appendChild(pillRow);

    // Row 2: Action buttons (+Split, Merge, Del Blk, +Node, -Node, Weight, Reset)
    const actRow = document.createElement('div');
    actRow.className = 'bp-action-row';

    const mkBtn = (label: string, title: string, cls: string, disabled: boolean, onClick: () => void, idAttr?: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `bp-act-btn ${cls}`;
      if (idAttr) b.id = idAttr;
      b.textContent = label;
      b.title = title;
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };

    actRow.appendChild(
      mkBtn(
        '+ Split Blk',
        'Split the selected page block into two editable blocks',
        'accent',
        graph.blocks.length >= 8,
        () => {
          const live = this.lastScene?.bookGraph;
          if (!live || live.blocks.length >= 8) return;
          const liveBlockIdx = this.selectedTarget.kind === 'blockCurve' ? Math.min(this.selectedTarget.blockIndex, live.blocks.length - 1) : 0;
          const { graph: next, newBlockIdx } = splitBlockInGraph(live, liveBlockIdx);
          // Select the visually UPPER curve of the upper split child so dragging upward lifts cleanly without self-inversion!
          const topChildIdx =
            avgCurveY(next.blocks[newBlockIdx].curve0) + avgCurveY(next.blocks[newBlockIdx].curve1) >=
            avgCurveY(next.blocks[liveBlockIdx].curve0) + avgCurveY(next.blocks[liveBlockIdx].curve1)
              ? newBlockIdx
              : liveBlockIdx;
          const topSide = upperSideOfBlock(next, topChildIdx);
          this.selectedTarget = { kind: 'blockCurve', blockIndex: topChildIdx, side: topSide };
          this.selectedHandleIdx = null;
          this.emitGraph(next);
        },
        'bp-btn-split',
      ),
    );

    actRow.appendChild(
      mkBtn(
        'Merge Blk',
        'Merge selected block with neighbor',
        '',
        graph.blocks.length <= 1,
        () => {
          const live = this.lastScene?.bookGraph;
          if (!live || live.blocks.length <= 1) return;
          const liveBlockIdx = this.selectedTarget.kind === 'blockCurve' ? Math.min(this.selectedTarget.blockIndex, live.blocks.length - 1) : 0;
          const { graph: next, mergedIdx } = mergeBlockInGraph(live, liveBlockIdx);
          this.selectedTarget = { kind: 'blockCurve', blockIndex: mergedIdx, side: upperSideOfBlock(next, mergedIdx) };
          this.selectedHandleIdx = null;
          this.emitGraph(next);
        },
        'bp-btn-merge',
      ),
    );

    actRow.appendChild(
      mkBtn(
        'Del Blk',
        'Delete selected page block',
        'danger',
        graph.blocks.length <= 1,
        () => {
          const live = this.lastScene?.bookGraph;
          if (!live || live.blocks.length <= 1) return;
          const liveBlockIdx = this.selectedTarget.kind === 'blockCurve' ? Math.min(this.selectedTarget.blockIndex, live.blocks.length - 1) : 0;
          const { graph: next, nextIdx } = deleteBlockInGraph(live, liveBlockIdx);
          this.selectedTarget = { kind: 'blockCurve', blockIndex: nextIdx, side: upperSideOfBlock(next, nextIdx) };
          this.selectedHandleIdx = null;
          this.emitGraph(next);
        },
        'bp-btn-delblk',
      ),
    );

    actRow.appendChild(
      mkBtn(
        '+ Node',
        rigidHC
          ? 'HardCover boards are rigid straight segments'
          : 'addHandler (De Casteljau Curve.split 0.5) — insert Bezier node for S-curves!',
        'warm',
        rigidHC || activeSegs.length >= 8,
        () => {
          const live = this.lastScene?.bookGraph;
          if (!live) return;
          const { graph: next, insertedHandleIndex } = addNodeToTarget(live, this.selectedTarget);
          this.selectedHandleIdx = insertedHandleIndex;
          this.emitGraph(next);
        },
        'bp-btn-addnode',
      ),
    );

    actRow.appendChild(
      mkBtn(
        '- Node',
        'deleteHandler — merge adjacent Bezier segments',
        '',
        rigidHC || activeSegs.length <= 1,
        () => {
          const live = this.lastScene?.bookGraph;
          if (!live) return;
          const { graph: next } = deleteNodeFromTarget(live, this.selectedTarget, this.selectedHandleIdx ?? undefined);
          this.selectedHandleIdx = null;
          this.emitGraph(next);
        },
        'bp-btn-delnode',
      ),
    );

    actRow.appendChild(
      mkBtn(
        '↺ Reset',
        'Reset edited curve graph back to current preset',
        '',
        false,
        () => {
          this.lockedViewport = null;
          this.selectedHandleIdx = null;
          this.callbacks?.onGraphReset();
        },
        'bp-btn-reset',
      ),
    );

    if (activeBlock) {
      const wtWrap = document.createElement('label');
      wtWrap.className = 'bp-weight-wrap';
      wtWrap.title = `Block #${activeBlockIdx + 1} spine thickness weight`;
      const wtLbl = document.createElement('span');
      wtLbl.textContent = `B${activeBlockIdx + 1} Wt:${Math.round(activeBlock.weight)}`;
      const wtIn = document.createElement('input');
      wtIn.type = 'range';
      wtIn.min = '4';
      wtIn.max = '160';
      wtIn.step = '2';
      wtIn.value = String(Math.round(activeBlock.weight));
      wtIn.addEventListener('input', () => {
        const live = this.lastScene?.bookGraph;
        if (!live) return;
        const liveBlockIdx = this.selectedTarget.kind === 'blockCurve' ? Math.min(this.selectedTarget.blockIndex, live.blocks.length - 1) : 0;
        const v = Number(wtIn.value);
        wtLbl.textContent = `B${liveBlockIdx + 1} Wt:${v}`;
        this.emitGraph(setBlockWeightInGraph(live, liveBlockIdx, v));
      });
      wtWrap.append(wtLbl, wtIn);
      actRow.appendChild(wtWrap);
    }

    this.toolbarEl.appendChild(actRow);
  }

  private computeViewport(scene: Blueprint2DScene, cssW: number, cssH: number): ViewportTransform {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const expand = (x: number, y: number): void => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };

    for (const layer of scene.layers) {
      for (const pt of layer.points) expand(pt.x, pt.y);
    }
    if (scene.dots) {
      for (const d of scene.dots) expand(d.x, d.y);
    }
    if (scene.bookGraph) {
      const expandSegs = (segs?: { p1: Vec2; p2: Vec2; p3: Vec2; p4: Vec2 }[]): void => {
        if (!segs) return;
        for (const s of segs) {
          expand(s.p1.x, s.p1.y);
          expand(s.p2.x, s.p2.y);
          expand(s.p3.x, s.p3.y);
          expand(s.p4.x, s.p4.y);
        }
      };
      expandSegs(scene.bookGraph.frontCover);
      expandSegs(scene.bookGraph.backCover);
      expandSegs(scene.bookGraph.spine);
      for (const b of scene.bookGraph.blocks) {
        expandSegs(b.curve0);
        expandSegs(b.curve1);
      }
    }

    if (!Number.isFinite(minX)) {
      minX = -5;
      maxX = 5;
      minY = -5;
      maxY = 5;
    }

    // Breathing room for Book Curve Editor so handles can be dragged freely into sky/sides
    if (scene.bookGraph) {
      const spanX = Math.max(4, maxX - minX);
      const spanY = Math.max(4, maxY - minY);
      minX -= spanX * 0.1;
      maxX += spanX * 0.1;
      minY -= spanY * 0.14;
      maxY += spanY * 0.28;
    }

    const padX = 28;
    const padTop = 22;
    const padBot = 24;
    const bw = Math.max(0.5, maxX - minX);
    const bh = Math.max(0.5, maxY - minY);
    const scale = Math.min((cssW - padX * 2) / bw, (cssH - padTop - padBot) / bh);
    const cxWorld = 0.5 * (minX + maxX);
    const cyWorld = 0.5 * (minY + maxY);
    const cxScreen = cssW * 0.5;
    const cyScreen = padTop + (cssH - padTop - padBot) * 0.5;

    return { cssW, cssH, scale, cxWorld, cyWorld, cxScreen, cyScreen, minX, maxX, minY, maxY };
  }

  render(scene: Blueprint2DScene): void {
    const prevHadGraph = Boolean(this.lastScene?.bookGraph);
    const prevBookType = this.lastScene?.bookGraph?.bookType ?? null;
    const prevTitle = this.lastScene?.title ?? null;
    const prevBlockCount = this.lastScene?.bookGraph?.blocks.length ?? 0;
    const prevSegCount =
      this.lastScene?.bookGraph ? (getTargetSegments(this.lastScene.bookGraph, this.selectedTarget)?.length ?? 0) : 0;

    this.lastScene = scene;

    const hasGraph = Boolean(scene.bookGraph);
    const nextBookType = scene.bookGraph?.bookType ?? null;
    const nextBlockCount = scene.bookGraph?.blocks.length ?? 0;
    const nextSegCount =
      scene.bookGraph ? (getTargetSegments(scene.bookGraph, this.selectedTarget)?.length ?? 0) : 0;

    // Clear stale viewport lock when switching book type, model, or preset
    if ((prevBookType !== nextBookType || prevTitle !== scene.title) && this.draggingHandleIdx === null) {
      this.lockedViewport = null;
      this.selectedHandleIdx = null;
    }

    if (
      hasGraph !== prevHadGraph ||
      nextBookType !== prevBookType ||
      nextBlockCount !== prevBlockCount ||
      nextSegCount !== prevSegCount ||
      (hasGraph && this.toolbarEl.childElementCount === 0)
    ) {
      this.syncToolbar();
    } else if (hasGraph) {
      this.statusTagEl.textContent = `${nextBlockCount} Blk · ${nextSegCount} Seg`;
    } else {
      this.titleEl.textContent = scene.title;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || 640;
    const cssH = this.canvas.clientHeight || 190;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    // Reuse frozen viewport during active pointer drag so the canvas never jumps under the cursor!
    const vp =
      this.lockedViewport && this.lockedViewport.cssW === cssW && this.lockedViewport.cssH === cssH
        ? this.lockedViewport
        : this.computeViewport(scene, cssW, cssH);
    this.activeViewport = vp;

    const toX = (wx: number): number => vp.cxScreen + (wx - vp.cxWorld) * vp.scale;
    const toY = (wy: number): number => vp.cyScreen - (wy - vp.cyWorld) * vp.scale;

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Dark CAD blueprint backdrop
    ctx.fillStyle = '#0d131d';
    ctx.fillRect(0, 0, cssW, cssH);

    // 1. Adaptive metric grid
    const stepCm = vp.scale * 1.0 >= 14 ? 1 : vp.scale * 2.0 >= 14 ? 2 : vp.scale * 5.0 >= 14 ? 5 : 10;
    ctx.strokeStyle = 'rgba(110, 148, 200, 0.1)';
    ctx.lineWidth = 1;
    const visMinX = this.screenToWorld(0, cssH, vp).x;
    const visMaxX = this.screenToWorld(cssW, 0, vp).x;
    const visMinY = this.screenToWorld(0, cssH, vp).y;
    const visMaxY = this.screenToWorld(cssW, 0, vp).y;
    const xMinG = Math.floor(visMinX / stepCm) * stepCm;
    const xMaxG = Math.ceil(visMaxX / stepCm) * stepCm;
    const yMinG = Math.floor(visMinY / stepCm) * stepCm;
    const yMaxG = Math.ceil(visMaxY / stepCm) * stepCm;

    for (let gx = xMinG; gx <= xMaxG; gx += stepCm) {
      const sx = toX(gx);
      if (sx < 0 || sx > cssW) continue;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cssH);
      ctx.stroke();
    }
    for (let gy = yMinG; gy <= yMaxG; gy += stepCm) {
      const sy = toY(gy);
      if (sy < 0 || sy > cssH) continue;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(cssW, sy);
      ctx.stroke();
    }

    // Optional Y=0 datum line
    if (scene.showZeroLine) {
      const yZero = toY(0);
      if (yZero > 14 && yZero < cssH - 16) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, yZero);
        ctx.lineTo(cssW, yZero);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 2. Layers
    const legendMap = new Map<string, string>();
    for (const layer of scene.layers) {
      if (layer.label && !legendMap.has(layer.label)) {
        legendMap.set(layer.label, layer.color);
      }
      if (layer.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (layer.dash && layer.dash.length > 0) ctx.setLineDash(layer.dash);
      ctx.beginPath();
      ctx.moveTo(toX(layer.points[0].x), toY(layer.points[0].y));
      for (let i = 1; i < layer.points.length; i++) {
        ctx.lineTo(toX(layer.points[i].x), toY(layer.points[i].y));
      }
      if (layer.closed) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Dots
    if (scene.dots) {
      for (const d of scene.dots) {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(toX(d.x), toY(d.y), d.r ?? 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Interactive Bezier Control Polygon & Draggable Handles (Book models)
    if (scene.bookGraph) {
      const graph = scene.bookGraph;
      const segs = getTargetSegments(graph, this.selectedTarget);
      if (segs && segs.length > 0) {
        const mc = deserializeMultiCurve(segs);
        const hiPts = mc.sampleAdaptive(16, 80);
        const hiCol = targetColor(this.selectedTarget);

        // Highlight active editable Bezier curve
        ctx.save();
        ctx.strokeStyle = hiCol;
        ctx.lineWidth = 2.8;
        ctx.shadowColor = hiCol;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(toX(hiPts[0].x), toY(hiPts[0].y));
        for (let i = 1; i < hiPts.length; i++) {
          ctx.lineTo(toX(hiPts[i].x), toY(hiPts[i].y));
        }
        ctx.stroke();
        ctx.restore();

        const handles = getCurveHandles(graph, this.selectedTarget);

        // Dashed tangent lever lines (anchor -> tangent)
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([3, 3]);
        for (const h of handles) {
          if (h.hidden || h.kind !== 'tangent' || !h.anchorPos) continue;
          ctx.beginPath();
          ctx.moveTo(toX(h.anchorPos.x), toY(h.anchorPos.y));
          ctx.lineTo(toX(h.pos.x), toY(h.pos.y));
          ctx.stroke();
        }
        ctx.restore();

        // Draw tangent diamonds first, then anchor circles on top
        for (const h of handles) {
          if (h.hidden || h.kind !== 'tangent') continue;
          const sx = toX(h.pos.x);
          const sy = toY(h.pos.y);
          const isActive = this.draggingHandleIdx === h.index || this.hoveredHandleIdx === h.index || this.selectedHandleIdx === h.index;
          const r = isActive ? 6.5 : 5.0;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.PI * 0.25);
          ctx.fillStyle = isActive ? '#fef08a' : '#f59e0b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.fillRect(-r, -r, r * 2, r * 2);
          ctx.strokeRect(-r, -r, r * 2, r * 2);
          ctx.restore();
        }

        for (const h of handles) {
          if (h.hidden || h.kind !== 'anchor') continue;
          const sx = toX(h.pos.x);
          const sy = toY(h.pos.y);
          const isActive = this.draggingHandleIdx === h.index || this.hoveredHandleIdx === h.index || this.selectedHandleIdx === h.index;
          const r = h.locked ? 4.5 : isActive ? 7.2 : 5.8;
          ctx.save();
          ctx.beginPath();
          if (h.locked) {
            ctx.fillStyle = '#64748b';
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1.4;
            ctx.rect(sx - r, sy - r, r * 2, r * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = isActive ? '#ffffff' : hiCol;
            ctx.strokeStyle = isActive ? hiCol : '#0b1220';
            ctx.lineWidth = 2.0;
            ctx.arc(sx, sy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // 5. Title / Status hint
    ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
    ctx.font = '500 10px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    const topText = scene.bookGraph
      ? this.dragCoordHint || 'Drag ● Anchor / ◆ Tangent handle · Double-click curve to +Node'
      : scene.title;
    ctx.fillText(topText, 10, 15);

    // 6. Scale bar bottom-right
    const barCm = stepCm * 2;
    const barPx = Math.min(cssW * 0.28, barCm * vp.scale);
    const actualCm = barPx / vp.scale;
    const bx = cssW - 12 - barPx;
    const by = cssH - 11;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx, by - 3);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + barPx, by);
    ctx.lineTo(bx + barPx, by - 3);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '500 9.5px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${actualCm.toFixed(actualCm < 2 ? 1 : 0)} cm`, cssW - 12, by - 5);

    // 7. Legend bottom-left (up to 3 items)
    let lx = 10;
    let count = 0;
    ctx.textAlign = 'left';
    for (const [label, col] of legendMap.entries()) {
      if (count >= 3 || lx > cssW - 110) break;
      ctx.fillStyle = col;
      ctx.fillRect(lx, cssH - 14, 7, 7);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.82)';
      const shortLbl = label.length > 16 ? `${label.slice(0, 15)}…` : label;
      ctx.fillText(shortLbl, lx + 10, cssH - 7.5);
      lx += ctx.measureText(shortLbl).width + 18;
      count++;
    }

    ctx.restore();
  }
}
