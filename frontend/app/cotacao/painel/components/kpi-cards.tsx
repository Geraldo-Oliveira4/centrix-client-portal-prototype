'use client';

import type { ReactNode } from 'react';
import { CheckCircle2, Clock, Info, Target, TrendingUp } from 'lucide-react';
import type { AssertivenessResult, SlaResult } from '@/types/quotation-panel';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatHours, formatRate } from '../lib/panel-metrics';

const SLA_OPTIONS = [2, 4, 6, 8, 12, 24];

function Kpi({
  label,
  icon: Icon,
  value,
  children,
  info,
}: {
  label: string;
  icon: React.ElementType;
  value: string;
  children?: ReactNode;
  info?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon className="h-4 w-4 text-brand-indigo" aria-hidden />
          {label}
        </span>
        {info}
      </div>
      <p className="text-3xl font-semibold tabular-nums tracking-tight text-brand-indigo md:text-4xl">
        {value}
      </p>
      <div className="min-h-[2.5rem] space-y-1 text-sm text-muted-foreground">
        {children}
      </div>
    </div>
  );
}

function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip delayDuration={100}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="rounded-full p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info className="h-4 w-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        className="max-w-xs text-xs leading-relaxed"
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

interface Props {
  closedCount: number;
  goal: number | null;
  attainment: number | null;
  assertiveness: AssertivenessResult;
  sla: SlaResult;
  slaHours: number;
  onSlaHoursChange: (h: number) => void;
  /** A meta é da operação inteira: com filtro ativo, não há com o que comparar. */
  goalApplies: boolean;
  /** Com filtro de agente só sobram fechadas; a taxa daria 100% por construção. */
  assertivenessApplies: boolean;
}

export function KpiCards({
  closedCount,
  goal,
  attainment,
  assertiveness,
  sla,
  slaHours,
  onSlaHoursChange,
  goalApplies,
  assertivenessApplies,
}: Props) {
  const progress = attainment === null ? 0 : Math.min(attainment, 1);
  const hit = attainment !== null && attainment >= 1;

  return (
    <TooltipProvider>
      <section
        aria-label="Indicadores do período"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Kpi
          label="Fechadas no período"
          icon={CheckCircle2}
          value={String(closedCount)}
        >
          <p>{closedCount === 1 ? 'cotação fechada' : 'cotações fechadas'}</p>
        </Kpi>

        <Kpi
          label="% da meta"
          icon={Target}
          value={goalApplies ? formatRate(attainment) : '—'}
          info={
            <InfoTip label="Como a meta do período é calculada">
              Meta do período = soma das metas mensais dos meses que o período
              toca, cada mês inteiro. % da meta = fechadas no período ÷ meta do
              período.
            </InfoTip>
          }
        >
          {goalApplies ? (
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Progresso da meta"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div
                className={cn(
                  'h-full rounded-full',
                  hit ? 'bg-portal-success' : 'bg-brand-indigo',
                )}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          ) : null}
          <p>
            {!goalApplies ? (
              'A meta é da operação inteira; não se compara com um recorte filtrado.'
            ) : goal === null ? (
              'Sem meta definida para o período'
            ) : (
              <>
                Meta do período:{' '}
                <span className="font-medium text-foreground">{goal}</span>
                {' · '}
                {closedCount} de {goal}
              </>
            )}
          </p>
        </Kpi>

        <Kpi
          label="Assertividade"
          icon={TrendingUp}
          value={assertivenessApplies ? formatRate(assertiveness.rate) : '—'}
          info={
            <InfoTip label="Fórmula da assertividade">
              <strong>
                Assertividade = cotações fechadas ÷ cotações com RFQ enviada.
              </strong>{' '}
              Conta as cotações cuja RFQ saiu no período e, delas, quantas já
              estão fechadas. Cotação ainda em andamento pesa contra até fechar.
            </InfoTip>
          }
        >
          <p>
            {!assertivenessApplies
              ? 'Não se aplica com filtro de agente: o agente vencedor só existe nas cotações fechadas.'
              : assertiveness.withRfq === 0
                ? 'Nenhuma RFQ enviada no período'
                : `${assertiveness.closed} fechadas de ${assertiveness.withRfq} com RFQ enviada`}
          </p>
        </Kpi>

        <Kpi
          label="SLA médio de envio"
          icon={Clock}
          value={formatHours(sla.avgHours)}
          info={
            <InfoTip label="Como o SLA é medido">
              Tempo entre o pedido do cliente e o envio das RFQs aos agentes, em
              horas úteis (seg. a sex., 8h às 18h de Brasília, sem feriados).
              Conta os pedidos feitos no período; pedido ainda sem RFQ fica fora
              da média.
            </InfoTip>
          }
        >
          <p>
            <span className="font-medium text-foreground">
              {formatRate(sla.withinRate)}
            </span>{' '}
            dentro da meta de{' '}
            <label className="inline-flex items-center">
              <span className="sr-only">Meta de SLA em horas úteis</span>
              <select
                value={slaHours}
                onChange={(e) => onSlaHoursChange(Number(e.target.value))}
                className="rounded border bg-card px-1 py-0.5 text-sm text-foreground"
              >
                {SLA_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}h
                  </option>
                ))}
              </select>
            </label>{' '}
            úteis
          </p>
          <p className="text-xs">
            {sla.pending > 0
              ? `${sla.pending} ${sla.pending === 1 ? 'pedido' : 'pedidos'} ainda sem RFQ · `
              : ''}
            <span className="italic">Definição a confirmar com o Orsi</span>
          </p>
        </Kpi>
      </section>
    </TooltipProvider>
  );
}
