'use client';

// Field-level blocking UI for `ManualForm` — rendered only when the caller
// passes `hardblocks` (today: the portal's Cotação V2). The analyst screen
// passes nothing and none of this renders there.
//
// Generic on purpose: the RULES live in the portal's pure module
// (`app/portal/_shared/demo/quotation-hardblocks.ts`); this file only knows how
// to show "this field blocks the send, and here is why" and how to take the
// client to the field.

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileCheck2, Lightbulb } from 'lucide-react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { Hardblock } from '@/app/portal/_shared/demo/quotation-hardblocks';

export const FIELD_BLOCKS_SUMMARY_ID = 'resumo-pendencias';

/** The DOM id of a field's wrapper, the target of "ir para o campo". */
/** The insurance question as the portal client reads it (Orsi, 10/12/2026). */
export const CLIENT_INSURANCE_QUESTION = 'Deseja utilizar seguro do agente de cargas?';

export function fieldAnchor(field: string): string {
  return `campo-${field}`;
}

const FieldBlocksContext = createContext<Map<string, Hardblock> | null>(null);

export const FieldBlocksProvider = FieldBlocksContext.Provider;

/**
 * Portal stepped flow: field -> "still holds what the document reading put
 * there". `null` (the analyst screen, the portal without a reading) renders
 * no mark anywhere.
 */
const FieldReadContext = createContext<Map<string, boolean> | null>(null);

export const FieldReadProvider = FieldReadContext.Provider;

/**
 * Portal step ② (09/12/2026): the pending list lives at the top as questions,
 * so under each field the form shows NO reason — only the field's border
 * turns amber (CSS on `[data-pending-mark]`, see `.quote-flow` in
 * globals.css). `reason` is the analyst-free default: the text under the field.
 */
const FieldHintStyleContext = createContext<'reason' | 'border'>('reason');

export const FieldHintStyleProvider = FieldHintStyleContext.Provider;

/**
 * A discreet icon next to a label: this field still holds what the document
 * reading put there. The words are in the tooltip and for screen readers; a
 * line of "lido do documento" under every field made the form twice as tall.
 */
export function ReadMark({ field }: { field: string }) {
  const read = useContext(FieldReadContext);
  if (!read?.get(field)) return null;
  return (
    <span
      title="Lido do documento"
      className="inline-flex items-center text-portal-neutral"
    >
      <FileCheck2 aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">lido do documento</span>
    </span>
  );
}

/**
 * Scrolls to a field, focuses its first control and flashes a ring around it.
 *
 * The ring is what makes the jump legible: after a smooth scroll the eye does
 * not know which of the fields now on screen is the one it was sent to.
 */
export function goToField(field: string): void {
  const target = document.getElementById(fieldAnchor(field));
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // The field's own control, in this order: a text box, then a select or
  // combobox trigger. Never the hidden checkbox behind a Switch (the "Deixar
  // que agentes decidam" toggles sit BEFORE the input they govern).
  const selectors = [
    'input:not([disabled]):not([type=checkbox]):not([aria-hidden=true])',
    'textarea:not([disabled])',
    'button[role=combobox]:not([disabled])',
    'button:not([disabled])',
  ];
  for (const selector of selectors) {
    const control = target.querySelector<HTMLElement>(selector);
    if (control) {
      control.focus({ preventScroll: true });
      break;
    }
  }
  target.classList.add('ring-2', 'ring-portal-warning', 'rounded-md');
  window.setTimeout(
    () =>
      target.classList.remove('ring-2', 'ring-portal-warning', 'rounded-md'),
    1600,
  );
}

/**
 * The reason a field blocks the send, under the field.
 *
 * Neutral text with an amber dot, not amber text: on a blank form a dozen
 * fields are pending at once, and a dozen warnings in a row read as an error
 * the client made rather than a checklist they have not finished.
 */
export function FieldBlockHint({ field }: { field: string }) {
  const blocks = useContext(FieldBlocksContext);
  const style = useContext(FieldHintStyleContext);
  const block = blocks?.get(field);
  // "Lido do documento" is an icon next to the label now (`ReadMark`).
  if (!block) return null;
  if (style === 'border') {
    return (
      <span data-pending-mark className="sr-only">
        Pendente: {block.reason}
      </span>
    );
  }
  return (
    <p className="portal-small flex items-start gap-1.5 text-portal-neutral">
      <span
        aria-hidden="true"
        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-portal-warning"
      />
      <span>
        <span className="sr-only">Necessário para enviar: </span>
        {block.reason}
      </span>
    </p>
  );
}

/**
 * "Faltam N itens" at the top of the form: the count and one link per item.
 *
 * Labels only, as chips — the reasons are already under each field, and a
 * dozen full sentences here would push the form itself below the fold.
 */
export function FieldBlocksSummary({
  blocks,
  countLabel,
  readyLabel,
  purpose = 'para enviar à Freitas',
  hint = 'O envio libera quando todos estiverem preenchidos. Clique num item para ir ao campo; o motivo está embaixo de cada um.',
}: {
  blocks: Hardblock[];
  countLabel: string;
  readyLabel: string;
  purpose?: string;
  hint?: string;
}) {
  if (blocks.length === 0) {
    return (
      <div
        id={FIELD_BLOCKS_SUMMARY_ID}
        role="status"
        className="flex items-center gap-2 rounded-lg border border-portal-success/40 bg-portal-success/10 px-4 py-3"
      >
        <CheckCircle2 className="h-5 w-5 shrink-0 text-portal-success" />
        <p className="portal-body font-medium text-portal-success">
          {readyLabel}
        </p>
      </div>
    );
  }
  return (
    <section
      id={FIELD_BLOCKS_SUMMARY_ID}
      aria-labelledby={`${FIELD_BLOCKS_SUMMARY_ID}-title`}
      className="rounded-lg border border-portal-warning/40 bg-portal-warning/10 px-4 py-3"
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-portal-warning-ink" />
        <div className="min-w-0 space-y-2">
          <p
            id={`${FIELD_BLOCKS_SUMMARY_ID}-title`}
            className="portal-body font-medium text-portal-warning-ink"
            aria-live="polite"
          >
            {countLabel} {purpose}
          </p>
          <p className="portal-small text-foreground/80">{hint}</p>
          <ul className="flex flex-wrap gap-2">
            {blocks.map((block) => (
              <li key={block.item}>
                <a
                  href={`#${fieldAnchor(block.field)}`}
                  onClick={(event) => {
                    event.preventDefault();
                    goToField(block.field);
                  }}
                  className="portal-small inline-flex items-center rounded-full border border-portal-warning/50 bg-card px-2.5 py-1 font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {block.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/**
 * A field that appears or disappears with the incoterm or the cargo type,
 * WITHOUT a layout jump: the height animates through `grid-template-rows`
 * (0fr <-> 1fr) instead of the block popping in.
 *
 * The content stays mounted and is made `inert` while closed, so a hidden
 * input is neither tabbable nor read by a screen reader. `closedOffset` cancels
 * the parent's gap for the zero-height row (e.g. `-mt-3` inside a `gap-3`
 * grid); without it closing the field would still leave a 12px step behind.
 */
export function FieldCollapse({
  open,
  className,
  closedOffset,
  children,
}: {
  open: boolean;
  className?: string;
  closedOffset?: string;
  children: React.ReactNode;
}) {
  const inner = useRef<HTMLDivElement>(null);
  // Clipping is needed only while the height animates; once open, a clipped
  // box would cut the 3px focus ring of the inputs inside it.
  const [clip, setClip] = useState(!open);
  useEffect(() => {
    inner.current?.toggleAttribute('inert', !open);
    if (!open) {
      setClip(true);
      return;
    }
    // A timer, not `transitionend`: with reduced motion there is no transition
    // and the event never fires.
    const timer = window.setTimeout(() => setClip(false), 220);
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <div
      aria-hidden={!open}
      className={cn(
        'grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out motion-reduce:transition-none',
        open
          ? 'grid-rows-[1fr] opacity-100'
          : cn('grid-rows-[0fr] opacity-0', closedOffset),
        className,
      )}
    >
      <div ref={inner} className={cn('min-h-0', clip && 'overflow-hidden')}>
        {children}
      </div>
    </div>
  );
}

/** The reason next to a disabled submit: "Faltam 3 itens · ver lista". */
export function SubmitBlockedNote({
  countLabel,
  text,
}: {
  countLabel: string;
  /** Replaces "Faltam N itens" (portal stepped flow). */
  text?: string;
}) {
  return (
    <p className="portal-small text-portal-neutral">
      {text ?? countLabel} ·{' '}
      <a
        href={`#${FIELD_BLOCKS_SUMMARY_ID}`}
        onClick={(event) => {
          event.preventDefault();
          document
            .getElementById(FIELD_BLOCKS_SUMMARY_ID)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        className="font-medium text-brand-indigo underline underline-offset-4"
      >
        ver lista
      </a>
    </p>
  );
}

/**
 * Suggestions read from the free text, each with "Usar" and "Ignorar".
 * Nothing is applied until the click: a wrong guess filled silently would be
 * worse than the empty field it meant to fill.
 *
 * Light on purpose (polish of 09/12/2026): one hairline frame, no lilac fill,
 * and the per-row actions are text buttons, not boxes inside the box. "Usar
 * todas" is secondary: the only orange on the step is "Continuar".
 */
export function ObservationSuggestions<
  // `acceptLabel`: the accept button's text when "Usar" would not read
  // (portal insurance: "Sim, responder Não").
  T extends { id: string; question: string; acceptLabel?: string },
>({
  suggestions,
  onUse,
  onIgnore,
  onUseAll,
  title = 'Isto tem campo próprio',
  note,
  className,
}: {
  suggestions: T[];
  onUse: (suggestion: T) => void;
  onIgnore: (suggestion: T) => void;
  /** Shown only with more than one suggestion. */
  onUseAll?: () => void;
  /** Heading of the block. */
  title?: string;
  /** One line under the heading: where the suggestions came from. */
  note?: string;
  className?: string;
}) {
  return (
    <section
      role="status"
      aria-live="polite"
      className={cn('rounded-lg border border-border px-4 py-3', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-brand-indigo">
            <Lightbulb aria-hidden="true" className="h-4 w-4 shrink-0" />
            {title}
          </p>
          {note && <p className="portal-small text-foreground/75">{note}</p>}
        </div>
        {onUseAll && suggestions.length > 1 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-9 border-brand-indigo-800/40 text-brand-indigo"
            onClick={onUseAll}
          >
            Usar todas
          </Button>
        )}
      </div>
      <ul className="mt-2 divide-y divide-border">
        {suggestions.map((suggestion) => (
          <li
            key={suggestion.id}
            // Phone: question above, actions below, on every row.
            className="flex flex-col items-start gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
          >
            <span className="min-w-0 text-sm text-foreground">{suggestion.question}</span>
            <span className="-ml-3 flex shrink-0 sm:ml-0 sm:-mr-3">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-9 font-semibold text-brand-indigo"
                onClick={() => onUse(suggestion)}
              >
                {suggestion.acceptLabel ?? 'Usar'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-9 text-foreground/75"
                onClick={() => onIgnore(suggestion)}
              >
                Ignorar
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
