import {
  cmyk,
  decodePDFRawStream,
  degrees,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import UTIF, { IFD } from 'utif';
import {
  CtpBookBinding,
  CtpBookOuts,
  CtpGangMode,
  CtpGuideToggles,
  CtpGutterHandle,
  CtpHorizontalAlign,
  CtpMarkingStyle,
  CtpPlateLayout,
  CtpPlatePreset,
  CtpSlot,
  CtpSourcePage,
  CtpTurnMode,
  CtpVerticalAlign,
  DesktopOrientation,
  DesktopPrinterPreset,
  GangTargetMode,
} from '../types/prepress';

const PT_TO_MM = 25.4 / 72;
const MM_TO_PT = 72 / 25.4;

export interface CmykGuidePatch {
  label?: string;
  labelLight?: boolean;
  c: number;
  m: number;
  y: number;
  k: number;
  previewHex: string;
}

/**
 * Left & Right vertical CMYK + Overprint + Gray/Black bar (matches industry-standard print control bars):
 * Cyan, Magenta, Yellow, Blue (C+M), Red (M+Y), Green (C+Y), 75% K, 100% K.
 */
export const DEFAULT_CMYK_SIDE_BAR_PATCHES: CmykGuidePatch[] = [
  { label: 'C', labelLight: true, c: 1, m: 0, y: 0, k: 0, previewHex: '#00AEEF' },
  { label: 'M', labelLight: true, c: 0, m: 1, y: 0, k: 0, previewHex: '#EC008C' },
  { label: 'Y', labelLight: false, c: 0, m: 0, y: 1, k: 0, previewHex: '#FFF200' },
  { c: 1, m: 1, y: 0, k: 0, previewHex: '#2E3192' },
  { c: 0, m: 1, y: 1, k: 0, previewHex: '#ED1C24' },
  { c: 1, m: 0, y: 1, k: 0, previewHex: '#00A651' },
  { c: 0, m: 0, y: 0, k: 0.75, previewHex: '#404040' },
  { label: 'K', labelLight: true, c: 0, m: 0, y: 0, k: 1, previewHex: '#000000' },
];

/**
 * Bottom progressive 10-step K-tint grayscale ramp (100% down to 10%).
 */
export const DEFAULT_GRAYSCALE_RAMP_PATCHES: CmykGuidePatch[] = [
  { c: 0, m: 0, y: 0, k: 1.0, previewHex: '#000000' },
  { c: 0, m: 0, y: 0, k: 0.9, previewHex: '#1A1A1A' },
  { c: 0, m: 0, y: 0, k: 0.8, previewHex: '#333333' },
  { c: 0, m: 0, y: 0, k: 0.7, previewHex: '#4D4D4D' },
  { c: 0, m: 0, y: 0, k: 0.6, previewHex: '#666666' },
  { c: 0, m: 0, y: 0, k: 0.5, previewHex: '#808080' },
  { c: 0, m: 0, y: 0, k: 0.4, previewHex: '#999999' },
  { c: 0, m: 0, y: 0, k: 0.3, previewHex: '#B3B3B3' },
  { c: 0, m: 0, y: 0, k: 0.2, previewHex: '#CCCCCC' },
  { c: 0, m: 0, y: 0, k: 0.1, previewHex: '#E6E6E6' },
];

export interface PrepressMarksGeometry {
  markingStyle: CtpMarkingStyle;
  sideCenterOffsetMm: number;
  topCenterOffsetMm: number;
  bottomCenterOffsetMm: number;
  cornerLOffsetMm: number;
  cornerRegXOffsetMm: number;
  cornerRegTopYOffsetMm: number;
  cornerRegBottomYOffsetMm: number;
  starRadiusMm: number;
  regOuterRadiusMm: number;
  regInnerRadiusMm: number;
  regArmMm: number;
  sideSwatchMm: number;
  sideGapMm: number;
  bottomSwatchMm: number;
  bottomGapMm: number;
  tomboBarSpanMm: number;
  tomboStemSpanMm: number;
  tomboTopCenterYOffsetMm: number;
  tomboBottomCenterYOffsetMm: number;
  tomboSideCenterXOffsetMm: number;
}

export function computePrepressMarksGeometry(
  activeWidthMm: number,
  activeHeightMm: number,
  activeMarginMm: number,
  activeGripperMm: number,
  dummyScale: number,
  markingStyle: CtpMarkingStyle = 'standard',
): PrepressMarksGeometry {
  const origMargin = activeMarginMm / dummyScale;
  const origGrip = activeGripperMm / dummyScale;
  const isJapanese = markingStyle === 'japanese';

  const sideCenterOffsetMm = isJapanese
    ? Math.max(2.3, Math.min(3.4, origMargin * 0.35 || 2.6)) * dummyScale
    : Math.max(3.4, Math.min(4.6, origMargin * 0.55 || 3.6)) * dummyScale;
  const topCenterOffsetMm = isJapanese
    ? Math.max(3.1, Math.min(4.0, origMargin * 0.45 || 3.3)) * dummyScale
    : Math.max(3.4, Math.min(4.6, origMargin * 0.55 || 3.6)) * dummyScale;
  const bottomCenterOffsetMm = isJapanese
    ? Math.max(2.4, Math.min(3.3, origMargin * 0.35 || 2.6)) * dummyScale
    : Math.max(3.2, Math.min(4.2, origMargin > 0 ? origMargin * 0.55 : 3.6)) * dummyScale;

  const starRadiusMm = Math.max(1.0, 2.0 * dummyScale);
  const regOuterRadiusMm = Math.max(0.85, 1.7 * dummyScale);
  const regInnerRadiusMm = Math.max(0.35, 0.7 * dummyScale);
  const regArmMm = Math.max(1.3, 2.5 * dummyScale);

  const cornerLOffsetMm = isJapanese
    ? Math.max(7.2, Math.min(9.2, origMargin * 0.85 || 8.0)) * dummyScale
    : 0;
  const cornerRegXOffsetMm = isJapanese
    ? cornerLOffsetMm + 4.5 * dummyScale
    : sideCenterOffsetMm + 7.2 * dummyScale;
  const cornerRegTopYOffsetMm = isJapanese
    ? cornerLOffsetMm + 4.5 * dummyScale
    : topCenterOffsetMm + 7.2 * dummyScale;
  const cornerRegBottomYOffsetMm = isJapanese
    ? cornerLOffsetMm + 4.5 * dummyScale
    : bottomCenterOffsetMm + 7.2 * dummyScale;

  const sideGapMm = 0.35 * dummyScale;
  const availSideH =
    activeHeightMm - (cornerRegTopYOffsetMm + cornerRegBottomYOffsetMm + 10 * dummyScale);
  const maxSideSw = (isJapanese ? 3.2 : 3.8) * dummyScale;
  const sideSwatchMm =
    availSideH > 12 * dummyScale
      ? Math.min(maxSideSw, (availSideH - 7 * sideGapMm) / 8)
      : 0;

  const bottomGapMm = 0.55 * dummyScale;
  const availBottomW = activeWidthMm - (cornerRegXOffsetMm * 2 + 10 * dummyScale);
  const maxBottomSw = (isJapanese ? 3.2 : 3.8) * dummyScale;
  const bottomSwatchMm =
    availBottomW > 18 * dummyScale
      ? Math.min(maxBottomSw, (availBottomW - 9 * bottomGapMm) / 10)
      : 0;

  const tomboBarSpanMm = 14 * dummyScale;
  const tomboStemSpanMm = 6 * dummyScale;
  const tomboTopCenterYOffsetMm = 4.6 * dummyScale;
  const tomboBottomCenterYOffsetMm = Math.max(
    bottomCenterOffsetMm + bottomSwatchMm / 2 + 3.4 * dummyScale,
    7.6 * dummyScale,
  );
  const tomboSideCenterXOffsetMm = Math.max(
    sideCenterOffsetMm + sideSwatchMm / 2 + 3.4 * dummyScale,
    7.4 * dummyScale,
  );

  void origGrip;

  return {
    markingStyle,
    sideCenterOffsetMm,
    topCenterOffsetMm,
    bottomCenterOffsetMm,
    cornerLOffsetMm,
    cornerRegXOffsetMm,
    cornerRegTopYOffsetMm,
    cornerRegBottomYOffsetMm,
    starRadiusMm,
    regOuterRadiusMm,
    regInnerRadiusMm,
    regArmMm,
    sideSwatchMm,
    sideGapMm,
    bottomSwatchMm,
    bottomGapMm,
    tomboBarSpanMm,
    tomboStemSpanMm,
    tomboTopCenterYOffsetMm,
    tomboBottomCenterYOffsetMm,
    tomboSideCenterXOffsetMm,
  };
}

export const CTP_PLATE_PRESETS: CtpPlatePreset[] = [
  {
    id: 'ctp-sra3',
    name: 'SRA3 Digital / DI Plate (320 × 450 mm)',
    plateWidthMm: 320,
    plateHeightMm: 450,
    gripperMm: 10,
    marginMm: 5,
    pressClass: 'Digital / DI',
  },
  {
    id: 'ctp-b2-sheet',
    name: 'B2 Press Sheet (500 × 707 mm)',
    plateWidthMm: 500,
    plateHeightMm: 707,
    gripperMm: 14,
    marginMm: 6,
    pressClass: 'Half-Size Offset',
  },
  {
    id: 'ctp-sm74',
    name: 'Heidelberg SM74 / B2 Plate (605 × 745 mm)',
    plateWidthMm: 605,
    plateHeightMm: 745,
    gripperMm: 18,
    marginMm: 8,
    pressClass: 'Offset B2 CTP',
  },
  {
    id: 'ctp-b1-102',
    name: 'Speedmaster 102 / B1 Plate (790 × 1030 mm)',
    plateWidthMm: 790,
    plateHeightMm: 1030,
    gripperMm: 22,
    marginMm: 10,
    pressClass: 'Offset B1 CTP',
  },
  {
    id: 'ctp-a1',
    name: 'A1 Commercial Sheet (594 × 841 mm)',
    plateWidthMm: 594,
    plateHeightMm: 841,
    gripperMm: 15,
    marginMm: 8,
    pressClass: 'Offset A1',
  },
  {
    id: 'ctp-12x18-in',
    name: 'Digital 12 × 18" (305 × 457 mm)',
    plateWidthMm: 304.8,
    plateHeightMm: 457.2,
    gripperMm: 9.5,
    marginMm: 4.8,
    pressClass: 'Digital US',
  },
  {
    id: 'ctp-19x25-in',
    name: 'Offset 19 × 25" Plate (483 × 635 mm)',
    plateWidthMm: 482.6,
    plateHeightMm: 635,
    gripperMm: 12.7,
    marginMm: 6.4,
    pressClass: 'Offset US',
  },
  {
    id: 'ctp-28x40-in',
    name: 'Offset 28 × 40" Plate (711 × 1016 mm)',
    plateWidthMm: 711.2,
    plateHeightMm: 1016,
    gripperMm: 19.1,
    marginMm: 9.5,
    pressClass: 'Offset 40" CTP',
  },
];

export const DESKTOP_PRINTER_PRESETS: DesktopPrinterPreset[] = [
  {
    id: 'desk-a4',
    name: 'A4 Desktop Printer (210 × 297 mm)',
    shortLabel: 'A4',
    widthMm: 210,
    heightMm: 297,
    marginMm: 5,
  },
  {
    id: 'desk-letter',
    name: 'US Letter Desktop (8.5 × 11" / 215.9 × 279.4 mm)',
    shortLabel: 'Letter',
    widthMm: 215.9,
    heightMm: 279.4,
    marginMm: 5,
  },
  {
    id: 'desk-legal',
    name: 'US Legal Desktop (8.5 × 14" / 215.9 × 355.6 mm)',
    shortLabel: 'Legal',
    widthMm: 215.9,
    heightMm: 355.6,
    marginMm: 5,
  },
  {
    id: 'desk-a3',
    name: 'A3 Wide Desktop (297 × 420 mm)',
    shortLabel: 'A3',
    widthMm: 297,
    heightMm: 420,
    marginMm: 5,
  },
  {
    id: 'desk-tabloid',
    name: 'Tabloid / Ledger Desktop (11 × 17" / 279.4 × 431.8 mm)',
    shortLabel: '11×17"',
    widthMm: 279.4,
    heightMm: 431.8,
    marginMm: 5,
  },
];

function extractTiffDpi(ifd: IFD): number {
  const xRes = ifd.t282?.[0];
  const resUnit = ifd.t296?.[0] ?? 2; // 2 = inch, 3 = cm
  if (typeof xRes === 'number' && xRes > 0) {
    return Math.round(resUnit === 3 ? xRes * 2.54 : xRes);
  }
  return 300;
}

function extractTiffColorMode(ifd: IFD): string {
  const photo = ifd.t262?.[0];
  if (photo === 5) return 'CMYK Separation';
  if (photo === 1 || photo === 0) return 'Grayscale / 1-bit';
  if (photo === 2) return 'RGB';
  return 'Raster TIFF';
}

async function rgbaToPngAndPreview(
  rgba: Uint8Array,
  width: number,
  height: number,
): Promise<{ pngBytes: Uint8Array; previewDataUrl: string }> {
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = width;
  fullCanvas.height = height;
  const fullCtx = fullCanvas.getContext('2d')!;
  const imgData = fullCtx.createImageData(width, height);
  imgData.data.set(rgba);
  fullCtx.putImageData(imgData, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve) =>
    fullCanvas.toBlob((b) => resolve(b!), 'image/png'),
  );
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  // Create crisp scaled preview for plate canvas rendering
  const maxPreview = 420;
  const scale = Math.min(1, maxPreview / Math.max(width, height));
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = Math.max(1, Math.round(width * scale));
  prevCanvas.height = Math.max(1, Math.round(height * scale));
  const prevCtx = prevCanvas.getContext('2d')!;
  prevCtx.drawImage(fullCanvas, 0, 0, prevCanvas.width, prevCanvas.height);
  const previewDataUrl = prevCanvas.toDataURL('image/png');

  return { pngBytes, previewDataUrl };
}

export async function parseCtpSourceFile(
  fileBytes: Uint8Array,
  fileName: string,
): Promise<CtpSourcePage[]> {
  const lower = fileName.toLowerCase();
  const fileId = `src_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (lower.endsWith('.tif') || lower.endsWith('.tiff')) {
    const buffer = new Uint8Array(fileBytes).buffer;
    const ifds = UTIF.decode(buffer);
    if (!ifds || ifds.length === 0) {
      throw new Error(`No readable TIFF image directories found in ${fileName}.`);
    }

    const pages: CtpSourcePage[] = [];
    for (let i = 0; i < ifds.length; i++) {
      const ifd = ifds[i];
      UTIF.decodeImage(buffer, ifd, ifds);
      const rgba = UTIF.toRGBA8(ifd);
      const widthPx = ifd.width || ifd.t256?.[0] || 1;
      const heightPx = ifd.height || ifd.t257?.[0] || 1;
      const dpi = extractTiffDpi(ifd);
      const widthMm = Number(((widthPx / dpi) * 25.4).toFixed(1));
      const heightMm = Number(((heightPx / dpi) * 25.4).toFixed(1));
      const { pngBytes, previewDataUrl } = await rgbaToPngAndPreview(rgba, widthPx, heightPx);

      pages.push({
        id: `${fileId}_p${i + 1}`,
        fileId,
        fileName,
        fileType: 'tif',
        pageNumber: i + 1,
        totalPages: ifds.length,
        widthMm: Math.max(10, widthMm),
        heightMm: Math.max(10, heightMm),
        bleedMm: 3,
        dpi,
        colorMode: extractTiffColorMode(ifd),
        included: true,
        copies: 1,
        rotationDeg: 0,
        previewDataUrl,
        pngBytes,
      });
    }
    return pages;
  }

  // PDF ingestion (single-page or multi-page)
  const pdfDoc = await PDFDocument.load(fileBytes, { ignoreEncryption: true, updateMetadata: false });
  const libPages = pdfDoc.getPages();
  const loadingTask = pdfjsLib.getDocument({ data: fileBytes.slice() });
  const jsPdf = await loadingTask.promise;

  try {
    const pages: CtpSourcePage[] = [];
    for (let i = 0; i < libPages.length; i++) {
      const libPage = libPages[i];
      const trim = libPage.getTrimBox();
      const media = libPage.getMediaBox();
      const widthMm = Number((trim.width * PT_TO_MM).toFixed(1));
      const heightMm = Number((trim.height * PT_TO_MM).toFixed(1));
      const detectedBleedMm = Math.max(
        0,
        Number((((media.width - trim.width) / 2) * PT_TO_MM).toFixed(1)),
      );

      const jsPage = await jsPdf.getPage(i + 1);
      const baseVp = jsPage.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 420 / Math.max(baseVp.width, baseVp.height));
      const vp = jsPage.getViewport({ scale: Math.max(0.35, scale) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d')!;
      await jsPage.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      pages.push({
        id: `${fileId}_p${i + 1}`,
        fileId,
        fileName,
        fileType: 'pdf',
        pageNumber: i + 1,
        totalPages: libPages.length,
        widthMm,
        heightMm,
        bleedMm: detectedBleedMm > 0 ? detectedBleedMm : 3,
        dpi: 300,
        colorMode: 'PDF Vector / Print',
        included: true,
        copies: 1,
        rotationDeg: 0,
        previewDataUrl: canvas.toDataURL('image/png'),
        pdfBytes: fileBytes,
      });
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

export async function renderHighResCtpPagePreview(page: CtpSourcePage): Promise<string | null> {
  if (page.fileType === 'tif' && page.pngBytes) {
    const blob = new Blob([new Uint8Array(page.pngBytes)], { type: 'image/png' });
    return URL.createObjectURL(blob);
  }
  if (page.fileType === 'pdf' && page.pdfBytes) {
    const loadingTask = pdfjsLib.getDocument({ data: page.pdfBytes.slice() });
    const jsPdf = await loadingTask.promise;
    try {
      const jsPage = await jsPdf.getPage(page.pageNumber);
      const baseVp = jsPage.getViewport({ scale: 1 });
      const maxDim = Math.max(1, baseVp.width, baseVp.height);
      const targetScale = Math.min(300 / 72, 3200 / maxDim);
      const vp = jsPage.getViewport({ scale: Math.max(1, targetScale) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      await jsPage.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return canvas.toDataURL('image/png');
      return URL.createObjectURL(blob);
    } finally {
      await loadingTask.destroy();
    }
  }
  return null;
}

/**
 * Generates a real multi-page TIFF file (3 pages) right in the browser
 * so operators can test multi-page TIFF CTP gang-up without hunting for files.
 */
export function generateSampleMultiPageTiff(): { bytes: Uint8Array; fileName: string } {
  const pageSpecs = [
    { title: 'LABEL A · FRONT', bg: '#0E7490', accent: '#22D3EE', code: 'CMYK-01' },
    { title: 'LABEL B · BACK', bg: '#831843', accent: '#F472B6', code: 'CMYK-02' },
    { title: 'LABEL C · INSERT', bg: '#1E293B', accent: '#FACC15', code: 'CMYK-03' },
  ];

  // 300 DPI for ~100 x 140 mm => ~1181 x 1654 px; use 600 x 840 @ 150 DPI (= 101.6 x 142.2 mm) for instant encoding
  const w = 600;
  const h = 840;
  const dpi = 150;
  const stride = w * h * 4;
  const headerReserve = 2048;
  const totalBytes = headerReserve + pageSpecs.length * stride;
  const buffer = new Uint8Array(totalBytes);
  const ifds: IFD[] = [];

  for (let i = 0; i < pageSpecs.length; i++) {
    const spec = pageSpecs[i];
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = spec.accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(spec.title, w / 2, h / 2 - 20);

    ctx.fillStyle = spec.accent;
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`${spec.code} · 101.6×142.2mm`, w / 2, h / 2 + 34);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '20px sans-serif';
    ctx.fillText(`Multi-Page TIFF Page ${i + 1} of ${pageSpecs.length}`, w / 2, h - 72);

    const rgba = ctx.getImageData(0, 0, w, h).data;
    const dataOffset = headerReserve + i * stride;
    buffer.set(rgba, dataOffset);

    ifds.push({
      t256: [w],
      t257: [h],
      t258: [8, 8, 8, 8],
      t259: [1],
      t262: [2],
      t273: [dataOffset],
      t277: [4],
      t278: [h],
      t279: [stride],
      t282: [dpi],
      t283: [dpi],
      t284: [1],
      t296: [2],
      t338: [1],
      width: w,
      height: h,
    });
  }

  const encodedHeader = new Uint8Array(UTIF.encode(ifds));
  buffer.set(encodedHeader, 0);

  return {
    bytes: buffer,
    fileName: 'MultiPage_Packaging_Labels_3p.tif',
  };
}

export function buildCustomSizePreviewDataUrl(label: string, widthMm: number, heightMm: number): string {
  const safeLabel = (label || 'Custom Size')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
    <rect width="240" height="240" fill="#0F172A"/>
    <rect x="8" y="8" width="224" height="224" fill="#132238" stroke="#22D3EE" stroke-width="3" stroke-dasharray="8 4"/>
    <text x="120" y="108" fill="#E2E8F0" font-family="sans-serif" font-size="16" font-weight="600" text-anchor="middle">${safeLabel}</text>
    <text x="120" y="136" fill="#38BDF8" font-family="monospace" font-size="14" text-anchor="middle">${Number(widthMm.toFixed(1))} × ${Number(heightMm.toFixed(1))} mm</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createCustomSourcePage(
  label: string,
  widthMm: number,
  heightMm: number,
  copies = 1,
  bleedMm = 3,
): CtpSourcePage {
  const cleanLabel = label.trim() || `Custom ${Number(widthMm.toFixed(1))}×${Number(heightMm.toFixed(1))}`;
  const w = Math.max(10, Number(widthMm.toFixed(2)));
  const h = Math.max(10, Number(heightMm.toFixed(2)));
  const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    fileId: id,
    fileName: cleanLabel,
    fileType: 'custom',
    pageNumber: 1,
    totalPages: 1,
    widthMm: w,
    heightMm: h,
    bleedMm,
    dpi: 300,
    colorMode: 'Custom Die-Line',
    included: true,
    copies: Math.max(1, Math.min(200, Math.round(copies || 1))),
    rotationDeg: 0,
    previewDataUrl: buildCustomSizePreviewDataUrl(cleanLabel, w, h),
  };
}

function buildBlankPadPage(
  pageNumber: number,
  widthMm: number,
  heightMm: number,
  bleedMm: number,
): CtpSourcePage {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
    <rect width="240" height="240" fill="#0F172A"/>
    <rect x="8" y="8" width="224" height="224" fill="#131A26" stroke="#334155" stroke-width="2" stroke-dasharray="6 4"/>
    <text x="120" y="114" fill="#64748B" font-family="sans-serif" font-size="14" font-weight="600" text-anchor="middle">BLANK PAD</text>
    <text x="120" y="138" fill="#475569" font-family="monospace" font-size="13" text-anchor="middle">PAGE ${pageNumber}</text>
  </svg>`;
  return {
    id: `blank_pad_p${pageNumber}`,
    fileId: 'blank_pad',
    fileName: `Blank (P${pageNumber})`,
    fileType: 'custom',
    pageNumber,
    totalPages: pageNumber,
    widthMm,
    heightMm,
    bleedMm,
    dpi: 300,
    colorMode: 'Blank Pad',
    included: true,
    copies: 1,
    rotationDeg: 0,
    previewDataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    isBlankPad: true,
  };
}

export interface CtpGangOptions {
  targetMode: GangTargetMode;
  plateWidthMm: number;
  plateHeightMm: number;
  gripperMm: number;
  marginMm: number;
  paperWidthMm: number;
  paperHeightMm: number;
  paperGripperMm: number;
  paperMarginMm: number;
  gutterMm: number;
  bleedMm: number;
  gripperSpacingMm: number;
  bleedOverlapToGripper: boolean;
  horizontalAlign: CtpHorizontalAlign;
  verticalAlign: CtpVerticalAlign;
  gangMode: CtpGangMode;
  bookOuts?: CtpBookOuts;
  bookBinding?: CtpBookBinding;
  turnMode?: CtpTurnMode;
  autoRotate: boolean;
  includeColorGuide: boolean;
  markingStyle?: CtpMarkingStyle;
  stepRepeatPageId?: string | null;
  desktopWidthMm?: number;
  desktopHeightMm?: number;
  desktopMarginMm?: number;
  desktopSheetLabel?: string;
  desktopOrientation?: DesktopOrientation;
  autoScaleDown?: boolean;
  customGuttersMm?: Record<string, number>;
}

/**
 * Computes multi-form gang-up layout across Paper + Plate, Paper Only, CTP Plate Only,
 * or Common Desktop Printer Dummy (Direct Desktop Sheet without CTP Plate or Press Paper Sheet).
 */
export function computeCtpGangLayout(
  sourcePages: CtpSourcePage[],
  opts: CtpGangOptions,
): CtpPlateLayout[] {
  // Desktop Dummy Handling (Direct Desktop Sheet without CTP Plate or Press Paper Sheet)
  if (opts.targetMode === 'dummy') {
    const rawDeskW = Math.max(50, opts.desktopWidthMm ?? 210);
    const rawDeskH = Math.max(50, opts.desktopHeightMm ?? 297);
    const dMargin = Math.max(0, opts.desktopMarginMm ?? 5);
    const sheetLabel = opts.desktopSheetLabel || 'A4';
    const orientation: DesktopOrientation = opts.desktopOrientation || 'auto';
    const slugReserveMm = 7;

    // 1:1 Direct Desktop Gang-Up (0 mm offset press gripper, desktop margins on all 4 sides)
    const buildDirect = (w: number, h: number): CtpPlateLayout[] => {
      const directPlates = computeCtpGangLayout(sourcePages, {
        ...opts,
        targetMode: 'paper',
        paperWidthMm: w,
        paperHeightMm: h,
        paperGripperMm: dMargin + slugReserveMm,
        paperMarginMm: dMargin,
      });
      return directPlates.map((p) => ({
        ...p,
        targetMode: 'dummy',
        gripperMm: 0,
        paperGripperMm: 0,
        activeGripperLineYmm: h - dMargin - slugReserveMm,
        dummyInfo: {
          isDummy: true,
          scaledToFit: false,
          scaleFactor: 1,
          sheetLabel,
          origTargetMode: 'paper',
          origWidthMm: w,
          origHeightMm: h,
          pressXmm: 0,
          pressYmm: 0,
          pressWmm: w,
          pressHmm: h,
          pressMarginMm: dMargin,
          pressGripperMm: 0,
          desktopMarginMm: dMargin,
        },
      }));
    };

    const shortSide = Math.max(50, Math.min(rawDeskW, rawDeskH));
    const longSide = Math.max(50, Math.max(rawDeskW, rawDeskH));
    if (orientation === 'portrait') {
      return buildDirect(shortSide, longSide);
    }
    if (orientation === 'landscape') {
      return buildDirect(longSide, shortSide);
    }
    const portPlates = buildDirect(shortSide, longSide);
    const landPlates = buildDirect(longSide, shortSide);
    const portFirst = portPlates[0]?.slots.length ?? 0;
    const landFirst = landPlates[0]?.slots.length ?? 0;
    const portScale = portPlates[0]?.slots[0]?.imageScale ?? 1;
    const landScale = landPlates[0]?.slots[0]?.imageScale ?? 1;
    if (
      landPlates.length < portPlates.length ||
      (landPlates.length === portPlates.length &&
        (landFirst > portFirst || (landFirst === portFirst && landScale > portScale + 0.001)))
    ) {
      return landPlates;
    }
    return portPlates;
  }

  const markBandMinMm = opts.includeColorGuide
    ? opts.markingStyle === 'japanese'
      ? 11.5
      : 7.5
    : 0;

  let containerW = opts.plateWidthMm;
  let containerH = opts.plateHeightMm;
  let containerGripper = opts.gripperMm;
  let containerMargin = opts.marginMm;
  let paperW = opts.paperWidthMm;
  let paperH = opts.paperHeightMm;
  let paperXmm = 0;
  let paperYmm = 0;
  let paperGripper = opts.paperGripperMm;
  let paperMargin = opts.paperMarginMm;

  if (opts.targetMode === 'paper') {
    containerW = opts.paperWidthMm;
    containerH = opts.paperHeightMm;
    containerGripper = opts.paperGripperMm;
    containerMargin = opts.paperMarginMm;
    paperW = opts.paperWidthMm;
    paperH = opts.paperHeightMm;
    paperXmm = 0;
    paperYmm = 0;
  } else if (opts.targetMode === 'plate') {
    containerW = opts.plateWidthMm;
    containerH = opts.plateHeightMm;
    containerGripper = opts.gripperMm;
    containerMargin = opts.marginMm;
    paperW = opts.plateWidthMm;
    paperH = opts.plateHeightMm;
    paperXmm = 0;
    paperYmm = 0;
    paperGripper = opts.gripperMm;
    paperMargin = opts.marginMm;
  } else {
    // 'paper-and-plate': center paper horizontally on plate and align bottom edges flush
    paperXmm = (opts.plateWidthMm - opts.paperWidthMm) / 2;
    paperYmm = opts.plateHeightMm - opts.paperHeightMm;
  }

  const effectiveMargin = Math.max(containerMargin, markBandMinMm);
  let printableLeft = effectiveMargin;
  let printableTop = effectiveMargin;
  let printableW = Math.max(20, containerW - effectiveMargin * 2);
  let printableBottom = containerH - Math.max(containerGripper, markBandMinMm);

  if (opts.targetMode === 'paper-and-plate') {
    const effectivePaperMargin = Math.max(opts.paperMarginMm, markBandMinMm);
    const clipLeft = Math.max(0, paperXmm) + effectivePaperMargin;
    const clipRight =
      Math.min(opts.plateWidthMm, paperXmm + opts.paperWidthMm) - effectivePaperMargin;
    printableLeft = clipLeft;
    printableW = Math.max(20, clipRight - clipLeft);
    printableTop = Math.max(0, paperYmm) + effectivePaperMargin;
    printableBottom =
      opts.plateHeightMm - Math.max(opts.gripperMm, opts.paperGripperMm, markBandMinMm);
  }

  const rawPrintableBottom = printableBottom;
  const effectiveGripperSpacing = Math.max(0, opts.gripperSpacingMm || 0);
  const safeBottom = Math.max(printableTop + 10, rawPrintableBottom - effectiveGripperSpacing);
  const bleedOverhangMm = opts.bleedOverlapToGripper ? Math.max(0, opts.bleedMm) : 0;
  const packBottom = safeBottom + bleedOverhangMm;
  const printableH = Math.max(20, safeBottom - printableTop);

  const defaultGutterMm = Math.max(0, opts.gutterMm || 0);
  const customGutters = opts.customGuttersMm || {};
  const colGutterKey = (plateNum: number, rowIdx: number, colGapIdx: number) =>
    `${plateNum}:x:${rowIdx}:${colGapIdx}`;
  const rowGutterKey = (plateNum: number, rowGapIdx: number) =>
    `${plateNum}:y:${rowGapIdx}`;
  const getColGutter = (plateNum: number, rowIdx: number, colGapIdx: number) => {
    const raw = customGutters[colGutterKey(plateNum, rowIdx, colGapIdx)];
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : defaultGutterMm;
  };
  const isColGutterCustom = (plateNum: number, rowIdx: number, colGapIdx: number) =>
    Object.prototype.hasOwnProperty.call(customGutters, colGutterKey(plateNum, rowIdx, colGapIdx));
  const getRowGutter = (plateNum: number, rowGapIdx: number) => {
    const raw = customGutters[rowGutterKey(plateNum, rowGapIdx)];
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : defaultGutterMm;
  };
  const isRowGutterCustom = (plateNum: number, rowGapIdx: number) =>
    Object.prototype.hasOwnProperty.call(customGutters, rowGutterKey(plateNum, rowGapIdx));

  const turnMode: CtpTurnMode = opts.turnMode || 'sheetwise';
  const mirrorTurnRotation = (rot: 0 | 90 | 180 | 270): 0 | 90 | 180 | 270 => {
    if (rot === 90) return 270;
    if (rot === 270) return 90;
    return rot;
  };

  const active = sourcePages.filter((p) => p.included);
  if (active.length === 0) {
    return [
      {
        plateNumber: 1,
        totalPlates: 1,
        targetMode: opts.targetMode,
        turnMode,
        plateWidthMm: containerW,
        plateHeightMm: containerH,
        gripperMm: containerGripper,
        marginMm: containerMargin,
        paperWidthMm: paperW,
        paperHeightMm: paperH,
        paperXmm,
        paperYmm,
        paperGripperMm: paperGripper,
        paperMarginMm: paperMargin,
        gutterMm: defaultGutterMm,
        gripperSpacingMm: effectiveGripperSpacing,
        bleedOverlapToGripper: Boolean(opts.bleedOverlapToGripper),
        activeGripperLineYmm: rawPrintableBottom,
        horizontalAlign: opts.horizontalAlign,
        verticalAlign: opts.verticalAlign,
        colorBarHeightMm: opts.includeColorGuide ? 12 : 0,
        utilizationPct: 0,
        paperUtilizationPct: 0,
        slots: [],
        gutters: [],
      },
    ];
  }

  // Book Style (2-Out / 4-Out) with Auto Paging
  if (opts.gangMode === 'book') {
    const bookOuts: CtpBookOuts = opts.bookOuts || '2-out';
    const bookBinding: CtpBookBinding = opts.bookBinding || 'saddle';
    const unitMultiple = bookOuts === '4-out' ? 8 : 4;
    const totalPadded = Math.max(
      unitMultiple,
      Math.ceil(active.length / unitMultiple) * unitMultiple,
    );

    const refPage = active[0];
    const refW =
      refPage.rotationDeg === 90 || refPage.rotationDeg === 270
        ? refPage.heightMm
        : refPage.widthMm;
    const refH =
      refPage.rotationDeg === 90 || refPage.rotationDeg === 270
        ? refPage.widthMm
        : refPage.heightMm;

    const getBookPage = (oneBasedNum: number): CtpSourcePage =>
      active[oneBasedNum - 1] || buildBlankPadPage(oneBasedNum, refW, refH, opts.bleedMm);

    interface BookCellSpec {
      row: number;
      col: number;
      pageNum: number;
      extraRot: 0 | 90 | 180 | 270;
    }
    interface BookFormSpec {
      formLabel: string;
      side: 'front' | 'back' | 'work-and-turn';
      cells: BookCellSpec[];
    }

    const computeBookFit = (
      cols: number,
      rows: number,
      w: number,
      h: number,
    ): { scale: number; bleed: number } => {
      const availWForCells = Math.max(12, printableW - (cols - 1) * opts.gutterMm);
      const availHForCells = Math.max(
        12,
        printableH + bleedOverhangMm - (rows - 1) * opts.gutterMm,
      );
      const availTrimW = availWForCells - cols * opts.bleedMm * 2;
      const availTrimH = availHForCells - rows * opts.bleedMm * 2;
      if (availTrimW >= 12 && availTrimH >= 12) {
        const s = Math.min(1, availTrimW / Math.max(1, cols * w), availTrimH / Math.max(1, rows * h));
        return { scale: s, bleed: opts.bleedMm };
      }
      const s = Math.min(
        1,
        availWForCells / Math.max(1, cols * (w + opts.bleedMm * 2)),
        availHForCells / Math.max(1, rows * (h + opts.bleedMm * 2)),
      );
      return { scale: s, bleed: opts.bleedMm * s };
    };

    const plateArea = containerW * containerH;
    const paperArea = paperW * paperH;
    let slotCounter = 0;

    if (turnMode === 'work-and-turn') {
      const wtForms: BookFormSpec[] = [];
      let baseCols = 4;
      let baseRows = bookOuts === '4-out' ? 2 : 1;
      let useRotated2x2 = false;

      if (bookOuts === '2-out') {
        const sheets = totalPadded / 4;
        const cellW4 = refW + opts.bleedMm * 2;
        const cellH4 = refH + opts.bleedMm * 2;
        const fits4x1 =
          4 * cellW4 + 3 * opts.gutterMm <= printableW + 0.01 &&
          cellH4 <= printableH + bleedOverhangMm + 0.01;

        const cellW2 = refH + opts.bleedMm * 2;
        const cellH2 = refW + opts.bleedMm * 2;
        const fits2x2 =
          2 * cellW2 + opts.gutterMm <= printableW + 0.01 &&
          2 * cellH2 + opts.gutterMm <= printableH + bleedOverhangMm + 0.01;

        const fit4x1 = computeBookFit(4, 1, refW, refH);
        const fit2x2 = computeBookFit(2, 2, refH, refW);
        useRotated2x2 =
          !fits4x1 &&
          Boolean(opts.autoRotate) &&
          (fits2x2 || (Boolean(opts.autoScaleDown) && fit2x2.scale > fit4x1.scale + 0.001));

        if (useRotated2x2) {
          baseCols = 2;
          baseRows = 2;
        }

        for (let s = 0; s < sheets; s++) {
          const b = s * 4;
          const pA = bookBinding === 'signature' ? b + 4 : totalPadded - 2 * s;
          const pB = bookBinding === 'signature' ? b + 1 : 2 * s + 1;
          const pC = bookBinding === 'signature' ? b + 2 : 2 * s + 2;
          const pD = bookBinding === 'signature' ? b + 3 : totalPadded - 2 * s - 1;
          const prefix = bookBinding === 'signature' ? `Sig ${s + 1}` : `Sheet ${s + 1}`;
          wtForms.push({
            formLabel: `${prefix} · Work & Turn · 2-Out`,
            side: 'work-and-turn',
            cells: useRotated2x2
              ? [
                  { row: 0, col: 0, pageNum: pA, extraRot: 90 },
                  { row: 0, col: 1, pageNum: pD, extraRot: 270 },
                  { row: 1, col: 0, pageNum: pB, extraRot: 90 },
                  { row: 1, col: 1, pageNum: pC, extraRot: 270 },
                ]
              : [
                  { row: 0, col: 0, pageNum: pA, extraRot: 0 },
                  { row: 0, col: 1, pageNum: pB, extraRot: 0 },
                  { row: 0, col: 2, pageNum: pC, extraRot: 0 },
                  { row: 0, col: 3, pageNum: pD, extraRot: 0 },
                ],
          });
        }
      } else {
        const sheets = totalPadded / 8;
        for (let s = 0; s < sheets; s++) {
          if (bookBinding === 'signature') {
            const b = s * 8;
            wtForms.push({
              formLabel: `Sig ${s + 1} · Work & Turn · 4-Out`,
              side: 'work-and-turn',
              cells: [
                { row: 0, col: 0, pageNum: b + 5, extraRot: 180 },
                { row: 0, col: 1, pageNum: b + 4, extraRot: 180 },
                { row: 0, col: 2, pageNum: b + 3, extraRot: 180 },
                { row: 0, col: 3, pageNum: b + 6, extraRot: 180 },
                { row: 1, col: 0, pageNum: b + 8, extraRot: 0 },
                { row: 1, col: 1, pageNum: b + 1, extraRot: 0 },
                { row: 1, col: 2, pageNum: b + 2, extraRot: 0 },
                { row: 1, col: 3, pageNum: b + 7, extraRot: 0 },
              ],
            });
          } else {
            wtForms.push({
              formLabel: `Sheet ${s + 1} · Work & Turn · 4-Out`,
              side: 'work-and-turn',
              cells: [
                { row: 0, col: 0, pageNum: totalPadded - 4 * s, extraRot: 0 },
                { row: 0, col: 1, pageNum: 4 * s + 1, extraRot: 0 },
                { row: 0, col: 2, pageNum: 4 * s + 2, extraRot: 0 },
                { row: 0, col: 3, pageNum: totalPadded - 4 * s - 1, extraRot: 0 },
                { row: 1, col: 0, pageNum: totalPadded - 4 * s - 2, extraRot: 0 },
                { row: 1, col: 1, pageNum: 4 * s + 3, extraRot: 0 },
                { row: 1, col: 2, pageNum: 4 * s + 4, extraRot: 0 },
                { row: 1, col: 3, pageNum: totalPadded - 4 * s - 3, extraRot: 0 },
              ],
            });
          }
        }
      }

      const itemW = useRotated2x2 ? refH : refW;
      const itemH = useRotated2x2 ? refW : refH;
      const cellW0 = itemW + opts.bleedMm * 2;
      const cellH0 = itemH + opts.bleedMm * 2;
      const fitsWT =
        baseCols * cellW0 + (baseCols - 1) * opts.gutterMm <= printableW + 0.01 &&
        baseRows * cellH0 + (baseRows - 1) * opts.gutterMm <= printableH + bleedOverhangMm + 0.01;
      const wtFit =
        !fitsWT && Boolean(opts.autoScaleDown)
          ? computeBookFit(baseCols, baseRows, itemW, itemH)
          : { scale: 1, bleed: opts.bleedMm };
      const wtScale = wtFit.scale;
      const wtBleed = wtFit.bleed;

      return wtForms.map((form, fIdx) => {
        const plateNum = fIdx + 1;
        const slotW = itemW * wtScale;
        const slotH = itemH * wtScale;
        const cellW = slotW + wtBleed * 2;
        const cellH = slotH + wtBleed * 2;

        const rowColOffsets: number[][] = [];
        const rowWidths: number[] = [];
        const rowStartX: number[] = [];
        for (let r = 0; r < baseRows; r++) {
          const offsets: number[] = [0];
          let totalRowGap = 0;
          for (let c = 0; c < baseCols - 1; c++) {
            const g = getColGutter(plateNum, r, c);
            totalRowGap += g;
            offsets.push(offsets[c] + cellW + g);
          }
          const rW = baseCols * cellW + totalRowGap;
          const freeW = Math.max(0, printableW - rW);
          // Center around sheet turn axis when center aligned, or follow explicit alignment
          const rStartX =
            printableLeft +
            (opts.horizontalAlign === 'center'
              ? freeW / 2
              : opts.horizontalAlign === 'right'
                ? freeW
                : 0);
          rowColOffsets.push(offsets);
          rowWidths.push(rW);
          rowStartX.push(rStartX);
        }

        const rowYOffsets: number[] = [0];
        let totalColGap = 0;
        for (let r = 0; r < baseRows - 1; r++) {
          const rg = getRowGutter(plateNum, r);
          totalColGap += rg;
          rowYOffsets.push(rowYOffsets[r] + cellH + rg);
        }

        const blockTrimAndTopBleedH = baseRows * cellH + totalColGap;
        const blockRefH = opts.bleedOverlapToGripper
          ? blockTrimAndTopBleedH - wtBleed
          : blockTrimAndTopBleedH;
        const freeH = Math.max(0, printableH - blockRefH);
        const startY =
          printableTop +
          (opts.verticalAlign === 'gripper'
            ? freeH
            : opts.verticalAlign === 'center'
              ? freeH / 2
              : 0);

        const gridSlotMap = new Map<string, CtpSlot>();
        const slots: CtpSlot[] = form.cells.map((cell) => {
          const src = getBookPage(cell.pageNum);
          const totalRot = ((src.rotationDeg + cell.extraRot) % 360) as 0 | 90 | 180 | 270;
          const cellLeft = rowStartX[cell.row] + rowColOffsets[cell.row][cell.col];
          const cellTop = startY + rowYOffsets[cell.row];
          const placed: CtpSlot = {
            slotIndex: ++slotCounter,
            sourcePage: src,
            xMm: cellLeft + wtBleed,
            yMm: cellTop + wtBleed,
            widthMm: slotW,
            heightMm: slotH,
            bleedMm: wtBleed,
            rotationDeg: totalRot,
            bookPageNumber: cell.pageNum,
            isBlank: Boolean(src.isBlankPad),
            imageScale: wtScale < 0.999 ? wtScale : undefined,
          };
          gridSlotMap.set(`${cell.row}:${cell.col}`, placed);
          return placed;
        });

        const gutters: CtpGutterHandle[] = [];
        const midColGapIdx = Math.floor(baseCols / 2) - 1;
        for (let r = 0; r < baseRows; r++) {
          const rowFreeW = Math.max(0, printableW - rowWidths[r]);
          for (let c = 0; c < baseCols - 1; c++) {
            const leftSlot = gridSlotMap.get(`${r}:${c}`);
            const rightSlot = gridSlotMap.get(`${r}:${c + 1}`);
            if (!leftSlot || !rightSlot) continue;
            const xMm = leftSlot.xMm + leftSlot.widthMm + leftSlot.bleedMm;
            const widthMm = Math.max(0, rightSlot.xMm - rightSlot.bleedMm - xMm);
            const yMm = Math.min(leftSlot.yMm, rightSlot.yMm);
            const heightMm =
              Math.max(leftSlot.yMm + leftSlot.heightMm, rightSlot.yMm + rightSlot.heightMm) - yMm;
            const isTurnGap = c === midColGapIdx;
            gutters.push({
              id: colGutterKey(plateNum, r, c),
              label:
                baseRows > 1
                  ? `Row ${r + 1} · ${isTurnGap ? 'Turn Gap' : `Col Gap ${c + 1}`}`
                  : isTurnGap
                    ? 'Center Turn Gap'
                    : `Col Gap ${c + 1}`,
              axis: 'x',
              plateNumber: plateNum,
              rowIndex: r,
              colIndex: c,
              xMm,
              yMm,
              widthMm,
              heightMm,
              sizeMm: Number(widthMm.toFixed(3)),
              isCustom: isColGutterCustom(plateNum, r, c),
              maxFitMm: Number((widthMm + rowFreeW).toFixed(2)),
            });
          }
        }
        for (let r = 0; r < baseRows - 1; r++) {
          const topSlots: CtpSlot[] = [];
          const botSlots: CtpSlot[] = [];
          for (let c = 0; c < baseCols; c++) {
            const ts = gridSlotMap.get(`${r}:${c}`);
            const bs = gridSlotMap.get(`${r + 1}:${c}`);
            if (ts) topSlots.push(ts);
            if (bs) botSlots.push(bs);
          }
          if (topSlots.length === 0 || botSlots.length === 0) continue;
          const topEdge = Math.max(...topSlots.map((s) => s.yMm + s.heightMm + s.bleedMm));
          const botEdge = Math.min(...botSlots.map((s) => s.yMm - s.bleedMm));
          const heightMm = Math.max(0, botEdge - topEdge);
          const minX = Math.min(...topSlots.map((s) => s.xMm), ...botSlots.map((s) => s.xMm));
          const maxX = Math.max(
            ...topSlots.map((s) => s.xMm + s.widthMm),
            ...botSlots.map((s) => s.xMm + s.widthMm),
          );
          gutters.push({
            id: rowGutterKey(plateNum, r),
            label: `Row Gap ${r + 1}`,
            axis: 'y',
            plateNumber: plateNum,
            rowIndex: r,
            colIndex: 0,
            xMm: minX,
            yMm: topEdge,
            widthMm: Math.max(0, maxX - minX),
            heightMm,
            sizeMm: Number(heightMm.toFixed(3)),
            isCustom: isRowGutterCustom(plateNum, r),
            maxFitMm: Number((heightMm + freeH).toFixed(2)),
          });
        }

        const firstTurnLeft = gridSlotMap.get(`0:${midColGapIdx}`);
        const firstTurnRight = gridSlotMap.get(`0:${midColGapIdx + 1}`);
        const axisX =
          firstTurnLeft && firstTurnRight
            ? (firstTurnLeft.xMm +
                firstTurnLeft.widthMm +
                firstTurnLeft.bleedMm +
                (firstTurnRight.xMm - firstTurnRight.bleedMm)) /
              2
            : printableLeft + printableW / 2;

        const usedArea = slots.reduce((sum, s) => sum + s.widthMm * s.heightMm, 0);
        return {
          plateNumber: plateNum,
          totalPlates: wtForms.length,
          formLabel: form.formLabel,
          targetMode: opts.targetMode,
          turnMode: 'work-and-turn',
          workAndTurnAxisXmm: axisX,
          plateWidthMm: containerW,
          plateHeightMm: containerH,
          gripperMm: containerGripper,
          marginMm: containerMargin,
          paperWidthMm: paperW,
          paperHeightMm: paperH,
          paperXmm,
          paperYmm,
          paperGripperMm: paperGripper,
          paperMarginMm: paperMargin,
          gutterMm: defaultGutterMm,
          gripperSpacingMm: effectiveGripperSpacing,
          bleedOverlapToGripper: Boolean(opts.bleedOverlapToGripper),
          activeGripperLineYmm: rawPrintableBottom,
          horizontalAlign: opts.horizontalAlign,
          verticalAlign: opts.verticalAlign,
          colorBarHeightMm: markBandMinMm,
          utilizationPct: plateArea > 0 ? Math.min(100, (usedArea / plateArea) * 100) : 0,
          paperUtilizationPct: paperArea > 0 ? Math.min(100, (usedArea / paperArea) * 100) : 0,
          slots,
          gutters,
        };
      });
    }

    const forms: BookFormSpec[] = [];
    if (bookOuts === '2-out' && bookBinding === 'saddle') {
      const sheets = totalPadded / 4;
      for (let s = 0; s < sheets; s++) {
        forms.push({
          formLabel: `Sheet ${s + 1} Front · 2-Out`,
          side: 'front',
          cells: [
            { row: 0, col: 0, pageNum: totalPadded - 2 * s, extraRot: 0 },
            { row: 0, col: 1, pageNum: 2 * s + 1, extraRot: 0 },
          ],
        });
        forms.push({
          formLabel: `Sheet ${s + 1} Back · 2-Out`,
          side: 'back',
          cells: [
            { row: 0, col: 0, pageNum: 2 * s + 2, extraRot: 0 },
            { row: 0, col: 1, pageNum: totalPadded - 2 * s - 1, extraRot: 0 },
          ],
        });
      }
    } else if (bookOuts === '2-out' && bookBinding === 'signature') {
      const sheets = totalPadded / 4;
      for (let s = 0; s < sheets; s++) {
        const b = s * 4;
        forms.push({
          formLabel: `Sig ${s + 1} Front · 2-Out`,
          side: 'front',
          cells: [
            { row: 0, col: 0, pageNum: b + 4, extraRot: 0 },
            { row: 0, col: 1, pageNum: b + 1, extraRot: 0 },
          ],
        });
        forms.push({
          formLabel: `Sig ${s + 1} Back · 2-Out`,
          side: 'back',
          cells: [
            { row: 0, col: 0, pageNum: b + 2, extraRot: 0 },
            { row: 0, col: 1, pageNum: b + 3, extraRot: 0 },
          ],
        });
      }
    } else if (bookOuts === '4-out' && bookBinding === 'signature') {
      const sigs = totalPadded / 8;
      for (let s = 0; s < sigs; s++) {
        const b = s * 8;
        forms.push({
          formLabel: `Sig ${s + 1} Front · 4-Out`,
          side: 'front',
          cells: [
            { row: 0, col: 0, pageNum: b + 5, extraRot: 180 },
            { row: 0, col: 1, pageNum: b + 4, extraRot: 180 },
            { row: 1, col: 0, pageNum: b + 8, extraRot: 0 },
            { row: 1, col: 1, pageNum: b + 1, extraRot: 0 },
          ],
        });
        forms.push({
          formLabel: `Sig ${s + 1} Back · 4-Out`,
          side: 'back',
          cells: [
            { row: 0, col: 0, pageNum: b + 3, extraRot: 180 },
            { row: 0, col: 1, pageNum: b + 6, extraRot: 180 },
            { row: 1, col: 0, pageNum: b + 2, extraRot: 0 },
            { row: 1, col: 1, pageNum: b + 7, extraRot: 0 },
          ],
        });
      }
    } else {
      // 4-Out Saddle-Stitch (2 nested spreads stacked per form)
      const sheets = totalPadded / 8;
      for (let k = 0; k < sheets; k++) {
        forms.push({
          formLabel: `Sheet ${k + 1} Front · 4-Out`,
          side: 'front',
          cells: [
            { row: 0, col: 0, pageNum: totalPadded - 4 * k, extraRot: 0 },
            { row: 0, col: 1, pageNum: 4 * k + 1, extraRot: 0 },
            { row: 1, col: 0, pageNum: totalPadded - 4 * k - 2, extraRot: 0 },
            { row: 1, col: 1, pageNum: 4 * k + 3, extraRot: 0 },
          ],
        });
        forms.push({
          formLabel: `Sheet ${k + 1} Back · 4-Out`,
          side: 'back',
          cells: [
            { row: 0, col: 0, pageNum: 4 * k + 2, extraRot: 0 },
            { row: 0, col: 1, pageNum: totalPadded - 4 * k - 1, extraRot: 0 },
            { row: 1, col: 0, pageNum: 4 * k + 4, extraRot: 0 },
            { row: 1, col: 1, pageNum: totalPadded - 4 * k - 3, extraRot: 0 },
          ],
        });
      }
    }

    const baseCols = 2;
    const baseRows = bookOuts === '4-out' ? 2 : 1;
    const cellW0 = refW + opts.bleedMm * 2;
    const cellH0 = refH + opts.bleedMm * 2;
    const totalW0 = baseCols * cellW0 + (baseCols - 1) * opts.gutterMm;
    const totalH0 = baseRows * cellH0 + (baseRows - 1) * opts.gutterMm;
    const fitsUnrotated =
      totalW0 <= printableW + 0.01 && totalH0 <= printableH + bleedOverhangMm + 0.01;

    const cellW90 = refH + opts.bleedMm * 2;
    const cellH90 = refW + opts.bleedMm * 2;
    const cols90 = baseRows;
    const rows90 = baseCols;
    const totalW90 = cols90 * cellW90 + (cols90 - 1) * opts.gutterMm;
    const totalH90 = rows90 * cellH90 + (rows90 - 1) * opts.gutterMm;
    const fitsRotated =
      totalW90 <= printableW + 0.01 && totalH90 <= printableH + bleedOverhangMm + 0.01;

    const fit0 = computeBookFit(baseCols, baseRows, refW, refH);
    const fit90 = computeBookFit(cols90, rows90, refH, refW);
    const needBookScale = !fitsUnrotated && !fitsRotated && Boolean(opts.autoScaleDown);
    const rotateSpread =
      opts.autoRotate &&
      !fitsUnrotated &&
      (fitsRotated || (needBookScale && fit90.scale > fit0.scale + 0.001));
    const chosenBookFit = needBookScale
      ? rotateSpread
        ? fit90
        : fit0
      : { scale: 1, bleed: opts.bleedMm };
    const bookScale = chosenBookFit.scale;
    const effectiveBookBleed = chosenBookFit.bleed;

    return forms.map((form, fIdx) => {
      const plateNum = fIdx + 1;
      const gridCols = rotateSpread ? cols90 : baseCols;
      const gridRows = rotateSpread ? rows90 : baseRows;
      const slotW = (rotateSpread ? refH : refW) * bookScale;
      const slotH = (rotateSpread ? refW : refH) * bookScale;
      const cellW = slotW + effectiveBookBleed * 2;
      const cellH = slotH + effectiveBookBleed * 2;

      const rowColOffsets: number[][] = [];
      const rowWidths: number[] = [];
      const rowStartX: number[] = [];
      for (let r = 0; r < gridRows; r++) {
        const offsets: number[] = [0];
        let totalRowGap = 0;
        for (let c = 0; c < gridCols - 1; c++) {
          const g = getColGutter(plateNum, r, c);
          totalRowGap += g;
          offsets.push(offsets[c] + cellW + g);
        }
        const rW = gridCols * cellW + totalRowGap;
        const freeW = Math.max(0, printableW - rW);
        const rStartX =
          printableLeft +
          (opts.horizontalAlign === 'center'
            ? freeW / 2
            : opts.horizontalAlign === 'right'
              ? freeW
              : 0);
        rowColOffsets.push(offsets);
        rowWidths.push(rW);
        rowStartX.push(rStartX);
      }

      const rowYOffsets: number[] = [0];
      let totalColGap = 0;
      for (let r = 0; r < gridRows - 1; r++) {
        const rg = getRowGutter(plateNum, r);
        totalColGap += rg;
        rowYOffsets.push(rowYOffsets[r] + cellH + rg);
      }

      const blockTrimAndTopBleedH = gridRows * cellH + totalColGap;
      const blockRefH = opts.bleedOverlapToGripper
        ? blockTrimAndTopBleedH - effectiveBookBleed
        : blockTrimAndTopBleedH;

      const freeH = Math.max(0, printableH - blockRefH);
      const startY =
        printableTop +
        (opts.verticalAlign === 'gripper'
          ? freeH
          : opts.verticalAlign === 'center'
            ? freeH / 2
            : 0);

      const gridSlotMap = new Map<string, CtpSlot>();
      const slots: CtpSlot[] = form.cells.map((cell) => {
        const src = getBookPage(cell.pageNum);
        let mappedRow = cell.row;
        let mappedCol = cell.col;
        let sheetRotDelta = 0;

        if (rotateSpread) {
          if (form.side === 'front') {
            // 90 deg CW: (row, col) -> (col, baseRows - 1 - row)
            mappedRow = cell.col;
            mappedCol = baseRows - 1 - cell.row;
            sheetRotDelta = 90;
          } else {
            // 90 deg CCW on back to preserve exact sheetwise backup alignment
            mappedRow = baseCols - 1 - cell.col;
            mappedCol = cell.row;
            sheetRotDelta = 270;
          }
        }

        const totalRot = ((src.rotationDeg + cell.extraRot + sheetRotDelta) % 360) as
          | 0
          | 90
          | 180
          | 270;

        const cellLeft = rowStartX[mappedRow] + rowColOffsets[mappedRow][mappedCol];
        const cellTop = startY + rowYOffsets[mappedRow];

        const placed: CtpSlot = {
          slotIndex: ++slotCounter,
          sourcePage: src,
          xMm: cellLeft + effectiveBookBleed,
          yMm: cellTop + effectiveBookBleed,
          widthMm: slotW,
          heightMm: slotH,
          bleedMm: effectiveBookBleed,
          rotationDeg: totalRot,
          bookPageNumber: cell.pageNum,
          isBlank: Boolean(src.isBlankPad),
          imageScale: bookScale < 0.999 ? bookScale : undefined,
        };
        gridSlotMap.set(`${mappedRow}:${mappedCol}`, placed);
        return placed;
      });

      const gutters: CtpGutterHandle[] = [];
      for (let r = 0; r < gridRows; r++) {
        const rowFreeW = Math.max(0, printableW - rowWidths[r]);
        for (let c = 0; c < gridCols - 1; c++) {
          const leftSlot = gridSlotMap.get(`${r}:${c}`);
          const rightSlot = gridSlotMap.get(`${r}:${c + 1}`);
          if (!leftSlot || !rightSlot) continue;
          const xMm = leftSlot.xMm + leftSlot.widthMm + leftSlot.bleedMm;
          const widthMm = Math.max(0, rightSlot.xMm - rightSlot.bleedMm - xMm);
          const yMm = Math.min(leftSlot.yMm, rightSlot.yMm);
          const heightMm =
            Math.max(leftSlot.yMm + leftSlot.heightMm, rightSlot.yMm + rightSlot.heightMm) - yMm;
          gutters.push({
            id: colGutterKey(plateNum, r, c),
            label: gridRows > 1 ? `Row ${r + 1} · Col Gap ${c + 1}` : `Col Gap ${c + 1}`,
            axis: 'x',
            plateNumber: plateNum,
            rowIndex: r,
            colIndex: c,
            xMm,
            yMm,
            widthMm,
            heightMm,
            sizeMm: Number(widthMm.toFixed(3)),
            isCustom: isColGutterCustom(plateNum, r, c),
            maxFitMm: Number((widthMm + rowFreeW).toFixed(2)),
          });
        }
      }
      for (let r = 0; r < gridRows - 1; r++) {
        const topSlots: CtpSlot[] = [];
        const botSlots: CtpSlot[] = [];
        for (let c = 0; c < gridCols; c++) {
          const ts = gridSlotMap.get(`${r}:${c}`);
          const bs = gridSlotMap.get(`${r + 1}:${c}`);
          if (ts) topSlots.push(ts);
          if (bs) botSlots.push(bs);
        }
        if (topSlots.length === 0 || botSlots.length === 0) continue;
        const topEdge = Math.max(...topSlots.map((s) => s.yMm + s.heightMm + s.bleedMm));
        const botEdge = Math.min(...botSlots.map((s) => s.yMm - s.bleedMm));
        const heightMm = Math.max(0, botEdge - topEdge);
        const minX = Math.min(...topSlots.map((s) => s.xMm), ...botSlots.map((s) => s.xMm));
        const maxX = Math.max(
          ...topSlots.map((s) => s.xMm + s.widthMm),
          ...botSlots.map((s) => s.xMm + s.widthMm),
        );
        gutters.push({
          id: rowGutterKey(plateNum, r),
          label: `Row Gap ${r + 1}`,
          axis: 'y',
          plateNumber: plateNum,
          rowIndex: r,
          colIndex: 0,
          xMm: minX,
          yMm: topEdge,
          widthMm: Math.max(0, maxX - minX),
          heightMm,
          sizeMm: Number(heightMm.toFixed(3)),
          isCustom: isRowGutterCustom(plateNum, r),
          maxFitMm: Number((heightMm + freeH).toFixed(2)),
        });
      }

      const usedArea = slots.reduce((sum, s) => sum + s.widthMm * s.heightMm, 0);
      return {
        plateNumber: plateNum,
        totalPlates: forms.length,
        formLabel: form.formLabel,
        targetMode: opts.targetMode,
        turnMode: 'sheetwise',
        plateWidthMm: containerW,
        plateHeightMm: containerH,
        gripperMm: containerGripper,
        marginMm: containerMargin,
        paperWidthMm: paperW,
        paperHeightMm: paperH,
        paperXmm,
        paperYmm,
        paperGripperMm: paperGripper,
        paperMarginMm: paperMargin,
        gutterMm: defaultGutterMm,
        gripperSpacingMm: effectiveGripperSpacing,
        bleedOverlapToGripper: Boolean(opts.bleedOverlapToGripper),
        activeGripperLineYmm: rawPrintableBottom,
        horizontalAlign: opts.horizontalAlign,
        verticalAlign: opts.verticalAlign,
        colorBarHeightMm: markBandMinMm,
        utilizationPct: plateArea > 0 ? Math.min(100, (usedArea / plateArea) * 100) : 0,
        paperUtilizationPct: paperArea > 0 ? Math.min(100, (usedArea / paperArea) * 100) : 0,
        slots,
        gutters,
      };
    });
  }

  // Work & Turn Layout for Auto / Step-Repeat / Sequential (Front left half mirrored to Back right half)
  if (turnMode === 'work-and-turn') {
    const centerAxisX = printableLeft + printableW / 2;
    const halfPrintableW = Math.max(10, (printableW - defaultGutterMm) / 2);

    interface WtPair {
      front: CtpSourcePage;
      back: CtpSourcePage;
    }
    const pairQueue: WtPair[] = [];

    if (opts.gangMode === 'step-repeat') {
      const frontTarget = active.find((p) => p.id === opts.stepRepeatPageId) || active[0];
      const backTarget = active.find((p) => p.id !== frontTarget.id) || frontTarget;
      const rotW0 =
        frontTarget.rotationDeg === 90 || frontTarget.rotationDeg === 270
          ? frontTarget.heightMm
          : frontTarget.widthMm;
      const rotH0 =
        frontTarget.rotationDeg === 90 || frontTarget.rotationDeg === 270
          ? frontTarget.widthMm
          : frontTarget.heightMm;

      const cellW0 = rotW0 + opts.bleedMm * 2;
      const cellH0 = rotH0 + opts.bleedMm * 2;
      const cols0 =
        cellW0 <= halfPrintableW + 0.01
          ? Math.floor((halfPrintableW + defaultGutterMm) / (cellW0 + defaultGutterMm))
          : 0;
      const rows0 =
        cellH0 - bleedOverhangMm <= printableH + 0.01
          ? Math.floor((printableH + bleedOverhangMm + defaultGutterMm) / (cellH0 + defaultGutterMm))
          : 0;

      const cellW90 = rotH0 + opts.bleedMm * 2;
      const cellH90 = rotW0 + opts.bleedMm * 2;
      const cols90 =
        cellW90 <= halfPrintableW + 0.01
          ? Math.floor((halfPrintableW + defaultGutterMm) / (cellW90 + defaultGutterMm))
          : 0;
      const rows90 =
        cellH90 - bleedOverhangMm <= printableH + 0.01
          ? Math.floor((printableH + bleedOverhangMm + defaultGutterMm) / (cellH90 + defaultGutterMm))
          : 0;

      const useRot = opts.autoRotate && cols90 * rows90 > cols0 * rows0;
      const totalHalfFit = Math.max(1, useRot ? cols90 * rows90 : cols0 * rows0);
      const effectiveFront: CtpSourcePage = useRot
        ? {
            ...frontTarget,
            rotationDeg: ((frontTarget.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
          }
        : frontTarget;
      for (let i = 0; i < totalHalfFit; i++) {
        pairQueue.push({ front: effectiveFront, back: backTarget });
      }
    } else if (opts.gangMode === 'sequential') {
      for (let i = 0; i < active.length; i += 2) {
        const front = active[i];
        const back =
          active[i + 1] ||
          (active.length === 1
            ? active[0]
            : buildBlankPadPage(i + 2, front.widthMm, front.heightMm, opts.bleedMm));
        pairQueue.push({ front, back });
      }
    } else {
      for (let i = 0; i < active.length; i += 2) {
        const front = active[i];
        const back =
          active[i + 1] ||
          (active.length === 1
            ? active[0]
            : buildBlankPadPage(i + 2, front.widthMm, front.heightMm, opts.bleedMm));
        const count = Math.max(
          1,
          Math.min(200, Math.round(Math.max(front.copies || 1, active[i + 1]?.copies || 1))),
        );
        for (let c = 0; c < count; c++) {
          pairQueue.push({ front, back });
        }
      }
    }

    const wtPlates: Array<{ front: CtpSlot; backSource: CtpSourcePage; rowIndex: number }[]> = [[]];
    let curPlateIdx = 0;
    let curRowIdx = 0;
    let curColIdx = 0;
    let cursorX = printableLeft;
    let cursorY = printableTop;
    let rowHeight = 0;
    let slotCounter = 0;

    const getHalfPlacedDims = (
      p: CtpSourcePage,
      atX: number,
    ): { w: number; h: number; bleed: number; rot: 0 | 90 | 180 | 270; imageScale?: number } => {
      const baseW = p.rotationDeg === 90 || p.rotationDeg === 270 ? p.heightMm : p.widthMm;
      const baseH = p.rotationDeg === 90 || p.rotationDeg === 270 ? p.widthMm : p.heightMm;
      const maxSlotW = halfPrintableW - opts.bleedMm * 2;
      const maxSlotH = printableH + bleedOverhangMm - opts.bleedMm * 2;
      const fitsHalf0 = baseW <= maxSlotW + 0.01 && baseH <= maxSlotH + 0.01;
      const fitsHalf90 = baseH <= maxSlotW + 0.01 && baseW <= maxSlotH + 0.01;

      if (!fitsHalf0 && !(opts.autoRotate && fitsHalf90) && opts.autoScaleDown) {
        const computeFit = (iw: number, ih: number) => {
          if (maxSlotW >= 12 && maxSlotH >= 12) {
            const s = Math.min(1, maxSlotW / Math.max(1, iw), maxSlotH / Math.max(1, ih));
            return { s, bleed: opts.bleedMm };
          }
          const s = Math.min(
            1,
            Math.max(10, halfPrintableW) / Math.max(1, iw + opts.bleedMm * 2),
            Math.max(10, printableH + bleedOverhangMm) / Math.max(1, ih + opts.bleedMm * 2),
          );
          return { s, bleed: opts.bleedMm * s };
        };
        const f0 = computeFit(baseW, baseH);
        const f90 = computeFit(baseH, baseW);
        if (opts.autoRotate && f90.s > f0.s + 0.001) {
          return {
            w: baseH * f90.s,
            h: baseW * f90.s,
            bleed: f90.bleed,
            rot: ((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
            imageScale: f90.s < 0.999 ? f90.s : undefined,
          };
        }
        return {
          w: baseW * f0.s,
          h: baseH * f0.s,
          bleed: f0.bleed,
          rot: p.rotationDeg,
          imageScale: f0.s < 0.999 ? f0.s : undefined,
        };
      }

      if (!opts.autoRotate || opts.gangMode === 'step-repeat') {
        return { w: baseW, h: baseH, bleed: opts.bleedMm, rot: p.rotationDeg };
      }
      const fitsNormalInRow = atX + baseW + opts.bleedMm * 2 <= printableLeft + halfPrintableW + 0.01;
      const fitsRotInRow = atX + baseH + opts.bleedMm * 2 <= printableLeft + halfPrintableW + 0.01;
      if (!fitsNormalInRow && fitsRotInRow && baseW <= printableH + bleedOverhangMm) {
        return {
          w: baseH,
          h: baseW,
          bleed: opts.bleedMm,
          rot: ((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
        };
      }
      return { w: baseW, h: baseH, bleed: opts.bleedMm, rot: p.rotationDeg };
    };

    for (const pair of pairQueue) {
      const prevColGap = curColIdx > 0 ? getColGutter(curPlateIdx + 1, curRowIdx, curColIdx - 1) : 0;
      let placeX = curColIdx === 0 ? printableLeft : cursorX + prevColGap;
      let { w, h, bleed: itemBleed, rot, imageScale } = getHalfPlacedDims(pair.front, placeX);
      let cellW = w + itemBleed * 2;
      let cellH = h + itemBleed * 2;

      if (curColIdx > 0 && placeX + cellW > printableLeft + halfPrintableW + 0.01) {
        const rowGap = getRowGutter(curPlateIdx + 1, curRowIdx);
        curRowIdx++;
        curColIdx = 0;
        cursorX = printableLeft;
        cursorY += rowHeight + rowGap;
        rowHeight = 0;
        placeX = printableLeft;
        ({ w, h, bleed: itemBleed, rot, imageScale } = getHalfPlacedDims(pair.front, placeX));
        cellW = w + itemBleed * 2;
        cellH = h + itemBleed * 2;
      }

      if (cursorY + cellH > packBottom + 0.01 && wtPlates[curPlateIdx].length > 0) {
        wtPlates.push([]);
        curPlateIdx++;
        curRowIdx = 0;
        curColIdx = 0;
        cursorX = printableLeft;
        cursorY = printableTop;
        rowHeight = 0;
        placeX = printableLeft;
        ({ w, h, bleed: itemBleed, rot, imageScale } = getHalfPlacedDims(pair.front, placeX));
        cellW = w + itemBleed * 2;
        cellH = h + itemBleed * 2;
      }

      wtPlates[curPlateIdx].push({
        rowIndex: curRowIdx,
        backSource: pair.back,
        front: {
          slotIndex: ++slotCounter,
          sourcePage: pair.front,
          xMm: placeX + itemBleed,
          yMm: cursorY + itemBleed,
          widthMm: w,
          heightMm: h,
          bleedMm: itemBleed,
          rotationDeg: rot,
          imageScale,
        },
      });

      cursorX = placeX + cellW;
      curColIdx++;
      rowHeight = Math.max(rowHeight, cellH);
    }

    const plateArea = containerW * containerH;
    const paperArea = paperW * paperH;
    return wtPlates.map((entries, idx) => {
      const plateNum = idx + 1;
      const rowsGrouped = new Map<number, typeof entries>();
      for (const entry of entries) {
        const arr = rowsGrouped.get(entry.rowIndex) || [];
        arr.push(entry);
        rowsGrouped.set(entry.rowIndex, arr);
      }

      let offsetY = 0;
      let blockFreeH = 0;
      if (entries.length > 0) {
        const blockMaxY = opts.bleedOverlapToGripper
          ? Math.max(...entries.map((e) => e.front.yMm + e.front.heightMm))
          : Math.max(...entries.map((e) => e.front.yMm + e.front.heightMm + e.front.bleedMm));
        blockFreeH = Math.max(0, safeBottom - blockMaxY);
        offsetY =
          opts.verticalAlign === 'gripper'
            ? blockFreeH
            : opts.verticalAlign === 'center'
              ? blockFreeH / 2
              : 0;
      }

      const alignedRowsGrouped = new Map<number, CtpSlot[]>();
      const alignedSlots: CtpSlot[] = [];
      const rowFreeWidths = new Map<number, number>();
      const sortedRowKeys = Array.from(rowsGrouped.keys()).sort((a, b) => a - b);

      for (const rIdx of sortedRowKeys) {
        const rEntries = rowsGrouped.get(rIdx) || [];
        const centerGapIdx = rEntries.length - 1;
        const centerGapMm = getColGutter(plateNum, rIdx, centerGapIdx);
        const rowMinX = Math.min(...rEntries.map((e) => e.front.xMm - e.front.bleedMm));
        const rowMaxX = Math.max(
          ...rEntries.map((e) => e.front.xMm + e.front.widthMm + e.front.bleedMm),
        );
        const halfRowW = rowMaxX - rowMinX;
        const dxToTurnCenter = centerAxisX - centerGapMm / 2 - rowMaxX;
        const rowFreeW = Math.max(0, printableW - (halfRowW * 2 + centerGapMm));
        rowFreeWidths.set(rIdx, rowFreeW);

        const rowLeftSlots: CtpSlot[] = [];
        const rowRightSlots: CtpSlot[] = [];
        for (const entry of rEntries) {
          const leftSlot: CtpSlot = {
            ...entry.front,
            xMm: entry.front.xMm + dxToTurnCenter,
            yMm: entry.front.yMm + offsetY,
          };
          rowLeftSlots.push(leftSlot);
        }

        // Mirror Right half in reverse order around centerAxisX so left↔right backup is exact
        for (let k = rEntries.length - 1; k >= 0; k--) {
          const entry = rEntries[k];
          const ls = rowLeftSlots[k];
          const rotDelta = (entry.backSource.rotationDeg - entry.front.sourcePage.rotationDeg + 360) % 360;
          const backRot = ((mirrorTurnRotation(ls.rotationDeg) + rotDelta) % 360) as 0 | 90 | 180 | 270;
          rowRightSlots.push({
            slotIndex: ++slotCounter,
            sourcePage: entry.backSource,
            xMm: 2 * centerAxisX - (ls.xMm + ls.widthMm),
            yMm: ls.yMm,
            widthMm: ls.widthMm,
            heightMm: ls.heightMm,
            bleedMm: ls.bleedMm,
            rotationDeg: backRot,
            isBlank: Boolean(entry.backSource.isBlankPad),
            imageScale: ls.imageScale,
          });
        }

        const combinedRow = [...rowLeftSlots, ...rowRightSlots];
        alignedRowsGrouped.set(rIdx, combinedRow);
        alignedSlots.push(...combinedRow);
      }

      const gutters: CtpGutterHandle[] = [];
      const totalRows = sortedRowKeys.length;
      for (const rIdx of sortedRowKeys) {
        const rSlots = alignedRowsGrouped.get(rIdx) || [];
        const rFreeW = rowFreeWidths.get(rIdx) ?? 0;
        const midGapIdx = Math.floor(rSlots.length / 2) - 1;
        for (let c = 0; c < rSlots.length - 1; c++) {
          const leftSlot = rSlots[c];
          const rightSlot = rSlots[c + 1];
          const xMm = leftSlot.xMm + leftSlot.widthMm + leftSlot.bleedMm;
          const widthMm = Math.max(0, rightSlot.xMm - rightSlot.bleedMm - xMm);
          const yMm = Math.min(leftSlot.yMm, rightSlot.yMm);
          const heightMm =
            Math.max(leftSlot.yMm + leftSlot.heightMm, rightSlot.yMm + rightSlot.heightMm) - yMm;
          const isTurnGap = c === midGapIdx;
          gutters.push({
            id: colGutterKey(plateNum, rIdx, c),
            label:
              totalRows > 1
                ? `Row ${rIdx + 1} · ${isTurnGap ? 'Turn Gap' : `Col Gap ${c + 1}`}`
                : isTurnGap
                  ? 'Center Turn Gap'
                  : `Col Gap ${c + 1}`,
            axis: 'x',
            plateNumber: plateNum,
            rowIndex: rIdx,
            colIndex: c,
            xMm,
            yMm,
            widthMm,
            heightMm,
            sizeMm: Number(widthMm.toFixed(3)),
            isCustom: isColGutterCustom(plateNum, rIdx, c),
            maxFitMm: Number((widthMm + rFreeW).toFixed(2)),
          });
        }
      }

      for (let k = 0; k < sortedRowKeys.length - 1; k++) {
        const rIdx = sortedRowKeys[k];
        const nextRIdx = sortedRowKeys[k + 1];
        const topSlots = alignedRowsGrouped.get(rIdx) || [];
        const botSlots = alignedRowsGrouped.get(nextRIdx) || [];
        if (topSlots.length === 0 || botSlots.length === 0) continue;
        const topEdge = Math.max(...topSlots.map((s) => s.yMm + s.heightMm + s.bleedMm));
        const botEdge = Math.min(...botSlots.map((s) => s.yMm - s.bleedMm));
        const heightMm = Math.max(0, botEdge - topEdge);
        const minX = Math.min(...topSlots.map((s) => s.xMm), ...botSlots.map((s) => s.xMm));
        const maxX = Math.max(
          ...topSlots.map((s) => s.xMm + s.widthMm),
          ...botSlots.map((s) => s.xMm + s.widthMm),
        );
        gutters.push({
          id: rowGutterKey(plateNum, rIdx),
          label: `Row Gap ${k + 1}`,
          axis: 'y',
          plateNumber: plateNum,
          rowIndex: rIdx,
          colIndex: 0,
          xMm: minX,
          yMm: topEdge,
          widthMm: Math.max(0, maxX - minX),
          heightMm,
          sizeMm: Number(heightMm.toFixed(3)),
          isCustom: isRowGutterCustom(plateNum, rIdx),
          maxFitMm: Number((heightMm + blockFreeH).toFixed(2)),
        });
      }

      const usedArea = alignedSlots.reduce((sum, s) => sum + s.widthMm * s.heightMm, 0);
      return {
        plateNumber: plateNum,
        totalPlates: wtPlates.length,
        formLabel: `Work & Turn · Form ${plateNum}`,
        targetMode: opts.targetMode,
        turnMode: 'work-and-turn',
        workAndTurnAxisXmm: centerAxisX,
        plateWidthMm: containerW,
        plateHeightMm: containerH,
        gripperMm: containerGripper,
        marginMm: containerMargin,
        paperWidthMm: paperW,
        paperHeightMm: paperH,
        paperXmm,
        paperYmm,
        paperGripperMm: paperGripper,
        paperMarginMm: paperMargin,
        gutterMm: defaultGutterMm,
        gripperSpacingMm: effectiveGripperSpacing,
        bleedOverlapToGripper: Boolean(opts.bleedOverlapToGripper),
        activeGripperLineYmm: rawPrintableBottom,
        horizontalAlign: opts.horizontalAlign,
        verticalAlign: opts.verticalAlign,
        colorBarHeightMm: markBandMinMm,
        utilizationPct: plateArea > 0 ? Math.min(100, (usedArea / plateArea) * 100) : 0,
        paperUtilizationPct: paperArea > 0 ? Math.min(100, (usedArea / paperArea) * 100) : 0,
        slots: alignedSlots,
        gutters,
      };
    });
  }

  // Build flat queue of instances to place
  let queue: CtpSourcePage[] = [];

  if (opts.gangMode === 'step-repeat') {
    const target = active.find((p) => p.id === opts.stepRepeatPageId) || active[0];
    const rotW0 = target.rotationDeg === 90 || target.rotationDeg === 270 ? target.heightMm : target.widthMm;
    const rotH0 = target.rotationDeg === 90 || target.rotationDeg === 270 ? target.widthMm : target.heightMm;

    const cellW0 = rotW0 + opts.bleedMm * 2;
    const cellH0 = rotH0 + opts.bleedMm * 2;
    const cols0 = cellW0 <= printableW ? Math.floor((printableW + opts.gutterMm) / (cellW0 + opts.gutterMm)) : 0;
    const rows0 =
      cellH0 - bleedOverhangMm <= printableH
        ? Math.floor((printableH + bleedOverhangMm + opts.gutterMm) / (cellH0 + opts.gutterMm))
        : 0;

    const cellW90 = rotH0 + opts.bleedMm * 2;
    const cellH90 = rotW0 + opts.bleedMm * 2;
    const cols90 = cellW90 <= printableW ? Math.floor((printableW + opts.gutterMm) / (cellW90 + opts.gutterMm)) : 0;
    const rows90 =
      cellH90 - bleedOverhangMm <= printableH
        ? Math.floor((printableH + bleedOverhangMm + opts.gutterMm) / (cellH90 + opts.gutterMm))
        : 0;

    const useRot = opts.autoRotate && cols90 * rows90 > cols0 * rows0;
    const totalFit = Math.max(1, useRot ? cols90 * rows90 : cols0 * rows0);
    const effectiveTarget: CtpSourcePage = useRot
      ? { ...target, rotationDeg: ((target.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270 }
      : target;
    for (let i = 0; i < totalFit; i++) {
      queue.push(effectiveTarget);
    }
  } else if (opts.gangMode === 'sequential') {
    for (const p of active) {
      queue.push(p);
    }
  } else {
    for (const p of active) {
      const count = Math.max(1, Math.min(200, Math.round(p.copies || 1)));
      for (let c = 0; c < count; c++) {
        queue.push(p);
      }
    }
  }

  // Shelf-packing across 1 or more forms, tracking rowIndex for alignment & per-gap gutters
  const plates: Array<{ slot: CtpSlot; rowIndex: number }[]> = [[]];
  let curPlateIdx = 0;
  let curRowIdx = 0;
  let curColIdx = 0;
  let cursorX = printableLeft;
  let cursorY = printableTop;
  let rowHeight = 0;
  let slotCounter = 0;

  const getPlacedDims = (
    p: CtpSourcePage,
    atX: number,
  ): { w: number; h: number; bleed: number; rot: 0 | 90 | 180 | 270; imageScale?: number } => {
    const baseW = p.rotationDeg === 90 || p.rotationDeg === 270 ? p.heightMm : p.widthMm;
    const baseH = p.rotationDeg === 90 || p.rotationDeg === 270 ? p.widthMm : p.heightMm;

    const maxSlotW = printableW - opts.bleedMm * 2;
    const maxSlotH = printableH + bleedOverhangMm - opts.bleedMm * 2;
    const fitsSheet0 = baseW <= maxSlotW + 0.01 && baseH <= maxSlotH + 0.01;
    const fitsSheet90 = baseH <= maxSlotW + 0.01 && baseW <= maxSlotH + 0.01;

    if (!fitsSheet0 && !(opts.autoRotate && fitsSheet90) && opts.autoScaleDown) {
      const computeItemFit = (iw: number, ih: number) => {
        if (maxSlotW >= 12 && maxSlotH >= 12) {
          const s = Math.min(1, maxSlotW / Math.max(1, iw), maxSlotH / Math.max(1, ih));
          return { s, bleed: opts.bleedMm };
        }
        const s = Math.min(
          1,
          Math.max(10, printableW) / Math.max(1, iw + opts.bleedMm * 2),
          Math.max(10, printableH + bleedOverhangMm) / Math.max(1, ih + opts.bleedMm * 2),
        );
        return { s, bleed: opts.bleedMm * s };
      };
      const f0 = computeItemFit(baseW, baseH);
      const f90 = computeItemFit(baseH, baseW);
      if (opts.autoRotate && f90.s > f0.s + 0.001) {
        return {
          w: baseH * f90.s,
          h: baseW * f90.s,
          bleed: f90.bleed,
          rot: ((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
          imageScale: f90.s < 0.999 ? f90.s : undefined,
        };
      }
      return {
        w: baseW * f0.s,
        h: baseH * f0.s,
        bleed: f0.bleed,
        rot: p.rotationDeg,
        imageScale: f0.s < 0.999 ? f0.s : undefined,
      };
    }

    if (!opts.autoRotate || opts.gangMode === 'step-repeat') {
      return { w: baseW, h: baseH, bleed: opts.bleedMm, rot: p.rotationDeg };
    }
    const fitsNormalInRow = atX + baseW + opts.bleedMm * 2 <= printableLeft + printableW + 0.01;
    const fitsRotInRow = atX + baseH + opts.bleedMm * 2 <= printableLeft + printableW + 0.01;
    if (!fitsNormalInRow && fitsRotInRow && baseW <= printableH + bleedOverhangMm) {
      return {
        w: baseH,
        h: baseW,
        bleed: opts.bleedMm,
        rot: ((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
      };
    }
    return { w: baseW, h: baseH, bleed: opts.bleedMm, rot: p.rotationDeg };
  };

  for (const item of queue) {
    const prevColGap = curColIdx > 0 ? getColGutter(curPlateIdx + 1, curRowIdx, curColIdx - 1) : 0;
    let placeX = curColIdx === 0 ? printableLeft : cursorX + prevColGap;
    let { w, h, bleed: itemBleed, rot, imageScale } = getPlacedDims(item, placeX);
    let cellW = w + itemBleed * 2;
    let cellH = h + itemBleed * 2;

    if (curColIdx > 0 && placeX + cellW > printableLeft + printableW + 0.01) {
      const rowGap = getRowGutter(curPlateIdx + 1, curRowIdx);
      curRowIdx++;
      curColIdx = 0;
      cursorX = printableLeft;
      cursorY += rowHeight + rowGap;
      rowHeight = 0;
      placeX = printableLeft;
      ({ w, h, bleed: itemBleed, rot, imageScale } = getPlacedDims(item, placeX));
      cellW = w + itemBleed * 2;
      cellH = h + itemBleed * 2;
    }

    if (cursorY + cellH > packBottom + 0.01 && plates[curPlateIdx].length > 0) {
      plates.push([]);
      curPlateIdx++;
      curRowIdx = 0;
      curColIdx = 0;
      cursorX = printableLeft;
      cursorY = printableTop;
      rowHeight = 0;
      placeX = printableLeft;
      ({ w, h, bleed: itemBleed, rot, imageScale } = getPlacedDims(item, placeX));
      cellW = w + itemBleed * 2;
      cellH = h + itemBleed * 2;
    }

    plates[curPlateIdx].push({
      rowIndex: curRowIdx,
      slot: {
        slotIndex: ++slotCounter,
        sourcePage: item,
        xMm: placeX + itemBleed,
        yMm: cursorY + itemBleed,
        widthMm: w,
        heightMm: h,
        bleedMm: itemBleed,
        rotationDeg: rot,
        imageScale,
      },
    });

    cursorX = placeX + cellW;
    curColIdx++;
    rowHeight = Math.max(rowHeight, cellH);
  }

  const plateArea = containerW * containerH;
  const paperArea = paperW * paperH;
  return plates.map((entries, idx) => {
    const plateNum = idx + 1;
    const rowOffsets = new Map<number, number>();
    const rowFreeWidths = new Map<number, number>();
    const rowsGrouped = new Map<number, CtpSlot[]>();
    for (const entry of entries) {
      const arr = rowsGrouped.get(entry.rowIndex) || [];
      arr.push(entry.slot);
      rowsGrouped.set(entry.rowIndex, arr);
    }

    rowsGrouped.forEach((rowSlots, rIdx) => {
      const rowMaxX = Math.max(...rowSlots.map((s) => s.xMm + s.widthMm + s.bleedMm));
      const freeW = Math.max(0, printableLeft + printableW - rowMaxX);
      rowFreeWidths.set(rIdx, freeW);
      const dx =
        opts.horizontalAlign === 'center'
          ? freeW / 2
          : opts.horizontalAlign === 'right'
            ? freeW
            : 0;
      rowOffsets.set(rIdx, dx);
    });

    let offsetY = 0;
    let blockFreeH = 0;
    if (entries.length > 0) {
      const blockMaxY = opts.bleedOverlapToGripper
        ? Math.max(...entries.map((e) => e.slot.yMm + e.slot.heightMm))
        : Math.max(...entries.map((e) => e.slot.yMm + e.slot.heightMm + e.slot.bleedMm));
      blockFreeH = Math.max(0, safeBottom - blockMaxY);
      offsetY =
        opts.verticalAlign === 'gripper'
          ? blockFreeH
          : opts.verticalAlign === 'center'
            ? blockFreeH / 2
            : 0;
    }

    const alignedRowsGrouped = new Map<number, CtpSlot[]>();
    const alignedSlots = entries.map((entry) => {
      const dx = rowOffsets.get(entry.rowIndex) ?? 0;
      const aligned: CtpSlot = {
        ...entry.slot,
        xMm: entry.slot.xMm + dx,
        yMm: entry.slot.yMm + offsetY,
      };
      const arr = alignedRowsGrouped.get(entry.rowIndex) || [];
      arr.push(aligned);
      alignedRowsGrouped.set(entry.rowIndex, arr);
      return aligned;
    });

    const gutters: CtpGutterHandle[] = [];
    const sortedRowKeys = Array.from(alignedRowsGrouped.keys()).sort((a, b) => a - b);
    const totalRows = sortedRowKeys.length;
    for (const rIdx of sortedRowKeys) {
      const rSlots = alignedRowsGrouped.get(rIdx) || [];
      const rFreeW = rowFreeWidths.get(rIdx) ?? 0;
      for (let c = 0; c < rSlots.length - 1; c++) {
        const leftSlot = rSlots[c];
        const rightSlot = rSlots[c + 1];
        const xMm = leftSlot.xMm + leftSlot.widthMm + leftSlot.bleedMm;
        const widthMm = Math.max(0, rightSlot.xMm - rightSlot.bleedMm - xMm);
        const yMm = Math.min(leftSlot.yMm, rightSlot.yMm);
        const heightMm =
          Math.max(leftSlot.yMm + leftSlot.heightMm, rightSlot.yMm + rightSlot.heightMm) - yMm;
        gutters.push({
          id: colGutterKey(plateNum, rIdx, c),
          label: totalRows > 1 ? `Row ${rIdx + 1} · Col Gap ${c + 1}` : `Col Gap ${c + 1}`,
          axis: 'x',
          plateNumber: plateNum,
          rowIndex: rIdx,
          colIndex: c,
          xMm,
          yMm,
          widthMm,
          heightMm,
          sizeMm: Number(widthMm.toFixed(3)),
          isCustom: isColGutterCustom(plateNum, rIdx, c),
          maxFitMm: Number((widthMm + rFreeW).toFixed(2)),
        });
      }
    }

    for (let k = 0; k < sortedRowKeys.length - 1; k++) {
      const rIdx = sortedRowKeys[k];
      const nextRIdx = sortedRowKeys[k + 1];
      const topSlots = alignedRowsGrouped.get(rIdx) || [];
      const botSlots = alignedRowsGrouped.get(nextRIdx) || [];
      if (topSlots.length === 0 || botSlots.length === 0) continue;
      const topEdge = Math.max(...topSlots.map((s) => s.yMm + s.heightMm + s.bleedMm));
      const botEdge = Math.min(...botSlots.map((s) => s.yMm - s.bleedMm));
      const heightMm = Math.max(0, botEdge - topEdge);
      const minX = Math.min(...topSlots.map((s) => s.xMm), ...botSlots.map((s) => s.xMm));
      const maxX = Math.max(
        ...topSlots.map((s) => s.xMm + s.widthMm),
        ...botSlots.map((s) => s.xMm + s.widthMm),
      );
      gutters.push({
        id: rowGutterKey(plateNum, rIdx),
        label: `Row Gap ${k + 1}`,
        axis: 'y',
        plateNumber: plateNum,
        rowIndex: rIdx,
        colIndex: 0,
        xMm: minX,
        yMm: topEdge,
        widthMm: Math.max(0, maxX - minX),
        heightMm,
        sizeMm: Number(heightMm.toFixed(3)),
        isCustom: isRowGutterCustom(plateNum, rIdx),
        maxFitMm: Number((heightMm + blockFreeH).toFixed(2)),
      });
    }

    const usedArea = alignedSlots.reduce((sum, s) => sum + s.widthMm * s.heightMm, 0);
    return {
      plateNumber: plateNum,
      totalPlates: plates.length,
      targetMode: opts.targetMode,
      plateWidthMm: containerW,
      plateHeightMm: containerH,
      gripperMm: containerGripper,
      marginMm: containerMargin,
      paperWidthMm: paperW,
      paperHeightMm: paperH,
      paperXmm,
      paperYmm,
      paperGripperMm: paperGripper,
      paperMarginMm: paperMargin,
      gutterMm: defaultGutterMm,
      gripperSpacingMm: effectiveGripperSpacing,
      bleedOverlapToGripper: Boolean(opts.bleedOverlapToGripper),
      activeGripperLineYmm: rawPrintableBottom,
      horizontalAlign: opts.horizontalAlign,
      verticalAlign: opts.verticalAlign,
      colorBarHeightMm: markBandMinMm,
      utilizationPct: plateArea > 0 ? Math.min(100, (usedArea / plateArea) * 100) : 0,
      paperUtilizationPct: paperArea > 0 ? Math.min(100, (usedArea / paperArea) * 100) : 0,
      slots: alignedSlots,
      gutters,
    };
  });
}

export interface CropmarkSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlateCropmarkSpec {
  isZeroGutter: boolean;
  strokeHex: string;
  strokeOpacity: number;
  strokeWidthMm: number;
  pdfCmyk: [number, number, number, number];
  pdfThicknessPt: number;
  segments: CropmarkSegment[];
}

/**
 * Computes prepress cropmark segments and styling for a plate layout.
 * When gutterMm === 0, automatically shifts color to a softer neutral/K-only
 * tone and reduces mark length, offset, and stroke weight with neighbor-gap
 * clamping so adjacent slots never get overlapped by opposing cropmarks.
 */
export function computePlateCropmarks(
  plate: CtpPlateLayout,
  markingStyle: CtpMarkingStyle,
  dummyScale = 1,
  standardLenMm = 6,
  standardOffsetPadMm = 0.8,
  cropmarkScale = 1,
  cropmarkThicknessPt?: number,
): PlateCropmarkSpec {
  const isZeroGutter = (plate.gutterMm ?? 1) <= 0.01;
  const scaleMult = Math.max(
    0.25,
    Math.min(3, Number.isFinite(cropmarkScale) ? cropmarkScale : 1),
  );
  const resolvedPt =
    typeof cropmarkThicknessPt === 'number' && Number.isFinite(cropmarkThicknessPt)
      ? Math.max(0.1, Math.min(3, cropmarkThicknessPt))
      : isZeroGutter
        ? 0.22
        : 0.35;
  const strokeHex = isZeroGutter ? '#94A3B8' : '#F8FAFC';
  const strokeOpacity = isZeroGutter ? 0.85 : 1;
  const strokeWidthMm = Math.max(0.2, (resolvedPt / 0.35) * 0.9 * dummyScale);
  const pdfCmyk: [number, number, number, number] = isZeroGutter ? [0, 0, 0, 0.55] : [1, 1, 1, 1];
  const pdfThicknessPt = Math.max(0.1, resolvedPt * dummyScale);

  const slots = plate.slots;
  const segments: CropmarkSegment[] = [];

  const findNeighborGap = (
    slotIdx: number,
    cx: number,
    cy: number,
    axis: 'x' | 'y',
    dir: -1 | 1,
  ): number | null => {
    let minGap: number | null = null;
    for (let j = 0; j < slots.length; j++) {
      if (j === slotIdx) continue;
      const other = slots[j];
      const pad = other.bleedMm + 2 * dummyScale;
      if (axis === 'x') {
        if (cy < other.yMm - pad || cy > other.yMm + other.heightMm + pad) continue;
        const gap = dir === -1 ? cx - (other.xMm + other.widthMm) : other.xMm - cx;
        if (gap >= -0.05) {
          const clamped = Math.max(0, gap);
          if (minGap === null || clamped < minGap) minGap = clamped;
        }
      } else {
        if (cx < other.xMm - pad || cx > other.xMm + other.widthMm + pad) continue;
        const gap = dir === -1 ? cy - (other.yMm + other.heightMm) : other.yMm - cy;
        if (gap >= -0.05) {
          const clamped = Math.max(0, gap);
          if (minGap === null || clamped < minGap) minGap = clamped;
        }
      }
    }
    return minGap;
  };

  const hasTightCustomGutter =
    !isZeroGutter &&
    Boolean(plate.gutters?.some((g) => g.sizeMm <= 1.5 * dummyScale));

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const x1 = slot.xMm;
    const x2 = slot.xMm + slot.widthMm;
    const y1 = slot.yMm;
    const y2 = slot.yMm + slot.heightMm;

    const corners: [number, number, -1 | 1, -1 | 1][] = [
      [x1, y1, -1, -1],
      [x2, y1, 1, -1],
      [x1, y2, -1, 1],
      [x2, y2, 1, 1],
    ];

    if (!isZeroGutter && !hasTightCustomGutter) {
      if (markingStyle === 'japanese') {
        const b = Math.max(2.2 * dummyScale, slot.bleedMm);
        const len = Math.max(1.2, 5 * dummyScale * scaleMult);
        for (const [cx, cy, dx, dy] of corners) {
          segments.push(
            { x1: cx + dx * b, y1: cy, x2: cx + dx * (b + len), y2: cy },
            { x1: cx, y1: cy + dy * b, x2: cx, y2: cy + dy * (b + len) },
            { x1: cx, y1: cy + dy * b, x2: cx + dx * (b + len), y2: cy + dy * b },
            { x1: cx + dx * b, y1: cy, x2: cx + dx * b, y2: cy + dy * (b + len) },
          );
        }
      } else {
        const off = Math.max(0.7 * dummyScale, slot.bleedMm + standardOffsetPadMm * dummyScale);
        const len = Math.max(
          1.2,
          standardLenMm * dummyScale * scaleMult,
        );
        for (const [cx, cy, dx, dy] of corners) {
          segments.push(
            { x1: cx + dx * off, y1: cy, x2: cx + dx * (off + len), y2: cy },
            { x1: cx, y1: cy + dy * off, x2: cx, y2: cy + dy * (off + len) },
          );
        }
      }
      continue;
    }

    const resolveStandardAxis = (
      gap: number | null,
      slotAxisMm: number,
    ): { off: number; len: number } => {
      const outerOff = slot.bleedMm > 0 ? slot.bleedMm + 0.4 * dummyScale : 0.4 * dummyScale;
      const outerLen = Math.max(1.2, standardLenMm * 0.55 * dummyScale * scaleMult);
      if (gap === null) {
        return { off: outerOff, len: outerLen };
      }
      if (gap <= 0.25 * dummyScale) {
        return {
          off: 0,
          len: Math.min(slotAxisMm * 0.2, Math.max(0.9 * dummyScale, 1.6 * dummyScale)),
        };
      }
      const maxReach = Math.max(1.0 * dummyScale, gap * 0.44);
      if (maxReach >= outerOff + outerLen) {
        return { off: outerOff, len: outerLen };
      }
      const off = Math.min(0.45 * dummyScale, maxReach * 0.22);
      const len = Math.max(0.75 * dummyScale, Math.min(2.2 * dummyScale, maxReach - off));
      return { off, len };
    };

    const resolveJapaneseAxis = (
      gap: number | null,
      slotAxisMm: number,
    ): { b: number; len: number } => {
      const outerB =
        slot.bleedMm > 0
          ? Math.max(0.8 * dummyScale, Math.min(slot.bleedMm, 1.5 * dummyScale))
          : 0.8 * dummyScale;
      const outerLen = Math.max(1.2, 2.5 * dummyScale * scaleMult);
      if (gap === null) {
        return { b: outerB, len: outerLen };
      }
      if (gap <= 0.25 * dummyScale) {
        return {
          b: 0,
          len: Math.min(slotAxisMm * 0.2, Math.max(0.9 * dummyScale, 1.6 * dummyScale * scaleMult)),
        };
      }
      const maxReach = Math.max(1.0 * dummyScale, gap * 0.44);
      if (maxReach >= outerB + outerLen) {
        return { b: outerB, len: outerLen };
      }
      const b = Math.max(0.35 * dummyScale, Math.min(slot.bleedMm, maxReach * 0.35));
      const len = Math.max(0.75 * dummyScale, Math.min(2.0 * dummyScale * scaleMult, maxReach - b));
      return { b, len };
    };

    const tightThresholdMm = slot.bleedMm * 2 + 1.5 * dummyScale;
    for (const [cx, cy, dx, dy] of corners) {
      const gapX = findNeighborGap(i, cx, cy, 'x', dx);
      const gapY = findNeighborGap(i, cx, cy, 'y', dy);

      if (markingStyle === 'japanese') {
        const defaultB = Math.max(2.2 * dummyScale, slot.bleedMm);
        const defaultLen = Math.max(1.2, 5 * dummyScale * scaleMult);
        const ax =
          !isZeroGutter && (gapX === null || gapX > tightThresholdMm)
            ? { b: defaultB, len: defaultLen }
            : resolveJapaneseAxis(gapX, slot.widthMm);
        const ay =
          !isZeroGutter && (gapY === null || gapY > tightThresholdMm)
            ? { b: defaultB, len: defaultLen }
            : resolveJapaneseAxis(gapY, slot.heightMm);
        segments.push(
          { x1: cx + dx * ax.b, y1: cy, x2: cx + dx * (ax.b + ax.len), y2: cy },
          { x1: cx, y1: cy + dy * ay.b, x2: cx, y2: cy + dy * (ay.b + ay.len) },
        );
        if (ay.b > 0.01) {
          segments.push({
            x1: cx,
            y1: cy + dy * ay.b,
            x2: cx + dx * (ax.b + ax.len),
            y2: cy + dy * ay.b,
          });
        }
        if (ax.b > 0.01) {
          segments.push({
            x1: cx + dx * ax.b,
            y1: cy,
            x2: cx + dx * ax.b,
            y2: cy + dy * (ay.b + ay.len),
          });
        }
      } else {
        const defaultOff = Math.max(0.7 * dummyScale, slot.bleedMm + standardOffsetPadMm * dummyScale);
        const defaultLen = Math.max(1.2, standardLenMm * dummyScale * scaleMult);
        const ax =
          !isZeroGutter && (gapX === null || gapX > tightThresholdMm)
            ? { off: defaultOff, len: defaultLen }
            : resolveStandardAxis(gapX, slot.widthMm);
        const ay =
          !isZeroGutter && (gapY === null || gapY > tightThresholdMm)
            ? { off: defaultOff, len: defaultLen }
            : resolveStandardAxis(gapY, slot.heightMm);
        segments.push(
          { x1: cx + dx * ax.off, y1: cy, x2: cx + dx * (ax.off + ax.len), y2: cy },
          { x1: cx, y1: cy + dy * ay.off, x2: cx, y2: cy + dy * (ay.off + ay.len) },
        );
      }
    }
  }

  return {
    isZeroGutter,
    strokeHex,
    strokeOpacity,
    strokeWidthMm,
    pdfCmyk,
    pdfThicknessPt,
    segments,
  };
}

export interface SmartGuideDistanceLine {
  dir: 'left' | 'right' | 'top' | 'bottom';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distanceMm: number;
  targetKind: 'slot' | 'edge' | 'gripper';
  targetLabel: string;
}

export interface HoverSmartGuideResult {
  cursorXmm: number;
  cursorYmm: number;
  hoveredSlot: CtpSlot | null;
  posFromLeftMm: number;
  posFromTopMm: number;
  edgeBottomDistanceMm: number;
  gripperClearanceMm: number | null;
  distances: SmartGuideDistanceLine[];
}

/**
 * Computes interactive hover smart guides for the CTP/sheet preview canvas:
 * - Over an imposed slot: returns that slot's size/position plus 4-way
 *   clearances to adjacent neighbor slots, sheet/plate edges, and gripper line.
 * - Over empty plate/sheet space: casts 4-way rays from the cursor to the
 *   nearest slot trim edges or active boundaries.
 */
export function computeHoverSmartGuides(
  plate: CtpPlateLayout,
  hoverPoint: { x: number; y: number } | null,
  bounds: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    gripperLineY: number;
    activeGripperMm: number;
  },
): HoverSmartGuideResult | null {
  if (!hoverPoint) return null;
  const { x, y } = hoverPoint;
  if (x < -1 || x > plate.plateWidthMm + 1 || y < -1 || y > plate.plateHeightMm + 1) {
    return null;
  }

  const slots = plate.slots;
  let hoveredSlot: CtpSlot | null =
    slots.find(
      (s) => x >= s.xMm && x <= s.xMm + s.widthMm && y >= s.yMm && y <= s.yMm + s.heightMm,
    ) || null;
  if (!hoveredSlot) {
    hoveredSlot =
      slots.find(
        (s) =>
          s.bleedMm > 0 &&
          x >= s.xMm - s.bleedMm &&
          x <= s.xMm + s.widthMm + s.bleedMm &&
          y >= s.yMm - s.bleedMm &&
          y <= s.yMm + s.heightMm + s.bleedMm,
      ) || null;
  }

  if (hoveredSlot) {
    const sx1 = hoveredSlot.xMm;
    const sx2 = hoveredSlot.xMm + hoveredSlot.widthMm;
    const sy1 = hoveredSlot.yMm;
    const sy2 = hoveredSlot.yMm + hoveredSlot.heightMm;
    const scx = (sx1 + sx2) / 2;
    const scy = (sy1 + sy2) / 2;

    // 1. Left
    let bestLeft: { other: CtpSlot; dist: number; overlapMidY: number } | null = null;
    for (const other of slots) {
      if (other.slotIndex === hoveredSlot.slotIndex) continue;
      const ox2 = other.xMm + other.widthMm;
      if (ox2 > sx1 + 0.05) continue;
      const oStart = Math.max(sy1, other.yMm);
      const oEnd = Math.min(sy2, other.yMm + other.heightMm);
      if (oEnd <= oStart + 0.01) continue;
      const dist = Math.max(0, sx1 - ox2);
      if (!bestLeft || dist < bestLeft.dist) {
        bestLeft = { other, dist, overlapMidY: (oStart + oEnd) / 2 };
      }
    }
    const leftLine: SmartGuideDistanceLine = bestLeft
      ? {
          dir: 'left',
          x1: bestLeft.other.xMm + bestLeft.other.widthMm,
          y1: bestLeft.overlapMidY,
          x2: sx1,
          y2: bestLeft.overlapMidY,
          distanceMm: bestLeft.dist,
          targetKind: 'slot',
          targetLabel: `#${bestLeft.other.slotIndex}`,
        }
      : {
          dir: 'left',
          x1: Math.min(bounds.left, sx1),
          y1: scy,
          x2: sx1,
          y2: scy,
          distanceMm: Math.max(0, sx1 - bounds.left),
          targetKind: 'edge',
          targetLabel: 'Left',
        };

    // 2. Right
    let bestRight: { other: CtpSlot; dist: number; overlapMidY: number } | null = null;
    for (const other of slots) {
      if (other.slotIndex === hoveredSlot.slotIndex) continue;
      if (other.xMm < sx2 - 0.05) continue;
      const oStart = Math.max(sy1, other.yMm);
      const oEnd = Math.min(sy2, other.yMm + other.heightMm);
      if (oEnd <= oStart + 0.01) continue;
      const dist = Math.max(0, other.xMm - sx2);
      if (!bestRight || dist < bestRight.dist) {
        bestRight = { other, dist, overlapMidY: (oStart + oEnd) / 2 };
      }
    }
    const rightLine: SmartGuideDistanceLine = bestRight
      ? {
          dir: 'right',
          x1: sx2,
          y1: bestRight.overlapMidY,
          x2: bestRight.other.xMm,
          y2: bestRight.overlapMidY,
          distanceMm: bestRight.dist,
          targetKind: 'slot',
          targetLabel: `#${bestRight.other.slotIndex}`,
        }
      : {
          dir: 'right',
          x1: sx2,
          y1: scy,
          x2: Math.max(bounds.right, sx2),
          y2: scy,
          distanceMm: Math.max(0, bounds.right - sx2),
          targetKind: 'edge',
          targetLabel: 'Right',
        };

    // 3. Top
    let bestTop: { other: CtpSlot; dist: number; overlapMidX: number } | null = null;
    for (const other of slots) {
      if (other.slotIndex === hoveredSlot.slotIndex) continue;
      const oy2 = other.yMm + other.heightMm;
      if (oy2 > sy1 + 0.05) continue;
      const oStart = Math.max(sx1, other.xMm);
      const oEnd = Math.min(sx2, other.xMm + other.widthMm);
      if (oEnd <= oStart + 0.01) continue;
      const dist = Math.max(0, sy1 - oy2);
      if (!bestTop || dist < bestTop.dist) {
        bestTop = { other, dist, overlapMidX: (oStart + oEnd) / 2 };
      }
    }
    const topLine: SmartGuideDistanceLine = bestTop
      ? {
          dir: 'top',
          x1: bestTop.overlapMidX,
          y1: bestTop.other.yMm + bestTop.other.heightMm,
          x2: bestTop.overlapMidX,
          y2: sy1,
          distanceMm: bestTop.dist,
          targetKind: 'slot',
          targetLabel: `#${bestTop.other.slotIndex}`,
        }
      : {
          dir: 'top',
          x1: scx,
          y1: Math.min(bounds.top, sy1),
          x2: scx,
          y2: sy1,
          distanceMm: Math.max(0, sy1 - bounds.top),
          targetKind: 'edge',
          targetLabel: 'Top',
        };

    // 4. Bottom
    let bestBottom: { other: CtpSlot; dist: number; overlapMidX: number } | null = null;
    for (const other of slots) {
      if (other.slotIndex === hoveredSlot.slotIndex) continue;
      if (other.yMm < sy2 - 0.05) continue;
      const oStart = Math.max(sx1, other.xMm);
      const oEnd = Math.min(sx2, other.xMm + other.widthMm);
      if (oEnd <= oStart + 0.01) continue;
      const dist = Math.max(0, other.yMm - sy2);
      if (!bestBottom || dist < bestBottom.dist) {
        bestBottom = { other, dist, overlapMidX: (oStart + oEnd) / 2 };
      }
    }

    const edgeBottomDistanceMm = Math.max(0, bounds.bottom - sy2);
    const rawGripperClear =
      bounds.activeGripperMm > 0 ? bounds.gripperLineY - sy2 : null;
    const gripperClearanceMm =
      rawGripperClear !== null && rawGripperClear >= -0.05 ? Math.max(0, rawGripperClear) : null;

    let bottomLine: SmartGuideDistanceLine;
    if (bestBottom) {
      bottomLine = {
        dir: 'bottom',
        x1: bestBottom.overlapMidX,
        y1: sy2,
        x2: bestBottom.overlapMidX,
        y2: bestBottom.other.yMm,
        distanceMm: bestBottom.dist,
        targetKind: 'slot',
        targetLabel: `#${bestBottom.other.slotIndex}`,
      };
    } else if (gripperClearanceMm !== null) {
      bottomLine = {
        dir: 'bottom',
        x1: scx,
        y1: sy2,
        x2: scx,
        y2: Math.max(sy2, bounds.gripperLineY),
        distanceMm: gripperClearanceMm,
        targetKind: 'gripper',
        targetLabel: 'Grip',
      };
    } else {
      bottomLine = {
        dir: 'bottom',
        x1: scx,
        y1: sy2,
        x2: scx,
        y2: Math.max(bounds.bottom, sy2),
        distanceMm: edgeBottomDistanceMm,
        targetKind: 'edge',
        targetLabel: 'Bottom',
      };
    }

    return {
      cursorXmm: x,
      cursorYmm: y,
      hoveredSlot,
      posFromLeftMm: Math.max(0, sx1 - bounds.left),
      posFromTopMm: Math.max(0, sy1 - bounds.top),
      edgeBottomDistanceMm,
      gripperClearanceMm,
      distances: [leftLine, rightLine, topLine, bottomLine],
    };
  }

  // Empty canvas cursor mode: 4-way distance rays inside active sheet or plate
  const inActiveBounds =
    x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
  const rayLeft = inActiveBounds ? bounds.left : 0;
  const rayRight = inActiveBounds ? bounds.right : plate.plateWidthMm;
  const rayTop = inActiveBounds ? bounds.top : 0;
  const rayBottom = inActiveBounds ? bounds.bottom : plate.plateHeightMm;

  let leftHitX = rayLeft;
  let leftTargetKind: 'slot' | 'edge' = 'edge';
  let leftLabel = 'Left';
  let rightHitX = rayRight;
  let rightTargetKind: 'slot' | 'edge' = 'edge';
  let rightLabel = 'Right';
  let topHitY = rayTop;
  let topTargetKind: 'slot' | 'edge' = 'edge';
  let topLabel = 'Top';
  let bottomHitY = rayBottom;
  let bottomTargetKind: 'slot' | 'edge' | 'gripper' = 'edge';
  let bottomLabel = 'Bottom';

  if (inActiveBounds && bounds.activeGripperMm > 0 && y <= bounds.gripperLineY) {
    bottomHitY = bounds.gripperLineY;
    bottomTargetKind = 'gripper';
    bottomLabel = 'Grip';
  }

  for (const s of slots) {
    if (y >= s.yMm && y <= s.yMm + s.heightMm) {
      const rx = s.xMm + s.widthMm;
      if (rx <= x && rx > leftHitX) {
        leftHitX = rx;
        leftTargetKind = 'slot';
        leftLabel = `#${s.slotIndex}`;
      }
      if (s.xMm >= x && s.xMm < rightHitX) {
        rightHitX = s.xMm;
        rightTargetKind = 'slot';
        rightLabel = `#${s.slotIndex}`;
      }
    }
    if (x >= s.xMm && x <= s.xMm + s.widthMm) {
      const by = s.yMm + s.heightMm;
      if (by <= y && by > topHitY) {
        topHitY = by;
        topTargetKind = 'slot';
        topLabel = `#${s.slotIndex}`;
      }
      if (s.yMm >= y && s.yMm < bottomHitY) {
        bottomHitY = s.yMm;
        bottomTargetKind = 'slot';
        bottomLabel = `#${s.slotIndex}`;
      }
    }
  }

  return {
    cursorXmm: x,
    cursorYmm: y,
    hoveredSlot: null,
    posFromLeftMm: Math.max(0, x - rayLeft),
    posFromTopMm: Math.max(0, y - rayTop),
    edgeBottomDistanceMm: Math.max(0, rayBottom - y),
    gripperClearanceMm:
      bounds.activeGripperMm > 0 && y <= bounds.gripperLineY ? bounds.gripperLineY - y : null,
    distances: [
      {
        dir: 'left',
        x1: leftHitX,
        y1: y,
        x2: x,
        y2: y,
        distanceMm: Math.max(0, x - leftHitX),
        targetKind: leftTargetKind,
        targetLabel: leftLabel,
      },
      {
        dir: 'right',
        x1: x,
        y1: y,
        x2: rightHitX,
        y2: y,
        distanceMm: Math.max(0, rightHitX - x),
        targetKind: rightTargetKind,
        targetLabel: rightLabel,
      },
      {
        dir: 'top',
        x1: x,
        y1: topHitY,
        x2: x,
        y2: y,
        distanceMm: Math.max(0, y - topHitY),
        targetKind: topTargetKind,
        targetLabel: topLabel,
      },
      {
        dir: 'bottom',
        x1: x,
        y1: y,
        x2: x,
        y2: bottomHitY,
        distanceMm: Math.max(0, bottomHitY - y),
        targetKind: bottomTargetKind,
        targetLabel: bottomLabel,
      },
    ],
  };
}

/**
 * Converts a temporary scratch PDFPage (created via PDFPage.create) into a compressed
 * PDF Form XObject (/Subtype /Form) in the same document context, cleaning up temporary refs.
 */
function convertScratchPageToFormXObject(
  doc: PDFDocument,
  scratchPage: PDFPage,
  widthPt: number,
  heightPt: number,
  ocRef?: PDFRef,
): PDFRef | null {
  const ctx = doc.context;
  const { Contents, Resources } = scratchPage.node.normalizedEntries();
  if (!Contents || Contents.size() === 0) {
    ctx.delete(scratchPage.ref);
    return null;
  }

  const chunks: Uint8Array[] = [];
  const newline = Uint8Array.of(10);
  for (let i = 0, len = Contents.size(); i < len; i++) {
    const streamRef = Contents.get(i);
    const stream = Contents.lookup(i, PDFStream);
    const bytes =
      stream instanceof PDFContentStream
        ? stream.getUnencodedContents()
        : stream instanceof PDFRawStream
          ? decodePDFRawStream(stream).decode()
          : new Uint8Array(0);
    chunks.push(bytes, newline);
    if (streamRef instanceof PDFRef) {
      ctx.delete(streamRef);
    }
  }

  const totalLen = chunks.reduce((sum, arr) => sum + arr.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const formStream = ctx.flateStream(merged, {
    Type: PDFName.of('XObject'),
    Subtype: PDFName.of('Form'),
    FormType: 1,
    BBox: [0, 0, widthPt, heightPt],
    Matrix: [1, 0, 0, 1, 0, 0],
    Resources,
    ...(ocRef ? { OC: ocRef } : {}),
  });
  const formRef = ctx.register(formStream);
  ctx.delete(scratchPage.ref);
  return formRef;
}

function attachPageXObjectAndOC(
  page: PDFPage,
  xObjectName: string,
  xObjectRef: PDFRef,
  ocPropName: string,
  ocRef: PDFRef,
): void {
  const ctx = page.doc.context;
  const resources = page.node.normalizedEntries().Resources;

  let xObjects = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xObjects) {
    xObjects = ctx.obj({});
    resources.set(PDFName.of('XObject'), xObjects);
  }
  xObjects.set(PDFName.of(xObjectName), xObjectRef);

  let properties = resources.lookupMaybe(PDFName.of('Properties'), PDFDict);
  if (!properties) {
    properties = ctx.obj({});
    resources.set(PDFName.of('Properties'), properties);
  }
  properties.set(PDFName.of(ocPropName), ocRef);

  page.pushOperators(
    pushGraphicsState(),
    PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
      PDFName.of('OC'),
      PDFName.of(ocPropName),
    ]),
    PDFOperator.of(PDFOperatorNames.DrawObject, [PDFName.of(xObjectName)]),
    PDFOperator.of(PDFOperatorNames.EndMarkedContent),
    popGraphicsState(),
  );
}

/**
 * Exports all computed CTP plates as a multi-page vector PDF with embedded source PDF/TIFF pages
 * and grouped Press Guides layers (Form XObjects + PDF Optional Content Groups).
 */
export async function exportCtpPlatesPdf(
  plates: CtpPlateLayout[],
  guides: CtpGuideToggles,
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const ctx = outDoc.context;
  const font = await outDoc.embedFont(StandardFonts.HelveticaBold);

  // Document-level Optional Content Groups (PDF Layers)
  const ocgArtwork = ctx.register(
    ctx.obj({ Type: PDFName.of('OCG'), Name: PDFString.of('Artwork') }),
  );
  const ocgPressGuides = ctx.register(
    ctx.obj({ Type: PDFName.of('OCG'), Name: PDFString.of('Press Guides') }),
  );

  const createSubLayer = (name: string) => {
    const ocg = ctx.register(ctx.obj({ Type: PDFName.of('OCG'), Name: PDFString.of(name) }));
    const ocmd = ctx.register(
      ctx.obj({
        Type: PDFName.of('OCMD'),
        OCGs: [ocgPressGuides, ocg],
        P: PDFName.of('AllOn'),
      }),
    );
    return { ocg, ocmd, used: false };
  };

  const layerSheetGuides = createSubLayer('Sheet & Paper Guides');
  const layerBleedGuides = createSubLayer('Bleed Guides');
  const layerCropmarks = createSubLayer('Cropmarks');
  const layerGripperGuides = createSubLayer('Gripper Guides');
  const layerColorBars = createSubLayer('Color Bars');
  const layerRegMarks = createSubLayer('Registration Marks');
  const layerDesktopProof = createSubLayer('Desktop Proof Guides');

  let hasAnyArtwork = false;
  let hasAnyPressGuides = false;

  // Cache embedded PDF docs & PNG images so repeated pages aren't duplicated in output PDF
  const embeddedPdfPageCache = new Map<string, Awaited<ReturnType<PDFDocument['embedPage']>>>();
  const embeddedPngCache = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>();
  const loadedSourceDocs = new Map<Uint8Array, PDFDocument>();

  for (const plate of plates) {
    const pwPt = plate.plateWidthMm * MM_TO_PT;
    const phPt = plate.plateHeightMm * MM_TO_PT;
    const page = outDoc.addPage([pwPt, phPt]);
    page.setMediaBox(0, 0, pwPt, phPt);
    page.setTrimBox(0, 0, pwPt, phPt);

    const slotBoxes = plate.slots.map((slot) => {
      const trimLeftPt = slot.xMm * MM_TO_PT;
      const trimBottomPt = (plate.plateHeightMm - (slot.yMm + slot.heightMm)) * MM_TO_PT;
      const trimW = slot.widthMm * MM_TO_PT;
      const trimH = slot.heightMm * MM_TO_PT;
      const bleedPt = slot.bleedMm * MM_TO_PT;
      return {
        slot,
        trimLeftPt,
        trimBottomPt,
        trimW,
        trimH,
        bleedPt,
        drawX: trimLeftPt - bleedPt,
        drawY: trimBottomPt - bleedPt,
        drawW: trimW + bleedPt * 2,
        drawH: trimH + bleedPt * 2,
      };
    });

    // 1. Place each imposed PDF / TIFF / Custom page inside the Artwork layer
    const hasDrawableArtwork = slotBoxes.some(
      ({ slot }) =>
        (slot.sourcePage.fileType === 'pdf' && Boolean(slot.sourcePage.pdfBytes)) ||
        (slot.sourcePage.fileType === 'tif' && Boolean(slot.sourcePage.pngBytes)) ||
        (slot.sourcePage.fileType === 'custom' && !slot.isBlank && !slot.sourcePage.isBlankPad),
    );

    if (hasDrawableArtwork) {
      hasAnyArtwork = true;
      const pageResources = page.node.normalizedEntries().Resources;
      let pageProps = pageResources.lookupMaybe(PDFName.of('Properties'), PDFDict);
      if (!pageProps) {
        pageProps = ctx.obj({});
        pageResources.set(PDFName.of('Properties'), pageProps);
      }
      pageProps.set(PDFName.of('Artwork'), ocgArtwork);

      page.pushOperators(
        PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
          PDFName.of('OC'),
          PDFName.of('Artwork'),
        ]),
      );

      for (const {
        slot,
        trimLeftPt,
        trimBottomPt,
        trimW,
        trimH,
        drawX,
        drawY,
        drawW,
        drawH,
      } of slotBoxes) {
        const src = slot.sourcePage;
        if (src.fileType === 'pdf' && src.pdfBytes) {
          const cacheKey = `${src.fileId}_p${src.pageNumber}`;
          let embeddedPage = embeddedPdfPageCache.get(cacheKey);
          if (!embeddedPage) {
            let srcDoc = loadedSourceDocs.get(src.pdfBytes);
            if (!srcDoc) {
              srcDoc = await PDFDocument.load(src.pdfBytes, { ignoreEncryption: true });
              loadedSourceDocs.set(src.pdfBytes, srcDoc);
            }
            const srcPage = srcDoc.getPages()[src.pageNumber - 1];
            embeddedPage = await outDoc.embedPage(srcPage);
            embeddedPdfPageCache.set(cacheKey, embeddedPage);
          }

          if (slot.rotationDeg === 90) {
            page.drawPage(embeddedPage, {
              x: drawX + drawW,
              y: drawY,
              width: drawH,
              height: drawW,
              rotate: degrees(90),
            });
          } else if (slot.rotationDeg === 180) {
            page.drawPage(embeddedPage, {
              x: drawX + drawW,
              y: drawY + drawH,
              width: drawW,
              height: drawH,
              rotate: degrees(180),
            });
          } else if (slot.rotationDeg === 270) {
            page.drawPage(embeddedPage, {
              x: drawX,
              y: drawY + drawH,
              width: drawH,
              height: drawW,
              rotate: degrees(270),
            });
          } else {
            page.drawPage(embeddedPage, {
              x: drawX,
              y: drawY,
              width: drawW,
              height: drawH,
            });
          }
        } else if (src.fileType === 'tif' && src.pngBytes) {
          let embeddedImg = embeddedPngCache.get(src.id);
          if (!embeddedImg) {
            embeddedImg = await outDoc.embedPng(src.pngBytes);
            embeddedPngCache.set(src.id, embeddedImg);
          }

          if (slot.rotationDeg === 90) {
            page.drawImage(embeddedImg, {
              x: drawX + drawW,
              y: drawY,
              width: drawH,
              height: drawW,
              rotate: degrees(90),
            });
          } else if (slot.rotationDeg === 180) {
            page.drawImage(embeddedImg, {
              x: drawX + drawW,
              y: drawY + drawH,
              width: drawW,
              height: drawH,
              rotate: degrees(180),
            });
          } else if (slot.rotationDeg === 270) {
            page.drawImage(embeddedImg, {
              x: drawX,
              y: drawY + drawH,
              width: drawH,
              height: drawW,
              rotate: degrees(270),
            });
          } else {
            page.drawImage(embeddedImg, {
              x: drawX,
              y: drawY,
              width: drawW,
              height: drawH,
            });
          }
        } else if (src.fileType === 'custom' && !slot.isBlank && !src.isBlankPad) {
          const customScale = plate.dummyInfo?.scaledToFit ? plate.dummyInfo.scaleFactor : 1;
          page.drawRectangle({
            x: trimLeftPt,
            y: trimBottomPt,
            width: trimW,
            height: trimH,
            borderColor: cmyk(0.6, 0, 0, 0),
            borderWidth: Math.max(0.35, 0.6 * customScale),
          });
          const origW = slot.widthMm / (customScale * (slot.imageScale ?? 1));
          const origH = slot.heightMm / (customScale * (slot.imageScale ?? 1));
          const imgPct =
            slot.imageScale && slot.imageScale < 0.999
              ? ` @${Math.round(slot.imageScale * 100)}%`
              : '';
          const labelText = `${src.fileName.slice(0, 22)} (${origW.toFixed(1)}x${origH.toFixed(1)}mm${imgPct})`;
          const fontSize = Math.max(3.8, Math.min(9, trimW / Math.max(12, labelText.length * 0.6)));
          page.drawText(labelText, {
            x: trimLeftPt + 3,
            y: trimBottomPt + trimH / 2 - fontSize / 2,
            size: fontSize,
            font,
            color: cmyk(0, 0, 0, 0.8),
          });
        }
      }

      page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
    }

    // Build master Press Guides group Form XObject containing grouped guide sub-XObjects
    const pressGuidesGroupPage = PDFPage.create(outDoc);
    pressGuidesGroupPage.setSize(pwPt, phPt);

    const createGuideScratch = () => {
      const sp = PDFPage.create(outDoc);
      sp.setSize(pwPt, phPt);
      return sp;
    };

    const commitGuideSubGroup = (
      scratchPage: PDFPage,
      xObjectName: string,
      layerState: typeof layerSheetGuides,
    ) => {
      const formRef = convertScratchPageToFormXObject(
        outDoc,
        scratchPage,
        pwPt,
        phPt,
        layerState.ocmd,
      );
      if (!formRef) return;
      layerState.used = true;
      attachPageXObjectAndOC(pressGuidesGroupPage, xObjectName, formRef, xObjectName, layerState.ocmd);
    };

    // Helper coordinates for press form frame (supports full sheet or scaled Desktop Dummy)
    const dummy = plate.dummyInfo;
    const dummyScale = dummy?.scaledToFit ? dummy.scaleFactor : 1;
    const pressLeftPt = dummy?.scaledToFit ? dummy.pressXmm * MM_TO_PT : 0;
    const pressBottomPt = dummy?.scaledToFit
      ? (plate.plateHeightMm - (dummy.pressYmm + dummy.pressHmm)) * MM_TO_PT
      : 0;
    const pressWPt = dummy?.scaledToFit ? dummy.pressWmm * MM_TO_PT : pwPt;
    const pressHPt = dummy?.scaledToFit ? dummy.pressHmm * MM_TO_PT : phPt;
    const effectiveMode = dummy?.scaledToFit ? dummy.origTargetMode : plate.targetMode;

    const paperLeftPt = plate.paperXmm * MM_TO_PT;
    const paperBottomPt =
      (plate.plateHeightMm - (plate.paperYmm + plate.paperHeightMm)) * MM_TO_PT;
    const paperWPt = plate.paperWidthMm * MM_TO_PT;
    const paperHPt = plate.paperHeightMm * MM_TO_PT;

    // 2. Sheet, Paper Boundaries & Work-and-Turn Axis sub-group
    if (dummy?.scaledToFit || effectiveMode === 'paper-and-plate' || plate.workAndTurnAxisXmm !== undefined) {
      const sheetPage = createGuideScratch();
      if (dummy?.scaledToFit) {
        sheetPage.drawRectangle({
          x: pressLeftPt,
          y: pressBottomPt,
          width: pressWPt,
          height: pressHPt,
          borderColor: rgb(0.42, 0.48, 0.56),
          borderWidth: 0.65,
        });
      }
      if (effectiveMode === 'paper-and-plate') {
        sheetPage.drawRectangle({
          x: paperLeftPt,
          y: paperBottomPt,
          width: paperWPt,
          height: paperHPt,
          borderColor: cmyk(0.65, 0, 0, 0),
          borderWidth: 0.7,
          borderDashArray: [5, 3],
        });
      }
      if (plate.workAndTurnAxisXmm !== undefined) {
        const axisXPt = plate.workAndTurnAxisXmm * MM_TO_PT;
        const axisBottomPt =
          effectiveMode === 'paper-and-plate' ? paperBottomPt : pressBottomPt;
        const axisTopPt =
          effectiveMode === 'paper-and-plate'
            ? paperBottomPt + paperHPt
            : pressBottomPt + pressHPt;
        sheetPage.drawLine({
          start: { x: axisXPt, y: axisBottomPt + 2 * MM_TO_PT },
          end: { x: axisXPt, y: axisTopPt - 2 * MM_TO_PT },
          thickness: 0.55,
          dashArray: [5, 3],
          color: cmyk(0, 0.45, 0.95, 0),
        });
        const wtLabel = 'WORK & TURN AXIS (L<->R)';
        const wtFontSize = Math.max(4.2, 5.4 * dummyScale);
        const wtW = font.widthOfTextAtSize(wtLabel, wtFontSize);
        sheetPage.drawText(wtLabel, {
          x: axisXPt - wtW / 2,
          y: axisTopPt - Math.max(8, plate.marginMm + 3) * MM_TO_PT,
          size: wtFontSize,
          font,
          color: cmyk(0, 0.45, 0.95, 0.2),
        });
      }
      commitGuideSubGroup(sheetPage, 'Sheet_Guides', layerSheetGuides);
    }

    // 3. Bleed Guides sub-group
    if (guides.bleedGuide && slotBoxes.some((b) => b.slot.bleedMm > 0)) {
      const bleedPage = createGuideScratch();
      for (const { slot, drawX, drawY, drawW, drawH } of slotBoxes) {
        if (slot.bleedMm <= 0) continue;
        bleedPage.drawRectangle({
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
          borderColor: cmyk(0, 1, 0, 0),
          borderWidth: 0.5,
          borderDashArray: [3, 2],
        });
      }
      commitGuideSubGroup(bleedPage, 'Bleed_Guides', layerBleedGuides);
    }

    // 4. Precision Cropmarks sub-group (Standard single ticks or Japanese Double-L Kado Tombo)
    if (guides.cropmarks && slotBoxes.length > 0) {
      const cropPage = createGuideScratch();
      const markScale = plate.dummyInfo?.scaledToFit ? plate.dummyInfo.scaleFactor : 1;
      const cropSpec = computePlateCropmarks(
        plate,
        guides.markingStyle || 'standard',
        markScale,
        4,
        0.6,
        guides.cropmarkScale ?? 1,
        guides.cropmarkThicknessPt,
      );
      const [c, m, y, k] = cropSpec.pdfCmyk;
      const cropColor = cmyk(c, m, y, k);

      for (const seg of cropSpec.segments) {
        cropPage.drawLine({
          start: {
            x: seg.x1 * MM_TO_PT,
            y: (plate.plateHeightMm - seg.y1) * MM_TO_PT,
          },
          end: {
            x: seg.x2 * MM_TO_PT,
            y: (plate.plateHeightMm - seg.y2) * MM_TO_PT,
          },
          thickness: cropSpec.pdfThicknessPt,
          color: cropColor,
        });
      }

      commitGuideSubGroup(cropPage, 'Cropmarks', layerCropmarks);
    }

    const isDualMarks = effectiveMode === 'paper-and-plate';
    const activeLeftPt = isDualMarks ? Math.max(pressLeftPt, paperLeftPt) : pressLeftPt;
    const activeRightPt = isDualMarks
      ? Math.min(pressLeftPt + pressWPt, paperLeftPt + paperWPt)
      : pressLeftPt + pressWPt;
    const activeBottomPt = isDualMarks ? Math.max(pressBottomPt, paperBottomPt) : pressBottomPt;
    const activeTopPt = isDualMarks
      ? Math.min(pressBottomPt + pressHPt, paperBottomPt + paperHPt)
      : pressBottomPt + pressHPt;
    const activeMarginMm = isDualMarks ? plate.paperMarginMm : plate.marginMm;
    const activeGripperMm = isDualMarks
      ? Math.max(plate.gripperMm, plate.paperGripperMm)
      : plate.gripperMm;
    const activeWidthMm = (activeRightPt - activeLeftPt) / MM_TO_PT;
    const activeHeightMm = (activeTopPt - activeBottomPt) / MM_TO_PT;
    const markingStyle: CtpMarkingStyle = guides.markingStyle || 'standard';
    const marksGeo = computePrepressMarksGeometry(
      activeWidthMm,
      activeHeightMm,
      activeMarginMm,
      activeGripperMm,
      dummyScale,
      markingStyle,
    );

    // 5. Gripper Guide sub-group (Plate Lead Edge + Paper Gripper + Image Spacing)
    if (guides.gripperGuide && (plate.gripperMm > 0 || plate.paperGripperMm > 0)) {
      const gripperPage = createGuideScratch();
      const bottomBarTopMm =
        markingStyle === 'japanese' && (guides.registrationMarks || guides.cropmarks)
          ? marksGeo.tomboBottomCenterYOffsetMm + marksGeo.tomboStemSpanMm / 2
          : guides.colorGuide
            ? marksGeo.bottomCenterOffsetMm + marksGeo.bottomSwatchMm / 2
            : 0;
      const cornerClearMm =
        guides.registrationMarks || guides.colorGuide
          ? marksGeo.cornerRegXOffsetMm + marksGeo.regArmMm + 3 * dummyScale
          : 0;

      if (plate.gripperMm > 0) {
        const gPt = plate.gripperMm * MM_TO_PT;
        gripperPage.drawRectangle({
          x: pressLeftPt,
          y: pressBottomPt,
          width: pressWPt,
          height: gPt,
          color: cmyk(0, 0, 0, 0.08),
          borderColor: cmyk(0, 0.4, 1, 0),
          borderWidth: 0.55,
        });
        const midX = pressLeftPt + pressWPt / 2;
        const bottomBarTopPt = bottomBarTopMm * MM_TO_PT;
        const crossY = guides.colorGuide
          ? pressBottomPt +
            Math.min(
              gPt - 2.2 * dummyScale * MM_TO_PT,
              Math.max(gPt * 0.65, bottomBarTopPt + 3.2 * dummyScale * MM_TO_PT),
            )
          : pressBottomPt + gPt * 0.5;
        const crossArm = guides.colorGuide
          ? Math.min(
              Math.max(2.5, 6 * dummyScale),
              Math.max(2, (gPt - bottomBarTopPt) * 0.32),
            )
          : Math.max(3, 8 * dummyScale);
        gripperPage.drawLine({
          start: { x: midX - crossArm, y: crossY },
          end: { x: midX + crossArm, y: crossY },
          thickness: 0.5,
          color: cmyk(1, 1, 1, 1),
        });
        gripperPage.drawLine({
          start: { x: midX, y: crossY - crossArm },
          end: { x: midX, y: crossY + crossArm },
          thickness: 0.5,
          color: cmyk(1, 1, 1, 1),
        });
        const origGripperMm = plate.gripperMm / dummyScale;
        const leadLabel =
          effectiveMode === 'paper'
            ? `PAPER GRIPPER (${origGripperMm.toFixed(1)} mm)`
            : `PLATE GRIPPER (${origGripperMm.toFixed(1)} mm)`;
        const formSuffix = plate.formLabel
          ? `${plate.formLabel.toUpperCase()} (${plate.plateNumber}/${plate.totalPlates})`
          : `FORM ${plate.plateNumber}/${plate.totalPlates}`;
        const gripFontSize = Math.max(4.2, Math.min(6.8, 6.8 * dummyScale));
        const gripTextX =
          pressLeftPt + Math.max(plate.marginMm, cornerClearMm) * MM_TO_PT;
        const gripTextY = guides.colorGuide
          ? pressBottomPt +
            Math.max(
              gPt * 0.58,
              Math.min(
                gPt - gripFontSize - 2.5,
                Math.max(bottomBarTopPt + 2.5, gPt * 0.68),
              ),
            )
          : pressBottomPt + Math.max(2, gPt * 0.32);
        gripperPage.drawText(`${leadLabel} · ${formSuffix}`, {
          x: gripTextX,
          y: gripTextY,
          size: gripFontSize,
          font,
          color: cmyk(0, 0, 0, 0.75),
        });
      }

      if (effectiveMode === 'paper-and-plate' && plate.paperGripperMm > 0) {
        const pgPt = plate.paperGripperMm * MM_TO_PT;
        gripperPage.drawRectangle({
          x: paperLeftPt,
          y: paperBottomPt,
          width: paperWPt,
          height: pgPt,
          borderColor: cmyk(0, 0.65, 1, 0),
          borderWidth: 0.5,
          borderDashArray: [3, 2],
        });
        const origPgMm = plate.paperGripperMm / dummyScale;
        const pgText = `PAPER GRIPPER (${origPgMm.toFixed(1)} mm)`;
        const pgFontSize = Math.max(4, Math.min(6.4, 6.4 * dummyScale));
        const pgTextWidth = font.widthOfTextAtSize(pgText, pgFontSize);
        const pgInsetMm = Math.max(plate.paperMarginMm, cornerClearMm);
        const bottomBarTopPt = bottomBarTopMm * MM_TO_PT;
        const pgTextY = guides.colorGuide
          ? paperBottomPt +
            Math.max(
              pgPt * 0.58,
              Math.min(
                pgPt - pgFontSize - 2.5,
                Math.max(bottomBarTopPt + 2.5, pgPt * 0.68),
              ),
            )
          : paperBottomPt + Math.max(2, pgPt * 0.3);
        gripperPage.drawText(pgText, {
          x: paperLeftPt + paperWPt - pgInsetMm * MM_TO_PT - pgTextWidth,
          y: pgTextY,
          size: pgFontSize,
          font,
          color: cmyk(0, 0.4, 0.85, 0.3),
        });
      }

      if (plate.gripperSpacingMm > 0) {
        const safeLineY =
          (plate.plateHeightMm - (plate.activeGripperLineYmm - plate.gripperSpacingMm)) * MM_TO_PT;
        const lineStartX = effectiveMode === 'paper-and-plate' ? paperLeftPt : pressLeftPt;
        const lineEndX =
          effectiveMode === 'paper-and-plate' ? paperLeftPt + paperWPt : pressLeftPt + pressWPt;
        const origSpacingMm = plate.gripperSpacingMm / dummyScale;
        const spFontSize = Math.max(4, Math.min(6, 6 * dummyScale));
        gripperPage.drawLine({
          start: { x: lineStartX, y: safeLineY },
          end: { x: lineEndX, y: safeLineY },
          thickness: 0.5,
          dashArray: [4, 2],
          color: cmyk(0.65, 0, 0.25, 0),
        });
        gripperPage.drawText(`IMG SPACING FROM GRIPPER (+${origSpacingMm.toFixed(1)} mm)`, {
          x:
            lineStartX +
            (effectiveMode === 'paper-and-plate' ? plate.paperMarginMm : plate.marginMm) * MM_TO_PT,
          y: safeLineY - spFontSize - 1.5,
          size: spFontSize,
          font,
          color: cmyk(0.55, 0, 0.15, 0.2),
        });
      }

      commitGuideSubGroup(gripperPage, 'Gripper_Guides', layerGripperGuides);
    }

    // 6. Default CMYK Color Bars sub-group
    if (guides.colorGuide) {
      const colorPage = createGuideScratch();
      const borderCol = cmyk(0, 0, 0, 0.85);

      if (marksGeo.sideSwatchMm > 0) {
        const swPt = marksGeo.sideSwatchMm * MM_TO_PT;
        const gapPt = marksGeo.sideGapMm * MM_TO_PT;
        const stackHPt =
          DEFAULT_CMYK_SIDE_BAR_PATCHES.length * swPt +
          (DEFAULT_CMYK_SIDE_BAR_PATCHES.length - 1) * gapPt;
        const topStartPt = (activeBottomPt + activeTopPt) / 2 + stackHPt / 2;
        const leftXPt = activeLeftPt + marksGeo.sideCenterOffsetMm * MM_TO_PT - swPt / 2;
        const rightXPt = activeRightPt - marksGeo.sideCenterOffsetMm * MM_TO_PT - swPt / 2;

        DEFAULT_CMYK_SIDE_BAR_PATCHES.forEach((patch, idx) => {
          const yPt = topStartPt - (idx + 1) * swPt - idx * gapPt;
          const col = cmyk(patch.c, patch.m, patch.y, patch.k);
          colorPage.drawRectangle({
            x: leftXPt,
            y: yPt,
            width: swPt,
            height: swPt,
            color: col,
            borderColor: borderCol,
            borderWidth: 0.25,
          });
          colorPage.drawRectangle({
            x: rightXPt,
            y: yPt,
            width: swPt,
            height: swPt,
            color: col,
            borderColor: borderCol,
            borderWidth: 0.25,
          });
        });
      }

      if (marksGeo.bottomSwatchMm > 0) {
        const swPt = marksGeo.bottomSwatchMm * MM_TO_PT;
        const gapPt = marksGeo.bottomGapMm * MM_TO_PT;
        const rowWPt =
          DEFAULT_GRAYSCALE_RAMP_PATCHES.length * swPt +
          (DEFAULT_GRAYSCALE_RAMP_PATCHES.length - 1) * gapPt;
        const startXPt = (activeLeftPt + activeRightPt) / 2 - rowWPt / 2;
        const rowYPt = activeBottomPt + marksGeo.bottomCenterOffsetMm * MM_TO_PT - swPt / 2;

        DEFAULT_GRAYSCALE_RAMP_PATCHES.forEach((patch, idx) => {
          colorPage.drawRectangle({
            x: startXPt + idx * (swPt + gapPt),
            y: rowYPt,
            width: swPt,
            height: swPt,
            color: cmyk(patch.c, patch.m, patch.y, patch.k),
            borderColor: cmyk(0, 0, 0, 0.35),
            borderWidth: 0.25,
          });
        });
      }

      if (activeWidthMm >= 60 * dummyScale) {
        const firstSrc = plate.slots[0]?.sourcePage;
        const formLabel = plate.formLabel ? ` ${plate.formLabel}` : '';
        const slugStr = `${firstSrc ? firstSrc.fileName : 'IMPOSED SHEET'}  ·  FORM ${plate.plateNumber}/${plate.totalPlates}${formLabel}  ·  ${Math.round(activeWidthMm / dummyScale)}×${Math.round(activeHeightMm / dummyScale)}MM`;
        const slugSize = Math.max(4, 5.2 * dummyScale);
        colorPage.drawText(slugStr, {
          x:
            activeLeftPt +
            (marksGeo.cornerRegXOffsetMm + marksGeo.regArmMm + 2.5 * dummyScale) * MM_TO_PT,
          y: activeTopPt - marksGeo.topCenterOffsetMm * MM_TO_PT - slugSize * 0.35,
          size: slugSize,
          font,
          color: cmyk(0, 0, 0, 0.85),
        });
      }

      commitGuideSubGroup(colorPage, 'Color_Bars', layerColorBars);
    }

    // 7. Registration & Tombo Marks sub-group
    if (
      guides.registrationMarks ||
      (markingStyle === 'japanese' && (guides.registrationMarks || guides.cropmarks))
    ) {
      const regPage = createGuideScratch();

      if (guides.registrationMarks) {
        const regBlack = cmyk(1, 1, 1, 1);
        const regWhite = cmyk(0, 0, 0, 0);
        const sideXPt = marksGeo.sideCenterOffsetMm * MM_TO_PT;
        const topYPt = marksGeo.topCenterOffsetMm * MM_TO_PT;
        const botYPt = marksGeo.bottomCenterOffsetMm * MM_TO_PT;
        const cRegXPt = marksGeo.cornerRegXOffsetMm * MM_TO_PT;
        const cRegTopYPt = marksGeo.cornerRegTopYOffsetMm * MM_TO_PT;
        const cRegBotYPt = marksGeo.cornerRegBottomYOffsetMm * MM_TO_PT;

        const targets: [number, number][] = [
          [activeLeftPt + cRegXPt, activeTopPt - topYPt],
          [activeRightPt - cRegXPt, activeTopPt - topYPt],
          [activeLeftPt + cRegXPt, activeBottomPt + botYPt],
          [activeRightPt - cRegXPt, activeBottomPt + botYPt],
          [activeLeftPt + sideXPt, activeTopPt - cRegTopYPt],
          [activeLeftPt + sideXPt, activeBottomPt + cRegBotYPt],
          [activeRightPt - sideXPt, activeTopPt - cRegTopYPt],
          [activeRightPt - sideXPt, activeBottomPt + cRegBotYPt],
        ];

        const rOuter = marksGeo.regOuterRadiusMm * MM_TO_PT;
        const rInner = marksGeo.regInnerRadiusMm * MM_TO_PT;
        const arm = marksGeo.regArmMm * MM_TO_PT;

        for (const [cx, cy] of targets) {
          regPage.drawCircle({
            x: cx,
            y: cy,
            size: rOuter,
            borderColor: regBlack,
            borderWidth: Math.max(0.28, 0.4 * dummyScale),
          });
          regPage.drawCircle({
            x: cx,
            y: cy,
            size: rInner,
            borderColor: regBlack,
            borderWidth: Math.max(0.25, 0.35 * dummyScale),
          });
          regPage.drawLine({
            start: { x: cx - arm, y: cy },
            end: { x: cx + arm, y: cy },
            thickness: Math.max(0.25, 0.35 * dummyScale),
            color: regBlack,
          });
          regPage.drawLine({
            start: { x: cx, y: cy - arm },
            end: { x: cx, y: cy + arm },
            thickness: Math.max(0.25, 0.35 * dummyScale),
            color: regBlack,
          });
        }

        const starR = marksGeo.starRadiusMm * MM_TO_PT;
        const starCenters: [number, number][] = [
          [activeLeftPt + sideXPt, activeTopPt - topYPt],
          [activeRightPt - sideXPt, activeBottomPt + botYPt],
        ];
        for (const [sx, sy] of starCenters) {
          regPage.drawCircle({
            x: sx,
            y: sy,
            size: starR,
            color: regWhite,
            borderColor: regBlack,
            borderWidth: Math.max(0.25, 0.35 * dummyScale),
          });
          for (let i = 0; i < 12; i++) {
            const a1 = (i * Math.PI) / 6;
            const a2 = a1 + Math.PI / 12;
            const dx1 = (starR * Math.cos(a1)).toFixed(3);
            const dy1 = (starR * Math.sin(a1)).toFixed(3);
            const dx2 = (starR * Math.cos(a2)).toFixed(3);
            const dy2 = (starR * Math.sin(a2)).toFixed(3);
            regPage.drawSvgPath(`M 0 0 L ${dx1} ${dy1} L ${dx2} ${dy2} Z`, {
              x: sx,
              y: sy,
              color: regBlack,
            });
          }
          regPage.drawCircle({
            x: sx,
            y: sy,
            size: starR,
            borderColor: regBlack,
            borderWidth: Math.max(0.25, 0.35 * dummyScale),
          });
        }
      }

      if (markingStyle === 'japanese' && (guides.registrationMarks || guides.cropmarks)) {
        const regBlack = cmyk(1, 1, 1, 1);
        const tomboThick = Math.max(0.28, 0.4 * dummyScale);
        const barHalfPt = (marksGeo.tomboBarSpanMm / 2) * MM_TO_PT;
        const stemHalfPt = (marksGeo.tomboStemSpanMm / 2) * MM_TO_PT;
        const midXPt = (activeLeftPt + activeRightPt) / 2;
        const midYPt = (activeBottomPt + activeTopPt) / 2;

        const topCy = activeTopPt - marksGeo.tomboTopCenterYOffsetMm * MM_TO_PT;
        const botCy = activeBottomPt + marksGeo.tomboBottomCenterYOffsetMm * MM_TO_PT;
        const leftCx = activeLeftPt + marksGeo.tomboSideCenterXOffsetMm * MM_TO_PT;
        const rightCx = activeRightPt - marksGeo.tomboSideCenterXOffsetMm * MM_TO_PT;

        const tomboSegs: [number, number, number, number][] = [
          [midXPt - barHalfPt, topCy, midXPt + barHalfPt, topCy],
          [midXPt, topCy - stemHalfPt, midXPt, topCy + stemHalfPt],
          [midXPt - barHalfPt, botCy, midXPt + barHalfPt, botCy],
          [midXPt, botCy - stemHalfPt, midXPt, botCy + stemHalfPt],
          [leftCx, midYPt - barHalfPt, leftCx, midYPt + barHalfPt],
          [leftCx - stemHalfPt, midYPt, leftCx + stemHalfPt, midYPt],
          [rightCx, midYPt - barHalfPt, rightCx, midYPt + barHalfPt],
          [rightCx - stemHalfPt, midYPt, rightCx + stemHalfPt, midYPt],
        ];

        if (guides.cropmarks) {
          const cLPt = marksGeo.cornerLOffsetMm * MM_TO_PT;
          const edgePadPt = 1.2 * dummyScale * MM_TO_PT;
          tomboSegs.push(
            [activeLeftPt + edgePadPt, activeTopPt - cLPt, activeLeftPt + cLPt, activeTopPt - cLPt],
            [activeLeftPt + cLPt, activeTopPt - cLPt, activeLeftPt + cLPt, activeTopPt - edgePadPt],
            [activeRightPt - cLPt, activeTopPt - cLPt, activeRightPt - edgePadPt, activeTopPt - cLPt],
            [activeRightPt - cLPt, activeTopPt - cLPt, activeRightPt - cLPt, activeTopPt - edgePadPt],
            [activeLeftPt + edgePadPt, activeBottomPt + cLPt, activeLeftPt + cLPt, activeBottomPt + cLPt],
            [activeLeftPt + cLPt, activeBottomPt + edgePadPt, activeLeftPt + cLPt, activeBottomPt + cLPt],
            [activeRightPt - cLPt, activeBottomPt + cLPt, activeRightPt - edgePadPt, activeBottomPt + cLPt],
            [activeRightPt - cLPt, activeBottomPt + edgePadPt, activeRightPt - cLPt, activeBottomPt + cLPt],
          );
        }

        for (const [sx, sy, ex, ey] of tomboSegs) {
          regPage.drawLine({
            start: { x: sx, y: sy },
            end: { x: ex, y: ey },
            thickness: tomboThick,
            color: regBlack,
          });
        }
      }

      commitGuideSubGroup(regPage, 'Registration_Marks', layerRegMarks);
    }

    // 8. Desktop Dummy Proof Printable Margin & Slug Line sub-group
    if (dummy?.isDummy) {
      const desktopPage = createGuideScratch();
      const dmPt = dummy.desktopMarginMm * MM_TO_PT;
      desktopPage.drawRectangle({
        x: dmPt,
        y: dmPt,
        width: Math.max(10, pwPt - dmPt * 2),
        height: Math.max(10, phPt - dmPt * 2),
        borderColor: rgb(0.68, 0.72, 0.78),
        borderWidth: 0.4,
        borderDashArray: [3, 3],
      });

      const scaleTxt = dummy.scaledToFit
        ? dummy.scaleFactor >= 0.999
          ? `100% (1:1) · PRESS ${Math.round(dummy.origWidthMm)}×${Math.round(dummy.origHeightMm)}MM`
          : `${(dummy.scaleFactor * 100).toFixed(1)}% SCALE · PRESS ${Math.round(dummy.origWidthMm)}×${Math.round(dummy.origHeightMm)}MM`
        : `1:1 DIRECT DESKTOP · ${Math.round(plate.plateWidthMm)}×${Math.round(plate.plateHeightMm)}MM`;
      const formTxt = plate.formLabel
        ? `${plate.formLabel.toUpperCase()} (${plate.plateNumber}/${plate.totalPlates})`
        : `FORM ${plate.plateNumber}/${plate.totalPlates}`;
      const slugText = `DESKTOP DUMMY PROOF · ${dummy.sheetLabel.toUpperCase()} · ${scaleTxt} · ${formTxt}`;

      desktopPage.drawText(slugText, {
        x: dmPt + 3,
        y: dmPt + 3,
        size: 6.5,
        font,
        color: rgb(0.25, 0.3, 0.38),
      });

      commitGuideSubGroup(desktopPage, 'Desktop_Proof_Guides', layerDesktopProof);
    }

    // Commit master Press_Guides Form XObject group onto the plate page
    const pressGuidesFormRef = convertScratchPageToFormXObject(
      outDoc,
      pressGuidesGroupPage,
      pwPt,
      phPt,
      ocgPressGuides,
    );
    if (pressGuidesFormRef) {
      hasAnyPressGuides = true;
      attachPageXObjectAndOC(page, 'Press_Guides', pressGuidesFormRef, 'PressGuides', ocgPressGuides);
    }
  }

  // Register document-level PDF Layers (/OCProperties)
  const usedChildOcgs = [
    layerColorBars,
    layerCropmarks,
    layerRegMarks,
    layerBleedGuides,
    layerGripperGuides,
    layerSheetGuides,
    layerDesktopProof,
  ]
    .filter((l) => l.used)
    .map((l) => l.ocg);

  const allUsedOcgs: PDFRef[] = [
    ...(hasAnyPressGuides ? [ocgPressGuides, ...usedChildOcgs] : []),
    ...(hasAnyArtwork ? [ocgArtwork] : []),
  ];

  if (allUsedOcgs.length > 0) {
    const orderEntries: (PDFRef | PDFRef[])[] = [];
    if (hasAnyPressGuides) {
      orderEntries.push(ocgPressGuides);
      if (usedChildOcgs.length > 0) {
        orderEntries.push(usedChildOcgs);
      }
    }
    if (hasAnyArtwork) {
      orderEntries.push(ocgArtwork);
    }

    outDoc.catalog.set(
      PDFName.of('OCProperties'),
      ctx.obj({
        OCGs: allUsedOcgs,
        D: {
          Name: PDFString.of('Default'),
          BaseState: PDFName.of('ON'),
          ON: allUsedOcgs,
          Order: orderEntries,
        },
      }),
    );
  }

  return await outDoc.save({ useObjectStreams: true });
}
