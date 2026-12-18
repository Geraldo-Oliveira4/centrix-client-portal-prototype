'use client';

import { useMemo, useState } from 'react';
import { PageTitle } from '@arboria-tech/arboria-ui';
import { Globe2, SearchX, ThumbsDown, Truck, Users } from 'lucide-react';
import type {
  ClosedDateBasis,
  PanelFilterKey,
  PanelFilterOption,
  PanelFilters,
  PanelPeriodPreset,
} from '@/types/quotation-panel';
import { Button } from '@/components/ui';
import {
  buildPanelQuotations,
  defaultGoals,
  isHomologated,
} from '../lib/panel-fixtures';
import {
  agentKey,
  applyFilters,
  applyRankingClick,
  assertiveness,
  assertivenessApplies,
  clearFilters,
  DEFAULT_CLOSED_DATE_BASIS,
  EMPTY_FILTERS,
  FILTER_KEYS,
  filterOptions,
  goalApplies,
  hasActiveFilters,
  closedInMonth,
  homologatedShare,
  homologationKnown,
  isPanelEmpty,
  isRankingActive,
  lossReasonKey,
  lostInPeriod,
  removeFilterValue,
  toggleFilterValue,
  closedInPeriod,
  countryKey,
  formatPeriod,
  goalAttainment,
  mergeGoals,
  modalKey,
  monthlyClosed,
  periodGoal,
  rankBy,
  resolvePeriod,
  slaSummary,
} from '../lib/panel-metrics';
import { usePanelSettings } from '../use-panel-settings';
import { PeriodFilter } from './period-filter';
import { KpiCards } from './kpi-cards';
import { MonthlyChart } from './monthly-chart';
import { RankingCard } from './ranking-card';
import { ClosedList } from './closed-list';
import { ActiveFilterChips, PanelFiltersBar } from './panel-filters';

export function PanelView({ today }: { today: string }) {
  const allRows = useMemo(() => buildPanelQuotations(today), [today]);
  const [filters, setFilters] = useState<PanelFilters>(EMPTY_FILTERS);
  const rows = useMemo(
    () => applyFilters(allRows, filters),
    [allRows, filters],
  );
  const filtered = hasActiveFilters(filters);
  const options = useMemo(
    () =>
      Object.fromEntries(
        FILTER_KEYS.map((key) => [
          key,
          filterOptions(allRows, key, filters[key]),
        ]),
      ) as Record<PanelFilterKey, PanelFilterOption[]>,
    [allRows, filters],
  );
  const toggle = (key: PanelFilterKey, value: string) =>
    setFilters((f) => toggleFilterValue(f, key, value));
  const remove = (key: PanelFilterKey, value: string) =>
    setFilters((f) => removeFilterValue(f, key, value));
  const clear = () => setFilters(clearFilters());
  const defaults = useMemo(() => defaultGoals(today), [today]);
  const { savedGoals, saveGoals, resetGoals, slaHours, setSlaHours } =
    usePanelSettings();
  const goals = useMemo(
    () => mergeGoals(defaults, savedGoals),
    [defaults, savedGoals],
  );

  const [preset, setPreset] = useState<PanelPeriodPreset>('3m');
  const [custom, setCustom] = useState<{ from: string; to: string }>({
    from: today.slice(0, 7) + '-01',
    to: today,
  });
  const period = useMemo(
    () => resolvePeriod(preset, today, custom),
    [preset, today, custom],
  );

  const [basis, setBasis] = useState<ClosedDateBasis>(
    DEFAULT_CLOSED_DATE_BASIS,
  );
  const closed = useMemo(
    () => closedInPeriod(rows, period, basis),
    [rows, period, basis],
  );
  const known = useMemo(() => homologationKnown(allRows), [allRows]);
  const share = useMemo(() => homologatedShare(closed, known), [closed, known]);
  const goal = periodGoal(goals, period);
  const empty = isPanelEmpty(rows, period);
  const bars = useMemo(
    () => monthlyClosed(rows, period, goals, today, basis),
    [rows, period, goals, today, basis],
  );
  const assert = useMemo(
    () => assertiveness(rows, period, basis),
    [rows, period, basis],
  );
  const sla = useMemo(
    () => slaSummary(rows, period, slaHours),
    [rows, period, slaHours],
  );
  const agents = useMemo(() => rankBy(closed, agentKey, 10), [closed]);
  const modals = useMemo(() => rankBy(closed, modalKey, 10), [closed]);
  const countries = useMemo(() => rankBy(closed, countryKey, 10), [closed]);
  const lost = useMemo(() => lostInPeriod(rows, period), [rows, period]);
  const lossReasons = useMemo(() => rankBy(lost, lossReasonKey, 10), [lost]);

  return (
    <div className="flex min-w-0 flex-col gap-6 pb-10">
      <header className="flex min-w-0 flex-col gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <PageTitle title="Painel da Cotação" />
            <span className="rounded-full border border-dashed border-brand-indigo/40 px-2.5 py-0.5 text-xs font-medium text-brand-indigo">
              Dados de demonstração
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Fechamentos, metas, assertividade, agentes e SLA de envio ·{' '}
            <span className="whitespace-nowrap">{formatPeriod(period)}</span>
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start">
          <PeriodFilter
            preset={preset}
            onPresetChange={setPreset}
            custom={custom}
            onCustomChange={setCustom}
            today={today}
            basis={basis}
            onBasisChange={setBasis}
          />
          <PanelFiltersBar
            filters={filters}
            options={options}
            onToggle={toggle}
            onClear={clear}
            closedCount={closed.length}
            showHomologated={known}
          />
        </div>
        <ActiveFilterChips
          filters={filters}
          onRemove={remove}
          onClear={clear}
        />
      </header>

      {empty ? (
        <EmptyState filtered={filtered} onClear={clear} />
      ) : (
        <>
          <KpiCards
            closedCount={closed.length}
            goal={goal}
            attainment={goalAttainment(closed.length, goal)}
            goalApplies={goalApplies(filters)}
            assertivenessApplies={assertivenessApplies(filters)}
            assertiveness={assert}
            homologatedShare={share}
            homologationKnown={known}
            homologatedFilter={filters.homologated[0] ?? null}
            basis={basis}
            sla={sla}
            slaHours={slaHours}
            onSlaHoursChange={setSlaHours}
          />

          <MonthlyChart
            bars={bars}
            goals={goals}
            defaults={defaults}
            savedGoals={savedGoals}
            onSaveGoals={saveGoals}
            onResetGoals={resetGoals}
            today={today}
            goalApplies={goalApplies(filters)}
            monthRows={(key) => closedInMonth(rows, key, period, basis)}
            slaHours={slaHours}
          />

          <section aria-label="Rankings do período" className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Clique numa barra para filtrar a tela por ela.
            </p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <RankingCard
                title="Agentes"
                subtitle="Cotações fechadas por agente vencedor · top 10"
                icon={Users}
                ranking={agents}
                total={closed.length}
                missingLabel="sem agente vencedor"
                dimensionLabel="agente"
                badge={(label) => (isHomologated(label) ? 'Homologado' : null)}
                onSelect={(label) =>
                  setFilters((f) => applyRankingClick(f, 'agent', label))
                }
                isActive={(label) => isRankingActive(filters, 'agent', label)}
              />
              <RankingCard
                title="Modais"
                subtitle="Cotações fechadas por modal"
                icon={Truck}
                ranking={modals}
                total={closed.length}
                missingLabel="sem modal"
                dimensionLabel="modal"
                onSelect={(label) =>
                  setFilters((f) => applyRankingClick(f, 'modal', label))
                }
                isActive={(label) => isRankingActive(filters, 'modal', label)}
              />
              <RankingCard
                title="País de procedência"
                subtitle="Cotações fechadas por país de origem da carga"
                icon={Globe2}
                ranking={countries}
                total={closed.length}
                missingLabel="sem país informado"
                dimensionLabel="país"
                onSelect={(label) =>
                  setFilters((f) => applyRankingClick(f, 'country', label))
                }
                isActive={(label) => isRankingActive(filters, 'country', label)}
              />
            </div>
          </section>

          <section
            aria-label="Motivos de não fechamento"
            className="grid grid-cols-1 gap-4 lg:grid-cols-3"
          >
            <div className="lg:col-span-2">
              <RankingCard
                title="Motivos de não fechamento"
                subtitle="Cotações enviadas ao cliente que não fecharam (declinadas ou canceladas depois do envio), pelo motivo registrado"
                icon={ThumbsDown}
                ranking={lossReasons}
                total={lost.length}
                missingLabel="sem motivo registrado"
                emptyLabel={
                  filters.agents.length > 0
                    ? 'Não se aplica com filtro de agente: cotação que não fechou não tem agente vencedor.'
                    : 'Nenhuma cotação enviada ao cliente deixou de fechar no período.'
                }
                countNoun={['cotação', 'cotações']}
              />
            </div>
            <aside className="self-start rounded-xl border border-dashed bg-card p-5 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                {lost.length}{' '}
                {lost.length === 1
                  ? 'cotação enviada ao cliente não fechou'
                  : 'cotações enviadas ao cliente não fecharam'}{' '}
                no período
              </p>
              <p className="mt-2">
                Conta pela data do desfecho (declínio ou cancelamento). O motivo
                é o que o cliente ou o analista selecionou no sistema; os
                motivos desta demonstração são fictícios.
              </p>
            </aside>
          </section>

          <ClosedList rows={closed} slaHours={slaHours} />
        </>
      )}
    </div>
  );
}

function EmptyState({
  filtered,
  onClear,
}: {
  filtered: boolean;
  onClear: () => void;
}) {
  return (
    <section
      role="status"
      className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-14 text-center"
    >
      <SearchX className="h-8 w-8 text-brand-indigo" aria-hidden />
      <h2 className="text-lg font-semibold text-brand-indigo">
        {filtered
          ? 'Nenhuma cotação com esses filtros neste período'
          : 'Nenhuma cotação neste período'}
      </h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {filtered
          ? 'Nenhum pedido, RFQ ou fechamento combina com todos os filtros ao mesmo tempo. Tire um filtro ou amplie o período.'
          : 'Nenhum pedido, RFQ ou fechamento caiu dentro do período escolhido. Amplie o período.'}
      </p>
      {filtered ? (
        <Button variant="outline" onClick={onClear}>
          Limpar filtros
        </Button>
      ) : null}
    </section>
  );
}
