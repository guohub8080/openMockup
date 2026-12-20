export type BookType = 'hardcover' | 'paperback' | 'magazine' | 'stepback' | 'paperback-round';

export type HardCoverPresetId =
  | 'Closed'
  | 'CoverOpenABit'
  | 'OpenABit'
  | 'SpreadFirstPage'
  | 'SpreadBeginning'
  | 'SpreadMiddle'
  | 'SpreadEnd'
  | 'Manual';

export type PaperbackPresetId =
  | 'Closed'
  | 'CoverOpenABit'
  | 'OpenABit'
  | 'OpenFlatSides'
  | 'OpenInTheMiddle'
  | 'SpreadFirstPage'
  | 'SpreadBeginning'
  | 'SpreadMiddle'
  | 'SpreadEnd'
  | 'Manual';

export type MagazinePresetId =
  | 'Closed'
  | 'CoverOpenABit'
  | 'SpreadBeginning'
  | 'SpreadMiddle'
  | 'SpreadEnd'
  | 'Manual';

export type AnyPresetId = HardCoverPresetId | PaperbackPresetId | MagazinePresetId;

export const PRESETS_BY_TYPE: Record<BookType, { id: AnyPresetId; label: string }[]> = {
  hardcover: [
    { id: 'Closed', label: 'Closed (合拢)' },
    { id: 'CoverOpenABit', label: 'Cover Open A Bit (封面微掀)' },
    { id: 'OpenABit', label: 'Open A Bit (对称微张)' },
    { id: 'SpreadFirstPage', label: 'Spread First Page (翻开扉页 20°)' },
    { id: 'SpreadBeginning', label: 'Spread Beginning (前部摊开 30/70)' },
    { id: 'SpreadMiddle', label: 'Spread Middle (中缝对开 50/50)' },
    { id: 'SpreadEnd', label: 'Spread End (后部摊开 70/30)' },
    { id: 'Manual', label: 'Manual Partial Open (自由半开 / 分块翻页)' },
  ],
  paperback: [
    { id: 'Closed', label: 'Closed (合拢)' },
    { id: 'CoverOpenABit', label: 'Cover Open A Bit (封面微翘)' },
    { id: 'OpenABit', label: 'Open A Bit (微张弯曲)' },
    { id: 'OpenFlatSides', label: 'Open Flat Sides (平直 ±5°)' },
    { id: 'OpenInTheMiddle', label: 'Open In The Middle (中段微翻)' },
    { id: 'SpreadFirstPage', label: 'Spread First Page (翻开扉页)' },
    { id: 'SpreadBeginning', label: 'Spread Beginning (前部摊开 30/70)' },
    { id: 'SpreadMiddle', label: 'Spread Middle (中缝对开 50/50 + 厚书阻尼)' },
    { id: 'SpreadEnd', label: 'Spread End (后部摊开 70/30)' },
    { id: 'Manual', label: 'Manual Partial Open (自由半开 / 分块翻页)' },
  ],
  magazine: [
    { id: 'Closed', label: 'Closed (骑马钉合拢 + 齐口裁切)' },
    { id: 'CoverOpenABit', label: 'Cover Open A Bit (封面微掀)' },
    { id: 'SpreadBeginning', label: 'Spread Beginning (前部摊开)' },
    { id: 'SpreadMiddle', label: 'Spread Middle (中缝对开 2/T² 回弹)' },
    { id: 'SpreadEnd', label: 'Spread End (后部摊开)' },
    { id: 'Manual', label: 'Manual Partial Open (自由半开 / 分块翻页)' },
  ],
  stepback: [
    { id: 'Closed', label: 'Closed (合拢 · 错层露内封)' },
    { id: 'CoverOpenABit', label: 'Cover Open A Bit (短封面微掀)' },
    { id: 'OpenABit', label: 'Open A Bit (微张弯曲)' },
    { id: 'OpenFlatSides', label: 'Open Flat Sides (平直 ±5°)' },
    { id: 'OpenInTheMiddle', label: 'Open In The Middle (中段微翻)' },
    { id: 'SpreadFirstPage', label: 'Spread First Page (翻开内封扉页)' },
    { id: 'SpreadBeginning', label: 'Spread Beginning (前部摊开 30/70)' },
    { id: 'SpreadMiddle', label: 'Spread Middle (中缝对开 50/50)' },
    { id: 'SpreadEnd', label: 'Spread End (后部摊开 70/30)' },
    { id: 'Manual', label: 'Manual Partial Open (自由半开 / 2D节点拖拽)' },
  ],
  'paperback-round': [
    { id: 'Closed', label: 'Closed (合拢 · 3D外角圆角)' },
    { id: 'CoverOpenABit', label: 'Cover Open A Bit (圆角封面微翘)' },
    { id: 'OpenABit', label: 'Open A Bit (微张弯曲)' },
    { id: 'OpenFlatSides', label: 'Open Flat Sides (平直 ±5°)' },
    { id: 'OpenInTheMiddle', label: 'Open In The Middle (中段微翻)' },
    { id: 'SpreadFirstPage', label: 'Spread First Page (翻开扉页)' },
    { id: 'SpreadBeginning', label: 'Spread Beginning (前部摊开 30/70)' },
    { id: 'SpreadMiddle', label: 'Spread Middle (中缝对开 50/50)' },
    { id: 'SpreadEnd', label: 'Spread End (后部摊开 70/30)' },
    { id: 'Manual', label: 'Manual Partial Open (自由半开 / 2D节点拖拽)' },
  ],
};

/** Exact parameter space extracted from HardCoverBook / PaperbackBook / Magazine constructors */
export interface BookParams {
  bookType: BookType;
  preset: AnyPresetId;

  // Core dimensions (cm)
  width: number;
  height: number;
  thickness: number;
  coverThickness: number;

  // Cover & wrap
  wrapCover: boolean;
  wrapArtworkToCoverEdge: boolean;

  // HardCover specific
  flatSpine: boolean;
  coverRadius: number;
  jointWidth: number;
  jointDepth: number;
  jointOffset: number;
  wrappedArtwork: number;
  leavesCoverGap: number;
  leavesLengthAdjustment: number;

  // Manual Partial-Open & Multi-Block Split Editor (HardCoverPresetManual / PaperbackPresetManual / MagazinePresetManual)
  frontCoverAngle: number; // 0..180 deg (rigid cover rotation)
  backCoverAngle: number; // 0..60 deg
  splitCount: number; // 1, 2, or 3 page blocks
  openSplitRatio: number; // 0.05..0.95 (front/left stack weight ratio)
  liftedPagesAngle: number; // 0..175 deg (front/left stack opening angle)
  floatingPageAngle: number; // 10..165 deg (middle floating turned page angle when splitCount=3)
  pageArchCurl: number; // 0..1.0 (paper drape & arch curvature)

  // Headband (HardCover)
  headbandThickness: number;
  headbandHeight: number;
  headbandPadding: number;
  headbandEdgeRadius: number;
  headbandAdjustment: number;

  // Dust jacket (HardCover)
  showDustJacket: boolean;
  dustJacketWidth: number;
  dustJacketThickness: number;
  wrapArtworkToDustJacketEdge: boolean;

  // Paperback / Stepback / RoundCorners specific
  leavesAdjustment: number; // [-1, 1]
  stepbackWidth: number; // Stepback trimmed front cover width (cm, < width)
  cornerRadius: number; // Outer fore-edge 3D corner rounding radius (cm, 0..3.0)

  // Free 2D Blueprint Bezier Graph JSON (populated when user drags nodes/handles or splits blocks on 2D canvas)
  manualGraphJson: string;

  // Leaves & discretization
  leavesPerCm: number; // [10, 1000]
  complexLeaves: boolean;
  leavesOffsetH: number; // [0.001, 0.2]
  leavesOffsetV: number; // [0.001, 0.2]
  leavesWrapMapping: boolean;
  lod: number; // [0.1, 5.0]
}

export type EnvPresetId =
  | 'studio-softbox'
  | 'daylight-loft'
  | 'sunset-terrace'
  | 'gallery-white'
  | 'neon-cyber';

export type StudioBackdropId =
  | 'obsidian'
  | 'white'
  | 'cream'
  | 'real-scene'
  | 'transparent';

export interface StudioLightParams {
  envPreset: EnvPresetId;
  backdrop: StudioBackdropId;
  envBgBlur: number; // 0..0.55 (Real-Scene 360° background blur)
  exposure: number; // 0.5..2.0
  sunEnabled: boolean;
  sunHeight: number; // 5..90 deg
  sunRotation: number; // -180..180 deg
  sunIntensity: number; // 0..4
  sunColorTemp: number; // 2800..8000 K
  environmentIntensity: number; // 0..3
  environmentOffsetH: number; // -180..180 deg
  showFloor: boolean;
  floorShadowOpacity: number; // 0..1.6 (overall floor shadow strength)
  floorShadowContact: number; // 0..1.6 (tight grounding contact seam)
  floorShadowHalo: number; // 0..1.6 (wide hemisphere softbox halo)
  floorShadowSoftness: number; // 0.2..2.0 (Gaussian blur softness multiplier)
  floorShadowSpread: number; // 0.4..1.8 (hemisphere projection spread scale)
  floorShadowDirectional: number; // 0..1.5 (directional sun cast influence)
  floorShadowColor: string; // hex tint e.g. '#0a0e17'
  showGrid: boolean;
  omniEnabled: boolean;
  omniIntensity: number;
  omniRadius: number;
  wireframe: boolean;
  showBlueprint: boolean;
}

export function defaultParamsForType(bookType: BookType, preset?: AnyPresetId): BookParams {
  if (bookType === 'paperback' || bookType === 'stepback' || bookType === 'paperback-round') {
    const isStepback = bookType === 'stepback';
    const isRound = bookType === 'paperback-round';
    return {
      bookType,
      preset: preset ?? (isStepback || isRound ? 'Closed' : 'SpreadMiddle'),
      width: 15.0,
      height: 22.0,
      thickness: isRound ? 1.8 : 1.5,
      coverThickness: isRound ? 0.06 : 0.04,
      wrapCover: !isStepback,
      wrapArtworkToCoverEdge: false,
      flatSpine: false,
      coverRadius: 0.02,
      jointWidth: 0.3,
      jointDepth: 0.05,
      jointOffset: 0.0,
      wrappedArtwork: 0.01,
      leavesCoverGap: 0.0,
      leavesLengthAdjustment: 0.0,
      frontCoverAngle: 115,
      backCoverAngle: 0,
      splitCount: 2,
      openSplitRatio: 0.35,
      liftedPagesAngle: 102,
      floatingPageAngle: 56,
      pageArchCurl: 0.45,
      headbandThickness: 0.075,
      headbandHeight: 0.1,
      headbandPadding: 0.2,
      headbandEdgeRadius: 0.05,
      headbandAdjustment: 0.5,
      showDustJacket: false,
      dustJacketWidth: 48.0,
      dustJacketThickness: 0.01,
      wrapArtworkToDustJacketEdge: true,
      leavesAdjustment: 0.0,
      stepbackWidth: 11.4,
      cornerRadius: isRound ? 1.5 : 0.0,
      manualGraphJson: '',
      leavesPerCm: 100,
      complexLeaves: true,
      leavesOffsetH: 0.03,
      leavesOffsetV: 0.02,
      leavesWrapMapping: true,
      lod: 1.0,
    };
  }
  if (bookType === 'magazine') {
    return {
      bookType: 'magazine',
      preset: preset ?? 'SpreadMiddle',
      width: 15.0,
      height: 22.0,
      thickness: 0.8,
      coverThickness: 0.03,
      wrapCover: false,
      wrapArtworkToCoverEdge: true,
      flatSpine: false,
      coverRadius: 0.01,
      jointWidth: 0.3,
      jointDepth: 0.05,
      jointOffset: 0.0,
      wrappedArtwork: 0.01,
      leavesCoverGap: 0.0,
      leavesLengthAdjustment: 0.0,
      frontCoverAngle: 120,
      backCoverAngle: 0,
      splitCount: 2,
      openSplitRatio: 0.4,
      liftedPagesAngle: 108,
      floatingPageAngle: 60,
      pageArchCurl: 0.42,
      headbandThickness: 0.075,
      headbandHeight: 0.1,
      headbandPadding: 0.2,
      headbandEdgeRadius: 0.05,
      headbandAdjustment: 0.5,
      showDustJacket: false,
      dustJacketWidth: 48.0,
      dustJacketThickness: 0.01,
      wrapArtworkToDustJacketEdge: true,
      leavesAdjustment: 0.0,
      stepbackWidth: 11.4,
      cornerRadius: 0.0,
      manualGraphJson: '',
      leavesPerCm: 100,
      complexLeaves: true,
      leavesOffsetH: 0.02,
      leavesOffsetV: 0.015,
      leavesWrapMapping: true,
      lod: 1.0,
    };
  }
  // Hardcover defaults (with SpreadMiddle & complexLeaves enabled for showcase)
  return {
    bookType: 'hardcover',
    preset: preset ?? 'SpreadMiddle',
    width: 15.0,
    height: 22.0,
    thickness: 3.0,
    coverThickness: 0.2,
    wrapCover: false,
    wrapArtworkToCoverEdge: false,
    flatSpine: false,
    coverRadius: 0.1,
    jointWidth: 0.3,
    jointDepth: 0.05,
    jointOffset: 0.0,
    wrappedArtwork: 0.01,
    leavesCoverGap: 0.3,
    leavesLengthAdjustment: 0.0,
    frontCoverAngle: 115,
    backCoverAngle: 0,
    splitCount: 2,
    openSplitRatio: 0.35,
    liftedPagesAngle: 102,
    floatingPageAngle: 56,
    pageArchCurl: 0.45,
    headbandThickness: 0.075,
    headbandHeight: 0.1,
    headbandPadding: 0.2,
    headbandEdgeRadius: 0.05,
    headbandAdjustment: 0.5,
    showDustJacket: false,
    dustJacketWidth: 48.0,
    dustJacketThickness: 0.01,
    wrapArtworkToDustJacketEdge: true,
    leavesAdjustment: 0.0,
    stepbackWidth: 11.4,
    cornerRadius: 0.0,
    manualGraphJson: '',
    leavesPerCm: 100,
    complexLeaves: true,
    leavesOffsetH: 0.04,
    leavesOffsetV: 0.025,
    leavesWrapMapping: true,
    lod: 1.0,
  };
}

export const DEFAULT_LIGHT_PARAMS: StudioLightParams = {
  envPreset: 'studio-softbox',
  backdrop: 'transparent',
  envBgBlur: 0.14,
  exposure: 1.08,
  sunEnabled: true,
  sunHeight: 42,
  sunRotation: 35,
  sunIntensity: 2.0,
  sunColorTemp: 5600,
  environmentIntensity: 1.05,
  environmentOffsetH: 20,
  showFloor: true,
  floorShadowOpacity: 1.0,
  floorShadowContact: 1.05,
  floorShadowHalo: 1.05,
  floorShadowSoftness: 0.85,
  floorShadowSpread: 1.0,
  floorShadowDirectional: 0.45,
  floorShadowColor: '#0a0e17',
  showGrid: false,
  omniEnabled: false,
  omniIntensity: 180,
  omniRadius: 1.5,
  wireframe: false,
  showBlueprint: true,
};
