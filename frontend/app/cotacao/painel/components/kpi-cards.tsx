'use client';

import { useState, type ReactNode } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Info,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  AssertivenessResult,
  AssertivenessScope,
  ClosedDateBasis,
  HomologatedShare,
  SlaResult,
} from '@/types/quotation-panel';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  assertivenessView,
  effectiveAssertivenessScope,
  HOMOLOGATION_MISSING_NOTE,
  formatHours,
  formatRate,
} from '../lib/panel-metrics';

/** Metas de SLA oferecidas, em horas corridas. */
const SLA_OPTIONS = [12, 24, 36, 48, 72];

const SCOPES: { value: AssertivenessScope; label: string }[] = [
  { value: 'homologados', label: 'Só homologados' },
  { value: 'todos', label: 'Todos' },
];

function ScopeToggle({
  value,
  onChange,
}: {
  value: AssertivenessScope;
  onChange: (v: AssertivenessScope) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Fechamentos considerados"
      className="inline-flex self-start rounded-md border bg-muted/40 p-0.5 text-xs"
    >
      {SCOPES.map((s) => {
        const active = s.value === value;
        return (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(s.value)}
            className={cn(
              'rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-card text-brand-indigo shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

function Kpi({
  label,
  icon: Icon,
  value,
  children,
  info,
  control,
}: {
  label: string;
  icon: React.ElementType;
  value: string;
  children?: ReactNode;
  info?: ReactNode;
  /** Controle logo abaixo do título (o seletor da assertividade). */
  control?: ReactNode;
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
      {control}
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
  homologatedShare: HomologatedShare;
  /** Os dados carregados trazem a homologação? Sem ela, os dois cartões dela dão "—". */
  homologationKnown: boolean;
  /** Valor do filtro "Agente homologado" (`null` = Todos). */
  homologatedFilter: string | null;
  /** Data que posiciona as fechadas no período (só muda o texto de apoio). */
  basis: ClosedDateBasis;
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
  homologatedShare,
  homologationKnown,
  homologatedFilter,
  basis,
}: Props) {
  const [chosenScope, setScope] = useState<AssertivenessScope>('homologados');
  // Com o filtro de homologado o recorte já escolheu os agentes: vale "Todos".
  const scope = effectiveAssertivenessScope(chosenScope, {
    homologated: homologatedFilter ? [homologatedFilter] : [],
  });
  const scopeLocked = homologatedFilter !== null;
  const view = assertivenessView(assertiveness, scope, homologationKnown);
  const filterNote =
    homologatedFilter === 'SIM'
      ? 'Recorte: só agente homologado.'
      : homologatedFilter === 'NAO'
        ? 'Recorte: só agente não homologado.'
        : null;
  const progress = attainment === null ? 0 : Math.min(attainment, 1);
  const hit = attainment !== null && attainment >= 1;

  return (
    <TooltipProvider>
      <section
        aria-label="Indicadores do período"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <Kpi
          label="Fechadas no período"
          icon={CheckCircle2}
          value={String(closedCount)}
        >
          <p>{closedCount === 1 ? 'cotação fechada' : 'cotações fechadas'}</p>
          <p className="text-xs">
            pela data de {basis === 'abertura' ? 'abertura' : 'fechamento'}
          </p>
        </Kpi>

        <Kpi
          label="% fechado com homologados"
          icon={BadgeCheck}
          value={formatRate(homologatedShare.rate)}
          info={
            <InfoTip label="Como o % fechado com homologados é calculado">
              Cotações fechadas no período com agente vencedor homologado ÷
              total de cotações fechadas no período. Usa a mesma data das
              fechadas (abertura ou fechamento) e os mesmos filtros da tela.
            </InfoTip>
          }
        >
          <p>
            {!homologatedShare.known ? (
              HOMOLOGATION_MISSING_NOTE
            ) : homologatedShare.closed === 0 ? (
              'Nenhuma cotação fechada no período'
            ) : (
              <>
                <span className="font-medium text-foreground">
                  {homologatedShare.homologated} de {homologatedShare.closed}
                </span>{' '}
                fechadas
              </>
            )}
          </p>
          {filterNote && homologatedShare.known ? (
            <p className="text-xs">{filterNote}</p>
          ) : null}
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
          value={assertivenessApplies ? formatRate(view.rate) : '—'}
          control={
            assertivenessApplies && !scopeLocked ? (
              <ScopeToggle value={scope} onChange={setScope} />
            ) : null
          }
          info={
            <InfoTip label="Fórmula da assertividade">
              <strong>
                Assertividade = cotações fechadas no período ÷ cotações com RFQ
                enviada no período.
              </strong>{' '}
              &ldquo;Só homologados&rdquo; conta só os fechamentos com agente
              homologado, os que a Freitas rentabiliza; &ldquo;Todos&rdquo;
              inclui os não homologados. Cada lado conta pela própria data:
              fechadas pela data escolhida no seletor (abertura ou fechamento),
              RFQs pela data do envio aos agentes.
            </InfoTip>
          }
        >
          <p>
            {!assertivenessApplies
              ? 'Não se aplica com filtro de agente: o agente vencedor só existe nas cotações fechadas.'
              : view.missingHomologation
                ? HOMOLOGATION_MISSING_NOTE
                : assertiveness.rfqSent === 0
                  ? 'Nenhuma cotação com RFQ enviada no período'
                  : `${view.closed} ${scope === 'homologados' ? 'fechadas com agente homologado' : 'fechadas'} de ${assertiveness.rfqSent} com RFQ enviada`}
          </p>
          {assertivenessApplies && filterNote ? (
            <p className="text-xs">
              {filterNote} RFQs e fechadas pelo agente principal da cotação.
            </p>
          ) : null}
          {assertivenessApplies && view.rate !== null && view.rate > 1 ? (
            <p className="text-xs">
              Pode passar de 100% em períodos curtos: fechamentos e RFQs contam
              cada um pela própria data.
            </p>
          ) : null}
          {assertivenessApplies &&
          scope === 'homologados' &&
          (view.missingHomologation ||
            assertiveness.closedAll > assertiveness.closedHomologated) ? (
            <p className="text-xs">
              {view.missingHomologation
                ? 'Todos os fechamentos'
                : 'Com não homologados'}
              : {formatRate(assertiveness.rateAll)} ({assertiveness.closedAll}{' '}
              fechadas)
            </p>
          ) : null}
        </Kpi>

        <Kpi
          label="SLA médio de envio"
          icon={Clock}
          value={formatHours(sla.avgHours)}
          info={
            <InfoTip label="Como o SLA é medido">
              Tempo entre o envio da RFQ aos agentes e o envio da cotação ao
              cliente. O número grande é em horas corridas, a régua da meta;
              horas úteis contam seg. a sex., 8h às 18h de Brasília, sem
              feriados. Conta as RFQs enviadas no período; cotação ainda não
              enviada ao cliente fica fora da média.
            </InfoTip>
          }
        >
          <p>
            corridas ·{' '}
            <span className="font-medium text-foreground">
              {formatHours(sla.avgBusinessHours)}
            </span>{' '}
            úteis
          </p>
          <p>
            <span className="font-medium text-foreground">
              {formatRate(sla.withinRate)}
            </span>{' '}
            dentro da meta de{' '}
            <label className="inline-flex items-center">
              <span className="sr-only">Meta de SLA em horas corridas</span>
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
            corridas
          </p>
          {sla.pending > 0 ? (
            <p className="text-xs">
              {sla.pending}{' '}
              {sla.pending === 1
                ? 'cotação ainda não enviada ao cliente'
                : 'cotações ainda não enviadas ao cliente'}
            </p>
          ) : null}
        </Kpi>
      </section>
    </TooltipProvider>
  );
}
