'use client';

import { useMemo, useState } from 'react';
import { PageTitle } from '@arboria-tech/arboria-ui';
import { Globe2, Truck, Users } from 'lucide-react';
import type { PanelPeriodPreset } from '@/types/quotation-panel';
import { buildPanelQuotations, defaultGoals } from '../lib/panel-fixtures';
import {
  agentKey,
  assertiveness,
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

export function PanelView({ today }: { today: string }) {
  const rows = useMemo(() => buildPanelQuotations(today), [today]);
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

  const closed = useMemo(() => closedInPeriod(rows, period), [rows, period]);
  const goal = periodGoal(goals, period);
  const bars = useMemo(
    () => monthlyClosed(rows, period, goals, today),
    [rows, period, goals, today],
  );
  const assert = useMemo(() => assertiveness(rows, period), [rows, period]);
  const sla = useMemo(
    () => slaSummary(rows, period, slaHours),
    [rows, period, slaHours],
  );
  const agents = useMemo(() => rankBy(closed, agentKey, 10), [closed]);
  const modals = useMemo(() => rankBy(closed, modalKey, 10), [closed]);
  const countries = useMemo(() => rankBy(closed, countryKey, 10), [closed]);

  return (
    <div className="flex min-w-0 flex-col gap-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <PageTitle title="Painel da Cotação" />
            <span className="rounded-full border border-dashed border-brand-indigo/40 px-2.5 py-0.5 text-xs font-medium text-brand-indigo">
              Dados de demonstração
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Fechamentos, metas, agentes e SLA de envio ·{' '}
            <span className="whitespace-nowrap">{formatPeriod(period)}</span>
          </p>
        </div>
        <PeriodFilter
          preset={preset}
          onPresetChange={setPreset}
          custom={custom}
          onCustomChange={setCustom}
          today={today}
        />
      </header>

      <KpiCards
        closedCount={closed.length}
        goal={goal}
        attainment={goalAttainment(closed.length, goal)}
        assertiveness={assert}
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
      />

      <section
        aria-label="Rankings do período"
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        <RankingCard
          title="Agentes"
          subtitle="Cotações fechadas por agente vencedor · top 10"
          icon={Users}
          ranking={agents}
          total={closed.length}
          missingLabel="sem agente vencedor"
        />
        <RankingCard
          title="Modais"
          subtitle="Cotações fechadas por modal"
          icon={Truck}
          ranking={modals}
          total={closed.length}
          missingLabel="sem modal"
        />
        <RankingCard
          title="País de procedência"
          subtitle="Cotações fechadas por país de origem da carga"
          icon={Globe2}
          ranking={countries}
          total={closed.length}
          missingLabel="sem país informado"
        />
      </section>

      <ClosedList rows={closed} slaHours={slaHours} />
    </div>
  );
}
