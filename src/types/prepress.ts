export type PressType = 'offset' | 'digital';
export type CurrencyCode = 'PHP' | 'USD' | 'EUR' | 'GBP';
export type GrainDirection = 'long' | 'short';
export type PrintStandard = 'PDF/X-1a' | 'PDF/X-4' | 'Commercial Offset' | 'Digital Press';
export type PrintSides = '4/0' | '4/4';
export type UnitSystem = 'mm' | 'in';

export interface PaperStock {
  id: string;
  ownerId?: string;
  isDefault?: boolean;
  name: string;
  pressType: PressType;
  sheetWidthMm: number;
  sheetHeightMm: number;
  gripperMm: number;
  marginMm: number;
  gsm: number;
  caliperMm: number;
  costPerSheet: number;
  currency: CurrencyCode;
  grainDirection: GrainDirection;
}

export interface PreflightProfile {
  id: string;
  ownerId?: string;
  isDefault?: boolean;
  name: string;
  standard: PrintStandard;
  minImagePpi: number;
  warnImagePpi: number;
  requiredBleedMm: number;
  allowRgb: boolean;
  allowSpotColors: boolean;
  maxInkCoveragePct: number;
  requireFontsEmbedded: boolean;
  allowTransparency: boolean;
}

export interface SavedJob {
  id: string;
  ownerId: string;
  jobName: string;
  clientName: string;
  trimWidthMm: number;
  trimHeightMm: number;
  quantity: number;
  pageCount: number;
  sides: PrintSides;
  stockId: string;
  stockName: string;
  upsPerSheet: number;
  netSheets: number;
  wasteSheets: number;
  grossSheets: number;
  totalWeightKg: number;
  totalCost: number;
  unitCost: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PreflightReportRecord {
  id: string;
  ownerId: string;
  fileName: string;
  fileSizeBytes: number;
  optimizedSizeBytes: number;
  pageCount: number;
  profileName: string;
  errorCount: number;
  warningCount: number;
  passCount: number;
  colorSpaces: string[];
  minDetectedPpi: number;
  fontsEmbedded: boolean;
  createdAt?: string;
}

export interface PdfBoxRectMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageAssetInfo {
  id: string;
  pageNumber: number;
  pixelWidth: number;
  pixelHeight: number;
  placedWidthMm: number;
  placedHeightMm: number;
  effectivePpiX: number;
  effectivePpiY: number;
  effectivePpiMin: number;
  colorSpace: string;
  filter: string;
}

export interface FontAssetInfo {
  name: string;
  subtype: string;
  embedded: boolean;
  subsetted: boolean;
  pages: number[];
}

export interface PageInspection {
  pageNumber: number;
  mediaBox: PdfBoxRectMm;
  trimBox: PdfBoxRectMm | null;
  bleedBox: PdfBoxRectMm | null;
  cropBox: PdfBoxRectMm | null;
  bleedMarginsMm: {
    top: number;
    right: number;
    bottom: number;
    left: number;
    min: number;
  };
  hasExplicitTrimBox: boolean;
  hasExplicitBleedBox: boolean;
  colorSpaces: string[];
  spotColors: string[];
  hasTransparency: boolean;
  hasOverprint: boolean;
  estimatedMaxTacPct: number;
  channelAveragesPct: {
    c: number;
    m: number;
    y: number;
    k: number;
  };
  images: ImageAssetInfo[];
}

export interface PdfInspectionResult {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pdfVersion: string;
  producer: string;
  creator: string;
  outputIntent: string | null;
  hasIccProfile: boolean;
  hasOutlines: boolean;
  annotationCount: number;
  colorSpaces: string[];
  spotColors: string[];
  fonts: FontAssetInfo[];
  images: ImageAssetInfo[];
  minDetectedPpi: number | null;
  maxEstimatedTacPct: number;
  hasTransparency: boolean;
  pages: PageInspection[];
}

export type FindingSeverity = 'error' | 'warning' | 'pass';
export type FindingCategory = 'Geometry & Bleed' | 'Color & Ink' | 'Resolution' | 'Fonts' | 'Transparency & PDF/X';

export interface PreflightFinding {
  id: string;
  severity: FindingSeverity;
  category: FindingCategory;
  title: string;
  detail: string;
  pageNumbers?: number[];
  metric?: string;
}

export interface OptimizationOptions {
  compressObjectStreams: boolean;
  pruneOrphanedObjects: boolean;
  stripNonPrintAnnotations: boolean;
  stripOutlinesAndMetadataBloat: boolean;
  normalizeMissingBoxes: boolean;
  defaultBleedMm: number;
}

export interface OptimizationResult {
  optimizedBytes: Uint8Array;
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  savingsBytes: number;
  savingsPct: number;
  actionsApplied: string[];
  colorProfilesPreserved: boolean;
  imageResolutionPreserved: boolean;
}

export interface CalculatorInput {
  jobName: string;
  clientName: string;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  gutterMm: number;
  quantity: number;
  pageCount: number;
  sides: PrintSides;
  grainLock: 'auto' | 'long' | 'short';
  makereadySheetsPerPass: number;
  spoilagePct: number;
  setupPlateCostPerForm: number;
  impressionCostPer1000: number;
  finishingCostFlat: number;
  finishingCostPerUnit: number;
}

export interface ImposedTile {
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  rotated: boolean;
}

export interface ImpositionResult {
  orientation: 'portrait' | 'landscape';
  cols: number;
  rows: number;
  upsPerSheet: number;
  tileWidthMm: number;
  tileHeightMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  utilizationPct: number;
  wasteAreaPct: number;
  grainAligned: boolean;
  tiles: ImposedTile[];
}

export interface CostBreakdown {
  formsCount: number;
  passesPerSheet: number;
  netSheets: number;
  makereadySheets: number;
  spoilageSheets: number;
  wasteSheets: number;
  grossSheets: number;
  reamsRequired: number;
  totalWeightKg: number;
  totalWeightLbs: number;
  paperCost: number;
  setupCost: number;
  impressionCost: number;
  finishingCost: number;
  totalCost: number;
  unitCost: number;
  costPerThousand: number;
}

export interface QuantityTierRow {
  multiplierLabel: string;
  quantity: number;
  netSheets: number;
  grossSheets: number;
  totalWeightKg: number;
  paperCost: number;
  totalCost: number;
  unitCost: number;
  costPerThousand: number;
}

export type CtpGangMode = 'auto' | 'step-repeat' | 'sequential' | 'book';
export type CtpBookOuts = '2-out' | '4-out';
export type CtpBookBinding = 'saddle' | 'signature';
export type CtpTurnMode = 'sheetwise' | 'work-and-turn';
export type GangTargetMode = 'paper-and-plate' | 'paper' | 'plate' | 'dummy';
export type DesktopOrientation = 'auto' | 'portrait' | 'landscape';
export type CtpHorizontalAlign = 'left' | 'center' | 'right';
export type CtpVerticalAlign = 'top' | 'center' | 'gripper';

export type CtpMarkingStyle = 'standard' | 'japanese';

export interface CtpGuideToggles {
  colorGuide: boolean;
  gripperGuide: boolean;
  cropmarks: boolean;
  bleedGuide: boolean;
  registrationMarks: boolean;
  markingStyle?: CtpMarkingStyle;
  cropmarkScale?: number;
  cropmarkThicknessPt?: number;
}

export interface CtpPlatePreset {
  id: string;
  name: string;
  plateWidthMm: number;
  plateHeightMm: number;
  gripperMm: number;
  marginMm: number;
  pressClass: string;
}

export interface CtpSourcePage {
  id: string;
  fileId: string;
  fileName: string;
  fileType: 'pdf' | 'tif' | 'custom';
  pageNumber: number;
  totalPages: number;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  dpi: number;
  colorMode: string;
  included: boolean;
  copies: number;
  rotationDeg: 0 | 90 | 180 | 270;
  previewDataUrl: string;
  pdfBytes?: Uint8Array;
  pngBytes?: Uint8Array;
  isBlankPad?: boolean;
}

export interface CtpSlot {
  slotIndex: number;
  sourcePage: CtpSourcePage;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  rotationDeg: 0 | 90 | 180 | 270;
  bookPageNumber?: number;
  isBlank?: boolean;
  imageScale?: number;
}

export interface CtpGutterHandle {
  id: string;
  label: string;
  axis: 'x' | 'y';
  plateNumber: number;
  rowIndex: number;
  colIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  sizeMm: number;
  isCustom: boolean;
  maxFitMm: number;
}

export interface CtpPlateLayout {
  plateNumber: number;
  totalPlates: number;
  formLabel?: string;
  targetMode: GangTargetMode;
  plateWidthMm: number;
  plateHeightMm: number;
  gripperMm: number;
  marginMm: number;
  paperWidthMm: number;
  paperHeightMm: number;
  paperXmm: number;
  paperYmm: number;
  paperGripperMm: number;
  paperMarginMm: number;
  gutterMm: number;
  gripperSpacingMm: number;
  bleedOverlapToGripper: boolean;
  activeGripperLineYmm: number;
  horizontalAlign: CtpHorizontalAlign;
  verticalAlign: CtpVerticalAlign;
  colorBarHeightMm: number;
  utilizationPct: number;
  paperUtilizationPct: number;
  slots: CtpSlot[];
  gutters?: CtpGutterHandle[];
  turnMode?: CtpTurnMode;
  workAndTurnAxisXmm?: number;
  dummyInfo?: {
    isDummy: boolean;
    scaledToFit: boolean;
    scaleFactor: number;
    sheetLabel: string;
    origTargetMode: 'paper-and-plate' | 'paper' | 'plate';
    origWidthMm: number;
    origHeightMm: number;
    pressXmm: number;
    pressYmm: number;
    pressWmm: number;
    pressHmm: number;
    pressMarginMm: number;
    pressGripperMm: number;
    desktopMarginMm: number;
  };
}

export interface DesktopPrinterPreset {
  id: string;
  name: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  marginMm: number;
}

