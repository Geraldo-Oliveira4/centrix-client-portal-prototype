'use client';

// A barra de passos da Nova Cotação: ① Documentos → ② Dados da carga →
// ③ Agentes e prazo → ④ Revisar e enviar.
//
// Quem decide o que é clicável é `quotation-steps.ts` (puro e testado): só os
// passos ANTES do atual. O passo atual leva `aria-current="step"`; os futuros
// são texto, não botão desabilitado — um botão que nunca funciona é um alvo
// de Tab que não leva a lugar nenhum.
//
// Uma linha contínua liga os círculos; o passo atual é o círculo cheio. Rótulos
// em 14px. Celular: os quatro círculos cabem sempre; o rótulo dos passos que
// não são o atual vira só leitor de tela, e o do atual aparece embaixo. Assim a
// barra nunca rola na horizontal.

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
      className={cn('z-20 bg-portal-canvas py-3', sticky && 'sticky top-0')}
    >
      <ol className="flex items-start">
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
                  'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold',
                  current
                    ? 'border-brand-indigo bg-brand-indigo text-background ring-4 ring-brand-indigo/15'
                    : done
                      ? 'border-portal-success bg-card text-portal-success-ink'
                      : 'border-border bg-card text-portal-neutral',
                )}
              >
                {done && !current ? <Check className="h-4 w-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'text-sm leading-tight',
                  current ? 'font-semibold text-foreground' : 'text-foreground/75',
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
                'relative flex min-w-0 flex-1 justify-center',
                // One continuous line: each step draws the half that joins it to
                // the previous one, from center to center, behind the circles.
                index > 0 &&
                  "before:absolute before:right-1/2 before:top-[1.125rem] before:h-0.5 before:w-full before:content-['']",
                index > 0 && (index <= currentIndex || state.reviewReached ? 'before:bg-brand-indigo/50' : 'before:bg-border'),
              )}
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onNavigate(step)}
                  className="relative flex min-h-11 min-w-0 flex-col items-center gap-1.5 rounded-md px-1 text-center hover:[&>span:last-child]:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Voltar para ${index + 1}. ${label}`}
                >
                  {content}
                </button>
              ) : (
                <span
                  aria-current={current ? 'step' : undefined}
                  className="relative flex min-h-11 min-w-0 flex-col items-center gap-1.5 px-1 text-center"
                >
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-1 text-center text-sm font-semibold text-foreground sm:hidden" aria-hidden="true">
        {currentIndex + 1}. {QUOTATION_STEP_LABELS[state.current]}
      </p>
    </nav>
  );
}
