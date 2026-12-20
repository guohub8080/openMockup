/**
 * Adapter bridging the parametric book engine (Hardcover / Paperback / Magazine,
 * all 21 presets, 6 analytical solvers, MT19937(100) randomized leaves, NLERP bevels, and 2D XY Blueprint)
 * into the unified multi-model ModelSpec registry.
 */
import { BlueprintData, buildBook } from '../book/meshBuilder';
import { BookParams, BookType, PRESETS_BY_TYPE, defaultParamsForType } from '../book/types';
import { StudioMaterialLibrary } from './materials';
import { Blueprint2DLayer, Blueprint2DScene, ControlDef, ModelCategoryId, ModelMetric, ModelSpec, ParamMap } from './types';

function convertBookBlueprint(bp: BlueprintData, boardWidth: number): Blueprint2DScene {
  const layers: Blueprint2DLayer[] = [];

  for (const blk of bp.blocks) {
    // Sampled interior leaves (subtle warm hairlines)
    for (const leaf of blk.sampledLeaves) {
      layers.push({ color: 'rgba(226, 212, 186, 0.32)', width: 0.75, points: leaf });
    }
    layers.push({ color: '#e2d6bc', width: 1.25, points: blk.curve0 });
    layers.push({ color: '#e2d6bc', width: 1.25, points: blk.curve1 });
    layers.push({ color: '#94a3b8', width: 1.1, points: blk.spinePart });
  }

  if (bp.headband) {
    layers.push({ label: 'Headband', color: '#f43f5e', width: 2.0, points: bp.headband });
  }
  if (bp.dustJacket) {
    layers.push({ label: 'Dust Jacket', color: '#a78bfa', width: 1.6, dash: [5, 3], points: bp.dustJacket });
  }
  layers.push({ label: 'Front Cover', color: '#38bdf8', width: 2.2, points: bp.frontCover });
  layers.push({ label: 'Back Cover', color: '#60a5fa', width: 2.2, points: bp.backCover });
  layers.push({ label: 'Spine', color: '#f59e0b', width: 2.4, points: bp.spine });

  const dots = bp.staples?.map((st) => ({ x: st.pos.x, y: st.pos.y, color: '#cbd5e1', r: 3.0 }));

  return {
    title: `BOOK XY CROSS-SECTION · ${bp.bookType.toUpperCase()} / ${bp.preset}`,
    layers,
    dots,
    showZeroLine: true,
    bookGraph: bp.editableGraph,
    bookBoardWidth: boardWidth,
  };
}

function makeBookSpec(
  bookType: BookType,
  id: string,
  name: string,
  pluginTag: string,
  category: ModelCategoryId = 'books',
): ModelSpec {
  const presets = PRESETS_BY_TYPE[bookType];
  const controls: ControlDef[] = [
    {
      kind: 'select',
      key: 'preset',
      label: `Pose Preset (${presets.length})`,
      group: 'Book Pose & Preset',
      options: presets.map((pr) => ({ value: pr.id, label: pr.label })),
    },
    {
      kind: 'select',
      key: 'splitCount',
      label: 'Page Blocks Split (分块数)',
      group: 'Manual Partial Open (自由半开 / 分块)',
      options: [
        { value: '1', label: '1 Block · Cover Only (仅开封面)' },
        { value: '2', label: '2 Blocks · Partial Open (任意位置部分翻开)' },
        { value: '3', label: '3 Blocks · Mid-Turn Page (局部悬空翻页)' },
      ],
      showIf: (p) => p.preset === 'Manual',
    },
    {
      kind: 'slider',
      key: 'frontCoverAngle',
      label: 'Front Cover Angle (封面张开角)',
      min: 0,
      max: 180,
      step: 1,
      unit: '°',
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual',
    },
    {
      kind: 'slider',
      key: 'liftedPagesAngle',
      label: 'Lifted Pages Angle (翻起页角度)',
      min: 0,
      max: 175,
      step: 1,
      unit: '°',
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual' && Number(p.splitCount ?? 2) >= 2,
    },
    {
      kind: 'slider',
      key: 'openSplitRatio',
      label: 'Split Page Position (翻开页位 %)',
      min: 0.05,
      max: 0.95,
      step: 0.02,
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual' && Number(p.splitCount ?? 2) >= 2,
    },
    {
      kind: 'slider',
      key: 'floatingPageAngle',
      label: 'Floating Mid-Turn Page Angle (悬空页角)',
      min: 10,
      max: 165,
      step: 1,
      unit: '°',
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual' && Number(p.splitCount ?? 2) >= 3,
    },
    {
      kind: 'slider',
      key: 'backCoverAngle',
      label: 'Back Cover Tilt (封底抬角)',
      min: 0,
      max: 55,
      step: 1,
      unit: '°',
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual',
    },
    {
      kind: 'slider',
      key: 'pageArchCurl',
      label: 'Page Arch & Gravity Curl (纸页弧度)',
      min: 0.0,
      max: 1.0,
      step: 0.05,
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual',
    },
    {
      kind: 'note',
      text: '点击上方「Open 2D Bezier Curve Editor」或底部状态栏「2D Curve Editor」展开底部 2D 曲线停靠栏，可直拖锚点与切线手柄、+Split 分块、+Node 任意捏出 S 弯！',
      group: 'Manual Partial Open (自由半开 / 分块)',
      showIf: (p) => p.preset === 'Manual',
    },
    { kind: 'slider', key: 'width', label: 'Width (W)', min: 6, max: 30, step: 0.5, unit: 'cm', group: 'Core Dimensions' },
    { kind: 'slider', key: 'height', label: 'Height (H)', min: 8, max: 36, step: 0.5, unit: 'cm', group: 'Core Dimensions' },
    { kind: 'slider', key: 'thickness', label: 'Thickness (T)', min: 0.25, max: 8, step: 0.1, unit: 'cm', group: 'Core Dimensions' },
    { kind: 'slider', key: 'coverThickness', label: 'Cover Thickness', min: 0.01, max: 0.5, step: 0.01, unit: 'cm', group: 'Core Dimensions' },
    { kind: 'checkbox', key: 'wrapCover', label: 'Wrap Cover UV (Continuous)', group: 'Cover & Structure' },
    ...(bookType === 'hardcover'
      ? ([
          { kind: 'checkbox', key: 'flatSpine', label: 'Flat Spine (平脊书背)', group: 'Cover & Structure' },
          { kind: 'slider', key: 'coverRadius', label: 'Board Bevel Radius', min: 0.01, max: 0.3, step: 0.01, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'wrappedArtwork', label: 'Cover Bleed Turn-In (包边翻折)', min: 0.0, max: 2.5, step: 0.05, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'jointWidth', label: 'Joint Width (0.1–2.0)', min: 0.1, max: 2.0, step: 0.05, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'jointDepth', label: 'Joint Depth (0–0.30)', min: 0.0, max: 0.3, step: 0.01, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'jointOffset', label: 'Joint Offset (0–3.0)', min: 0.0, max: 3.0, step: 0.05, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'leavesCoverGap', label: 'Board Overhang Gap', min: 0.0, max: 1.0, step: 0.05, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'leavesLengthAdjustment', label: 'Leaves Length Adj', min: -0.5, max: 1.0, step: 0.05, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'headbandThickness', label: 'Headband Thickness', min: 0.02, max: 0.25, step: 0.01, unit: 'cm', group: 'Headband & Dust Jacket' },
          { kind: 'slider', key: 'headbandHeight', label: 'Headband Height', min: 0.05, max: 0.4, step: 0.01, unit: 'cm', group: 'Headband & Dust Jacket' },
          { kind: 'slider', key: 'headbandPadding', label: 'Headband Padding', min: 0.05, max: 0.6, step: 0.02, unit: 'cm', group: 'Headband & Dust Jacket' },
          { kind: 'checkbox', key: 'showDustJacket', label: 'Show Dust Jacket (Solver F)', group: 'Headband & Dust Jacket' },
          {
            kind: 'slider',
            key: 'dustJacketWidth',
            label: 'Dust Jacket Width',
            min: 34,
            max: 72,
            step: 1,
            unit: 'cm',
            group: 'Headband & Dust Jacket',
            showIf: (p) => Boolean(p.showDustJacket),
          },
          {
            kind: 'slider',
            key: 'dustJacketThickness',
            label: 'Dust Jacket Thickness',
            min: 0.005,
            max: 0.06,
            step: 0.005,
            unit: 'cm',
            group: 'Headband & Dust Jacket',
            showIf: (p) => Boolean(p.showDustJacket),
          },
          {
            kind: 'checkbox',
            key: 'wrapArtworkToDustJacketEdge',
            label: 'Wrap Dust Jacket Artwork to Edge',
            group: 'Headband & Dust Jacket',
            showIf: (p) => Boolean(p.showDustJacket),
          },
        ] as ControlDef[])
      : []),
    ...(bookType === 'paperback'
      ? ([
          { kind: 'checkbox', key: 'wrapArtworkToCoverEdge', label: 'Wrap Artwork to Edge', group: 'Cover & Structure' },
          { kind: 'slider', key: 'leavesAdjustment', label: 'Spine-Leaf Arch Adj', min: -1, max: 1, step: 0.05, group: 'Cover & Structure' },
          { kind: 'slider', key: 'cornerRadius', label: 'Outer Corner Radius (圆角)', min: 0.0, max: 3.0, step: 0.1, unit: 'cm', group: 'Cover & Structure' },
        ] as ControlDef[])
      : []),
    ...(bookType === 'stepback'
      ? ([
          { kind: 'checkbox', key: 'wrapArtworkToCoverEdge', label: 'Wrap Artwork to Edge', group: 'Cover & Structure' },
          { kind: 'slider', key: 'stepbackWidth', label: 'Stepback Front Width (错层封面宽)', min: 4.0, max: 26.0, step: 0.2, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'leavesAdjustment', label: 'Spine-Leaf Arch Adj', min: -1, max: 1, step: 0.05, group: 'Cover & Structure' },
          { kind: 'slider', key: 'cornerRadius', label: 'Outer Corner Radius (可选圆角)', min: 0.0, max: 3.0, step: 0.1, unit: 'cm', group: 'Cover & Structure' },
        ] as ControlDef[])
      : []),
    ...(bookType === 'paperback-round'
      ? ([
          { kind: 'checkbox', key: 'wrapArtworkToCoverEdge', label: 'Wrap Artwork to Edge', group: 'Cover & Structure' },
          { kind: 'slider', key: 'cornerRadius', label: 'Rounded Corner Radius (外角圆角半径)', min: 0.1, max: 3.0, step: 0.1, unit: 'cm', group: 'Cover & Structure' },
          { kind: 'slider', key: 'leavesAdjustment', label: 'Spine-Leaf Arch Adj', min: -1, max: 1, step: 0.05, group: 'Cover & Structure' },
        ] as ControlDef[])
      : []),
    ...(bookType === 'magazine'
      ? ([
          { kind: 'checkbox', key: 'wrapArtworkToCoverEdge', label: 'Wrap Artwork to Edge', group: 'Cover & Structure' },
        ] as ControlDef[])
      : []),
    { kind: 'checkbox', key: 'complexLeaves', label: 'MT19937(100) Complex Leaves', group: 'Pages & Discretization' },
    { kind: 'slider', key: 'leavesPerCm', label: 'Leaves Per cm', min: 20, max: 260, step: 10, group: 'Pages & Discretization' },
    {
      kind: 'slider',
      key: 'leavesOffsetH',
      label: 'Leaf H-Jitter',
      min: 0.005,
      max: 0.16,
      step: 0.005,
      unit: 'cm',
      group: 'Pages & Discretization',
      showIf: (p) => Boolean(p.complexLeaves),
    },
    {
      kind: 'slider',
      key: 'leavesOffsetV',
      label: 'Leaf V-Jitter',
      min: 0.005,
      max: 0.12,
      step: 0.005,
      unit: 'cm',
      group: 'Pages & Discretization',
      showIf: (p) => Boolean(p.complexLeaves),
    },
    { kind: 'checkbox', key: 'leavesWrapMapping', label: '3-Side Fore-Edge Wrap UV', group: 'Pages & Discretization' },
    { kind: 'slider', key: 'lod', label: 'LOD Quality', min: 0.4, max: 2.5, step: 0.1, group: 'Pages & Discretization' },
  ];

  return {
    id,
    category,
    name,
    pluginTag,
    defaultParams: () => ({ ...(defaultParamsForType(bookType) as unknown as ParamMap) }),
    controls,
    build(p: ParamMap, mats: StudioMaterialLibrary) {
      const bp: BookParams = {
        ...defaultParamsForType(bookType),
        ...(p as unknown as Partial<BookParams>),
        splitCount: Number(p.splitCount ?? 2),
        bookType,
      };
      const built = buildBook(bp, mats.book);
      const d = built.stats.diagnostics;
      const metrics: ModelMetric[] = [
        { label: 'Spine L', value: `${d.spineLength.toFixed(2)} cm` },
        { label: 'Pages', value: `${built.stats.renderedLeaves}/${built.stats.rawNLeaves}` },
        ...(bookType === 'stepback' ? [{ label: 'Stepback', value: `${d.coverWidth.toFixed(1)}/${bp.width.toFixed(1)} cm` }] : []),
        ...(bp.cornerRadius > 0.01 ? [{ label: 'Corner R', value: `${bp.cornerRadius.toFixed(1)} cm` }] : []),
        ...(d.archHeight !== undefined ? [{ label: 'Arch', value: `${d.archHeight.toFixed(2)} cm` }] : []),
        ...(d.flapLength !== undefined ? [{ label: 'Flap', value: `${d.flapLength.toFixed(2)} cm` }] : []),
        ...(d.dampingS1 !== undefined ? [{ label: 'Damp S1/S2', value: `${d.dampingS1.toFixed(2)}/${d.dampingS2?.toFixed(2)}` }] : []),
      ];
      return {
        group: built.group,
        boundingBox: built.boundingBox,
        stats: {
          vertices: built.stats.vertices,
          triangles: built.stats.triangles,
          buildMs: built.stats.buildMs,
          metrics,
        },
        blueprint: convertBookBlueprint(built.blueprint, bp.width),
      };
    },
  };
}

export const BOOK_MODEL_SPECS: ModelSpec[] = [
  // Parametric book models (Hardcover, Paperback, Magazine)
  makeBookSpec('hardcover', 'book-hardcover', 'HardCover Book (精装书 · 8 Presets + 2D Editor)', 'Parametric Book · Hardcover', 'books'),
  makeBookSpec('paperback', 'book-paperback', 'Paperback Book (平装书 · 10 Presets + 2D Editor)', 'Parametric Book · Paperback', 'books'),
  makeBookSpec('magazine', 'book-magazine', 'Saddle-Stitched Magazine (骑马钉杂志 · 6 Presets + 2D Editor)', 'Parametric Book · Magazine', 'books'),
  // Specialty book variants (unified inside the Books category)
  makeBookSpec('stepback', 'book-stepback', 'Stepback Book (错层短封面)', 'Specialty Book · Stepback', 'books'),
  makeBookSpec('paperback-round', 'book-paperback-round', 'Paperback Round Corners (圆角平装)', 'Specialty Book · RoundCorners', 'books'),
];
