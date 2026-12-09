'use client';

// A barra de passos da Nova Cotação: ① Documentos → ② Dados da carga →
// ③ Agentes e prazo → ④ Revisar e enviar.
//
// Quem decide o que é clicável é `quotation-steps.ts` (puro e testado): só os
// passos ANTES do atual. O passo atual leva `aria-current="step"`; os futuros
// são texto, não botão desabilitado — um botão que nunca funciona é um alvo
// de Tab que não leva a lugar nenhum.
//
// Celular: os quatro círculos cabem sempre; o rótulo dos passos que não são o
// atual vira só leitor de tela, e o do atual aparece embaixo. Assim a barra
// nunca rola na horizontal.

import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';
import {
  QUOTATION_STEPS,
  QUOTATION_STEP_LABELS,
  canNavigateTo,
  isStepDone,
  type QuotationStep,
  type StepState,
} from '@/app/portal/_shared/demo/quotation-steps';

export function StepBar({
  state,
  onNavigate,
  sticky,
}: {
  state: StepState;
  onNavigate: (step: QuotationStep) => void;
  /** Off while the offline banner owns the top of the content area. */
  sticky: boolean;
}) {
  const currentIndex = QUOTATION_STEPS.indexOf(state.current);
  return (
    <nav
      aria-label="Etapas da solicitação"
      className={cn(
        'z-20 -mx-1 border-b border-border bg-portal-canvas px-1 py-2',
        sticky && 'sticky top-0',
      )}
    >
      <ol className="grid grid-cols-4 gap-2">
        {QUOTATION_STEPS.map((step, index) => {
          const current = step === state.current;
          const done = isStepDone(state, step);
          const clickable = canNavigateTo(state, step);
          const label = QUOTATION_STEP_LABELS[step];
          const content = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold',
                  current
                    ? 'border-brand-indigo bg-brand-indigo-100 text-brand-indigo'
                    : done
                      ? 'border-portal-success bg-portal-success/10 text-portal-success'
                      : 'border-border text-portal-neutral',
                )}
              >
                {done && !current ? <Check className="h-4 w-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'portal-small min-w-0 text-left leading-tight',
                  current ? 'font-medium text-foreground' : 'text-portal-neutral',
                  'sr-only sm:not-sr-only',
                )}
              >
                {label}
                {done && !current && <span className="sr-only"> (concluído)</span>}
              </span>
            </>
          );
          return (
            <li
              key={step}
              className={cn(
                'relative flex min-w-0',
                // The connector to the previous step.
                index > 0 &&
                  'before:absolute before:-left-2 before:top-4 before:h-0.5 before:w-2 before:bg-border',
                index <= currentIndex && index > 0 && 'before:bg-brand-indigo/40',
              )}
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onNavigate(step)}
                  className="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-1 rounded-md px-1 py-1 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:gap-2"
                  aria-label={`Voltar para ${index + 1}. ${label}`}
                >
                  {content}
                </button>
              ) : (
                <span
                  aria-current={current ? 'step' : undefined}
                  className="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-1 px-1 py-1 sm:flex-row sm:items-center sm:gap-2"
                >
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="portal-small mt-1 font-medium text-foreground sm:hidden" aria-hidden="true">
        {currentIndex + 1}. {QUOTATION_STEP_LABELS[state.current]}
      </p>
    </nav>
  );
}
