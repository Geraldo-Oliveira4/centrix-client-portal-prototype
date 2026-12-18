'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pencil } from 'lucide-react';
import type {
  MonthBar,
  MonthlyGoals,
  PanelQuotation,
} from '@/types/quotation-panel';
import { Button } from '@/components/ui';
import { GoalsDialog } from './goals-dialog';
import { MonthDetail } from './month-detail';

// Uma série (fechadas por mês) em índigo, cor de marca para dado, com o número
// em cima de cada coluna. Meses fora do período ficam esmaecidos: são contexto,
// não o recorte. A meta é UMA linha tracejada contínua em laranja (acento, área
// pequena), ligando as metas dos meses, com o valor escrito no fim, à direita
// (18/12/2026). Substituiu a marca curta sobre cada coluna, que ficou difícil
// de ler. Clicar numa coluna abre o detalhe do mês logo abaixo, em sanfona.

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

export function monthName(bar: MonthBar): string {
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

/**
 * Número em cima da coluna, sobre uma placa da cor do fundo do cartão: quando
 * a coluna termina perto da meta, a linha tracejada passa ATRÁS do número em
 * vez de riscá-lo. Só funciona porque estes rótulos são desenhados depois da
 * linha (ver a série `count` invisível no gráfico). Mês futuro não tem número.
 * `x`/`y` são o ponto da série no centro da coluna, no topo dela.
 */
function CountLabel(props: {
  x?: number | string;
  y?: number | string;
  value?: number | string;
  index?: number;
  data: Array<MonthBar>;
}) {
  const { x = 0, y = 0, value, index = 0, data } = props;
  const bar = data[index];
  if (!bar || bar.future || value === undefined) return null;
  const text = String(value);
  // Largura estimada para 11px semibold (algarismos ~6,6px) + respiro.
  const w = text.length * 6.6 + 8;
  const h = 15;
  const cx = Number(x);
  const baseline = Number(y) - 7;
  return (
    <g>
      <rect
        x={cx - w / 2}
        y={baseline - 11}
        width={w}
        height={h}
        rx={3}
        fill="hsl(var(--card))"
      />
      <text
        x={cx}
        y={baseline}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill="hsl(var(--foreground))"
        fillOpacity={bar.inPeriod ? 1 : 0.45}
      >
        {text}
      </text>
    </g>
  );
}

/** "Meta 40" no fim da linha, à direita do último mês com meta. */
function GoalEndLabel(props: {
  x?: number | string;
  y?: number | string;
  value?: number | string;
  index?: number;
  lastIndex: number;
}) {
  const { x = 0, y = 0, value, index, lastIndex } = props;
  if (index !== lastIndex || value === null || value === undefined) return null;
  return (
    <text
      x={Number(x) + 10}
      y={Number(y)}
      dy={4}
      fontSize={12}
      fontWeight={600}
      fill="hsl(var(--foreground))"
    >
      Meta {value}
    </text>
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
  /** As fechadas de um mês, com os filtros e a base de data de agora. */
  monthRows: (monthKey: string) => PanelQuotation[];
  slaHours: number;
}

export function MonthlyChart({
  bars,
  goals,
  defaults,
  savedGoals,
  onSaveGoals,
  onResetGoals,
  goalApplies,
  monthRows,
  slaHours,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Abaixo de ~560px os doze rótulos "jan", "fev"... se encavalam: o eixo
  // passa a mostrar a inicial do mês (o nome inteiro segue no tooltip).
  const plotRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setNarrow(entry.contentRect.width < 560),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const data = bars.map((b) => ({
    ...b,
    goalValue: goalApplies ? b.goal : null,
    showGoal: goalApplies,
  }));
  const hasOutside = bars.some((b) => !b.inPeriod);
  let lastGoalIndex = -1;
  data.forEach((d, i) => {
    if (d.goalValue !== null) lastGoalIndex = i;
  });
  const showGoalLine = goalApplies && lastGoalIndex >= 0;
  const selected = bars.find((b) => b.key === selectedKey) ?? null;
  // Clicar de novo na coluna aberta fecha o detalhe.
  const select = (key: string) =>
    setSelectedKey((cur) => (cur === key ? null : key));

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

      <div ref={plotRef} className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{
              top: 20,
              right: showGoalLine ? 60 : 4,
              bottom: 0,
              left: 0,
            }}
            barCategoryGap="22%"
            onClick={(state) => {
              const i = state?.activeTooltipIndex;
              if (typeof i === 'number' && data[i] && !data[i].future)
                select(data[i].key);
            }}
            className="cursor-pointer"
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
              tickFormatter={(label: string) =>
                narrow && bars.length > 6
                  ? label.charAt(0).toUpperCase()
                  : label
              }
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
                  stroke={
                    b.key === selectedKey ? 'hsl(var(--foreground))' : 'none'
                  }
                  strokeWidth={b.key === selectedKey ? 2 : 0}
                />
              ))}
            </Bar>
            {showGoalLine ? (
              <Line
                dataKey="goalValue"
                type="linear"
                stroke="hsl(var(--orange))"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="goalValue"
                  content={(p) => (
                    <GoalEndLabel {...p} lastIndex={lastGoalIndex} />
                  )}
                />
              </Line>
            ) : null}
            {/* Rótulos das colunas DEPOIS da meta, para ficarem por cima da
                linha. Série invisível com os mesmos valores das colunas: o
                ponto dela é o centro do topo de cada coluna. */}
            <Line
              dataKey="count"
              stroke="none"
              dot={false}
              activeDot={false}
              legendType="none"
              tooltipType="none"
              isAnimationActive={false}
            >
              <LabelList
                dataKey="count"
                content={(p) => <CountLabel {...p} data={bars} />}
              />
            </Line>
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
        {showGoalLine ? (
          <li className="flex items-center gap-1.5">
            <span
              className="w-5 border-t-2 border-dashed border-brand-orange"
              aria-hidden
            />
            Meta mensal
          </li>
        ) : null}
        <li className="sm:ml-auto">
          <label className="inline-flex items-center gap-1.5">
            Detalhar mês
            <select
              value={selectedKey ?? ''}
              onChange={(e) => setSelectedKey(e.target.value || null)}
              className="rounded border bg-card px-1.5 py-0.5 text-xs text-foreground"
            >
              <option value="">—</option>
              {bars
                .filter((b) => !b.future)
                .map((b) => (
                  <option key={b.key} value={b.key}>
                    {monthName(b)}
                  </option>
                ))}
            </select>
          </label>
        </li>
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">
        Clique numa coluna para ver, logo abaixo, as cotações fechadas daquele
        mês.
      </p>

      {selected ? (
        <MonthDetail
          bar={selected}
          title={monthName(selected)}
          rows={monthRows(selected.key)}
          goalApplies={goalApplies}
          slaHours={slaHours}
          onClose={() => setSelectedKey(null)}
        />
      ) : null}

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
