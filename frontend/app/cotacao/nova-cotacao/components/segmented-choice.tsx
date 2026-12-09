'use client';

// Two or three answers side by side, one click each (portal, 09/12/2026).
//
// Replaces the Sim/Não select in the client's form: a select takes two clicks
// and hides the options until it opens. Semantics are a radio group — one
// value or none, arrow keys move between options — because "nothing chosen
// yet" is a legal state here: the hardblocks exist precisely to ask it.

import { useRef } from 'react';

import { cn } from '@/lib/utils';

export interface SegmentedOption {
  value: string;
  label: string;
}

export const YES_NO_OPTIONS: SegmentedOption[] = [
  { value: 'true', label: 'Sim' },
  { value: 'false', label: 'Não' },
];

export function SegmentedChoice({
  value,
  onChange,
  options,
  label,
  labelledBy,
  size = 'md',
  disabled,
  className,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  options: SegmentedOption[];
  /** Accessible name when no visible label points at the group. */
  label?: string;
  labelledBy?: string;
  size?: 'md' | 'lg';
  disabled?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((option) => option.value === value);
  // Roving tab stop: the chosen option, or the first one while none is chosen.
  const tabStop = selected === -1 ? 0 : selected;

  const move = (from: number, step: number) => {
    const next = (from + step + options.length) % options.length;
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className={cn(
        'flex w-full max-w-full rounded-lg border border-input bg-background p-1 sm:w-fit',
        disabled && 'opacity-60',
        className,
      )}
    >
      {options.map((option, index) => {
        const checked = index === selected;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={index === tabStop ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault();
                move(index, 1);
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault();
                move(index, -1);
              }
            }}
            className={cn(
              'flex-1 whitespace-nowrap rounded-md px-4 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none',
              size === 'lg' ? 'min-h-11 min-w-[5.5rem] text-base' : 'min-h-9 min-w-[4.5rem] text-sm',
              checked
                ? 'bg-brand-indigo text-background shadow-sm'
                : 'text-foreground hover:bg-muted',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
