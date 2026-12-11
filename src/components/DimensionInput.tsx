import React, { useEffect, useState } from 'react';
import { fromMm, toMm } from '../lib/calculatorEngine';
import { UnitSystem } from '../types/prepress';

interface DimensionInputProps {
  valueMm: number;
  unit: UnitSystem;
  decimals?: number;
  minMm?: number;
  maxMm?: number;
  step?: number;
  onCommitMm: (mm: number) => void;
  className?: string;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
}

function formatForUnit(mm: number, unit: UnitSystem, decimals?: number): string {
  const d = decimals ?? (unit === 'in' ? 2 : 1);
  return String(Number(fromMm(mm, unit).toFixed(d)));
}

export const DimensionInput: React.FC<DimensionInputProps> = ({
  valueMm,
  unit,
  decimals,
  minMm = 1,
  maxMm = 5000,
  step,
  onCommitMm,
  className = '',
  ariaLabel,
  title,
  placeholder,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatForUnit(valueMm, unit, decimals));

  useEffect(() => {
    if (!focused) {
      setDraft(formatForUnit(valueMm, unit, decimals));
    }
  }, [valueMm, unit, decimals, focused]);

  return (
    <input
      type="number"
      step={step ?? (unit === 'in' ? 0.125 : 1)}
      min={fromMm(minMm, unit)}
      max={fromMm(maxMm, unit)}
      value={draft}
      aria-label={ariaLabel}
      title={title}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '' || raw === '-' || raw.endsWith('.')) return;
        const num = Number(raw);
        if (!Number.isFinite(num)) return;
        const mm = toMm(num, unit);
        if (mm >= minMm && mm <= maxMm) {
          onCommitMm(mm);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const num = Number(draft);
        const mm = Number.isFinite(num) ? toMm(num, unit) : valueMm;
        const clamped = Math.max(minMm, Math.min(maxMm, mm));
        onCommitMm(clamped);
        setDraft(formatForUnit(clamped, unit, decimals));
      }}
      className={className}
    />
  );
};
