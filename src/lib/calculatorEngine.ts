import {
  CalculatorInput,
  CostBreakdown,
  ImposedTile,
  ImpositionResult,
  PaperStock,
  QuantityTierRow,
} from '../types/prepress';

export const MM_PER_INCH = 25.4;

export function toMm(val: number, unit: 'mm' | 'in'): number {
  return unit === 'in' ? val * MM_PER_INCH : val;
}

export function fromMm(mm: number, unit: 'mm' | 'in'): number {
  return unit === 'in' ? mm / MM_PER_INCH : mm;
}

export function computeImposition(
  input: Pick<CalculatorInput, 'trimWidthMm' | 'trimHeightMm' | 'bleedMm' | 'gutterMm' | 'grainLock'>,
  stock: PaperStock,
): ImpositionResult {
  const printableWidthMm = Math.max(10, stock.sheetWidthMm - stock.marginMm * 2);
  const printableHeightMm = Math.max(10, stock.sheetHeightMm - stock.gripperMm - stock.marginMm);

  const cellW_0 = input.trimWidthMm + input.bleedMm * 2;
  const cellH_0 = input.trimHeightMm + input.bleedMm * 2;
  const cellW_90 = input.trimHeightMm + input.bleedMm * 2;
  const cellH_90 = input.trimWidthMm + input.bleedMm * 2;

  const fitCols = (avail: number, cell: number, gutter: number) => {
    if (cell > avail) return 0;
    return Math.floor((avail + gutter) / (cell + gutter));
  };

  const cols0 = fitCols(printableWidthMm, cellW_0, input.gutterMm);
  const rows0 = fitCols(printableHeightMm, cellH_0, input.gutterMm);
  const ups0 = cols0 * rows0;

  const cols90 = fitCols(printableWidthMm, cellW_90, input.gutterMm);
  const rows90 = fitCols(printableHeightMm, cellH_90, input.gutterMm);
  const ups90 = cols90 * rows90;

  let useRotated = false;
  if (input.grainLock === 'auto') {
    useRotated = ups90 > ups0;
  } else if (input.grainLock === 'long') {
    // Align piece height along sheet's longer axis
    const sheetLongIsHeight = stock.sheetHeightMm >= stock.sheetWidthMm;
    const pieceLongIsHeight = input.trimHeightMm >= input.trimWidthMm;
    useRotated = sheetLongIsHeight !== pieceLongIsHeight;
    if ((useRotated ? ups90 : ups0) === 0 && (useRotated ? ups0 : ups90) > 0) {
      useRotated = !useRotated;
    }
  } else if (input.grainLock === 'short') {
    const sheetLongIsHeight = stock.sheetHeightMm >= stock.sheetWidthMm;
    const pieceLongIsHeight = input.trimHeightMm >= input.trimWidthMm;
    useRotated = sheetLongIsHeight === pieceLongIsHeight;
    if ((useRotated ? ups90 : ups0) === 0 && (useRotated ? ups0 : ups90) > 0) {
      useRotated = !useRotated;
    }
  }

  const cols = useRotated ? cols90 : cols0;
  const rows = useRotated ? rows90 : rows0;
  const upsPerSheet = Math.max(0, cols * rows);
  const tileWidthMm = useRotated ? input.trimHeightMm : input.trimWidthMm;
  const tileHeightMm = useRotated ? input.trimWidthMm : input.trimHeightMm;
  const stepX = tileWidthMm + input.bleedMm * 2 + input.gutterMm;
  const stepY = tileHeightMm + input.bleedMm * 2 + input.gutterMm;

  const gridTotalW = cols > 0 ? cols * (tileWidthMm + input.bleedMm * 2) + (cols - 1) * input.gutterMm : 0;
  const gridTotalH = rows > 0 ? rows * (tileHeightMm + input.bleedMm * 2) + (rows - 1) * input.gutterMm : 0;

  // Center grid inside printable area above gripper edge
  const startX = stock.marginMm + Math.max(0, (printableWidthMm - gridTotalW) / 2) + input.bleedMm;
  const startY = stock.marginMm + Math.max(0, (printableHeightMm - gridTotalH) / 2) + input.bleedMm;

  const tiles: ImposedTile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push({
        col: c,
        row: r,
        xMm: startX + c * stepX,
        yMm: startY + r * stepY,
        widthMm: tileWidthMm,
        heightMm: tileHeightMm,
        bleedMm: input.bleedMm,
        rotated: useRotated,
      });
    }
  }

  const sheetArea = stock.sheetWidthMm * stock.sheetHeightMm;
  const usedTrimArea = upsPerSheet * (input.trimWidthMm * input.trimHeightMm);
  const utilizationPct = sheetArea > 0 ? Math.min(100, (usedTrimArea / sheetArea) * 100) : 0;
  const wasteAreaPct = Math.max(0, 100 - utilizationPct);

  const sheetLongIsHeight = stock.sheetHeightMm >= stock.sheetWidthMm;
  const placedLongIsHeight = tileHeightMm >= tileWidthMm;
  const grainAligned =
    stock.grainDirection === 'long'
      ? sheetLongIsHeight === placedLongIsHeight
      : sheetLongIsHeight !== placedLongIsHeight;

  return {
    orientation: useRotated ? 'landscape' : 'portrait',
    cols,
    rows,
    upsPerSheet,
    tileWidthMm,
    tileHeightMm,
    printableWidthMm,
    printableHeightMm,
    utilizationPct,
    wasteAreaPct,
    grainAligned,
    tiles,
  };
}

export function computeProductionCost(
  input: CalculatorInput,
  stock: PaperStock,
  imposition: ImpositionResult,
): CostBreakdown {
  const safeUps = Math.max(1, imposition.upsPerSheet);
  const effectivePages = input.sides === '4/4' ? Math.max(1, Math.ceil(input.pageCount / 2)) : input.pageCount;
  // Number of press forms needed (1 form when pageCount fits on 1 side or 2 sides of sheet, otherwise multi-signature)
  const formsCount = Math.max(1, Math.ceil(effectivePages / safeUps));
  const passesPerSheet = input.sides === '4/4' ? 2 : 1;

  // For single-sheet multi-up (pageCount <= 2), multiple copies fit per sheet
  const copiesPerSheet = input.pageCount <= 2 ? safeUps : Math.max(1, Math.floor(safeUps / effectivePages) || 1);
  const netSheets = Math.max(1, Math.ceil((input.quantity * formsCount) / copiesPerSheet));

  const makereadySheets = Math.max(0, Math.round(input.makereadySheetsPerPass * passesPerSheet * formsCount));
  const spoilageSheets = Math.ceil(netSheets * (Math.max(0, input.spoilagePct) / 100));
  const wasteSheets = makereadySheets + spoilageSheets;
  const grossSheets = netSheets + wasteSheets;
  const reamsRequired = grossSheets / 500;

  const sheetAreaM2 = (stock.sheetWidthMm / 1000) * (stock.sheetHeightMm / 1000);
  const totalWeightKg = (sheetAreaM2 * stock.gsm * grossSheets) / 1000;
  const totalWeightLbs = totalWeightKg * 2.20462;

  const paperCost = grossSheets * stock.costPerSheet;
  const setupCost = input.setupPlateCostPerForm * formsCount * passesPerSheet;
  const totalImpressions = grossSheets * passesPerSheet;
  const impressionCost = (totalImpressions / 1000) * input.impressionCostPer1000;
  const finishingCost = input.finishingCostFlat + input.quantity * input.finishingCostPerUnit;

  const totalCost = paperCost + setupCost + impressionCost + finishingCost;
  const unitCost = input.quantity > 0 ? totalCost / input.quantity : 0;
  const costPerThousand = unitCost * 1000;

  return {
    formsCount,
    passesPerSheet,
    netSheets,
    makereadySheets,
    spoilageSheets,
    wasteSheets,
    grossSheets,
    reamsRequired,
    totalWeightKg,
    totalWeightLbs,
    paperCost,
    setupCost,
    impressionCost,
    finishingCost,
    totalCost,
    unitCost,
    costPerThousand,
  };
}

export function computeQuantityTiers(
  input: CalculatorInput,
  stock: PaperStock,
  imposition: ImpositionResult,
): QuantityTierRow[] {
  const multipliers = [
    { label: '0.5×', mult: 0.5 },
    { label: '1× (Target)', mult: 1 },
    { label: '2×', mult: 2 },
    { label: '5×', mult: 5 },
    { label: '10×', mult: 10 },
  ];

  return multipliers.map(({ label, mult }) => {
    const qty = Math.max(50, Math.round(input.quantity * mult));
    const breakdown = computeProductionCost({ ...input, quantity: qty }, stock, imposition);
    return {
      multiplierLabel: label,
      quantity: qty,
      netSheets: breakdown.netSheets,
      grossSheets: breakdown.grossSheets,
      totalWeightKg: breakdown.totalWeightKg,
      paperCost: breakdown.paperCost,
      totalCost: breakdown.totalCost,
      unitCost: breakdown.unitCost,
      costPerThousand: breakdown.costPerThousand,
    };
  });
}

export function formatCurrency(amount: number, currency: PaperStock['currency'] = 'PHP'): string {
  const symbol =
    currency === 'PHP' ? 'Php ' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  if (amount > 0 && amount < 0.01) {
    return `${symbol}${amount.toFixed(4)}`;
  }
  if (amount > 0 && amount < 1) {
    return `${symbol}${amount.toFixed(3)}`;
  }
  return `${symbol}${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
