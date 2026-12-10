'use client';

import { useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pencil } from 'lucide-react';
import type { MonthBar, MonthlyGoals } from '@/types/quotation-panel';
import { Button } from '@/components/ui';
import { GoalsDialog } from './goals-dialog';

// Uma série (fechadas por mês) em índigo, cor de marca para dado. Meses fora do
// período ficam esmaecidos: são contexto, não o recorte. A meta é uma marca
// horizontal sobre cada coluna, em laranja (acento, área pequena), desenhada por
// uma segunda Bar sobreposta (`barGap="-100%"`) que só pinta o topo.

const MONTH_NAMES: Record<string, string> = {
  jan: 'Janeiro',
  fev: 'Fevereiro',
  mar: 'Março',
  abr: 'Abril',
  mai: 'Maio',
  jun: 'Junho',
  jul: 'Julho',
  ago: 'Agosto',
  set: 'Setembro',
  out: 'Outubro',
  nov: 'Novembro',
  dez: 'Dezembro',
};

function monthName(bar: MonthBar): string {
  const [m, yy] = bar.label.split('/');
  const name = MONTH_NAMES[m] ?? m;
  return yy ? `${name} de 20${yy}` : `${name} de ${bar.key.slice(0, 4)}`;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MonthBar & { showGoal: boolean } }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-sm shadow-md">
      <p className="font-medium text-foreground">{monthName(d)}</p>
      {d.future ? (
        <p className="text-muted-foreground">Mês ainda não começou</p>
      ) : (
        <p className="text-muted-foreground">
          {d.count} {d.count === 1 ? 'fechada' : 'fechadas'}
          {d.inPeriod ? '' : ' · fora do período'}
        </p>
      )}
      {d.showGoal ? (
        <p className="text-muted-foreground">
          Meta: {d.goal === null ? 'não definida' : d.goal}
        </p>
      ) : null}
    </div>
  );
}

interface GoalShapeProps {
  x?: number;
  y?: number;
  width?: number;
  payload?: MonthBar & { goalValue: number };
}

function GoalMark({ x = 0, y = 0, width = 0, payload }: GoalShapeProps) {
  if (!payload || payload.goal === null || payload.goalValue === 0) return null;
  const pad = Math.max(0, width * 0.08);
  return (
    <line
      x1={x - pad}
      x2={x + width + pad}
      y1={y}
      y2={y}
      stroke="hsl(var(--orange))"
      strokeWidth={3}
      strokeLinecap="round"
      opacity={payload.inPeriod ? 1 : 0.45}
    />
  );
}

interface Props {
  bars: MonthBar[];
  goals: MonthlyGoals;
  defaults: MonthlyGoals;
  savedGoals: MonthlyGoals;
  onSaveGoals: (g: MonthlyGoals) => void;
  onResetGoals: () => void;
  today: string;
  /** Com filtro ativo a meta (da operação inteira) sai do gráfico. */
  goalApplies: boolean;
}

export function MonthlyChart({
  bars,
  goals,
  defaults,
  savedGoals,
  onSaveGoals,
  onResetGoals,
  goalApplies,
}: Props) {
  const [editing, setEditing] = useState(false);
  const data = bars.map((b) => ({
    ...b,
    goalValue: goalApplies ? (b.goal ?? 0) : 0,
    showGoal: goalApplies,
  }));
  const hasOutside = bars.some((b) => !b.inPeriod);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-brand-indigo">
            Cotações fechadas por mês
          </h2>
          <p className="text-sm text-muted-foreground">
            {goalApplies
              ? 'Quantidade de cotações fechadas em cada mês, com a meta mensal.'
              : 'Quantidade de cotações fechadas em cada mês, com os filtros ativos. A meta é da operação inteira e fica fora do gráfico enquanto houver filtro.'}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="self-start whitespace-nowrap"
          onClick={() => setEditing(true)}
        >
          <Pencil className="mr-2 h-4 w-4" />
          Editar metas
        </Button>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 12, right: 4, bottom: 0, left: 0 }}
            barGap="-100%"
            barCategoryGap="22%"
          >
            <CartesianGrid
              vertical={false}
              stroke="hsl(var(--border))"
              strokeOpacity={0.7}
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={28}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            />
            <Tooltip
              cursor={{ fill: 'hsl(var(--muted))', fillOpacity: 0.6 }}
              content={<ChartTooltip />}
            />
            <Bar
              dataKey="count"
              radius={[4, 4, 0, 0]}
              maxBarSize={44}
              isAnimationActive={false}
            >
              {data.map((b) => (
                <Cell
                  key={b.key}
                  fill="hsl(var(--indigo))"
                  fillOpacity={b.inPeriod ? 1 : 0.22}
                />
              ))}
            </Bar>
            <Bar
              dataKey="goalValue"
              maxBarSize={44}
              isAnimationActive={false}
              shape={<GoalMark />}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-sm bg-brand-indigo"
            aria-hidden
          />
          Fechadas no período
        </li>
        {hasOutside ? (
          <li className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm bg-brand-indigo/25"
              aria-hidden
            />
            Fora do período (contexto)
          </li>
        ) : null}
        {goalApplies ? (
          <li className="flex items-center gap-1.5">
            <span
              className="h-[3px] w-3.5 rounded-full bg-brand-orange"
              aria-hidden
            />
            Meta do mês
          </li>
        ) : null}
      </ul>

      <GoalsDialog
        open={editing}
        onOpenChange={setEditing}
        months={bars}
        goals={goals}
        defaults={defaults}
        hasSaved={Object.keys(savedGoals).length > 0}
        onSave={(changed) => onSaveGoals({ ...savedGoals, ...changed })}
        onReset={onResetGoals}
      />
    </section>
  );
}
