import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns3,
  CopyCheck,
  Crop,
  Crosshair,
  Download,
  Eye,
  FilePlus2,
  FileUp,
  FlipHorizontal2,
  Grid,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Ruler,
  ScanLine,
  ScrollText,
  SquareDashedMousePointer,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fromMm } from '../lib/calculatorEngine';
import {
  computeCtpGangLayout,
  computeHoverSmartGuides,
  computePlateCropmarks,
  computePrepressMarksGeometry,
  createCustomSourcePage,
  CTP_PLATE_PRESETS,
  DEFAULT_CMYK_SIDE_BAR_PATCHES,
  DEFAULT_GRAYSCALE_RAMP_PATCHES,
  DESKTOP_PRINTER_PRESETS,
  exportCtpPlatesPdf,
  generateSampleMultiPageTiff,
  parseCtpSourceFile,
  renderHighResCtpPagePreview,
} from '../lib/ctpEngine';
import { generateSamplePdf } from '../lib/pdfEngine';
import {
  CtpBookBinding,
  CtpBookOuts,
  CtpGangMode,
  CtpGuideToggles,
  CtpHorizontalAlign,
  CtpMarkingStyle,
  CtpSourcePage,
  CtpTurnMode,
  CtpVerticalAlign,
  DesktopOrientation,
  GangTargetMode,
  PaperStock,
  UnitSystem,
} from '../types/prepress';
import { DimensionInput } from './DimensionInput';

interface CtpGangUpViewProps {
  activePreflightPdfBytes: Uint8Array | null;
  activePreflightFileName: string | null;
  stocks: PaperStock[];
  unit: UnitSystem;
  onChangeUnit: (unit: UnitSystem) => void;
  onNotify: (message: string, kind?: 'ok' | 'err') => void;
}

export const CtpGangUpView: React.FC<CtpGangUpViewProps> = ({
  activePreflightPdfBytes,
  activePreflightFileName,
  stocks,
  unit,
  onChangeUnit,
  onNotify,
}) => {
  const displayDim = (mm: number) =>
    unit === 'in' ? Number(fromMm(mm, 'in').toFixed(2)) : Number(mm.toFixed(1));
  const displaySmallDim = (mm: number) =>
    unit === 'in' ? Number(fromMm(mm, 'in').toFixed(3)) : Number(mm.toFixed(1));

  const defaultStock = stocks[2] || stocks[0];

  const [sourcePages, setSourcePages] = useState<CtpSourcePage[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreviewDragging, setIsPreviewDragging] = useState(false);

  // Target Mode: Paper (default), CTP Plate, or Desktop Dummy
  const [targetMode, setTargetMode] = useState<GangTargetMode>('paper');

  // Common Desktop Printer Dummy Parameters
  const [selectedDesktopPresetId, setSelectedDesktopPresetId] = useState<string>(
    DESKTOP_PRINTER_PRESETS[0].id,
  );
  const [desktopWidthMm, setDesktopWidthMm] = useState<number>(DESKTOP_PRINTER_PRESETS[0].widthMm);
  const [desktopHeightMm, setDesktopHeightMm] = useState<number>(DESKTOP_PRINTER_PRESETS[0].heightMm);
  const [desktopMarginMm, setDesktopMarginMm] = useState<number>(DESKTOP_PRINTER_PRESETS[0].marginMm);
  const [desktopOrientation, setDesktopOrientation] = useState<DesktopOrientation>('auto');

  // CTP Plate Parameters
  const [selectedPresetId, setSelectedPresetId] = useState<string>(CTP_PLATE_PRESETS[2].id);
  const [plateWidthMm, setPlateWidthMm] = useState<number>(CTP_PLATE_PRESETS[2].plateWidthMm);
  const [plateHeightMm, setPlateHeightMm] = useState<number>(CTP_PLATE_PRESETS[2].plateHeightMm);
  const [gripperMm, setGripperMm] = useState<number>(CTP_PLATE_PRESETS[2].gripperMm);
  const [marginMm, setMarginMm] = useState<number>(CTP_PLATE_PRESETS[2].marginMm);

  // Press Paper Sheet Parameters
  const [selectedStockId, setSelectedStockId] = useState<string>(defaultStock?.id || 'custom');
  const [paperWidthMm, setPaperWidthMm] = useState<number>(defaultStock?.sheetWidthMm ?? 500);
  const [paperHeightMm, setPaperHeightMm] = useState<number>(defaultStock?.sheetHeightMm ?? 707);
  const [paperGripperMm, setPaperGripperMm] = useState<number>(defaultStock?.gripperMm ?? 12);
  const [paperMarginMm, setPaperMarginMm] = useState<number>(defaultStock?.marginMm ?? 5);

  // Shared Spacing, Gripper Clearance & Alignment Options
  const [gutterMm, setGutterMm] = useState<number>(6);
  const [bleedMm, setBleedMm] = useState<number>(3);
  const [gripperSpacingMm, setGripperSpacingMm] = useState<number>(0);
  const [bleedOverlapToGripper, setBleedOverlapToGripper] = useState<boolean>(false);
  const [horizontalAlign, setHorizontalAlign] = useState<CtpHorizontalAlign>('center');
  const [verticalAlign, setVerticalAlign] = useState<CtpVerticalAlign>('gripper');
  const [gangMode, setGangMode] = useState<CtpGangMode>('auto');
  const [turnMode, setTurnMode] = useState<CtpTurnMode>('sheetwise');
  const [bookOuts, setBookOuts] = useState<CtpBookOuts>('2-out');
  const [bookBinding, setBookBinding] = useState<CtpBookBinding>('saddle');
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [autoScaleDown, setAutoScaleDown] = useState<boolean>(true);
  const [stepRepeatPageId, setStepRepeatPageId] = useState<string | null>(null);
  const [referencePageId, setReferencePageId] = useState<string | null>(null);
  const [activePlateIndex, setActivePlateIndex] = useState<number>(0);
  const [expandedPreview, setExpandedPreview] = useState<boolean>(false);
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [actualPixelView, setActualPixelView] = useState<boolean>(false);
  const [highResUrls, setHighResUrls] = useState<Record<string, string>>({});
  const [isLoadingHighRes, setIsLoadingHighRes] = useState<boolean>(false);
  const highResUrlsRef = useRef<Record<string, string>>({});
  const inFlightHighResRef = useRef<Set<string>>(new Set());
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);
  const previewViewportRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollRatioRef = useRef<{ cx: number; cy: number } | null>(null);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  // Custom Size Artwork Creator
  const [showCustomCreator, setShowCustomCreator] = useState(false);
  const [customLabel, setCustomLabel] = useState('Custom Artwork');
  const [customWidthMm, setCustomWidthMm] = useState<number>(90);
  const [customHeightMm, setCustomHeightMm] = useState<number>(50);
  const [customCopies, setCustomCopies] = useState<number>(1);

  // Press Guide Toggle Buttons & Marking Style
  const [guides, setGuides] = useState<CtpGuideToggles>({
    colorGuide: true,
    gripperGuide: true,
    cropmarks: true,
    bleedGuide: true,
    registrationMarks: true,
    markingStyle: 'standard',
    cropmarkScale: 1,
    cropmarkThicknessPt: 0.35,
  });
  const [showSmartGuides, setShowSmartGuides] = useState<boolean>(true);
  const [showGutterHandles, setShowGutterHandles] = useState<boolean>(true);
  const [customGuttersMm, setCustomGuttersMm] = useState<Record<string, number>>({});
  const [selectedGutterIds, setSelectedGutterIds] = useState<string[]>([]);
  const [multiSelectGuttersMode, setMultiSelectGuttersMode] = useState<boolean>(false);
  const [hoverPointMm, setHoverPointMm] = useState<{ x: number; y: number } | null>(null);
  const svgCanvasRef = useRef<SVGSVGElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 6, 8, 12, 16];

  const stepZoom = useCallback((direction: 'in' | 'out' | 'reset') => {
    const el = previewViewportRef.current;
    if (el && el.scrollWidth > 0 && el.scrollHeight > 0) {
      pendingScrollRatioRef.current = {
        cx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
        cy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
      };
    }
    if (direction === 'reset') {
      setPreviewZoom(1);
      return;
    }
    setPreviewZoom((prev) => {
      if (direction === 'in') {
        return ZOOM_STEPS.find((z) => z > prev + 0.001) ?? 16;
      }
      return [...ZOOM_STEPS].reverse().find((z) => z < prev - 0.001) ?? 0.1;
    });
  }, []);

  useEffect(() => {
    const el = previewViewportRef.current;
    if (!el) return;
    const update = () => {
      setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = previewViewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      if (el.scrollWidth > 0 && el.scrollHeight > 0) {
        pendingScrollRatioRef.current = {
          cx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
          cy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
        };
      }
      setPreviewZoom((prev) => Math.max(0.1, Math.min(16, Number((prev * factor).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedGutterIds.length > 0) {
        setSelectedGutterIds([]);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const isZoomIn =
        e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd';
      const isZoomOut =
        e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract';
      const isZoomReset = e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0';

      if (isZoomIn) {
        e.preventDefault();
        stepZoom('in');
      } else if (isZoomOut) {
        e.preventDefault();
        stepZoom('out');
      } else if (isZoomReset) {
        e.preventDefault();
        stepZoom('reset');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepZoom, selectedGutterIds.length]);

  const updateZoom = (nextZoom: number) => {
    const clamped = Math.max(0.1, Math.min(16, nextZoom));
    const el = previewViewportRef.current;
    if (el && el.scrollWidth > 0 && el.scrollHeight > 0) {
      pendingScrollRatioRef.current = {
        cx: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
        cy: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
      };
    }
    setPreviewZoom(clamped);
  };

  const handleZoomIn = () => stepZoom('in');

  const handleZoomOut = () => stepZoom('out');

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (presetId === 'custom') return;
    const preset = CTP_PLATE_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setPlateWidthMm(preset.plateWidthMm);
      setPlateHeightMm(preset.plateHeightMm);
      setGripperMm(preset.gripperMm);
      setMarginMm(preset.marginMm);
    }
  };

  const handleStockChange = (stockId: string) => {
    setSelectedStockId(stockId);
    if (stockId === 'custom') return;
    const st = stocks.find((s) => s.id === stockId);
    if (st) {
      setPaperWidthMm(st.sheetWidthMm);
      setPaperHeightMm(st.sheetHeightMm);
      setPaperGripperMm(st.gripperMm);
      setPaperMarginMm(st.marginMm);
    }
  };

  const handleDesktopPresetChange = (presetId: string) => {
    setSelectedDesktopPresetId(presetId);
    if (presetId === 'custom') return;
    const preset = DESKTOP_PRINTER_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setDesktopWidthMm(preset.widthMm);
      setDesktopHeightMm(preset.heightMm);
      setDesktopMarginMm(preset.marginMm);
    }
  };

  const desktopSheetLabel = useMemo(() => {
    if (selectedDesktopPresetId === 'custom') return 'Custom Desktop';
    return (
      DESKTOP_PRINTER_PRESETS.find((p) => p.id === selectedDesktopPresetId)?.shortLabel || 'A4'
    );
  }, [selectedDesktopPresetId]);

  const handleAddCustomSizePage = (e: React.FormEvent) => {
    e.preventDefault();
    const page = createCustomSourcePage(
      customLabel,
      customWidthMm,
      customHeightMm,
      customCopies,
      bleedMm,
    );
    setSourcePages((prev) => [...prev, page]);
    if (!stepRepeatPageId) {
      setStepRepeatPageId(page.id);
    }
    setShowCustomCreator(false);
    onNotify(`Added custom size (${displayDim(page.widthMm)}×${displayDim(page.heightMm)} ${unit}) to gang-up.`);
  };

  const ingestFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => {
      const n = f.name.toLowerCase();
      return n.endsWith('.pdf') || n.endsWith('.tif') || n.endsWith('.tiff');
    });
    if (list.length === 0) {
      onNotify('Select single or multi-page .pdf, .tif, or .tiff files.', 'err');
      return;
    }

    setIsLoadingFiles(true);
    try {
      const added: CtpSourcePage[] = [];
      for (const file of list) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pages = await parseCtpSourceFile(bytes, file.name);
        added.push(...pages);
      }
      setSourcePages((prev) => [...prev, ...added]);
      if (!stepRepeatPageId && added.length > 0) {
        setStepRepeatPageId(added[0].id);
      }
      onNotify(`Added ${added.length} page(s) from ${list.length} file(s) to gang-up.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to decode input file.', 'err');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleImportActivePreflightPdf = async () => {
    if (!activePreflightPdfBytes || !activePreflightFileName) return;
    setIsLoadingFiles(true);
    try {
      const pages = await parseCtpSourceFile(activePreflightPdfBytes, activePreflightFileName);
      setSourcePages((prev) => [...prev, ...pages]);
      if (!stepRepeatPageId && pages.length > 0) {
        setStepRepeatPageId(pages[0].id);
      }
      onNotify(`Imported ${pages.length} page(s) from ${activePreflightFileName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import active PDF.', 'err');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleLoadSampleTiff = async () => {
    setIsLoadingFiles(true);
    try {
      const sample = generateSampleMultiPageTiff();
      const pages = await parseCtpSourceFile(sample.bytes, sample.fileName);
      setSourcePages((prev) => [...prev, ...pages]);
      if (!stepRepeatPageId && pages.length > 0) {
        setStepRepeatPageId(pages[0].id);
      }
      onNotify(`Loaded ${pages.length}-page sample TIFF into gang-up.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate sample TIFF.', 'err');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleLoadSamplePdf = async () => {
    setIsLoadingFiles(true);
    try {
      const sample = await generateSamplePdf('print-ready');
      const pages = await parseCtpSourceFile(sample.bytes, sample.fileName);
      setSourcePages((prev) => [...prev, ...pages]);
      if (!stepRepeatPageId && pages.length > 0) {
        setStepRepeatPageId(pages[0].id);
      }
      onNotify(`Loaded ${pages.length}-page sample PDF into gang-up.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate sample PDF.', 'err');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const plates = useMemo(() => {
    return computeCtpGangLayout(sourcePages, {
      targetMode,
      plateWidthMm,
      plateHeightMm,
      gripperMm,
      marginMm,
      paperWidthMm,
      paperHeightMm,
      paperGripperMm,
      paperMarginMm,
      gutterMm,
      bleedMm,
      gripperSpacingMm,
      bleedOverlapToGripper,
      horizontalAlign,
      verticalAlign,
      gangMode,
      turnMode,
      bookOuts,
      bookBinding,
      autoRotate,
      includeColorGuide: guides.colorGuide,
      markingStyle: guides.markingStyle || 'standard',
      stepRepeatPageId,
      desktopWidthMm,
      desktopHeightMm,
      desktopMarginMm,
      desktopSheetLabel,
      desktopOrientation,
      autoScaleDown,
      customGuttersMm,
    });
  }, [
    sourcePages,
    targetMode,
    plateWidthMm,
    plateHeightMm,
    gripperMm,
    marginMm,
    paperWidthMm,
    paperHeightMm,
    paperGripperMm,
    paperMarginMm,
    gutterMm,
    bleedMm,
    gripperSpacingMm,
    bleedOverlapToGripper,
    horizontalAlign,
    verticalAlign,
    gangMode,
    turnMode,
    bookOuts,
    bookBinding,
    autoRotate,
    autoScaleDown,
    guides.colorGuide,
    guides.markingStyle,
    stepRepeatPageId,
    desktopWidthMm,
    desktopHeightMm,
    desktopMarginMm,
    desktopSheetLabel,
    desktopOrientation,
    customGuttersMm,
  ]);

  useEffect(() => {
    if (activePlateIndex >= plates.length) {
      setActivePlateIndex(Math.max(0, plates.length - 1));
    }
  }, [plates.length, activePlateIndex]);

  const currentPlate = plates[activePlateIndex] || plates[0];
  const activePlateGutters = useMemo(
    () => currentPlate.gutters || [],
    [currentPlate.gutters],
  );
  const customGutterCount = Object.keys(customGuttersMm).length;
  const selectedGutterIdSet = useMemo(
    () => new Set(selectedGutterIds),
    [selectedGutterIds],
  );
  const selectedGutters = useMemo(
    () => activePlateGutters.filter((g) => selectedGutterIdSet.has(g.id)),
    [activePlateGutters, selectedGutterIdSet],
  );
  const primaryGutterId = selectedGutterIds[selectedGutterIds.length - 1] ?? null;
  const activeEditingGutter = useMemo(
    () =>
      (primaryGutterId && activePlateGutters.find((g) => g.id === primaryGutterId)) ||
      selectedGutters[0] ||
      null,
    [activePlateGutters, primaryGutterId, selectedGutters],
  );
  const selectedAreMixed = useMemo(() => {
    if (selectedGutters.length <= 1) return false;
    const first = selectedGutters[0].sizeMm;
    return selectedGutters.some((g) => Math.abs(g.sizeMm - first) > 0.005);
  }, [selectedGutters]);
  const selectedMinMaxFitMm = useMemo(() => {
    if (selectedGutters.length === 0) return 60;
    return Math.min(...selectedGutters.map((g) => g.maxFitMm));
  }, [selectedGutters]);
  const hasBothGutterAxes = useMemo(() => {
    const hasX = activePlateGutters.some((g) => g.axis === 'x');
    const hasY = activePlateGutters.some((g) => g.axis === 'y');
    return hasX && hasY;
  }, [activePlateGutters]);

  useEffect(() => {
    setSelectedGutterIds((prev) => {
      if (prev.length === 0) return prev;
      const valid = new Set(activePlateGutters.map((g) => g.id));
      const filtered = prev.filter((id) => valid.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [activePlateGutters]);

  const handleSelectGutter = useCallback(
    (gutterId: string, additive: boolean) => {
      if (additive || multiSelectGuttersMode) {
        setSelectedGutterIds((prev) =>
          prev.includes(gutterId)
            ? prev.filter((id) => id !== gutterId)
            : [...prev, gutterId],
        );
      } else {
        setSelectedGutterIds([gutterId]);
      }
    },
    [multiSelectGuttersMode],
  );

  const selectAllGutters = useCallback(() => {
    setSelectedGutterIds(activePlateGutters.map((g) => g.id));
  }, [activePlateGutters]);

  const selectGuttersByAxis = useCallback(
    (axis: 'x' | 'y') => {
      setSelectedGutterIds(
        activePlateGutters.filter((g) => g.axis === axis).map((g) => g.id),
      );
    },
    [activePlateGutters],
  );

  const clearGutterSelection = useCallback(() => {
    setSelectedGutterIds([]);
  }, []);

  const updateCustomGutterMm = useCallback((gutterId: string, mm: number) => {
    const clamped = Math.max(0, Math.min(250, Number(mm.toFixed(3))));
    setCustomGuttersMm((prev) => ({ ...prev, [gutterId]: clamped }));
  }, []);

  const updateSelectedGuttersMm = useCallback(
    (mm: number) => {
      if (selectedGutterIds.length === 0) return;
      const clamped = Math.max(0, Math.min(250, Number(mm.toFixed(3))));
      setCustomGuttersMm((prev) => {
        const next = { ...prev };
        for (const id of selectedGutterIds) {
          next[id] = clamped;
        }
        return next;
      });
    },
    [selectedGutterIds],
  );

  const adjustSelectedGuttersByDeltaMm = useCallback(
    (deltaMm: number) => {
      if (selectedGutters.length === 0) return;
      setCustomGuttersMm((prev) => {
        const next = { ...prev };
        for (const g of selectedGutters) {
          const updated = Math.max(
            0,
            Math.min(250, Number((g.sizeMm + deltaMm).toFixed(3))),
          );
          next[g.id] = updated;
        }
        return next;
      });
    },
    [selectedGutters],
  );

  const resetCustomGutter = useCallback((gutterId: string) => {
    setCustomGuttersMm((prev) => {
      if (!(gutterId in prev)) return prev;
      const next = { ...prev };
      delete next[gutterId];
      return next;
    });
  }, []);

  const resetSelectedGutters = useCallback(() => {
    if (selectedGutterIds.length === 0) return;
    setCustomGuttersMm((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of selectedGutterIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [selectedGutterIds]);

  const resetAllCustomGutters = useCallback(() => {
    setCustomGuttersMm({});
    setSelectedGutterIds([]);
  }, []);

  const handleApplySetupToAllPages = useCallback(
    (templatePageId?: string) => {
      const refPage =
        (templatePageId && sourcePages.find((p) => p.id === templatePageId)) ||
        (referencePageId && sourcePages.find((p) => p.id === referencePageId)) ||
        sourcePages[0];
      const hasMultiplePages = sourcePages.length > 1;
      const hasMultiplePlates = plates.length > 1;
      if (!hasMultiplePages && !hasMultiplePlates) return;

      if (refPage && hasMultiplePages) {
        setSourcePages((prev) =>
          prev.map((p) => ({
            ...p,
            included: refPage.included,
            rotationDeg: refPage.rotationDeg,
            copies: refPage.copies,
          })),
        );
        setReferencePageId(refPage.id);
      }

      if (hasMultiplePlates) {
        const srcPrefix = `${currentPlate.plateNumber}:`;
        setCustomGuttersMm((prev) => {
          const srcEntries = Object.entries(prev).filter(([k]) => k.startsWith(srcPrefix));
          if (srcEntries.length === 0 && Object.keys(prev).length === 0) return prev;
          const next: Record<string, number> = {};
          for (const pl of plates) {
            for (const [k, val] of srcEntries) {
              const suffix = k.slice(srcPrefix.length);
              next[`${pl.plateNumber}:${suffix}`] = val;
            }
          }
          return next;
        });
      }

      if (refPage && hasMultiplePages && hasMultiplePlates) {
        onNotify(
          `Applied setup (${refPage.rotationDeg}°${gangMode === 'auto' ? `, ${refPage.copies} copies` : ''}) & form spacing across all ${sourcePages.length} pages and ${plates.length} forms.`,
        );
      } else if (refPage && hasMultiplePages) {
        onNotify(
          `Applied setup (${refPage.rotationDeg}°${gangMode === 'auto' ? `, ${refPage.copies} copies` : ''}, ${refPage.included ? 'included' : 'excluded'}) across all ${sourcePages.length} pages.`,
        );
      } else {
        onNotify(`Applied Form ${currentPlate.plateNumber} gutter spacing across all ${plates.length} forms.`);
      }
    },
    [sourcePages, referencePageId, plates, currentPlate.plateNumber, gangMode, onNotify],
  );

  const handleApplyGuttersToAllForms = useCallback(() => {
    if (plates.length <= 1) return;
    const srcPrefix = `${currentPlate.plateNumber}:`;
    setCustomGuttersMm((prev) => {
      const srcEntries = Object.entries(prev).filter(([k]) => k.startsWith(srcPrefix));
      const next: Record<string, number> = {};
      for (const pl of plates) {
        for (const [k, val] of srcEntries) {
          const suffix = k.slice(srcPrefix.length);
          next[`${pl.plateNumber}:${suffix}`] = val;
        }
      }
      return next;
    });
    onNotify(`Applied Form ${currentPlate.plateNumber} gutter spacing across all ${plates.length} forms.`);
  }, [plates, currentPlate.plateNumber, onNotify]);

  const svgDisplaySize = useMemo(() => {
    if (!viewportSize || viewportSize.width <= 0 || viewportSize.height <= 0) return null;
    const pad = 48;
    const availW = Math.max(180, viewportSize.width - pad);
    const availH = Math.max(180, viewportSize.height - pad);
    const fitScale = Math.min(
      availW / Math.max(1, currentPlate.plateWidthMm),
      availH / Math.max(1, currentPlate.plateHeightMm),
    );
    return {
      width: Math.max(40, Math.round(currentPlate.plateWidthMm * fitScale * previewZoom)),
      height: Math.max(40, Math.round(currentPlate.plateHeightMm * fitScale * previewZoom)),
    };
  }, [viewportSize, currentPlate.plateWidthMm, currentPlate.plateHeightMm, previewZoom]);

  const handleToggleActualPixelView = () => {
    setActualPixelView((prev) => !prev);
  };

  useEffect(() => {
    highResUrlsRef.current = highResUrls;
  }, [highResUrls]);

  useEffect(() => {
    const activeIds = new Set(sourcePages.map((p) => p.id));
    setHighResUrls((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [id, url] of Object.entries(prev)) {
        if (activeIds.has(id)) {
          next[id] = url;
        } else {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [sourcePages]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(highResUrlsRef.current)) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      }
    };
  }, []);

  useEffect(() => {
    if (!actualPixelView) return;
    const uniquePages = new Map<string, CtpSourcePage>();
    for (const slot of currentPlate.slots) {
      const pg = slot.sourcePage;
      if (
        (pg.fileType === 'tif' || pg.fileType === 'pdf') &&
        !highResUrlsRef.current[pg.id] &&
        !inFlightHighResRef.current.has(pg.id)
      ) {
        uniquePages.set(pg.id, pg);
      }
    }
    if (uniquePages.size === 0) return;

    let cancelled = false;
    setIsLoadingHighRes(true);
    const ids = Array.from(uniquePages.keys());
    ids.forEach((id) => inFlightHighResRef.current.add(id));

    Promise.all(
      Array.from(uniquePages.values()).map(async (pg) => {
        try {
          const url = await renderHighResCtpPagePreview(pg);
          return [pg.id, url] as const;
        } catch {
          return [pg.id, null] as const;
        }
      }),
    )
      .then((results) => {
        if (cancelled) {
          for (const [, url] of results) {
            if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
          }
          return;
        }
        setHighResUrls((prev) => {
          const next = { ...prev };
          for (const [id, url] of results) {
            if (url) next[id] = url;
          }
          return next;
        });
      })
      .finally(() => {
        ids.forEach((id) => inFlightHighResRef.current.delete(id));
        if (!cancelled) setIsLoadingHighRes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [actualPixelView, currentPlate]);

  useLayoutEffect(() => {
    const ratio = pendingScrollRatioRef.current;
    const el = previewViewportRef.current;
    if (!ratio || !el) return;
    pendingScrollRatioRef.current = null;
    el.scrollLeft = Math.max(0, ratio.cx * el.scrollWidth - el.clientWidth / 2);
    el.scrollTop = Math.max(0, ratio.cy * el.scrollHeight - el.clientHeight / 2);
  }, [svgDisplaySize]);

  const minSlotImageScale = useMemo(() => {
    const scales = currentPlate.slots
      .map((s) => s.imageScale)
      .filter((v): v is number => typeof v === 'number' && v < 0.999);
    return scales.length > 0 ? Math.min(...scales) : 1;
  }, [currentPlate]);

  const totalImposedSlots = useMemo(
    () => plates.reduce((sum, p) => sum + p.slots.length, 0),
    [plates],
  );

  const paperExceedsPlate =
    targetMode === 'paper-and-plate' &&
    (paperWidthMm > plateWidthMm || paperHeightMm > plateHeightMm);

  const handleExportCtpPdf = async () => {
    if (totalImposedSlots === 0) return;
    setIsExporting(true);
    try {
      const pdfBytes = await exportCtpPlatesPdf(plates, guides);
      const copy = new Uint8Array(pdfBytes);
      const blob = new Blob([copy], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const prefix =
        targetMode === 'dummy'
          ? `Desktop_Dummy_${desktopSheetLabel.replace(/[^a-zA-Z0-9]+/g, '')}`
          : targetMode === 'paper-and-plate'
            ? 'Paper_Plate_GangUp'
            : targetMode === 'paper'
              ? 'Paper_GangUp'
              : 'CTP_Plate_GangUp';
      a.download = `${prefix}_${Math.round(currentPlate.plateWidthMm)}x${Math.round(currentPlate.plateHeightMm)}mm_${plates.length}forms.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(
        targetMode === 'dummy'
          ? `Exported ${plates.length}-form Desktop Dummy (${desktopSheetLabel}) PDF.`
          : `Exported ${plates.length}-form ${targetMode === 'paper' ? 'Paper' : 'CTP'} gang-up PDF.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to export gang-up PDF.', 'err');
    } finally {
      setIsExporting(false);
    }
  };

  const toggleGuide = (
    key: 'colorGuide' | 'gripperGuide' | 'cropmarks' | 'bleedGuide' | 'registrationMarks',
  ) => {
    setGuides((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const showDummyConfig = targetMode === 'dummy';
  const showPlateConfig = targetMode === 'paper-and-plate' || targetMode === 'plate';
  const showPaperConfig = targetMode === 'paper-and-plate' || targetMode === 'paper';

  const dummyInfo = currentPlate.dummyInfo;
  const dummyScale = dummyInfo?.scaledToFit ? dummyInfo.scaleFactor : 1;
  const pressFrameX = dummyInfo?.scaledToFit ? dummyInfo.pressXmm : 0;
  const pressFrameY = dummyInfo?.scaledToFit ? dummyInfo.pressYmm : 0;
  const pressFrameW = dummyInfo?.scaledToFit ? dummyInfo.pressWmm : currentPlate.plateWidthMm;
  const pressFrameH = dummyInfo?.scaledToFit ? dummyInfo.pressHmm : currentPlate.plateHeightMm;
  const activeSvgMode = dummyInfo?.scaledToFit ? dummyInfo.origTargetMode : targetMode;
  const isActualPixelActive = actualPixelView;
  const hairlineVectorEffect = isActualPixelActive ? ('non-scaling-stroke' as const) : undefined;
  const svgPxPerMm =
    svgDisplaySize && currentPlate.plateWidthMm > 0
      ? svgDisplaySize.width / currentPlate.plateWidthMm
      : 1;
  const hairlineDash = (dashMm: number, gapMm: number) =>
    isActualPixelActive
      ? `${(6 / Math.max(0.1, svgPxPerMm)).toFixed(2)} ${(4 / Math.max(0.1, svgPxPerMm)).toFixed(2)}`
      : `${dashMm} ${gapMm}`;

  const activeGuideMargin =
    activeSvgMode === 'paper-and-plate' ? currentPlate.paperMarginMm : currentPlate.marginMm;
  const activeGuideLeft =
    activeSvgMode === 'paper-and-plate'
      ? Math.max(pressFrameX, currentPlate.paperXmm)
      : pressFrameX;
  const activeGuideRight =
    activeSvgMode === 'paper-and-plate'
      ? Math.min(pressFrameX + pressFrameW, currentPlate.paperXmm + currentPlate.paperWidthMm)
      : pressFrameX + pressFrameW;
  const activeGuideTop =
    activeSvgMode === 'paper-and-plate'
      ? Math.max(pressFrameY, currentPlate.paperYmm)
      : pressFrameY;
  const activeGuideBottom =
    activeSvgMode === 'paper-and-plate'
      ? Math.min(pressFrameY + pressFrameH, currentPlate.paperYmm + currentPlate.paperHeightMm)
      : pressFrameY + pressFrameH;
  const activeGuideGripper =
    activeSvgMode === 'paper-and-plate'
      ? Math.max(currentPlate.gripperMm, currentPlate.paperGripperMm)
      : currentPlate.gripperMm;
  const markingStyle: CtpMarkingStyle = guides.markingStyle || 'standard';
  const marksGeo = computePrepressMarksGeometry(
    Math.max(10, activeGuideRight - activeGuideLeft),
    Math.max(10, activeGuideBottom - activeGuideTop),
    activeGuideMargin,
    activeGuideGripper,
    dummyScale,
    markingStyle,
  );
  const cropmarkScale = guides.cropmarkScale ?? 1;
  const cropmarkThicknessPt = guides.cropmarkThicknessPt ?? 0.35;
  const cropmarkSpec = useMemo(
    () =>
      computePlateCropmarks(
        currentPlate,
        markingStyle,
        dummyScale,
        6,
        0.8,
        cropmarkScale,
        cropmarkThicknessPt,
      ),
    [currentPlate, markingStyle, dummyScale, cropmarkScale, cropmarkThicknessPt],
  );

  const invSvgScale = 1 / Math.max(0.15, svgPxPerMm);

  const formatGuideMeasure = useCallback(
    (mmVal: number, includeUnit = true) => {
      const realMm = mmVal / dummyScale;
      if (unit === 'in') {
        const inches = fromMm(realMm, 'in');
        const txt = inches < 1 ? Number(inches.toFixed(3)) : Number(inches.toFixed(2));
        return includeUnit ? `${txt}"` : `${txt}`;
      }
      const txt = Number(realMm.toFixed(1));
      return includeUnit ? `${txt} mm` : `${txt}`;
    },
    [dummyScale, unit],
  );

  const smartGuides = useMemo(() => {
    if (!showSmartGuides || isPanning || !hoverPointMm) return null;
    return computeHoverSmartGuides(currentPlate, hoverPointMm, {
      left: activeGuideLeft,
      right: activeGuideRight,
      top: activeGuideTop,
      bottom: activeGuideBottom,
      gripperLineY: currentPlate.activeGripperLineYmm,
      activeGripperMm: activeGuideGripper,
    });
  }, [
    showSmartGuides,
    isPanning,
    hoverPointMm,
    currentPlate,
    activeGuideLeft,
    activeGuideRight,
    activeGuideTop,
    activeGuideBottom,
    activeGuideGripper,
  ]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.tif,.tiff,application/pdf,image/tiff"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void ingestFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Left Sidebar: Compact Prepress Controls & Source Pages */}
      {!expandedPreview && (
        <aside className="w-full lg:w-[376px] xl:w-[400px] shrink-0 bg-[#111722] border-b lg:border-b-0 lg:border-r border-slate-800 lg:h-full flex flex-col lg:overflow-hidden">
          {/* Pinned Top Actions: Files, Units & Primary Export */}
          <div className="shrink-0 p-4 border-b border-slate-800 bg-[#111722] space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isLoadingFiles}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">Add TIF / PDF</span>
              </button>

              {activePreflightPdfBytes && activePreflightFileName && (
                <button
                  type="button"
                  disabled={isLoadingFiles}
                  onClick={() => void handleImportActivePreflightPdf()}
                  title={`Import ${activePreflightFileName}`}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#192232] border border-slate-700 text-xs font-medium text-slate-200 hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Import</span>
                </button>
              )}

              <div className="flex items-center gap-0.5 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-lg shrink-0">
                {(['in', 'mm'] as UnitSystem[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onChangeUnit(u)}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      unit === u
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={isExporting || totalImposedSlots === 0}
              onClick={() => void handleExportCtpPdf()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isExporting
                  ? 'Generating PDF...'
                  : targetMode === 'dummy'
                    ? 'Export Desktop Dummy PDF'
                    : targetMode === 'paper-and-plate'
                      ? 'Export Paper + Plate PDF'
                      : targetMode === 'paper'
                        ? 'Export Paper Gang-Up PDF'
                        : 'Export CTP Plate PDF'}
              </span>
            </button>
          </div>

          {/* Scrollable Prepress Controls & Source Queue */}
          <div className="flex-1 min-h-0 lg:overflow-y-auto p-4 space-y-4">
            {/* Output Target & Imposition Mode */}
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                  Output Target
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {[
                    { id: 'paper', label: 'Paper' },
                    { id: 'plate', label: 'Plate' },
                    { id: 'dummy', label: 'Dummy' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setTargetMode(mode.id as GangTargetMode)}
                      className={`py-1.5 px-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                        targetMode === mode.id
                          ? mode.id === 'dummy'
                            ? 'bg-emerald-500 text-slate-950 font-semibold'
                            : 'bg-cyan-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode.id === 'dummy' && <Printer className="w-3 h-3 shrink-0" />}
                      <span>{mode.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                  Imposition Mode
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {[
                    { id: 'auto', label: 'Auto' },
                    { id: 'step-repeat', label: 'Repeat' },
                    { id: 'sequential', label: 'Seq' },
                    { id: 'book', label: 'Book' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setGangMode(mode.id as CtpGangMode)}
                      className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        gangMode === mode.id
                          ? 'bg-[#192232] text-cyan-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-medium text-slate-400 inline-flex items-center gap-1.5">
                    <FlipHorizontal2 className="w-3 h-3 text-cyan-400 shrink-0" />
                    <span>Press Turn</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">
                    {turnMode === 'work-and-turn' ? 'L ↔ R · Same gripper' : 'Separate F / B forms'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'sheetwise', label: 'Sheetwise' },
                      { id: 'work-and-turn', label: 'Work & Turn' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTurnMode(opt.id)}
                      className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        turnMode === opt.id
                          ? 'bg-cyan-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {gangMode === 'book' && (() => {
                const activeCount = sourcePages.filter((p) => p.included).length;
                const mult = bookOuts === '4-out' ? 8 : 4;
                const paddedCount = activeCount > 0 ? Math.max(mult, Math.ceil(activeCount / mult) * mult) : 0;
                const blankPadCount = Math.max(0, paddedCount - activeCount);
                return (
                  <div className="pt-1 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-cyan-300">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        Book Paging
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {activeCount === 0
                          ? 'Add pages'
                          : `${activeCount}→${paddedCount}pp${blankPadCount > 0 ? ` (+${blankPadCount} blank)` : ''} · ${plates.length}f`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-lg">
                        {(
                          [
                            { id: '2-out', label: '2-Out' },
                            { id: '4-out', label: '4-Out' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBookOuts(opt.id)}
                            className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              bookOuts === opt.id
                                ? 'bg-cyan-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-lg">
                        {(
                          [
                            { id: 'saddle', label: 'Saddle' },
                            { id: 'signature', label: 'Sig' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBookBinding(opt.id)}
                            className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              bookBinding === opt.id
                                ? 'bg-[#192232] text-cyan-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Paper, Plate & Desktop Dummy Setup */}
            <div className="pt-4 border-t border-slate-800/80 space-y-4">
              {showDummyConfig && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <Printer className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Desktop Printer Dummy</span>
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                      {displayDim(currentPlate.plateWidthMm)}×{displayDim(currentPlate.plateHeightMm)} {unit}
                    </span>
                  </div>

                  <select
                    aria-label="Desktop Printer Sheet Size"
                    value={selectedDesktopPresetId}
                    onChange={(e) => handleDesktopPresetChange(e.target.value)}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    {DESKTOP_PRINTER_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="custom">Custom Desktop Sheet Size (Manual Input)</option>
                  </select>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Width ({unit})</label>
                      <DimensionInput
                        valueMm={desktopWidthMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={50}
                        maxMm={1000}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedDesktopPresetId('custom');
                          setDesktopWidthMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Height ({unit})</label>
                      <DimensionInput
                        valueMm={desktopHeightMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={50}
                        maxMm={1000}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedDesktopPresetId('custom');
                          setDesktopHeightMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Margin ({unit})</label>
                      <DimensionInput
                        valueMm={desktopMarginMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={30}
                        step={unit === 'in' ? 0.0625 : 0.5}
                        onCommitMm={(mm) => {
                          setSelectedDesktopPresetId('custom');
                          setDesktopMarginMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Sheet Orientation</label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'portrait', label: 'Portrait' },
                          { id: 'landscape', label: 'Landscape' },
                        ] as const
                      ).map((ori) => (
                        <button
                          key={ori.id}
                          type="button"
                          onClick={() => setDesktopOrientation(ori.id)}
                          className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            desktopOrientation === ori.id
                              ? 'bg-[#192232] text-emerald-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ori.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {showPlateConfig && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <Grid className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>CTP Plate Format</span>
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {displayDim(plateWidthMm)}×{displayDim(plateHeightMm)} {unit}
                    </span>
                  </div>

                  <select
                    aria-label="Plate / Press Format"
                    value={selectedPresetId}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {CTP_PLATE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="custom">Custom Plate Size (Manual Input)</option>
                  </select>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Plate Width ({unit})</label>
                      <DimensionInput
                        valueMm={plateWidthMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={100}
                        maxMm={2500}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedPresetId('custom');
                          setPlateWidthMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Plate Height ({unit})</label>
                      <DimensionInput
                        valueMm={plateHeightMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={100}
                        maxMm={2500}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedPresetId('custom');
                          setPlateHeightMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Plate Gripper ({unit})</label>
                      <DimensionInput
                        valueMm={gripperMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={60}
                        step={unit === 'in' ? 0.0625 : 1}
                        onCommitMm={(mm) => {
                          setSelectedPresetId('custom');
                          setGripperMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Plate Margin ({unit})</label>
                      <DimensionInput
                        valueMm={marginMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={50}
                        step={unit === 'in' ? 0.0625 : 1}
                        onCommitMm={(mm) => {
                          setSelectedPresetId('custom');
                          setMarginMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {showPaperConfig && (
                <div className={showPlateConfig ? 'pt-4 border-t border-slate-800/80 space-y-2.5' : 'space-y-2.5'}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <ScrollText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>Press Paper Sheet</span>
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {displayDim(paperWidthMm)}×{displayDim(paperHeightMm)} {unit}
                    </span>
                  </div>

                  <select
                    aria-label="Press Paper Stock"
                    value={selectedStockId}
                    onChange={(e) => handleStockChange(e.target.value)}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {stocks.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                    <option value="custom">Custom Paper Sheet Size (Manual Input)</option>
                  </select>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Paper Width ({unit})</label>
                      <DimensionInput
                        valueMm={paperWidthMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={50}
                        maxMm={2500}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedStockId('custom');
                          setPaperWidthMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Paper Height ({unit})</label>
                      <DimensionInput
                        valueMm={paperHeightMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={50}
                        maxMm={2500}
                        step={unit === 'in' ? 0.25 : 1}
                        onCommitMm={(mm) => {
                          setSelectedStockId('custom');
                          setPaperHeightMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Paper Gripper ({unit})</label>
                      <DimensionInput
                        valueMm={paperGripperMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={50}
                        step={unit === 'in' ? 0.0625 : 1}
                        onCommitMm={(mm) => {
                          setSelectedStockId('custom');
                          setPaperGripperMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Paper Margin ({unit})</label>
                      <DimensionInput
                        valueMm={paperMarginMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={50}
                        step={unit === 'in' ? 0.0625 : 1}
                        onCommitMm={(mm) => {
                          setSelectedStockId('custom');
                          setPaperMarginMm(mm);
                        }}
                        className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Spacing, Bleed & Imposition Alignment */}
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <div className="text-xs font-semibold text-slate-100">
                Spacing & Alignment
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Gutter ({unit})</label>
                  <DimensionInput
                    valueMm={gutterMm}
                    unit={unit}
                    decimals={unit === 'in' ? 3 : 1}
                    minMm={0}
                    maxMm={40}
                    step={unit === 'in' ? 0.0625 : 0.5}
                    onCommitMm={setGutterMm}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Bleed ({unit})</label>
                  <DimensionInput
                    valueMm={bleedMm}
                    unit={unit}
                    decimals={unit === 'in' ? 3 : 1}
                    minMm={0}
                    maxMm={20}
                    step={unit === 'in' ? 0.0625 : 0.5}
                    onCommitMm={setBleedMm}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label
                    title="Image distance from gripper edge"
                    className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap"
                  >
                    Grip Gap ({unit})
                  </label>
                  <DimensionInput
                    valueMm={gripperSpacingMm}
                    unit={unit}
                    decimals={unit === 'in' ? 3 : 1}
                    minMm={0}
                    maxMm={400}
                    step={unit === 'in' ? 0.0625 : 1}
                    onCommitMm={setGripperSpacingMm}
                    className="w-full bg-[#0B0F17] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {activePlateGutters.length > 0 && (
                <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5 whitespace-nowrap">
                      <Columns3 className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span>Each Gutter ({unit})</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        · {activePlateGutters.length}
                      </span>
                    </span>
                    {customGutterCount > 0 && (
                      <div className="flex items-center gap-2 shrink-0">
                        {plates.length > 1 && (
                          <button
                            type="button"
                            onClick={handleApplyGuttersToAllForms}
                            title="Copy current form gutter overrides to all forms"
                            className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
                          >
                            <CopyCheck className="w-3 h-3" />
                            All Forms
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={resetAllCustomGutters}
                          className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset ({customGutterCount})
                        </button>
                      </div>
                    )}
                  </div>

                  {activePlateGutters.length > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          aria-pressed={multiSelectGuttersMode}
                          onClick={() => setMultiSelectGuttersMode((v) => !v)}
                          title="Toggle multi-select mode when clicking gutters on the sheet or list"
                          className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            multiSelectGuttersMode
                              ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300'
                              : 'bg-[#131A26] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Multi
                        </button>
                        <button
                          type="button"
                          onClick={selectAllGutters}
                          className="px-2 py-0.5 rounded bg-[#131A26] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                        >
                          All
                        </button>
                        {hasBothGutterAxes && (
                          <>
                            <button
                              type="button"
                              onClick={() => selectGuttersByAxis('x')}
                              className="px-2 py-0.5 rounded bg-[#131A26] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              Cols
                            </button>
                            <button
                              type="button"
                              onClick={() => selectGuttersByAxis('y')}
                              className="px-2 py-0.5 rounded bg-[#131A26] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              Rows
                            </button>
                          </>
                        )}
                      </div>
                      {selectedGutters.length > 0 && (
                        <button
                          type="button"
                          onClick={clearGutterSelection}
                          className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          Clear ({selectedGutters.length})
                        </button>
                      )}
                    </div>
                  )}

                  {selectedGutters.length > 1 && activeEditingGutter && (() => {
                    const batchStepMm = unit === 'in' ? 1.5875 : 0.5;
                    const anySelectedCustom = selectedGutters.some((g) => g.isCustom);
                    return (
                      <div className="rounded-md bg-cyan-500/10 border border-cyan-500/50 p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-semibold text-cyan-300 whitespace-nowrap">
                            Adjust {selectedGutters.length} Selected ({unit})
                          </span>
                          <span className="font-mono tabular-nums text-slate-400 truncate">
                            {selectedAreMixed
                              ? 'Mixed sizes'
                              : `Max ${displaySmallDim(selectedMinMaxFitMm)} ${unit}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => adjustSelectedGuttersByDeltaMm(-batchStepMm)}
                            title="Decrease all selected gutters"
                            aria-label="Decrease all selected gutters"
                            className="p-1 rounded bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <div className="flex-1 min-w-0">
                            <DimensionInput
                              valueMm={activeEditingGutter.sizeMm}
                              unit={unit}
                              decimals={unit === 'in' ? 3 : 1}
                              minMm={0}
                              maxMm={Math.max(40, selectedMinMaxFitMm)}
                              step={unit === 'in' ? 0.0625 : 0.5}
                              ariaLabel={`Set all ${selectedGutters.length} selected gutters (${unit})`}
                              onCommitMm={updateSelectedGuttersMm}
                              className="w-full bg-[#0B0F17] border border-cyan-500/50 rounded px-2 py-1 text-[11px] font-mono tabular-nums text-slate-100 text-center focus:outline-none focus:border-cyan-400"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => adjustSelectedGuttersByDeltaMm(batchStepMm)}
                            title="Increase all selected gutters"
                            aria-label="Increase all selected gutters"
                            className="p-1 rounded bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelectedGuttersMm(0)}
                            className="px-1.5 py-1 rounded bg-[#0B0F17] border border-slate-800 text-[10px] font-medium text-slate-300 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
                          >
                            0
                          </button>
                          {anySelectedCustom && (
                            <button
                              type="button"
                              onClick={resetSelectedGutters}
                              title="Reset all selected custom gutters"
                              aria-label="Reset all selected custom gutters"
                              className="p-1 rounded bg-[#0B0F17] border border-amber-500/40 text-amber-300 hover:text-amber-200 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
                    {activePlateGutters.map((g) => {
                      const isSelected = selectedGutterIdSet.has(g.id);
                      return (
                        <div
                          key={g.id}
                          onClick={(e) =>
                            handleSelectGutter(g.id, e.shiftKey || e.ctrlKey || e.metaKey)
                          }
                          className={`rounded-md border px-2 py-1.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-cyan-500/10 border-cyan-500/60'
                              : g.isCustom
                                ? 'bg-amber-500/5 border-amber-500/40'
                                : 'bg-[#131A26]/70 border-slate-800/90 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <div className="flex items-center gap-1 min-w-0">
                              {activePlateGutters.length > 1 && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => handleSelectGutter(g.id, true)}
                                  aria-label={`Select ${g.label}`}
                                  className="accent-cyan-500 cursor-pointer shrink-0 w-3 h-3"
                                />
                              )}
                              <span
                                className={`text-[10px] truncate ${
                                  isSelected
                                    ? 'text-cyan-300 font-medium'
                                    : g.isCustom
                                      ? 'text-amber-300 font-medium'
                                      : 'text-slate-400'
                                }`}
                                title={g.label}
                              >
                                {g.label}
                              </span>
                            </div>
                            {g.isCustom && (
                              <button
                                type="button"
                                title={`Reset ${g.label} to default`}
                                aria-label={`Reset ${g.label}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  resetCustomGutter(g.id);
                                }}
                                className="text-slate-400 hover:text-amber-300 cursor-pointer shrink-0"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                          <DimensionInput
                            valueMm={g.sizeMm}
                            unit={unit}
                            decimals={unit === 'in' ? 3 : 1}
                            minMm={0}
                            maxMm={Math.max(40, g.maxFitMm)}
                            step={unit === 'in' ? 0.0625 : 0.5}
                            ariaLabel={`${g.label} (${unit})`}
                            onCommitMm={(mm) => updateCustomGutterMm(g.id, mm)}
                            className="w-full bg-[#0B0F17] border border-slate-800 rounded px-2 py-1 text-[11px] font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Imposition Alignment (Full-width rows to prevent narrow icon/label clipping) */}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Horizontal Align</label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'left', label: 'Left', icon: AlignLeft },
                        { id: 'center', label: 'Center', icon: AlignCenter },
                        { id: 'right', label: 'Right', icon: AlignRight },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = horizontalAlign === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setHorizontalAlign(opt.id)}
                          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-cyan-500 text-slate-950 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Vertical Align</label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {(
                      [
                        { id: 'top', label: 'Tail', icon: ArrowUpToLine },
                        { id: 'center', label: 'Center', icon: AlignVerticalJustifyCenter },
                        { id: 'gripper', label: 'Gripper', icon: ArrowDownToLine },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = verticalAlign === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVerticalAlign(opt.id)}
                          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-cyan-500 text-slate-950 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Auto-Rotate, Bleed Overlap & Auto Scale-Down */}
              <div className="pt-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoRotate}
                      onChange={(e) => setAutoRotate(e.target.checked)}
                      className="accent-cyan-500 cursor-pointer"
                    />
                    <span>Auto-Rotate 90° for best fit</span>
                  </label>
                  <span className={`text-[11px] font-mono tabular-nums ${autoRotate ? 'text-cyan-400' : 'text-slate-500'}`}>
                    {autoRotate ? 'On' : 'Off'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={bleedOverlapToGripper}
                      onChange={(e) => setBleedOverlapToGripper(e.target.checked)}
                      className="accent-cyan-500 cursor-pointer"
                    />
                    <span>Bleed overlap to gripper</span>
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {bleedOverlapToGripper
                      ? `+${unit === 'in' ? displaySmallDim(bleedMm) : Number(bleedMm.toFixed(1))} ${unit}`
                      : 'Safe'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoScaleDown}
                      onChange={(e) => setAutoScaleDown(e.target.checked)}
                      className="accent-emerald-500 cursor-pointer"
                    />
                    <span>
                      {targetMode === 'dummy'
                        ? 'Auto scale-down to fit sheet'
                        : 'Auto scale-down if smaller'}
                    </span>
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                    {minSlotImageScale < 0.999
                      ? `@${Math.round(minSlotImageScale * 100)}%`
                      : autoScaleDown
                        ? 'Auto-fit'
                        : '1:1'}
                  </span>
                </div>
              </div>

              {/* Cropmarks Scale & Thickness */}
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleGuide('cropmarks')}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <Crop className={`w-3 h-3 shrink-0 ${guides.cropmarks ? 'text-emerald-400' : 'text-slate-500'}`} />
                    <span>Cropmarks</span>
                    <span className={`font-mono text-[10px] ${guides.cropmarks ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {guides.cropmarks ? 'On' : 'Off'}
                    </span>
                  </button>
                  {(Math.abs(cropmarkScale - 1) > 0.005 || Math.abs(cropmarkThicknessPt - 0.35) > 0.005) && (
                    <button
                      type="button"
                      onClick={() =>
                        setGuides((prev) => ({
                          ...prev,
                          cropmarkScale: 1,
                          cropmarkThicknessPt: 0.35,
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                <div className={`grid grid-cols-2 gap-2 ${guides.cropmarks ? '' : 'opacity-50'}`}>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                      <span className="whitespace-nowrap">Scale (%)</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {Math.round(cropmarkScale * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease cropmark scale"
                        onClick={() =>
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkScale: Math.max(0.25, Number(((prev.cropmarkScale ?? 1) - 0.1).toFixed(2))),
                          }))
                        }
                        className="p-1 rounded bg-[#131A26] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={25}
                        max={300}
                        step={10}
                        aria-label="Cropmarks Scale (%)"
                        value={Math.round(cropmarkScale * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v) || v <= 0) return;
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkScale: Math.max(0.25, Math.min(3, v / 100)),
                          }));
                        }}
                        className="w-full min-w-0 bg-[#131A26] border border-slate-800 rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-100 text-center focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        aria-label="Increase cropmark scale"
                        onClick={() =>
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkScale: Math.min(3, Number(((prev.cropmarkScale ?? 1) + 0.1).toFixed(2))),
                          }))
                        }
                        className="p-1 rounded bg-[#131A26] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={250}
                      step={5}
                      aria-label="Cropmarks Scale slider"
                      value={Math.min(250, Math.max(25, Math.round(cropmarkScale * 100)))}
                      onChange={(e) =>
                        setGuides((prev) => ({
                          ...prev,
                          cropmarkScale: Number(e.target.value) / 100,
                        }))
                      }
                      className="w-full accent-emerald-500 cursor-pointer h-1.5"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                      <span className="whitespace-nowrap">Weight (pt)</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {Number(cropmarkThicknessPt.toFixed(2))} pt
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease cropmark thickness"
                        onClick={() =>
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkThicknessPt: Math.max(
                              0.1,
                              Number(((prev.cropmarkThicknessPt ?? 0.35) - 0.05).toFixed(2)),
                            ),
                          }))
                        }
                        className="p-1 rounded bg-[#131A26] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0.1}
                        max={3}
                        step={0.05}
                        aria-label="Cropmarks Thickness (pt)"
                        value={Number(cropmarkThicknessPt.toFixed(2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v) || v <= 0) return;
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkThicknessPt: Math.max(0.1, Math.min(3, v)),
                          }));
                        }}
                        className="w-full min-w-0 bg-[#131A26] border border-slate-800 rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-100 text-center focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        aria-label="Increase cropmark thickness"
                        onClick={() =>
                          setGuides((prev) => ({
                            ...prev,
                            cropmarkThicknessPt: Math.min(
                              3,
                              Number(((prev.cropmarkThicknessPt ?? 0.35) + 0.05).toFixed(2)),
                            ),
                          }))
                        }
                        className="p-1 rounded bg-[#131A26] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={2}
                      step={0.05}
                      aria-label="Cropmarks Thickness slider"
                      value={Math.min(2, Math.max(0.1, cropmarkThicknessPt))}
                      onChange={(e) =>
                        setGuides((prev) => ({
                          ...prev,
                          cropmarkThicknessPt: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-500 cursor-pointer h-1.5"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Multi-File & Multi-Page TIF/PDF Artwork Queue */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files) void ingestFiles(e.dataTransfer.files);
              }}
              className={`pt-4 border-t transition-colors ${
                isDragging ? 'border-cyan-400 bg-cyan-500/5 rounded-lg p-2.5' : 'border-slate-800/80'
              }`}
            >
              <div className="pb-2.5 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-100 whitespace-nowrap">
                  Source Pages <span className="font-mono tabular-nums text-slate-400">({sourcePages.length})</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCustomCreator((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      showCustomCreator
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                        : 'bg-[#0B0F17] border-slate-800 text-cyan-300 hover:border-slate-700'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    Size
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingFiles}
                    onClick={() => void handleLoadSampleTiff()}
                    className="px-2 py-1 rounded bg-[#0B0F17] border border-slate-800 text-[11px] text-slate-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    + 3p TIF
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingFiles}
                    onClick={() => void handleLoadSamplePdf()}
                    className="px-2 py-1 rounded bg-[#0B0F17] border border-slate-800 text-[11px] text-slate-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    + 2p PDF
                  </button>
                  {sourcePages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourcePages([]);
                        setReferencePageId(null);
                        resetAllCustomGutters();
                      }}
                      className="px-1.5 py-1 text-[11px] text-slate-400 hover:text-red-400 cursor-pointer whitespace-nowrap"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {sourcePages.length > 0 && (
                <div className="pb-2.5">
                  <button
                    type="button"
                    disabled={sourcePages.length <= 1 && plates.length <= 1}
                    onClick={() => handleApplySetupToAllPages()}
                    title="Copy the active page rotation, copy count, include state, and current form spacing across all pages & forms"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-cyan-500/40 text-xs font-medium text-cyan-300 hover:bg-cyan-500/15 hover:border-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <CopyCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Apply Setup to All Pages</span>
                  </button>
                </div>
              )}

              {showCustomCreator && (
                <form
                  onSubmit={handleAddCustomSizePage}
                  className="mb-3 p-3 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2.5"
                >
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Item Label</label>
                    <input
                      type="text"
                      maxLength={60}
                      value={customLabel}
                      onChange={(e) => setCustomLabel(e.target.value)}
                      placeholder="e.g. Calling Card"
                      className="w-full bg-[#131A26] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Width ({unit})</label>
                      <DimensionInput
                        valueMm={customWidthMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={10}
                        maxMm={2000}
                        step={unit === 'in' ? 0.125 : 1}
                        onCommitMm={setCustomWidthMm}
                        className="w-full bg-[#131A26] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Height ({unit})</label>
                      <DimensionInput
                        valueMm={customHeightMm}
                        unit={unit}
                        decimals={unit === 'in' ? 2 : 1}
                        minMm={10}
                        maxMm={2000}
                        step={unit === 'in' ? 0.125 : 1}
                        onCommitMm={setCustomHeightMm}
                        className="w-full bg-[#131A26] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1 whitespace-nowrap">Copies</label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={customCopies}
                        onChange={(e) =>
                          setCustomCopies(Math.max(1, Math.min(200, Number(e.target.value) || 1)))
                        }
                        className="w-full bg-[#131A26] border border-slate-800 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowCustomCreator(false)}
                      className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
                    >
                      Add Custom Size
                    </button>
                  </div>
                </form>
              )}

              {sourcePages.length === 0 ? (
                <div className="p-5 rounded-lg border border-dashed border-slate-800 bg-[#0B0F17]/60 text-center space-y-2.5">
                  <div className="mx-auto w-9 h-9 rounded-lg bg-[#192232] border border-slate-800 flex items-center justify-center text-cyan-400">
                    <FileUp className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-medium text-slate-200">
                    {isLoadingFiles ? 'Decoding TIF / PDF pages...' : 'Drop Single or Multi-Page TIF / PDF Files'}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Mix uploaded PDF/TIFF pages or custom-sized items onto Paper Sheets and CTP Plates.
                  </p>
                  <button
                    type="button"
                    disabled={isLoadingFiles}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
                  >
                    Browse TIF / PDF Files
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17]/40 divide-y divide-slate-800/80">
                  {sourcePages.map((pg) => {
                    const isStepTarget = gangMode === 'step-repeat' && stepRepeatPageId === pg.id;
                    return (
                      <div
                        key={pg.id}
                        className={`p-2.5 flex items-center gap-2.5 transition-colors ${
                          isStepTarget ? 'bg-cyan-500/10' : 'hover:bg-[#192232]/50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={pg.included}
                          onChange={(e) => {
                            setReferencePageId(pg.id);
                            setSourcePages((prev) =>
                              prev.map((item) =>
                                item.id === pg.id ? { ...item, included: e.target.checked } : item,
                              ),
                            );
                          }}
                          aria-label={`Include ${pg.fileName} page ${pg.pageNumber}`}
                          className="accent-cyan-500 cursor-pointer shrink-0"
                        />

                        <img
                          src={pg.previewDataUrl}
                          alt={`${pg.fileName} page ${pg.pageNumber}`}
                          className="w-9 h-11 object-contain bg-[#0B0F17] border border-slate-800 rounded shrink-0"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {pg.fileName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                            <span>{displayDim(pg.widthMm)}×{displayDim(pg.heightMm)} {unit}</span>
                            {pg.fileType !== 'custom' && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>p.{pg.pageNumber}</span>
                                <span aria-hidden="true"> · </span>
                                <span>{pg.dpi} DPI</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {gangMode === 'auto' && (
                            <input
                              type="number"
                              min={1}
                              max={100}
                              title="Copy count on gang-up"
                              aria-label={`Copies for ${pg.fileName} page ${pg.pageNumber}`}
                              value={pg.copies}
                              onChange={(e) => {
                                setReferencePageId(pg.id);
                                setSourcePages((prev) =>
                                  prev.map((item) =>
                                    item.id === pg.id
                                      ? { ...item, copies: Math.max(1, Math.min(100, Number(e.target.value) || 1)) }
                                      : item,
                                  ),
                                );
                              }}
                              className="w-11 bg-[#0B0F17] border border-slate-800 rounded px-1.5 py-1 text-xs font-mono tabular-nums text-slate-100 text-center"
                            />
                          )}

                          {gangMode === 'step-repeat' && (
                            <button
                              type="button"
                              onClick={() => setStepRepeatPageId(pg.id)}
                              className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                                isStepTarget
                                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                                  : 'bg-[#0B0F17] border border-slate-800 text-slate-300'
                              }`}
                            >
                              {isStepTarget ? 'Repeated' : 'Repeat'}
                            </button>
                          )}

                          <button
                            type="button"
                            title="Rotate 90°"
                            aria-label="Rotate 90°"
                            onClick={() => {
                              setReferencePageId(pg.id);
                              setSourcePages((prev) =>
                                prev.map((item) =>
                                  item.id === pg.id
                                    ? {
                                        ...item,
                                        rotationDeg: ((item.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="p-1.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>

                          {sourcePages.length > 1 && (
                            <button
                              type="button"
                              title="Apply this page's setup to all pages"
                              aria-label="Apply this page's setup to all pages"
                              onClick={() => handleApplySetupToAllPages(pg.id)}
                              className="p-1.5 rounded bg-[#0B0F17] border border-slate-800 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/50 cursor-pointer"
                            >
                              <CopyCheck className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            title="Remove page"
                            aria-label="Remove page"
                            onClick={() =>
                              setSourcePages((prev) => prev.filter((item) => item.id !== pg.id))
                            }
                            className="p-1.5 rounded text-slate-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Right Preview: Live Interactive Paper & CTP Plate Viewport */}
      <section className="flex-1 min-w-0 min-h-[540px] lg:min-h-0 lg:h-full flex flex-col bg-[#0B0F17]">
        <div className="px-4 py-2.5 border-b border-slate-800 bg-[#131A26] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-sm font-semibold text-slate-100">
                {targetMode === 'dummy'
                  ? `Desktop Printer Dummy (${desktopSheetLabel})`
                  : targetMode === 'paper-and-plate'
                    ? 'Paper & CTP Plate Preview'
                    : targetMode === 'paper'
                      ? 'Paper Sheet Preview'
                      : 'CTP Plate Preview'}{' '}
                · Form {currentPlate.plateNumber} of {currentPlate.totalPlates}
                {currentPlate.formLabel ? (
                  <span className="text-cyan-300 font-normal"> · {currentPlate.formLabel}</span>
                ) : null}
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                {targetMode === 'dummy' && dummyInfo ? (
                  <>
                    <span className="text-emerald-300">
                      {desktopSheetLabel} {displayDim(currentPlate.plateWidthMm)}×
                      {displayDim(currentPlate.plateHeightMm)} {unit}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>1:1 Direct Desktop</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {currentPlate.slots.length} slot{currentPlate.slots.length === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{currentPlate.utilizationPct.toFixed(1)}% area used</span>
                    {minSlotImageScale < 0.999 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-300">
                          Img scaled {Math.round(minSlotImageScale * 100)}%
                        </span>
                      </>
                    )}
                  </>
                ) : targetMode === 'paper-and-plate' ? (
                  <>
                    <span>
                      Plate {displayDim(currentPlate.plateWidthMm)}×{displayDim(currentPlate.plateHeightMm)} {unit}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="text-cyan-300">
                      Paper {displayDim(currentPlate.paperWidthMm)}×{displayDim(currentPlate.paperHeightMm)} {unit}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {currentPlate.slots.length} slot{currentPlate.slots.length === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{currentPlate.paperUtilizationPct.toFixed(1)}% paper used</span>
                    {minSlotImageScale < 0.999 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-300">
                          Img scaled {Math.round(minSlotImageScale * 100)}%
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span>
                      {displayDim(currentPlate.plateWidthMm)}×{displayDim(currentPlate.plateHeightMm)} {unit}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {currentPlate.slots.length} imposed slot{currentPlate.slots.length === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{currentPlate.utilizationPct.toFixed(1)}% area used</span>
                    {minSlotImageScale < 0.999 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-300">
                          Img scaled {Math.round(minSlotImageScale * 100)}%
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4">
              {(activeSvgMode === 'paper-and-plate' || targetMode === 'dummy') && (
                <div className="hidden sm:flex items-center gap-3 text-[11px] text-slate-400">
                  {targetMode === 'dummy' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 inline-block bg-[#0D1420] border border-emerald-400" />
                      {desktopSheetLabel}
                    </span>
                  )}
                  {(activeSvgMode === 'plate' || activeSvgMode === 'paper-and-plate') && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 inline-block bg-[#162032] border border-slate-500" />
                      Plate
                    </span>
                  )}
                  {activeSvgMode === 'paper-and-plate' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 inline-block bg-[#0F172A] border border-cyan-400 border-dashed" />
                      Paper
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={showGutterHandles}
                  onClick={() => {
                    setShowGutterHandles((prev) => {
                      if (prev) setSelectedGutterIds([]);
                      return !prev;
                    });
                  }}
                  title="Show clickable per-gutter size handles directly on the live preview"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    showGutterHandles
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/25'
                      : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit Gutters</span>
                </button>

                <button
                  type="button"
                  aria-pressed={showSmartGuides}
                  onClick={() => {
                    setShowSmartGuides((prev) => !prev);
                    setHoverPointMm(null);
                  }}
                  title={
                    showSmartGuides
                      ? 'Disable Smart Guides on hover'
                      : 'Enable Smart Guides (size and distance) on hover'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    showSmartGuides
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-300 hover:bg-sky-500/25'
                      : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <SquareDashedMousePointer className="w-3.5 h-3.5 shrink-0" />
                  <span>Smart Guide</span>
                </button>

                <div className="flex items-center gap-0.5 bg-[#0B0F17] border border-slate-800 rounded-md p-0.5">
                  <button
                    type="button"
                    disabled={previewZoom <= 0.1}
                    onClick={handleZoomOut}
                    title="Zoom out"
                    aria-label="Zoom out"
                    className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateZoom(1)}
                    title="Reset zoom to 100% (Fit)"
                    aria-label="Reset zoom to 100%"
                    className="px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-slate-300 hover:text-cyan-300 cursor-pointer min-w-[42px] text-center"
                  >
                    {Math.round(previewZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    disabled={previewZoom >= 16}
                    onClick={handleZoomIn}
                    title="Zoom in"
                    aria-label="Zoom in"
                    className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={actualPixelView}
                    onClick={handleToggleActualPixelView}
                    title={
                      actualPixelView
                        ? 'Disable Actual Pixel View (return to smoothed preview)'
                        : 'View full native resolution actual pixels (including press guides) at any zoom level'
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 ml-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      actualPixelView
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'bg-[#192232] text-slate-200 hover:text-cyan-300'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    {isLoadingHighRes ? 'Loading Px...' : 'Actual Px'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={activePlateIndex <= 0}
                  onClick={() => setActivePlateIndex((i) => Math.max(0, i - 1))}
                  className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Previous Form"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-300 px-1">
                  {currentPlate.plateNumber} / {currentPlate.totalPlates}
                </span>
                <button
                  type="button"
                  disabled={activePlateIndex >= plates.length - 1}
                  onClick={() => setActivePlateIndex((i) => Math.min(plates.length - 1, i + 1))}
                  className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Next Form"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedPreview((prev) => !prev)}
                  title={expandedPreview ? 'Restore split view' : 'Expand preview full width'}
                  aria-label={expandedPreview ? 'Restore split view' : 'Expand preview full width'}
                  className="p-1.5 rounded-md bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-cyan-300 cursor-pointer ml-1"
                >
                  {expandedPreview ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {paperExceedsPlate && (
            <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-xs text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Paper sheet ({displayDim(paperWidthMm)}×{displayDim(paperHeightMm)} {unit}) exceeds CTP plate bounds ({displayDim(plateWidthMm)}×{displayDim(plateHeightMm)} {unit}); imposition is clamped inside the plate.
              </span>
            </div>
          )}

          <div
            className="flex-1 min-h-0 relative flex flex-col bg-[#0B0F17]"
            onDragEnter={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
              setIsPreviewDragging(true);
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
              if (!isPreviewDragging) setIsPreviewDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsPreviewDragging(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsPreviewDragging(false);
              if (e.dataTransfer.files?.length) void ingestFiles(e.dataTransfer.files);
            }}
          >
            {/* Floating Press Guides & Marking Style Icon Toolbar */}
            <div
              role="toolbar"
              aria-label="Press Guides & Marking Style"
              className="absolute top-3.5 right-4 z-10 flex flex-col items-center gap-1 p-1.5 rounded-xl bg-[#131A26]/95 backdrop-blur-md border border-slate-700/80 shadow-2xl"
            >
              <button
                type="button"
                aria-pressed={guides.colorGuide}
                aria-label="CMYK Color Bars"
                title="CMYK Color Bars"
                onClick={() => toggleGuide('colorGuide')}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  guides.colorGuide
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Palette className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={guides.gripperGuide}
                aria-label="Gripper Guide"
                title="Gripper Guide"
                onClick={() => toggleGuide('gripperGuide')}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  guides.gripperGuide
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <ScanLine className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={guides.cropmarks}
                aria-label="Cropmarks"
                title={`Cropmarks (${Math.round(cropmarkScale * 100)}% · ${Number(cropmarkThicknessPt.toFixed(2))} pt)`}
                onClick={() => toggleGuide('cropmarks')}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  guides.cropmarks
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Crop className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={guides.bleedGuide}
                aria-label="Bleed Guide"
                title="Bleed Guide"
                onClick={() => toggleGuide('bleedGuide')}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  guides.bleedGuide
                    ? 'bg-pink-500/20 border-pink-500/50 text-pink-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Ruler className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={guides.registrationMarks}
                aria-label="Registration Marks"
                title="Registration Marks"
                onClick={() => toggleGuide('registrationMarks')}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  guides.registrationMarks
                    ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Crosshair className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={showSmartGuides}
                aria-label="Smart Hover Guides"
                title="Smart Hover Guides (Size & Distance)"
                onClick={() => {
                  setShowSmartGuides((prev) => !prev);
                  setHoverPointMm(null);
                }}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  showSmartGuides
                    ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <SquareDashedMousePointer className="w-4 h-4" />
              </button>

              <div className="w-5 h-px bg-slate-700/80 my-0.5" aria-hidden="true" />

              <button
                type="button"
                aria-pressed={markingStyle === 'standard'}
                aria-label="Standard marking style"
                title="Marking Style: Standard"
                onClick={() => setGuides((prev) => ({ ...prev, markingStyle: 'standard' }))}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  markingStyle === 'standard'
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                  <path d="M2 6h3V3M14 6h-3V3M2 10h3v3M14 10h-3v3" />
                  <circle cx="8" cy="8" r="2.2" />
                </svg>
              </button>
              <button
                type="button"
                aria-pressed={markingStyle === 'japanese'}
                aria-label="Japanese Tombo marking style"
                title="Marking Style: Japanese (Tombo)"
                onClick={() => setGuides((prev) => ({ ...prev, markingStyle: 'japanese' }))}
                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                  markingStyle === 'japanese'
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                    : 'bg-[#0B0F17]/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
                  <path d="M2 4.5h3.5V1.5M4.5 2v3.5H1.5M14 4.5h-3.5V1.5M11.5 2v3.5h3M2 11.5h3.5v3M4.5 14v-3.5H1.5M14 11.5h-3.5v3M11.5 14v-3.5h3" />
                  <path d="M5.5 8h5M8 5.5v5" />
                </svg>
              </button>
            </div>

            <div
              ref={previewViewportRef}
              onMouseDown={(e) => {
                if (previewZoom <= 1 || e.button !== 0) return;
                const el = previewViewportRef.current;
                if (!el) return;
                panStateRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollLeft: el.scrollLeft,
                  scrollTop: el.scrollTop,
                };
                setIsPanning(true);
              }}
              onMouseMove={(e) => {
                if (!panStateRef.current.active) return;
                const el = previewViewportRef.current;
                if (!el) return;
                el.scrollLeft = panStateRef.current.scrollLeft - (e.clientX - panStateRef.current.startX);
                el.scrollTop = panStateRef.current.scrollTop - (e.clientY - panStateRef.current.startY);
              }}
              onMouseUp={() => {
                if (panStateRef.current.active) {
                  panStateRef.current.active = false;
                  setIsPanning(false);
                }
              }}
              onMouseLeave={() => {
                if (panStateRef.current.active) {
                  panStateRef.current.active = false;
                  setIsPanning(false);
                }
              }}
              className={`flex-1 min-h-0 bg-[#0B0F17] overflow-auto relative ${
                previewZoom > 1 ? (isPanning ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
              }`}
            >
              <div className="w-fit min-w-full h-fit min-h-full p-4 sm:p-6 flex items-center justify-center">
              <svg
                ref={svgCanvasRef}
                viewBox={`0 0 ${currentPlate.plateWidthMm} ${currentPlate.plateHeightMm}`}
                width={svgDisplaySize?.width}
                height={svgDisplaySize?.height}
                shapeRendering={isActualPixelActive ? 'crispEdges' : undefined}
                onMouseMove={(e) => {
                  if (!showSmartGuides || isPanning) return;
                  const svgEl = svgCanvasRef.current;
                  if (!svgEl) return;
                  const rect = svgEl.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  const xMm =
                    ((e.clientX - rect.left) / rect.width) * currentPlate.plateWidthMm;
                  const yMm =
                    ((e.clientY - rect.top) / rect.height) * currentPlate.plateHeightMm;
                  setHoverPointMm({ x: xMm, y: yMm });
                }}
                onMouseLeave={() => {
                  if (hoverPointMm) setHoverPointMm(null);
                }}
                className={`shadow-2xl overflow-visible shrink-0 ${
                  svgDisplaySize
                    ? ''
                    : expandedPreview
                      ? 'w-full max-h-[86vh]'
                      : 'w-full max-h-[82vh]'
                }`}
                role="img"
                aria-label="Paper and CTP Plate Gang-Up Preview"
              >
              <defs>
                <pattern
                  id="ctpGripperPattern"
                  width="10"
                  height="10"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="10"
                    stroke="#F59E0B"
                    strokeOpacity="0.45"
                    vectorEffect={hairlineVectorEffect}
                    strokeWidth={isActualPixelActive ? 1 : 2.5}
                  />
                </pattern>
                <pattern
                  id="paperGripperPattern"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(-45)"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="8"
                    stroke="#38BDF8"
                    strokeOpacity="0.35"
                    vectorEffect={hairlineVectorEffect}
                    strokeWidth={isActualPixelActive ? 1 : 2}
                  />
                </pattern>
              </defs>

              {/* Outer Surface: Desktop Printer Sheet, Paper Sheet, or Aluminum CTP Plate */}
              <rect
                x={0}
                y={0}
                width={currentPlate.plateWidthMm}
                height={currentPlate.plateHeightMm}
                fill={
                  dummyInfo?.isDummy
                    ? '#0D1420'
                    : targetMode === 'paper'
                      ? '#0F172A'
                      : '#162032'
                }
                stroke={
                  dummyInfo?.isDummy
                    ? '#10B981'
                    : targetMode === 'paper'
                      ? '#38BDF8'
                      : '#475569'
                }
                vectorEffect={hairlineVectorEffect}
                strokeWidth={isActualPixelActive ? 1 : dummyInfo?.isDummy ? 1.3 : 1.8}
              />

              {/* Desktop Printer Safe Margin Box */}
              {dummyInfo?.isDummy && (
                <rect
                  x={dummyInfo.desktopMarginMm}
                  y={dummyInfo.desktopMarginMm}
                  width={Math.max(10, currentPlate.plateWidthMm - dummyInfo.desktopMarginMm * 2)}
                  height={Math.max(10, currentPlate.plateHeightMm - dummyInfo.desktopMarginMm * 2)}
                  fill="none"
                  stroke="#1E293B"
                  strokeDasharray={hairlineDash(3, 3)}
                  vectorEffect={hairlineVectorEffect}
                  strokeWidth={isActualPixelActive ? 1 : 0.7}
                />
              )}

              {/* Scaled Press Plate / Sheet Frame (when Desktop Dummy Scale-to-Fit) */}
              {dummyInfo?.scaledToFit && (
                <rect
                  x={pressFrameX}
                  y={pressFrameY}
                  width={pressFrameW}
                  height={pressFrameH}
                  fill={activeSvgMode === 'paper' ? '#0F172A' : '#162032'}
                  stroke={activeSvgMode === 'paper' ? '#38BDF8' : '#64748B'}
                  vectorEffect={hairlineVectorEffect}
                  strokeWidth={isActualPixelActive ? 1 : 1.1}
                />
              )}

              {/* Centered Paper Sheet Overlay (when Paper + Plate) */}
              {activeSvgMode === 'paper-and-plate' && (
                <g>
                  <rect
                    x={currentPlate.paperXmm}
                    y={currentPlate.paperYmm}
                    width={currentPlate.paperWidthMm}
                    height={currentPlate.paperHeightMm}
                    fill="#0F172A"
                    stroke="#38BDF8"
                    strokeDasharray={hairlineDash(6, 3)}
                    vectorEffect={hairlineVectorEffect}
                    strokeWidth={isActualPixelActive ? 1 : 1.2}
                  />
                  {/* Paper Printable Area */}
                  <rect
                    x={currentPlate.paperXmm + currentPlate.paperMarginMm}
                    y={currentPlate.paperYmm + currentPlate.paperMarginMm}
                    width={Math.max(10, currentPlate.paperWidthMm - currentPlate.paperMarginMm * 2)}
                    height={Math.max(
                      10,
                      currentPlate.paperHeightMm -
                        currentPlate.paperMarginMm -
                        currentPlate.paperGripperMm,
                    )}
                    fill="none"
                    stroke="#1E293B"
                    strokeDasharray={hairlineDash(4, 4)}
                    vectorEffect={hairlineVectorEffect}
                    strokeWidth={isActualPixelActive ? 1 : 0.8}
                  />
                </g>
              )}

              {/* Single-Surface Printable Boundary (Paper Only or Plate Only) */}
              {activeSvgMode !== 'paper-and-plate' && (!dummyInfo?.isDummy || dummyInfo.scaledToFit) && (
                <rect
                  x={pressFrameX + currentPlate.marginMm}
                  y={pressFrameY + currentPlate.marginMm}
                  width={Math.max(10, pressFrameW - currentPlate.marginMm * 2)}
                  height={Math.max(
                    10,
                    pressFrameH - currentPlate.marginMm - currentPlate.gripperMm,
                  )}
                  fill="none"
                  stroke="#334155"
                  strokeDasharray={hairlineDash(4, 4)}
                  vectorEffect={hairlineVectorEffect}
                  strokeWidth={isActualPixelActive ? 1 : 0.8}
                />
              )}

              {/* Toggleable: Default CMYK Color Bars (Left & Right Vertical CMYK+Overprints, Bottom 10-Step Grayscale, Top Slug) */}
              {guides.colorGuide && (() => {
                const activeW = activeGuideRight - activeGuideLeft;
                const activeH = activeGuideBottom - activeGuideTop;
                const firstSrc = currentPlate.slots[0]?.sourcePage;
                const formLabel = currentPlate.formLabel ? ` ${currentPlate.formLabel}` : '';
                const slugText = `${firstSrc ? firstSrc.fileName : 'IMPOSED SHEET'}  ·  FORM ${currentPlate.plateNumber}/${currentPlate.totalPlates}${formLabel}  ·  ${Math.round(activeW / dummyScale)}×${Math.round(activeH / dummyScale)}MM`;

                const sideStackH =
                  DEFAULT_CMYK_SIDE_BAR_PATCHES.length * marksGeo.sideSwatchMm +
                  (DEFAULT_CMYK_SIDE_BAR_PATCHES.length - 1) * marksGeo.sideGapMm;
                const sideStartY = (activeGuideTop + activeGuideBottom) / 2 - sideStackH / 2;
                const leftBarX =
                  activeGuideLeft + marksGeo.sideCenterOffsetMm - marksGeo.sideSwatchMm / 2;
                const rightBarX =
                  activeGuideRight - marksGeo.sideCenterOffsetMm - marksGeo.sideSwatchMm / 2;

                const bottomRowW =
                  DEFAULT_GRAYSCALE_RAMP_PATCHES.length * marksGeo.bottomSwatchMm +
                  (DEFAULT_GRAYSCALE_RAMP_PATCHES.length - 1) * marksGeo.bottomGapMm;
                const bottomStartX = (activeGuideLeft + activeGuideRight) / 2 - bottomRowW / 2;
                const bottomRowY =
                  activeGuideBottom - marksGeo.bottomCenterOffsetMm - marksGeo.bottomSwatchMm / 2;

                return (
                  <g>
                    {/* Left & Right Vertical CMYK + Overprint Color Bars */}
                    {marksGeo.sideSwatchMm > 0 &&
                      DEFAULT_CMYK_SIDE_BAR_PATCHES.map((patch, idx) => {
                        const py =
                          sideStartY + idx * (marksGeo.sideSwatchMm + marksGeo.sideGapMm);
                        return (
                          <g key={`side-${idx}`}>
                            <rect
                              x={leftBarX}
                              y={py}
                              width={marksGeo.sideSwatchMm}
                              height={marksGeo.sideSwatchMm}
                              fill={patch.previewHex}
                              stroke="#64748B"
                              vectorEffect={hairlineVectorEffect}
                              strokeWidth={isActualPixelActive ? 1 : Math.max(0.2, 0.35 * dummyScale)}
                            />
                            <rect
                              x={rightBarX}
                              y={py}
                              width={marksGeo.sideSwatchMm}
                              height={marksGeo.sideSwatchMm}
                              fill={patch.previewHex}
                              stroke="#64748B"
                              vectorEffect={hairlineVectorEffect}
                              strokeWidth={isActualPixelActive ? 1 : Math.max(0.2, 0.35 * dummyScale)}
                            />
                          </g>
                        );
                      })}

                    {/* Bottom Centered 10-Step Progressive Grayscale Ramp (100% -> 10% K) */}
                    {marksGeo.bottomSwatchMm > 0 &&
                      DEFAULT_GRAYSCALE_RAMP_PATCHES.map((patch, idx) => (
                        <rect
                          key={`gray-${idx}`}
                          x={
                            bottomStartX +
                            idx * (marksGeo.bottomSwatchMm + marksGeo.bottomGapMm)
                          }
                          y={bottomRowY}
                          width={marksGeo.bottomSwatchMm}
                          height={marksGeo.bottomSwatchMm}
                          fill={patch.previewHex}
                          stroke="#64748B"
                          vectorEffect={hairlineVectorEffect}
                          strokeWidth={isActualPixelActive ? 1 : Math.max(0.2, 0.35 * dummyScale)}
                        />
                      ))}

                    {/* Top-Left Sheet Slug */}
                    {activeW >= 60 * dummyScale && (
                      <text
                        x={
                          activeGuideLeft +
                          marksGeo.cornerRegXOffsetMm +
                          marksGeo.regArmMm +
                          2.5 * dummyScale
                        }
                        y={activeGuideTop + marksGeo.topCenterOffsetMm + 0.85 * dummyScale}
                        fill="#CBD5E1"
                        fontSize={Math.max(1.5, 2.3 * dummyScale)}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {slugText}
                      </text>
                    )}
                  </g>
                );
              })()}

              {/* Imposed Slots */}
              {currentPlate.slots.map((slot) => {
                const bx = slot.xMm - slot.bleedMm;
                const by = slot.yMm - slot.bleedMm;
                const bw = slot.widthMm + slot.bleedMm * 2;
                const bh = slot.heightMm + slot.bleedMm * 2;
                const cx = slot.xMm + slot.widthMm / 2;
                const cy = slot.yMm + slot.heightMm / 2;

                const rawW =
                  slot.rotationDeg === 90 || slot.rotationDeg === 270
                    ? bh
                    : bw;
                const rawH =
                  slot.rotationDeg === 90 || slot.rotationDeg === 270
                    ? bw
                    : bh;
                const badgeScale = Math.max(0.55, dummyScale);

                return (
                  <g key={slot.slotIndex}>
                    {/* Artwork Thumbnail / Full-Res Actual Pixel View */}
                    <image
                      href={
                        actualPixelView
                          ? highResUrls[slot.sourcePage.id] || slot.sourcePage.previewDataUrl
                          : slot.sourcePage.previewDataUrl
                      }
                      x={cx - rawW / 2}
                      y={cy - rawH / 2}
                      width={rawW}
                      height={rawH}
                      preserveAspectRatio="none"
                      className={
                        isActualPixelActive
                          ? '[image-rendering:pixelated]'
                          : undefined
                      }
                      transform={
                        slot.rotationDeg !== 0
                          ? `rotate(${slot.rotationDeg} ${cx} ${cy})`
                          : undefined
                      }
                    />

                    {/* Toggleable: Bleed Guide */}
                    {guides.bleedGuide && slot.bleedMm > 0 && (
                      <rect
                        x={bx}
                        y={by}
                        width={bw}
                        height={bh}
                        fill="none"
                        stroke="#EC4899"
                        strokeDasharray={hairlineDash(3, 2)}
                        vectorEffect={hairlineVectorEffect}
                        strokeWidth={isActualPixelActive ? 1 : Math.max(0.6, 1.1 * dummyScale)}
                      />
                    )}

                    {/* Trim Perimeter */}
                    <rect
                      x={slot.xMm}
                      y={slot.yMm}
                      width={slot.widthMm}
                      height={slot.heightMm}
                      fill="none"
                      stroke="#22D3EE"
                      strokeOpacity={0.65}
                      vectorEffect={hairlineVectorEffect}
                      strokeWidth={isActualPixelActive ? 1 : Math.max(0.5, 0.9 * dummyScale)}
                    />

                    {/* Book Style Auto-Paging Badge */}
                    {slot.bookPageNumber !== undefined && (
                      <g>
                        <rect
                          x={slot.xMm + 1.5 * badgeScale}
                          y={slot.yMm + 1.5 * badgeScale}
                          width={
                            (slot.rotationDeg === 180 || slot.rotationDeg === 270 ? 34 : 20) *
                            badgeScale
                          }
                          height={11 * badgeScale}
                          rx={2 * badgeScale}
                          fill="#0B0F17"
                          fillOpacity={0.85}
                          stroke={slot.isBlank ? '#475569' : '#22D3EE'}
                          vectorEffect={hairlineVectorEffect}
                          strokeWidth={isActualPixelActive ? 1 : 0.6 * badgeScale}
                        />
                        <text
                          x={slot.xMm + 4 * badgeScale}
                          y={slot.yMm + 8.8 * badgeScale}
                          fill={slot.isBlank ? '#94A3B8' : '#67E8F9'}
                          fontSize={7 * badgeScale}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          P{slot.bookPageNumber}
                          {slot.rotationDeg === 180 || slot.rotationDeg === 270 ? ' ↻' : ''}
                        </text>
                      </g>
                    )}

                    {/* Auto Scale-Down Dummy Badge */}
                    {slot.imageScale !== undefined && slot.imageScale < 0.999 && (
                      <g>
                        <rect
                          x={slot.xMm + slot.widthMm - 26 * badgeScale}
                          y={slot.yMm + 1.5 * badgeScale}
                          width={24.5 * badgeScale}
                          height={10.5 * badgeScale}
                          rx={2 * badgeScale}
                          fill="#052E16"
                          fillOpacity={0.9}
                          stroke="#34D399"
                          vectorEffect={hairlineVectorEffect}
                          strokeWidth={isActualPixelActive ? 1 : 0.55 * badgeScale}
                        />
                        <text
                          x={slot.xMm + slot.widthMm - 13.75 * badgeScale}
                          y={slot.yMm + 8.6 * badgeScale}
                          textAnchor="middle"
                          fill="#6EE7B7"
                          fontSize={6.5 * badgeScale}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Math.round(slot.imageScale * 100)}%
                        </text>
                      </g>
                    )}

                  </g>
                );
              })}

              {/* Toggleable: Cropmarks (Standard single ticks or Japanese Double-L Kado Tombo; auto-adjusted at 0 gutter) */}
              {guides.cropmarks && cropmarkSpec.segments.length > 0 && (
                <g
                  stroke={cropmarkSpec.strokeHex}
                  strokeOpacity={cropmarkSpec.strokeOpacity}
                  strokeWidth={
                    isActualPixelActive
                      ? Math.max(0.5, cropmarkThicknessPt / 0.35)
                      : cropmarkSpec.strokeWidthMm
                  }
                >
                  {cropmarkSpec.segments.map((seg, idx) => (
                    <line
                      key={idx}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      vectorEffect={hairlineVectorEffect}
                    />
                  ))}
                </g>
              )}

              {/* Toggleable: Gripper Guide (Lead Edge of Plate and/or Paper) */}
              {guides.gripperGuide && currentPlate.gripperMm > 0 && (() => {
                const gH = currentPlate.gripperMm;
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
                const centerY = guides.colorGuide
                  ? pressFrameY +
                    pressFrameH -
                    Math.min(
                      gH - 2.2 * dummyScale,
                      Math.max(gH * 0.65, bottomBarTopMm + 3.2 * dummyScale),
                    )
                  : pressFrameY + pressFrameH - gH / 2;
                const punchR = guides.colorGuide
                  ? Math.min(3.2 * dummyScale, Math.max(1.2 * dummyScale, (gH - bottomBarTopMm) * 0.25))
                  : Math.min(4.5 * dummyScale, gH * 0.35);
                const labelY = guides.colorGuide
                  ? pressFrameY +
                    pressFrameH -
                    Math.max(gH * 0.58, Math.min(gH - 3.5 * dummyScale, Math.max(bottomBarTopMm + 2.5 * dummyScale, gH * 0.68)))
                  : pressFrameY + pressFrameH - gH * 0.32;
                const labelX = pressFrameX + Math.max(currentPlate.marginMm, cornerClearMm);
                return (
                  <g>
                    <rect
                      x={pressFrameX}
                      y={pressFrameY + pressFrameH - gH}
                      width={pressFrameW}
                      height={gH}
                      fill="url(#ctpGripperPattern)"
                      stroke="#F59E0B"
                      vectorEffect={hairlineVectorEffect}
                      strokeWidth={isActualPixelActive ? 1 : Math.max(0.6, 1.1 * dummyScale)}
                    />
                    <circle
                      cx={pressFrameX + pressFrameW / 2}
                      cy={centerY}
                      r={punchR}
                      fill="none"
                      stroke="#FBBF24"
                      vectorEffect={hairlineVectorEffect}
                      strokeWidth={isActualPixelActive ? 1 : Math.max(0.6, 1.2 * dummyScale)}
                    />
                    <line
                      x1={pressFrameX + pressFrameW / 2 - punchR * 1.5}
                      y1={centerY}
                      x2={pressFrameX + pressFrameW / 2 + punchR * 1.5}
                      y2={centerY}
                      stroke="#FBBF24"
                      vectorEffect={hairlineVectorEffect}
                      strokeWidth={isActualPixelActive ? 1 : Math.max(0.5, dummyScale)}
                    />
                    <text
                      x={labelX}
                      y={labelY}
                      fill="#FCD34D"
                      fontSize={Math.max(2.4, Math.min(4.2 * dummyScale, gH * 0.35))}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {activeSvgMode === 'paper' ? 'PAPER GRIPPER' : 'PLATE GRIPPER'} ·{' '}
                      {unit === 'in'
                        ? `${displaySmallDim(gH / dummyScale)} IN`
                        : `${Number((gH / dummyScale).toFixed(1))} MM`}
                    </text>
                  </g>
                );
              })()}

              {/* Paper Sheet Gripper Band (when Paper + Plate mode) */}
              {guides.gripperGuide &&
                activeSvgMode === 'paper-and-plate' &&
                currentPlate.paperGripperMm > 0 && (() => {
                  const pgH = currentPlate.paperGripperMm;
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
                  const pgLabelY = guides.colorGuide
                    ? currentPlate.paperYmm +
                      currentPlate.paperHeightMm -
                      Math.max(pgH * 0.58, Math.min(pgH - 3.5 * dummyScale, Math.max(bottomBarTopMm + 2.5 * dummyScale, pgH * 0.68)))
                    : currentPlate.paperYmm + currentPlate.paperHeightMm - pgH * 0.28;
                  const pgInset = Math.max(currentPlate.paperMarginMm, cornerClearMm);
                  return (
                    <g>
                      <rect
                        x={currentPlate.paperXmm}
                        y={
                          currentPlate.paperYmm +
                          currentPlate.paperHeightMm -
                          pgH
                        }
                        width={currentPlate.paperWidthMm}
                        height={pgH}
                        fill="url(#paperGripperPattern)"
                        stroke="#38BDF8"
                        strokeDasharray={hairlineDash(3, 2)}
                        vectorEffect={hairlineVectorEffect}
                        strokeWidth={isActualPixelActive ? 1 : Math.max(0.5, 0.9 * dummyScale)}
                      />
                      <text
                        x={currentPlate.paperXmm + currentPlate.paperWidthMm - pgInset}
                        y={pgLabelY}
                        textAnchor="end"
                        fill="#7DD3FC"
                        fontSize={Math.max(2.2, Math.min(3.8 * dummyScale, pgH * 0.35))}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        PAPER GRIPPER ·{' '}
                        {unit === 'in'
                          ? `${displaySmallDim(pgH / dummyScale)} IN`
                          : `${Number((pgH / dummyScale).toFixed(1))} MM`}
                      </text>
                    </g>
                  );
                })()}

              {/* Image Spacing from Gripper Clearance Guide */}
              {guides.gripperGuide && currentPlate.gripperSpacingMm > 0 && (
                <g>
                  <rect
                    x={activeGuideLeft}
                    y={currentPlate.activeGripperLineYmm - currentPlate.gripperSpacingMm}
                    width={Math.max(10, activeGuideRight - activeGuideLeft)}
                    height={currentPlate.gripperSpacingMm}
                    fill="#22D3EE"
                    fillOpacity={0.07}
                  />
                  <line
                    x1={activeGuideLeft}
                    y1={currentPlate.activeGripperLineYmm - currentPlate.gripperSpacingMm}
                    x2={activeGuideRight}
                    y2={currentPlate.activeGripperLineYmm - currentPlate.gripperSpacingMm}
                    stroke="#22D3EE"
                    strokeDasharray={hairlineDash(4, 3)}
                    vectorEffect={hairlineVectorEffect}
                    strokeWidth={isActualPixelActive ? 1 : Math.max(0.6, dummyScale)}
                  />
                  <text
                    x={activeGuideRight - activeGuideMargin - 3 * dummyScale}
                    y={
                      currentPlate.activeGripperLineYmm -
                      Math.min(currentPlate.gripperSpacingMm * 0.3, 4 * dummyScale)
                    }
                    textAnchor="end"
                    fill="#67E8F9"
                    fontSize={Math.max(3.5, 8.5 * dummyScale)}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    IMG TO GRIPPER · +
                    {unit === 'in'
                      ? `${displaySmallDim(currentPlate.gripperSpacingMm / dummyScale)} IN`
                      : `${Number((currentPlate.gripperSpacingMm / dummyScale).toFixed(1))} MM`}
                  </text>
                </g>
              )}

              {/* Toggleable: Registration Marks (8 Corner-Edge Crosshairs + Top-Left & Bottom-Right Star Targets) */}
              {guides.registrationMarks && (() => {
                const targets: [number, number][] = [
                  // Top margin (left & right)
                  [
                    activeGuideLeft + marksGeo.cornerRegXOffsetMm,
                    activeGuideTop + marksGeo.topCenterOffsetMm,
                  ],
                  [
                    activeGuideRight - marksGeo.cornerRegXOffsetMm,
                    activeGuideTop + marksGeo.topCenterOffsetMm,
                  ],
                  // Bottom margin (left & right)
                  [
                    activeGuideLeft + marksGeo.cornerRegXOffsetMm,
                    activeGuideBottom - marksGeo.bottomCenterOffsetMm,
                  ],
                  [
                    activeGuideRight - marksGeo.cornerRegXOffsetMm,
                    activeGuideBottom - marksGeo.bottomCenterOffsetMm,
                  ],
                  // Left margin (top & bottom)
                  [
                    activeGuideLeft + marksGeo.sideCenterOffsetMm,
                    activeGuideTop + marksGeo.cornerRegTopYOffsetMm,
                  ],
                  [
                    activeGuideLeft + marksGeo.sideCenterOffsetMm,
                    activeGuideBottom - marksGeo.cornerRegBottomYOffsetMm,
                  ],
                  // Right margin (top & bottom)
                  [
                    activeGuideRight - marksGeo.sideCenterOffsetMm,
                    activeGuideTop + marksGeo.cornerRegTopYOffsetMm,
                  ],
                  [
                    activeGuideRight - marksGeo.sideCenterOffsetMm,
                    activeGuideBottom - marksGeo.cornerRegBottomYOffsetMm,
                  ],
                ];
                const starCenters: [number, number][] = [
                  [
                    activeGuideLeft + marksGeo.sideCenterOffsetMm,
                    activeGuideTop + marksGeo.topCenterOffsetMm,
                  ],
                  [
                    activeGuideRight - marksGeo.sideCenterOffsetMm,
                    activeGuideBottom - marksGeo.bottomCenterOffsetMm,
                  ],
                ];
                const rOut = marksGeo.regOuterRadiusMm;
                const rIn = marksGeo.regInnerRadiusMm;
                const arm = marksGeo.regArmMm;
                const starR = marksGeo.starRadiusMm;
                const regStrokeW = isActualPixelActive ? 1 : Math.max(0.4, 0.75 * dummyScale);
                return (
                  <g>
                    <g stroke="#CBD5E1" strokeWidth={regStrokeW} fill="none">
                      {targets.map(([cx, cy], idx) => (
                        <g key={`reg-${idx}`}>
                          <circle cx={cx} cy={cy} r={rOut} vectorEffect={hairlineVectorEffect} />
                          <circle cx={cx} cy={cy} r={rIn} vectorEffect={hairlineVectorEffect} />
                          <line
                            x1={cx - arm}
                            y1={cy}
                            x2={cx + arm}
                            y2={cy}
                            vectorEffect={hairlineVectorEffect}
                          />
                          <line
                            x1={cx}
                            y1={cy - arm}
                            x2={cx}
                            y2={cy + arm}
                            vectorEffect={hairlineVectorEffect}
                          />
                        </g>
                      ))}
                    </g>

                    {/* Top-Left & Bottom-Right Siemens Star Targets */}
                    {starCenters.map(([sx, sy], sIdx) => (
                      <g key={`star-${sIdx}`}>
                        <circle
                          cx={sx}
                          cy={sy}
                          r={starR}
                          fill="#E2E8F0"
                          stroke="#94A3B8"
                          strokeWidth={regStrokeW}
                          vectorEffect={hairlineVectorEffect}
                        />
                        {Array.from({ length: 12 }, (_, wIdx) => {
                          const a1 = (wIdx * Math.PI) / 6;
                          const a2 = a1 + Math.PI / 12;
                          const x1 = sx + starR * Math.cos(a1);
                          const y1 = sy + starR * Math.sin(a1);
                          const x2 = sx + starR * Math.cos(a2);
                          const y2 = sy + starR * Math.sin(a2);
                          return (
                            <path
                              key={wIdx}
                              d={`M ${sx} ${sy} L ${x1} ${y1} A ${starR} ${starR} 0 0 1 ${x2} ${y2} Z`}
                              fill="#0F172A"
                            />
                          );
                        })}
                      </g>
                    ))}
                  </g>
                );
              })()}

              {/* Japanese Sheet Tombo Marks (4 Center Crosshairs + 4 Outer Corner Pocket L-Marks) */}
              {markingStyle === 'japanese' &&
                (guides.registrationMarks || guides.cropmarks) &&
                (() => {
                  const midX = (activeGuideLeft + activeGuideRight) / 2;
                  const midY = (activeGuideTop + activeGuideBottom) / 2;
                  const barHalf = marksGeo.tomboBarSpanMm / 2;
                  const stemHalf = marksGeo.tomboStemSpanMm / 2;
                  const topCy = activeGuideTop + marksGeo.tomboTopCenterYOffsetMm;
                  const botCy = activeGuideBottom - marksGeo.tomboBottomCenterYOffsetMm;
                  const leftCx = activeGuideLeft + marksGeo.tomboSideCenterXOffsetMm;
                  const rightCx = activeGuideRight - marksGeo.tomboSideCenterXOffsetMm;
                  const cL = marksGeo.cornerLOffsetMm;
                  const edgePad = 1.2 * dummyScale;
                  const strokeW = isActualPixelActive ? 1 : Math.max(0.45, 0.8 * dummyScale);

                  const segs: [number, number, number, number][] = [
                    // Top-Center Tombo
                    [midX - barHalf, topCy, midX + barHalf, topCy],
                    [midX, topCy - stemHalf, midX, topCy + stemHalf],
                    // Bottom-Center Tombo
                    [midX - barHalf, botCy, midX + barHalf, botCy],
                    [midX, botCy - stemHalf, midX, botCy + stemHalf],
                    // Left-Center Tombo
                    [leftCx, midY - barHalf, leftCx, midY + barHalf],
                    [leftCx - stemHalf, midY, leftCx + stemHalf, midY],
                    // Right-Center Tombo
                    [rightCx, midY - barHalf, rightCx, midY + barHalf],
                    [rightCx - stemHalf, midY, rightCx + stemHalf, midY],
                  ];

                  if (guides.cropmarks) {
                    segs.push(
                      // Top-Left corner pocket
                      [activeGuideLeft + edgePad, activeGuideTop + cL, activeGuideLeft + cL, activeGuideTop + cL],
                      [activeGuideLeft + cL, activeGuideTop + edgePad, activeGuideLeft + cL, activeGuideTop + cL],
                      // Top-Right corner pocket
                      [activeGuideRight - cL, activeGuideTop + cL, activeGuideRight - edgePad, activeGuideTop + cL],
                      [activeGuideRight - cL, activeGuideTop + edgePad, activeGuideRight - cL, activeGuideTop + cL],
                      // Bottom-Left corner pocket
                      [activeGuideLeft + edgePad, activeGuideBottom - cL, activeGuideLeft + cL, activeGuideBottom - cL],
                      [activeGuideLeft + cL, activeGuideBottom - cL, activeGuideLeft + cL, activeGuideBottom - edgePad],
                      // Bottom-Right corner pocket
                      [activeGuideRight - cL, activeGuideBottom - cL, activeGuideRight - edgePad, activeGuideBottom - cL],
                      [activeGuideRight - cL, activeGuideBottom - cL, activeGuideRight - cL, activeGuideBottom - edgePad],
                    );
                  }

                  return (
                    <g stroke="#E2E8F0" strokeWidth={strokeW} fill="none">
                      {segs.map(([x1, y1, x2, y2], idx) => (
                        <line
                          key={`tombo-${idx}`}
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          vectorEffect={hairlineVectorEffect}
                        />
                      ))}
                    </g>
                  );
                })()}

              {/* Desktop Dummy Footer Slug */}
              {dummyInfo?.isDummy && (
                <text
                  x={dummyInfo.desktopMarginMm + 2}
                  y={currentPlate.plateHeightMm - dummyInfo.desktopMarginMm - 1.2}
                  fill="#34D399"
                  fontSize={4.2}
                  fontFamily="JetBrains Mono, monospace"
                >
                  DESKTOP DUMMY · {dummyInfo.sheetLabel.toUpperCase()} ·{' '}
                  {dummyInfo.scaledToFit
                    ? dummyInfo.scaleFactor >= 0.999
                      ? `100% (1:1) · PRESS ${Math.round(dummyInfo.origWidthMm)}×${Math.round(dummyInfo.origHeightMm)}MM`
                      : `${(dummyInfo.scaleFactor * 100).toFixed(1)}% SCALE · PRESS ${Math.round(dummyInfo.origWidthMm)}×${Math.round(dummyInfo.origHeightMm)}MM`
                    : `1:1 DIRECT (${Math.round(currentPlate.plateWidthMm)}×${Math.round(currentPlate.plateHeightMm)}MM)`}{' '}
                  · FORM {currentPlate.plateNumber}/{currentPlate.totalPlates}
                </text>
              )}
              {/* Work & Turn Center Axis Overlay (L <-> R Turn, Same Gripper) */}
              {currentPlate.workAndTurnAxisXmm !== undefined && (() => {
                const axisX = currentPlate.workAndTurnAxisXmm;
                const topY = activeGuideTop + activeGuideMargin;
                const botY = currentPlate.activeGripperLineYmm;
                const tagW = 116 * invSvgScale;
                const tagH = 14 * invSvgScale;
                const tagY = Math.min(
                  botY - tagH - 4 * invSvgScale,
                  topY + 10 * invSvgScale,
                );
                return (
                  <g pointerEvents="none">
                    <line
                      x1={axisX}
                      y1={activeGuideTop}
                      x2={axisX}
                      y2={activeGuideBottom}
                      stroke="#F59E0B"
                      strokeOpacity={0.85}
                      strokeDasharray={hairlineDash(5, 3)}
                      vectorEffect={hairlineVectorEffect}
                      strokeWidth={isActualPixelActive ? 1.2 : Math.max(0.7, 1.1 * dummyScale)}
                    />
                    <rect
                      x={axisX - tagW / 2}
                      y={tagY}
                      width={tagW}
                      height={tagH}
                      rx={3 * invSvgScale}
                      fill="#0B0F17"
                      fillOpacity={0.92}
                      stroke="#F59E0B"
                      strokeWidth={0.85 * invSvgScale}
                    />
                    <text
                      x={axisX}
                      y={tagY + tagH / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FCD34D"
                      fontSize={8.5 * invSvgScale}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      WORK & TURN · L↔R
                    </text>
                  </g>
                );
              })()}

              {/* Interactive Live-Edit Per-Gutter Handles */}
              {showGutterHandles && activePlateGutters.length > 0 && (
                <g>
                  {activePlateGutters.map((g) => {
                    const isSelected = selectedGutterIdSet.has(g.id);
                    const isX = g.axis === 'x';
                    const midX = g.xMm + g.widthMm / 2;
                    const midY = g.yMm + g.heightMm / 2;
                    const minHitMm = 14 * invSvgScale;
                    const hitW = isX ? Math.max(g.widthMm, minHitMm) : g.widthMm;
                    const hitH = isX ? g.heightMm : Math.max(g.heightMm, minHitMm);
                    const hitX = isX ? midX - hitW / 2 : g.xMm;
                    const hitY = isX ? g.yMm : midY - hitH / 2;

                    const labelStr = `${formatGuideMeasure(g.sizeMm, unit === 'in')}${g.isCustom ? '*' : ''}`;
                    const badgeW = Math.max(24 * invSvgScale, (labelStr.length * 6.2 + 12) * invSvgScale);
                    const badgeH = 15 * invSvgScale;
                    const strokeColor = isSelected
                      ? '#22D3EE'
                      : g.isCustom
                        ? '#F59E0B'
                        : '#64748B';
                    const textColor = isSelected
                      ? '#67E8F9'
                      : g.isCustom
                        ? '#FCD34D'
                        : '#CBD5E1';

                    return (
                      <g
                        key={g.id}
                        className="cursor-pointer"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectGutter(g.id, e.shiftKey || e.ctrlKey || e.metaKey);
                        }}
                      >
                        <rect
                          x={hitX}
                          y={hitY}
                          width={Math.max(0.5, hitW)}
                          height={Math.max(0.5, hitH)}
                          fill={
                            isSelected
                              ? '#22D3EE'
                              : g.isCustom
                                ? '#F59E0B'
                                : '#38BDF8'
                          }
                          fillOpacity={isSelected ? 0.16 : g.isCustom ? 0.08 : 0.03}
                        />
                        {isX ? (
                          <line
                            x1={midX}
                            y1={g.yMm}
                            x2={midX}
                            y2={g.yMm + g.heightMm}
                            stroke={strokeColor}
                            strokeOpacity={isSelected || g.isCustom ? 0.9 : 0.45}
                            strokeDasharray={`${3 * invSvgScale} ${2 * invSvgScale}`}
                            strokeWidth={(isSelected ? 1.4 : 0.9) * invSvgScale}
                          />
                        ) : (
                          <line
                            x1={g.xMm}
                            y1={midY}
                            x2={g.xMm + g.widthMm}
                            y2={midY}
                            stroke={strokeColor}
                            strokeOpacity={isSelected || g.isCustom ? 0.9 : 0.45}
                            strokeDasharray={`${3 * invSvgScale} ${2 * invSvgScale}`}
                            strokeWidth={(isSelected ? 1.4 : 0.9) * invSvgScale}
                          />
                        )}
                        <rect
                          x={midX - badgeW / 2}
                          y={midY - badgeH / 2}
                          width={badgeW}
                          height={badgeH}
                          rx={3.5 * invSvgScale}
                          fill="#0B0F17"
                          fillOpacity={0.92}
                          stroke={strokeColor}
                          strokeWidth={(isSelected ? 1.3 : 0.9) * invSvgScale}
                        />
                        <text
                          x={midX}
                          y={midY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={textColor}
                          fontSize={9.5 * invSvgScale}
                          fontWeight={isSelected || g.isCustom ? 700 : 500}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {labelStr}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Interactive Hover Smart Guides (Size & 4-Way Distances) */}
              {smartGuides && (() => {
                const capHalf = 4 * invSvgScale;
                const lineStroke = 1.25 * invSvgScale;
                const fontSize = 10 * invSvgScale;
                const pillH = 16 * invSvgScale;

                const renderPill = (
                  key: string,
                  text: string,
                  cx: number,
                  cy: number,
                  accent: string,
                  rotateDeg = 0,
                ) => {
                  const pillW = Math.max(20 * invSvgScale, (text.length * 6.2 + 10) * invSvgScale);
                  const clampedX = Math.max(
                    pillW / 2 + 2 * invSvgScale,
                    Math.min(currentPlate.plateWidthMm - pillW / 2 - 2 * invSvgScale, cx),
                  );
                  const clampedY = Math.max(
                    pillH / 2 + 2 * invSvgScale,
                    Math.min(currentPlate.plateHeightMm - pillH / 2 - 2 * invSvgScale, cy),
                  );
                  return (
                    <g
                      key={key}
                      transform={
                        rotateDeg !== 0
                          ? `rotate(${rotateDeg} ${clampedX} ${clampedY})`
                          : undefined
                      }
                    >
                      <rect
                        x={clampedX - pillW / 2}
                        y={clampedY - pillH / 2}
                        width={pillW}
                        height={pillH}
                        rx={3 * invSvgScale}
                        fill="#0B0F17"
                        fillOpacity={0.94}
                        stroke={accent}
                        strokeWidth={0.9 * invSvgScale}
                      />
                      <text
                        x={clampedX}
                        y={clampedY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={accent}
                        fontSize={fontSize}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {text}
                      </text>
                    </g>
                  );
                };

                const hSlot = smartGuides.hoveredSlot;
                if (hSlot) {
                  const slotPxW = hSlot.widthMm * svgPxPerMm;
                  const slotPxH = hSlot.heightMm * svgPxPerMm;
                  const showInsideW = slotPxW >= 70 && slotPxH >= 50;
                  const showInsideH = slotPxW >= 54 && slotPxH >= 90;
                  const sizeComboText = `${formatGuideMeasure(hSlot.widthMm, false)} × ${formatGuideMeasure(hSlot.heightMm, true)}`;

                  return (
                    <g pointerEvents="none">
                      {/* Bleed & Trim Highlight */}
                      {hSlot.bleedMm > 0 && (
                        <rect
                          x={hSlot.xMm - hSlot.bleedMm}
                          y={hSlot.yMm - hSlot.bleedMm}
                          width={hSlot.widthMm + hSlot.bleedMm * 2}
                          height={hSlot.heightMm + hSlot.bleedMm * 2}
                          fill="none"
                          stroke="#F472B6"
                          strokeOpacity={0.75}
                          strokeDasharray={`${3 * invSvgScale} ${2 * invSvgScale}`}
                          strokeWidth={1 * invSvgScale}
                        />
                      )}
                      <rect
                        x={hSlot.xMm}
                        y={hSlot.yMm}
                        width={hSlot.widthMm}
                        height={hSlot.heightMm}
                        fill="#38BDF8"
                        fillOpacity={0.08}
                        stroke="#38BDF8"
                        strokeWidth={1.6 * invSvgScale}
                      />

                      {/* Width Dimension Bracket (Cyan) */}
                      {showInsideW && (() => {
                        const dimY = hSlot.yMm + hSlot.heightMm - 11 * invSvgScale;
                        const xStart = hSlot.xMm + 2 * invSvgScale;
                        const xEnd = hSlot.xMm + hSlot.widthMm - 2 * invSvgScale;
                        return (
                          <g>
                            <line
                              x1={xStart}
                              y1={dimY}
                              x2={xEnd}
                              y2={dimY}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            <line
                              x1={xStart}
                              y1={dimY - capHalf}
                              x2={xStart}
                              y2={dimY + capHalf}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            <line
                              x1={xEnd}
                              y1={dimY - capHalf}
                              x2={xEnd}
                              y2={dimY + capHalf}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            {renderPill(
                              'w-pill',
                              `W ${formatGuideMeasure(hSlot.widthMm)}`,
                              (hSlot.xMm + hSlot.xMm + hSlot.widthMm) / 2,
                              dimY,
                              '#38BDF8',
                            )}
                          </g>
                        );
                      })()}

                      {/* Height Dimension Bracket (Cyan, Rotated -90deg CAD style) */}
                      {showInsideH && (() => {
                        const dimX = hSlot.xMm + 11 * invSvgScale;
                        const yStart = hSlot.yMm + 2 * invSvgScale;
                        const yEnd = hSlot.yMm + hSlot.heightMm - 2 * invSvgScale;
                        return (
                          <g>
                            <line
                              x1={dimX}
                              y1={yStart}
                              x2={dimX}
                              y2={yEnd}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            <line
                              x1={dimX - capHalf}
                              y1={yStart}
                              x2={dimX + capHalf}
                              y2={yStart}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            <line
                              x1={dimX - capHalf}
                              y1={yEnd}
                              x2={dimX + capHalf}
                              y2={yEnd}
                              stroke="#38BDF8"
                              strokeWidth={lineStroke}
                            />
                            {renderPill(
                              'h-pill',
                              `H ${formatGuideMeasure(hSlot.heightMm)}`,
                              dimX,
                              (hSlot.yMm + hSlot.yMm + hSlot.heightMm) / 2,
                              '#38BDF8',
                              -90,
                            )}
                          </g>
                        );
                      })()}

                      {/* Compact Size Badge fallback when slot is small on screen */}
                      {(!showInsideW || !showInsideH) &&
                        renderPill(
                          'size-pill',
                          sizeComboText,
                          hSlot.xMm + hSlot.widthMm / 2,
                          hSlot.yMm >= 22 * invSvgScale
                            ? hSlot.yMm - 11 * invSvgScale
                            : hSlot.yMm + hSlot.heightMm + 11 * invSvgScale,
                          '#38BDF8',
                        )}

                      {/* 4-Way Distance Smart Guide Lines (Rose-Coral) */}
                      {smartGuides.distances.map((d) => {
                        const isH = d.dir === 'left' || d.dir === 'right';
                        const distLenMm = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
                        const distPx = distLenMm * svgPxPerMm;
                        const labelText = formatGuideMeasure(d.distanceMm);
                        const neededPx = labelText.length * 6.2 + 16;
                        const mx = (d.x1 + d.x2) / 2;
                        const my = (d.y1 + d.y2) / 2;

                        if (distLenMm < 0.05) {
                          const pillCx = isH ? mx : mx + 18 * invSvgScale;
                          const pillCy = isH ? my - 13 * invSvgScale : my;
                          return (
                            <g key={d.dir}>
                              <circle
                                cx={mx}
                                cy={my}
                                r={2.5 * invSvgScale}
                                fill="#FB7185"
                              />
                              <line
                                x1={mx}
                                y1={my}
                                x2={pillCx}
                                y2={pillCy}
                                stroke="#FB7185"
                                strokeOpacity={0.7}
                                strokeWidth={0.85 * invSvgScale}
                              />
                              {renderPill(`dist-${d.dir}`, '0', pillCx, pillCy, '#FB7185')}
                            </g>
                          );
                        }

                        const fitsInline = isH ? distPx >= neededPx : distPx >= 24;
                        const offsetPillX = isH
                          ? mx
                          : mx + (d.x1 < currentPlate.plateWidthMm * 0.85 ? 24 * invSvgScale : -24 * invSvgScale);
                        const offsetPillY = isH
                          ? my + (my > 22 * invSvgScale ? -14 * invSvgScale : 14 * invSvgScale)
                          : my;

                        return (
                          <g key={d.dir}>
                            <line
                              x1={d.x1}
                              y1={d.y1}
                              x2={d.x2}
                              y2={d.y2}
                              stroke="#FB7185"
                              strokeWidth={lineStroke}
                            />
                            {isH ? (
                              <>
                                <line
                                  x1={d.x1}
                                  y1={d.y1 - capHalf}
                                  x2={d.x1}
                                  y2={d.y1 + capHalf}
                                  stroke="#FB7185"
                                  strokeWidth={lineStroke}
                                />
                                <line
                                  x1={d.x2}
                                  y1={d.y2 - capHalf}
                                  x2={d.x2}
                                  y2={d.y2 + capHalf}
                                  stroke="#FB7185"
                                  strokeWidth={lineStroke}
                                />
                              </>
                            ) : (
                              <>
                                <line
                                  x1={d.x1 - capHalf}
                                  y1={d.y1}
                                  x2={d.x1 + capHalf}
                                  y2={d.y1}
                                  stroke="#FB7185"
                                  strokeWidth={lineStroke}
                                />
                                <line
                                  x1={d.x2 - capHalf}
                                  y1={d.y2}
                                  x2={d.x2 + capHalf}
                                  y2={d.y2}
                                  stroke="#FB7185"
                                  strokeWidth={lineStroke}
                                />
                              </>
                            )}
                            {!fitsInline && (
                              <line
                                x1={mx}
                                y1={my}
                                x2={offsetPillX}
                                y2={offsetPillY}
                                stroke="#FB7185"
                                strokeOpacity={0.75}
                                strokeWidth={0.85 * invSvgScale}
                              />
                            )}
                            {renderPill(
                              `dist-${d.dir}`,
                              labelText,
                              fitsInline ? mx : offsetPillX,
                              fitsInline ? my : offsetPillY,
                              '#FB7185',
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                }

                // Empty Canvas Cursor Crosshair Distance Guides
                return (
                  <g pointerEvents="none">
                    {smartGuides.distances.map((d) => {
                      const isH = d.dir === 'left' || d.dir === 'right';
                      const distLenMm = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
                      const distPx = distLenMm * svgPxPerMm;
                      if (distLenMm < 0.1) return null;
                      const mx = (d.x1 + d.x2) / 2;
                      const my = (d.y1 + d.y2) / 2;
                      const labelText = formatGuideMeasure(d.distanceMm);
                      const showPill = isH ? distPx >= labelText.length * 6.2 + 16 : distPx >= 28;
                      return (
                        <g key={d.dir}>
                          <line
                            x1={d.x1}
                            y1={d.y1}
                            x2={d.x2}
                            y2={d.y2}
                            stroke="#94A3B8"
                            strokeOpacity={0.8}
                            strokeDasharray={`${4 * invSvgScale} ${3 * invSvgScale}`}
                            strokeWidth={1 * invSvgScale}
                          />
                          {isH ? (
                            <line
                              x1={d.dir === 'left' ? d.x1 : d.x2}
                              y1={d.y1 - capHalf}
                              x2={d.dir === 'left' ? d.x1 : d.x2}
                              y2={d.y1 + capHalf}
                              stroke="#94A3B8"
                              strokeWidth={lineStroke}
                            />
                          ) : (
                            <line
                              x1={d.x1 - capHalf}
                              y1={d.dir === 'top' ? d.y1 : d.y2}
                              x2={d.x1 + capHalf}
                              y2={d.dir === 'top' ? d.y1 : d.y2}
                              stroke="#94A3B8"
                              strokeWidth={lineStroke}
                            />
                          )}
                          {showPill &&
                            renderPill(`ray-${d.dir}`, labelText, mx, my, '#CBD5E1')}
                        </g>
                      );
                    })}
                    <circle
                      cx={smartGuides.cursorXmm}
                      cy={smartGuides.cursorYmm}
                      r={2.5 * invSvgScale}
                      fill="none"
                      stroke="#CBD5E1"
                      strokeWidth={1 * invSvgScale}
                    />
                  </g>
                );
              })()}
              </svg>
              </div>
            </div>

            {/* Live Floating Per-Gutter / Batch Inline Editor HUD */}
            {activeEditingGutter && (() => {
              const isMulti = selectedGutters.length > 1;
              const gIdx = activePlateGutters.findIndex((g) => g.id === activeEditingGutter.id);
              const prevGutter = !isMulti && gIdx > 0 ? activePlateGutters[gIdx - 1] : null;
              const nextGutter =
                !isMulti && gIdx >= 0 && gIdx < activePlateGutters.length - 1
                  ? activePlateGutters[gIdx + 1]
                  : null;
              const stepMm = unit === 'in' ? 1.5875 : 0.5;
              const anySelectedCustom = selectedGutters.some((g) => g.isCustom);
              return (
                <div
                  key="live-gutter-hud"
                  role="dialog"
                  aria-label={
                    isMulti
                      ? `Edit ${selectedGutters.length} selected gutters`
                      : `Edit ${activeEditingGutter.label}`
                  }
                  className="absolute top-3.5 left-4 z-20 w-80 rounded-xl bg-[#131A26]/95 backdrop-blur-md border border-cyan-500/60 shadow-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5 truncate">
                        <Columns3 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate">
                          {isMulti
                            ? `${selectedGutters.length} Gutters Selected`
                            : activeEditingGutter.label}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5 truncate">
                        {isMulti
                          ? selectedAreMixed
                            ? `Mixed sizes · Enter sets all · Min max-fit ${displaySmallDim(selectedMinMaxFitMm)} ${unit}`
                            : `Uniform ${displaySmallDim(activeEditingGutter.sizeMm)} ${unit} · Max fit ${displaySmallDim(selectedMinMaxFitMm)} ${unit}`
                          : `${activeEditingGutter.axis === 'x' ? 'Horizontal gap' : 'Vertical gap'} · Max fit ${displaySmallDim(activeEditingGutter.maxFitMm)} ${unit}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!isMulti && (
                        <>
                          <button
                            type="button"
                            disabled={!prevGutter}
                            onClick={() => prevGutter && setSelectedGutterIds([prevGutter.id])}
                            title="Previous gutter"
                            aria-label="Previous gutter"
                            className="p-1 rounded bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!nextGutter}
                            onClick={() => nextGutter && setSelectedGutterIds([nextGutter.id])}
                            title="Next gutter"
                            aria-label="Next gutter"
                            className="p-1 rounded bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={clearGutterSelection}
                        title="Close gutter editor (Esc)"
                        aria-label="Close gutter editor"
                        className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {activePlateGutters.length > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          aria-pressed={multiSelectGuttersMode}
                          onClick={() => setMultiSelectGuttersMode((v) => !v)}
                          title="Keep adding/removing gutters when clicking handles (or Shift/Ctrl+Click)"
                          className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            multiSelectGuttersMode
                              ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300'
                              : 'bg-[#0B0F17] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          {multiSelectGuttersMode ? 'Multi: On' : '+ Multi'}
                        </button>
                        <button
                          type="button"
                          onClick={selectAllGutters}
                          className="px-2 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                        >
                          All ({activePlateGutters.length})
                        </button>
                        {hasBothGutterAxes && (
                          <>
                            <button
                              type="button"
                              onClick={() => selectGuttersByAxis('x')}
                              className="px-2 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              Cols
                            </button>
                            <button
                              type="button"
                              onClick={() => selectGuttersByAxis('y')}
                              className="px-2 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-[10px] text-slate-300 hover:text-cyan-300 hover:border-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              Rows
                            </button>
                          </>
                        )}
                      </div>
                      {isMulti && (
                        <button
                          type="button"
                          onClick={() => setSelectedGutterIds([activeEditingGutter.id])}
                          className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          Single
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustSelectedGuttersByDeltaMm(-stepMm)}
                      title={isMulti ? 'Decrease all selected gutters' : 'Decrease gutter'}
                      aria-label={isMulti ? 'Decrease all selected gutters' : 'Decrease gutter'}
                      className="p-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <DimensionInput
                        valueMm={activeEditingGutter.sizeMm}
                        unit={unit}
                        decimals={unit === 'in' ? 3 : 1}
                        minMm={0}
                        maxMm={Math.max(60, isMulti ? selectedMinMaxFitMm : activeEditingGutter.maxFitMm)}
                        step={unit === 'in' ? 0.0625 : 0.5}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            e.preventDefault();
                            clearGutterSelection();
                          }
                        }}
                        ariaLabel={
                          isMulti
                            ? `Live size for ${selectedGutters.length} selected gutters (${unit})`
                            : `Live size for ${activeEditingGutter.label} (${unit})`
                        }
                        onCommitMm={updateSelectedGuttersMm}
                        className="w-full bg-[#0B0F17] border border-cyan-500/50 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 text-center focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => adjustSelectedGuttersByDeltaMm(stepMm)}
                      title={isMulti ? 'Increase all selected gutters' : 'Increase gutter'}
                      aria-label={isMulti ? 'Increase all selected gutters' : 'Increase gutter'}
                      className="p-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">{unit}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => updateSelectedGuttersMm(0)}
                      className="px-2.5 py-1 rounded-md bg-[#0B0F17] border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
                    >
                      Zero (0)
                    </button>
                    <div className="flex items-center gap-1.5">
                      {anySelectedCustom && (
                        <button
                          type="button"
                          onClick={resetSelectedGutters}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B0F17] border border-amber-500/40 text-[11px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={clearGutterSelection}
                        className="px-3 py-1 rounded-md bg-cyan-500 text-slate-950 text-[11px] font-semibold hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Live Hover Smart Guide Readout Strip */}
            {smartGuides && (
              <div className="absolute bottom-3 left-4 z-10 pointer-events-none flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 rounded-lg bg-[#131A26]/95 backdrop-blur-md border border-slate-700/80 shadow-xl text-[11px] font-mono tabular-nums text-slate-300">
                {smartGuides.hoveredSlot ? (
                  <>
                    <span className="font-semibold text-sky-300">
                      Slot #{smartGuides.hoveredSlot.slotIndex}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span>
                      Size{' '}
                      <span className="text-slate-100 font-semibold">
                        {formatGuideMeasure(smartGuides.hoveredSlot.widthMm, false)} ×{' '}
                        {formatGuideMeasure(smartGuides.hoveredSlot.heightMm)}
                      </span>
                      {smartGuides.hoveredSlot.bleedMm > 0 && (
                        <span className="text-pink-300 ml-1.5">
                          +{formatGuideMeasure(smartGuides.hoveredSlot.bleedMm)} bleed
                        </span>
                      )}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      X {formatGuideMeasure(smartGuides.posFromLeftMm, false)} · Y{' '}
                      {formatGuideMeasure(smartGuides.posFromTopMm)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-200">Cursor</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-300">
                      X {formatGuideMeasure(smartGuides.posFromLeftMm, false)} · Y{' '}
                      {formatGuideMeasure(smartGuides.posFromTopMm)}
                    </span>
                  </>
                )}
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-rose-300 flex items-center gap-2">
                  <span>← {formatGuideMeasure(smartGuides.distances[0].distanceMm, false)}</span>
                  <span>→ {formatGuideMeasure(smartGuides.distances[1].distanceMm, false)}</span>
                  <span>↑ {formatGuideMeasure(smartGuides.distances[2].distanceMm, false)}</span>
                  <span>
                    ↓ {formatGuideMeasure(smartGuides.distances[3].distanceMm)}
                    {smartGuides.distances[3].targetKind === 'gripper' ? ' (grip)' : ''}
                  </span>
                </span>
              </div>
            )}

            {isPreviewDragging && (
              <div className="absolute inset-4 pointer-events-none z-20 rounded-xl border-2 border-dashed border-cyan-400 bg-[#0B0F17]/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-center px-6">
                <FileUp className="w-8 h-8 text-cyan-400" />
                <div className="text-sm font-semibold text-slate-100">
                  Drop PDF or TIF/TIFF files onto canvas
                </div>
                <div className="text-xs text-slate-400">
                  Pages will be added directly to your imposition queue
                </div>
              </div>
            )}
          </div>
      </section>
    </div>
  );
};
