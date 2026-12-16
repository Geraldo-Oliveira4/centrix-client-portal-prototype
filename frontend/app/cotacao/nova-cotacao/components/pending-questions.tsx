'use client';

// "Comece pelo que falta" — the top of the portal's step ② (09/12/2026).
//
// The pending hardblocks become QUESTIONS, one per line, each answerable in
// place: Sim/Não in one click, a port with search, the PO in a text box. When
// the answer satisfies the rule the line leaves with a short animation and the
// count goes down. This is the ONLY place the form shows what is missing: the
// full form below (collapsed by default) marks a pending field with its border
// and nothing else.
//
// The list itself is the hardblock report the form already computes — no
// second list of required fields. A question this file does not know how to
// ask (the extra cargos' fields, mostly) still shows, with "Preencher", which
// opens the full form on that field.
//
// The analyst screen never renders this.
//
// Polish (09/12/2026): an answered question does not vanish under the click.
// It stays ~0.65 s with the chosen option filled and an "ok", then leaves; the
// focus has already moved to the next pending one. A suggestion from
// Particularidades for the same field is offered INSIDE the question ("No seu
// texto: Não · Usar"), never in a second place. Enter in the last text answer
// moves on when nothing else is pending.

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, CheckCircle2, Lightbulb } from 'lucide-react';
import type { UseFormReturn } from 'react-hook-form';

import { Button, Combobox, Input } from '@/components/ui';
import {
  AIRPORTS_DEPARTURE_OPTIONS,
  AIRPORTS_DESTINATION_OPTIONS,
  INCOTERM_OPTIONS,
  PORTS_DEPARTURE_OPTIONS,
  PORTS_DESTINATION_OPTIONS,
} from '@/constants';
import type { Hardblock } from '@/app/portal/_shared/demo/quotation-hardblocks';
import { pendingCountLabel, visibleQuestions } from '@/app/portal/_shared/demo/quotation-checkout';
import { CLIENT_INSURANCE_QUESTION, FIELD_BLOCKS_SUMMARY_ID } from './field-blocks';
import { SegmentedChoice, YES_NO_OPTIONS, type SegmentedOption } from './segmented-choice';
import type { ManualFormValues } from './manual-form';

export interface PendingQuestionsApi {
  form: UseFormReturn<ManualFormValues>;
  dangerousAnswer: '' | 'sim' | 'nao';
  answerDangerous: (answer: 'sim' | 'nao') => void;
  /** Same effect as the Modal select: clears type and locations. */
  chooseModal: (modal: NonNullable<ManualFormValues['modal']>) => void;
  /** "Deixar que os agentes decidam" for the destination. */
  letAgentsPickDestination: (field: 'porto_destino' | 'aeroporto_destino') => void;
  isExportation: boolean;
  isRoad: boolean;
  /** Opens the full form and takes the client to the field. */
  openField: (field: string) => void;
}

type TextField = 'origin' | 'endereco_entrega_final' | 'product' | 'ncm' | 'un_number' | 'temperatura_min' | 'declared_value' | 'client_reference';

const TEXT_QUESTIONS: Record<TextField, { question: string; placeholder: string; inputMode?: 'numeric' | 'decimal' }> = {
  origin: { question: 'Onde coletar a carga?', placeholder: 'Ex.: Shanghai, CN' },
  endereco_entrega_final: { question: 'Endereço de entrega final', placeholder: 'Rua, número, cidade e CEP' },
  product: { question: 'Qual é a mercadoria?', placeholder: 'Ex.: Válvulas de aço inox' },
  ncm: { question: 'NCM da mercadoria', placeholder: 'Ex.: 8517.62.77', inputMode: 'numeric' },
  un_number: { question: 'Número UN', placeholder: 'Ex.: UN1263' },
  temperatura_min: { question: 'Temperatura mínima (°C)', placeholder: 'Ex.: 2', inputMode: 'decimal' },
  declared_value: { question: 'Valor da carga', placeholder: '0,00', inputMode: 'decimal' },
  client_reference: { question: 'Sua referência (PO)', placeholder: 'Ex.: PO-12345' },
};

const CHOICE_QUESTIONS: Partial<Record<keyof ManualFormValues, { question: string; options: SegmentedOption[] }>> = {
  tipo_cotacao: {
    question: 'É uma cotação real ou uma estimativa?',
    options: [
      { value: 'REAL', label: 'Real' },
      { value: 'ESTIMATIVA', label: 'Estimativa' },
    ],
  },
  service_type: {
    question: 'Importação ou exportação?',
    options: [
      { value: 'IMPORTACAO', label: 'Importação' },
      { value: 'EXPORTACAO', label: 'Exportação' },
    ],
  },
  price_or_performance: {
    question: 'O que pesa mais na escolha?',
    options: [
      { value: 'PRECO', label: 'Preço' },
      { value: 'PERFORMANCE', label: 'Performance' },
    ],
  },
  stackability: { question: 'A carga é empilhável?', options: YES_NO_OPTIONS },
  carga_tombavel: { question: 'A carga é tombável?', options: YES_NO_OPTIONS },
  // Only asked in CIF (hardblock `insurance_required`); the reason under the
  // question says why.
  insurance_required: { question: CLIENT_INSURANCE_QUESTION, options: YES_NO_OPTIONS },
};

const MODAL_OPTIONS: SegmentedOption[] = [
  { value: 'MARITIMO', label: 'Marítimo' },
  { value: 'AEREO', label: 'Aéreo' },
  { value: 'RODOVIARIO', label: 'Rodoviário' },
];

const DANGEROUS_OPTIONS: SegmentedOption[] = [
  { value: 'sim', label: 'Sim' },
  { value: 'nao', label: 'Não' },
];

const CLASS_OPTIONS: SegmentedOption[] = [
  { value: 'IMO', label: 'IMO' },
  { value: 'RA', label: 'Radioativa' },
];

function questionId(field: string) {
  return `pergunta-${field}`;
}

/** How long an answered question stays, with its "ok", before it leaves. */
const SETTLE_MS = 650;

/**
 * Focus on the first pending question when step ② opens. A text box is
 * skipped on touch screens: focusing it would throw the keyboard over the
 * page before the client has read it. Returns whether it focused anything.
 */
export function focusFirstPendingQuestion(): boolean {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const rows = document.querySelectorAll<HTMLElement>(`#${FIELD_BLOCKS_SUMMARY_ID} li`);
  for (const row of Array.from(rows)) {
    const control = row.querySelector<HTMLElement>('[role=radio][tabindex="0"], button[role=combobox], input');
    if (!control) continue;
    if (coarse && control.tagName === 'INPUT') return false;
    control.focus({ preventScroll: true });
    return true;
  }
  return false;
}

/** The "Tudo certo" check: a short draw-in, still for reduced motion. */
export function ReadyCheck({ className }: { className?: string }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      className={className ?? 'inline-flex'}
      initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      <CheckCircle2 className="h-5 w-5 shrink-0" />
    </motion.span>
  );
}

/** Moves the focus to the next question, so a keyboard user is never dropped. */
function focusNext(field: string) {
  window.requestAnimationFrame(() => {
    const row = document.getElementById(`${questionId(field)}-linha`);
    const next = row?.nextElementSibling as HTMLElement | null;
    const target =
      next?.querySelector<HTMLElement>('[role=radio][tabindex="0"], input, button[role=combobox], button') ??
      document.getElementById('continuar-dados');
    target?.focus();
  });
}

export function PendingQuestions({
  blocks,
  api,
  title,
  readyLabel,
  suggestionFor,
}: {
  blocks: Hardblock[];
  api: PendingQuestionsApi;
  title: string;
  readyLabel: string;
  /** A suggestion from Particularidades for this question's field. */
  suggestionFor?: (field: string) => { value: string; apply: () => void } | undefined;
}) {
  const reduceMotion = useReducedMotion();
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  // Answered questions still on screen with their "ok", for SETTLE_MS.
  const [settling, setSettling] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const live = timers.current;
    return () => live.forEach((timer) => window.clearTimeout(timer));
  }, []);
  const settle = (answered: string[]) => {
    if (answered.length === 0) return;
    setSettling((prev) => new Set([...Array.from(prev), ...answered]));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setSettling((prev) => new Set(Array.from(prev).filter((field) => !answered.includes(field))));
    }, SETTLE_MS);
    timers.current.add(timer);
  };
  const pendingKey = blocks.map((block) => block.field).join('|');
  const lastPending = useRef<string[]>(blocks.map((block) => block.field));
  useEffect(() => {
    const now = new Set(blocks.map((block) => block.field));
    const answered = lastPending.current.filter((field) => !now.has(field) && !held.has(field));
    lastPending.current = Array.from(now);
    settle(answered);
    // `held` is read, not watched: releasing a held answer settles in `hold`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey]);
  const previous = useRef<string[]>([]);
  const byField = new Map(blocks.map((block) => [block.field, block]));
  // The render that sees an answer comes BEFORE the effect that starts its
  // "ok": without this the row would already be gone when `settling` lands.
  const justAnswered = lastPending.current.filter((field) => !byField.has(field));
  const fields = visibleQuestions(
    blocks.map((block) => block.field),
    previous.current,
    new Set([...Array.from(held), ...Array.from(settling), ...justAnswered]),
  );
  previous.current = fields;
  // A held question that is already answered keeps the last block it had.
  const lastBlock = useRef(new Map<string, Hardblock>());
  blocks.forEach((block) => lastBlock.current.set(block.field, block));

  const hold = (field: string, on: boolean) => {
    // A text answer released already valid gets its "ok" on the way out.
    if (!on && held.has(field) && !byField.has(field)) settle([field]);
    setHeld((prev) => {
      if (prev.has(field) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(field);
      else next.delete(field);
      return next;
    });
  };

  const count = blocks.length;

  return (
    <section
      id={FIELD_BLOCKS_SUMMARY_ID}
      aria-labelledby={`${FIELD_BLOCKS_SUMMARY_ID}-titulo`}
      tabIndex={-1}
      className="scroll-mt-28 focus-visible:outline-none"
    >
      {/* The heading follows the COUNT, not the rows still on screen: the
          last text answer stays while it has focus, and by then nothing is
          missing any more. */}
      {count === 0 ? (
        <p
          id={`${FIELD_BLOCKS_SUMMARY_ID}-titulo`}
          role="status"
          className="flex items-center gap-2 text-base font-medium text-portal-success-ink"
        >
          <ReadyCheck />
          {readyLabel}
        </p>
      ) : (
        // The count lives in the fixed footer ("N de M respondidas"); here it
        // is only for screen readers, announced as it goes down.
        <h3 id={`${FIELD_BLOCKS_SUMMARY_ID}-titulo`} className="portal-h3">
          {title}
          <span aria-live="polite" className="sr-only">
            {' '}
            {pendingCountLabel(count)}
          </span>
        </h3>
      )}
      {fields.length > 0 && (
        <ul className="mt-2 divide-y divide-border border-y border-border">
          <AnimatePresence initial={false}>
            {fields.map((field) => {
              const block = byField.get(field) ?? lastBlock.current.get(field);
              if (!block) return null;
              return (
                <motion.li
                  key={field}
                  id={`${questionId(field)}-linha`}
                  layout={reduceMotion ? false : 'position'}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <QuestionRow
                    block={block}
                    pending={byField.has(field)}
                    answeredOk={!byField.has(field) && (settling.has(field) || held.has(field) || justAnswered.includes(field))}
                    allAnswered={count === 0}
                    suggestion={byField.has(field) ? suggestionFor?.(field) : undefined}
                    api={api}
                    onHold={(on) => hold(field, on)}
                  />
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

function QuestionRow({
  block,
  pending,
  answeredOk,
  allAnswered,
  suggestion,
  api,
  onHold,
}: {
  block: Hardblock;
  pending: boolean;
  /** Answered and still on screen: the brief "ok" before it leaves. */
  answeredOk: boolean;
  /** Nothing else pending: Enter in a text answer moves on. */
  allAnswered: boolean;
  suggestion?: { value: string; apply: () => void };
  api: PendingQuestionsApi;
  onHold: (on: boolean) => void;
}) {
  const { form } = api;
  const field = block.field;
  const id = questionId(field);
  const values = form.watch();

  const ok = answeredOk ? (
    <motion.span
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="ml-2 inline-flex items-center gap-1 align-middle text-sm font-semibold text-portal-success-ink"
    >
      <Check aria-hidden="true" className="h-4 w-4" />
      ok
    </motion.span>
  ) : null;
  const suggestionLine = suggestion ? (
    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-foreground/75">
      <Lightbulb aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-indigo" />
      No seu texto: <span className="font-medium text-foreground">{suggestion.value}</span>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={() => {
          suggestion.apply();
          focusNext(field);
        }}
        className="min-h-9 font-semibold text-brand-indigo underline underline-offset-4"
      >
        Usar
      </button>
    </p>
  ) : null;
  const row = (question: React.ReactNode, control: React.ReactNode, note?: React.ReactNode) => (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        {question}
        {note}
        {suggestionLine}
      </div>
      <div className="shrink-0 sm:max-w-[22rem] sm:flex-1 sm:text-right">{control}</div>
    </div>
  );
  const questionText = (text: string, htmlFor?: string) =>
    htmlFor ? (
      <label id={id} htmlFor={htmlFor} className="text-lg font-medium leading-snug text-foreground">
        {text}
        {ok}
      </label>
    ) : (
      <p id={id} className="text-lg font-medium leading-snug text-foreground">
        {text}
        {ok}
      </p>
    );

  // ── one-click answers ──
  const choice = CHOICE_QUESTIONS[field as keyof ManualFormValues];
  if (choice) {
    return row(
      questionText(choice.question),
      <SegmentedChoice
        size="lg"
        className="sm:ml-auto"
        labelledBy={id}
        options={choice.options}
        value={(values[field as keyof ManualFormValues] as string | undefined) || undefined}
        onChange={(value) => {
          form.setValue(field as keyof ManualFormValues, value as never, { shouldDirty: true });
          focusNext(field);
        }}
      />,
      // Conditional question: the reason says why it is asked now ("No CIF").
      field === 'insurance_required' ? (
        <p className="mt-1 text-sm text-portal-neutral">{block.reason}</p>
      ) : undefined,
    );
  }

  if (field === 'modal') {
    return row(
      questionText('Como a carga viaja?'),
      <SegmentedChoice
        size="lg"
        className="sm:ml-auto"
        labelledBy={id}
        options={MODAL_OPTIONS}
        value={values.modal}
        onChange={(value) => {
          api.chooseModal(value as NonNullable<ManualFormValues['modal']>);
          focusNext(field);
        }}
      />,
    );
  }

  if (field === 'carga_perigosa') {
    const sim = api.dangerousAnswer === 'sim';
    return row(
      questionText(sim ? 'Qual a classificação da carga perigosa?' : 'A carga é perigosa?'),
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <SegmentedChoice
          size="lg"
        className="sm:ml-auto"
          label="A carga é perigosa?"
          options={DANGEROUS_OPTIONS}
          value={api.dangerousAnswer || undefined}
          onChange={(value) => {
            api.answerDangerous(value as 'sim' | 'nao');
            if (value === 'nao') focusNext(field);
          }}
        />
        {sim && (
          <SegmentedChoice
            size="lg"
        className="sm:ml-auto"
            labelledBy={id}
            options={CLASS_OPTIONS}
            value={values.carga_perigosa === 'IMO' || values.carga_perigosa === 'RA' ? values.carga_perigosa : undefined}
            onChange={(value) => {
              form.setValue('carga_perigosa', value as 'IMO' | 'RA', { shouldDirty: true });
              focusNext(field);
            }}
          />
        )}
      </div>,
    );
  }

  // ── search ──
  if (field === 'incoterm' || field === 'porto_embarque' || field === 'porto_destino' || field === 'aeroporto_embarque' || field === 'aeroporto_destino') {
    const isDestination = field === 'porto_destino' || field === 'aeroporto_destino';
    const isAir = field.startsWith('aeroporto');
    const question =
      field === 'incoterm'
        ? 'Qual o Incoterm?'
        : `${isAir ? 'Aeroporto' : api.isRoad ? 'Fronteira' : 'Porto'} de ${isDestination ? 'destino' : 'embarque'}`;
    const options =
      field === 'incoterm'
        ? INCOTERM_OPTIONS
        : isAir
          ? (isDestination !== api.isExportation ? AIRPORTS_DESTINATION_OPTIONS : AIRPORTS_DEPARTURE_OPTIONS)
          : (isDestination !== api.isExportation ? PORTS_DESTINATION_OPTIONS : PORTS_DEPARTURE_OPTIONS);
    const raw = values[field as keyof ManualFormValues];
    const current = Array.isArray(raw) ? (raw[0] ?? '') : ((raw as string | undefined) ?? '');
    const useText = api.isRoad && !isAir && field !== 'incoterm';
    return row(
      questionText(question, useText ? `${id}-campo` : undefined),
      <div className="flex flex-col gap-1.5 sm:items-end">
        {useText ? (
          <TextAnswer
            id={`${id}-campo`}
            value={current}
            placeholder={isDestination ? 'Ex.: Ciudad del Este' : 'Ex.: Foz do Iguaçu'}
            onHold={onHold}
            submitOnEnter={allAnswered}
            onChange={(text) =>
              form.setValue(field as 'porto_embarque' | 'porto_destino', (isDestination ? (text ? [text] : []) : text) as never, { shouldDirty: true })
            }
          />
        ) : (
          <div aria-labelledby={id} className="w-full sm:w-[22rem]">
            <Combobox
              value={current}
              options={options}
              placeholder={field === 'incoterm' ? 'Escolher…' : 'Buscar…'}
              searchPlaceholder={field === 'incoterm' ? 'Buscar incoterm…' : 'Digite o nome ou o código'}
              className="min-h-11 text-left"
              onValueChange={(value) => {
                form.setValue(
                  field as keyof ManualFormValues,
                  (isDestination ? (value ? [value] : []) : value) as never,
                  { shouldDirty: true },
                );
                if (value) focusNext(field);
              }}
            />
          </div>
        )}
        {isDestination && (
          <button
            type="button"
            onClick={() => {
              api.letAgentsPickDestination(field as 'porto_destino' | 'aeroporto_destino');
              focusNext(field);
            }}
            className="min-h-9 text-sm font-medium text-brand-indigo underline underline-offset-4"
          >
            Deixar os agentes decidirem
          </button>
        )}
      </div>,
    );
  }

  // ── text ──
  if (field in TEXT_QUESTIONS) {
    const config = TEXT_QUESTIONS[field as TextField];
    const value = (values[field as TextField] as string | undefined) ?? '';
    // The reason only once there is something typed and it still fails
    // (NCM with 7 digits, UN without 4): empty, the question says it all.
    const invalid = pending && value.trim() !== '';
    return row(
      questionText(config.question, `${id}-campo`),
      <div className="flex items-center gap-2 sm:justify-end">
        {field === 'declared_value' && (
          <span className="text-sm font-medium text-portal-neutral">{values.declared_value_currency ?? 'BRL'}</span>
        )}
        <TextAnswer
          id={`${id}-campo`}
          value={value}
          placeholder={config.placeholder}
          inputMode={config.inputMode}
          describedBy={invalid ? `${id}-motivo` : undefined}
          onHold={onHold}
          submitOnEnter={allAnswered}
          onChange={(text) => form.setValue(field as TextField, text, { shouldDirty: true })}
        />
      </div>,
      invalid ? (
        <p id={`${id}-motivo`} className="mt-1 text-sm text-portal-warning-ink">
          {block.reason}
        </p>
      ) : null,
    );
  }

  // ── anything else: take the client to the field ──
  return row(
    <>
      {questionText(block.label)}
      <p className="mt-1 text-sm text-portal-neutral">{block.reason}</p>
    </>,
    <Button type="button" variant="outline" className="min-h-11" onClick={() => api.openField(field)}>
      Preencher <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
    </Button>,
  );
}

function TextAnswer({
  id,
  value,
  placeholder,
  inputMode,
  describedBy,
  onHold,
  submitOnEnter,
  onChange,
}: {
  id: string;
  value: string;
  placeholder: string;
  inputMode?: 'numeric' | 'decimal';
  describedBy?: string;
  onHold: (on: boolean) => void;
  /** Nothing else pending: Enter moves on to the next step. */
  submitOnEnter?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      id={id}
      value={value}
      placeholder={placeholder}
      inputMode={inputMode}
      aria-describedby={describedBy}
      className="min-h-11 w-full text-base sm:w-[22rem]"
      onFocus={() => onHold(true)}
      onBlur={() => onHold(false)}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        // Enter confirms THIS answer. It moves on to the next step only when
        // this was the last thing pending (the form's own rule still guards
        // the submit: a blocked step never advances).
        if (event.key === 'Enter') {
          event.preventDefault();
          const formElement = event.currentTarget.form;
          event.currentTarget.blur();
          if (submitOnEnter) formElement?.requestSubmit();
        }
      }}
    />
  );
}
