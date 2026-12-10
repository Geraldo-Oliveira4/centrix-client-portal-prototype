'use client';

import type { PanelPeriodPreset } from '@/types/quotation-panel';
import { cn } from '@/lib/utils';

const PRESETS: { value: PanelPeriodPreset; label: string }[] = [
  { value: 'mes', label: 'Este mês' },
  { value: '3m', label: 'Últimos 3 meses' },
  { value: 'ano', label: 'Ano' },
  { value: 'personalizado', label: 'Personalizado' },
];

interface Props {
  preset: PanelPeriodPreset;
  onPresetChange: (p: PanelPeriodPreset) => void;
  custom: { from: string; to: string };
  onCustomChange: (c: { from: string; to: string }) => void;
  today: string;
}

export function PeriodFilter({
  preset,
  onPresetChange,
  custom,
  onCustomChange,
  today,
}: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-2 lg:items-end">
      <div
        role="radiogroup"
        aria-label="Período"
        className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/50 p-1 sm:inline-flex sm:grid-cols-none"
      >
        {PRESETS.map((p) => {
          const active = preset === p.value;
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onPresetChange(p.value)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-card text-brand-indigo shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {preset === 'personalizado' ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">De</span>
            <input
              type="date"
              value={custom.from}
              max={today}
              onChange={(e) =>
                onCustomChange({ ...custom, from: e.target.value })
              }
              className="h-9 rounded-md border bg-card px-2 text-sm"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">até</span>
            <input
              type="date"
              value={custom.to}
              max={today}
              onChange={(e) =>
                onCustomChange({ ...custom, to: e.target.value })
              }
              className="h-9 rounded-md border bg-card px-2 text-sm"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}
