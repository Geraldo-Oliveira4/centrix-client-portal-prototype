'use client';

import type { ReactNode } from 'react';
import type { PanelQuotation } from '@/types/quotation-panel';
import {
  PANEL_MODAL_LABELS,
  PANEL_SOURCE_LABELS,
} from '@/types/quotation-panel';
import { cn } from '@/lib/utils';
import {
  formatShortDateTime,
  quotationTimeline,
  routeLabel,
} from '../lib/panel-metrics';

// Detalhe da cotação, aberto em sanfona logo abaixo da linha clicada (na lista
// das fechadas e no detalhe do mês do gráfico). Substituiu o diálogo
// `QuotationSummaryDialog` (18/12/2026): o detalhe fica no lugar do clique.
// Tudo vem dos próprios dados do painel; não há link para /cotacao/{id}, que
// depende do backend do analista.

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

/** As quatro datas em linha do tempo horizontal, da esquerda para a direita. */
export function QuotationTimeline({
  quotation: q,
  slaHours,
}: {
  quotation: PanelQuotation;
  slaHours: number;
}) {
  const steps = quotationTimeline(q, slaHours);
  return (
    <ol
      aria-label="Linha do tempo da cotação"
      className="grid grid-cols-4 gap-1 sm:gap-2"
    >
      {steps.map((s, i) => {
        const done = s.at !== null;
        const nextDone = i < steps.length - 1 && steps[i + 1].at !== null;
        return (
          <li key={s.key} className="relative min-w-0 pt-5">
            {i < steps.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  'absolute left-3 right-[-0.25rem] top-[0.5625rem] h-0.5 sm:right-[-0.5rem]',
                  nextDone ? 'bg-brand-indigo' : 'bg-border',
                )}
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                'absolute left-0 top-1 h-3 w-3 rounded-full border-2',
                done
                  ? 'border-brand-indigo bg-brand-indigo'
                  : 'border-muted-foreground/40 bg-card',
              )}
            />
            <p className="text-xs font-medium leading-tight text-foreground sm:text-sm">
              {s.label}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              {done ? formatShortDateTime(s.at) : 'ainda não'}
            </p>
            {s.note ? (
              <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground sm:text-xs">
                {s.note}
              </p>
            ) : null}
            {s.sla ? (
              <p
                className={cn(
                  'mt-1 w-fit rounded px-1.5 py-px text-[11px] font-medium leading-tight',
                  s.sla === 'dentro'
                    ? 'bg-portal-success/10 text-portal-success'
                    : 'bg-portal-danger/10 text-portal-danger',
                )}
              >
                {s.sla === 'dentro' ? 'dentro' : 'fora'} da meta
                <span className="hidden sm:inline"> de {slaHours}h</span>
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function QuotationDetail({
  quotation: q,
  slaHours,
  id,
}: {
  quotation: PanelQuotation;
  slaHours: number;
  /** Para o `aria-controls` de quem abre a sanfona. */
  id?: string;
}) {
  return (
    <div
      id={id}
      role="region"
      aria-label={`Detalhe da cotação ${q.reference}`}
      className="space-y-5 border-l-2 border-brand-indigo bg-muted/30 px-4 py-4 sm:px-5"
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <Fact label="Valor da proposta vencedora">
          <span className="font-semibold tabular-nums text-brand-indigo">
            {q.valueBrl === null ? '—' : BRL.format(q.valueBrl)}
          </span>
        </Fact>
        <Fact label="Agente vencedor">
          {q.winnerAgent ?? '—'}
          {q.winnerHomologated === null ? null : (
            <span className="block text-xs text-muted-foreground">
              {q.winnerHomologated ? 'homologado' : 'não homologado'}
            </span>
          )}
        </Fact>
        <Fact label="Rota">{routeLabel(q)}</Fact>
        <Fact label="Procedência">{q.country ?? '—'}</Fact>
        <Fact label="Modal">{q.modal ? PANEL_MODAL_LABELS[q.modal] : '—'}</Fact>
        <Fact label="Analista · origem">
          {q.analyst ?? '—'}
          <span className="block text-xs text-muted-foreground">
            {PANEL_SOURCE_LABELS[q.source]}
          </span>
        </Fact>
      </dl>
      <QuotationTimeline quotation={q} slaHours={slaHours} />
      <p className="text-xs text-muted-foreground">
        Dados de demonstração, fictícios.
      </p>
    </div>
  );
}
