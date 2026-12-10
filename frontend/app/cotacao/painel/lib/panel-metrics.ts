// Regras de cálculo do Painel gerencial da Cotação (pedido do Orsi).
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`. Nada aqui lê o relógio
// nem o navegador — `today` e as metas entram por parâmetro.
//
// Convenções que valem para o arquivo inteiro:
//   - Todo "dia" é dia de calendário de Brasília (UTC-3, sem horário de verão
//     desde 2019). Um fechamento às 22h de 31/03 em Brasília é março, mesmo
//     sendo 01/04 em UTC.
//   - Ausência não vira zero: divisão por zero devolve `null`, e a tela imprime
//     "—". "0% de assertividade" seria acusação, não lacuna.
//   - Linha sem o campo de um ranking sai da conta e é contada em `missing`;
//     nunca vira um balde "Não informado" no topo do ranking.

import type {
  AssertivenessResult,
  ClosedSortKey,
  MonthBar,
  MonthlyGoals,
  PanelPeriod,
  PanelPeriodPreset,
  PanelQuotation,
  Ranking,
  SlaResult,
} from '../../../../types/quotation-panel.ts';
import { PANEL_MODAL_LABELS } from '../../../../types/quotation-panel.ts';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Brasília em relação ao UTC, em horas. */
const BRT_OFFSET_HOURS = -3;

const MONTH_LABELS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------

/** Dia de Brasília (`AAAA-MM-DD`) de um instante ISO. */
export function brtDay(iso: string): string {
  const ms = new Date(iso).getTime() + BRT_OFFSET_HOURS * HOUR_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

function isDay(day: string | null | undefined): day is string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(day + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** `AAAA-MM` deslocado `n` meses. */
export function addMonths(monthKey: string, n: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

function lastDayOfMonth(monthKey: string): string {
  const next = addMonths(monthKey, 1);
  const d = new Date(next + '-01T12:00:00Z').getTime() - DAY_MS;
  return new Date(d).toISOString().slice(0, 10);
}

/**
 * O período de um filtro. "Últimos 3 meses" são o mês corrente e os dois
 * anteriores inteiros, para casar com as colunas do gráfico mensal. Período
 * personalizado inválido cai em "este mês"; de/até invertidos são trocados.
 */
export function resolvePeriod(
  preset: PanelPeriodPreset,
  today: string,
  custom?: { from?: string | null; to?: string | null },
): PanelPeriod {
  const month = today.slice(0, 7);
  switch (preset) {
    case '3m':
      return { from: addMonths(month, -2) + '-01', to: today };
    case 'ano':
      return { from: today.slice(0, 4) + '-01-01', to: today };
    case 'personalizado': {
      const from = custom?.from;
      const to = custom?.to;
      if (isDay(from) && isDay(to)) {
        return from <= to ? { from, to } : { from: to, to: from };
      }
      return { from: month + '-01', to: today };
    }
    case 'mes':
    default:
      return { from: month + '-01', to: today };
  }
}

export function inPeriod(day: string, period: PanelPeriod): boolean {
  return day >= period.from && day <= period.to;
}

/** Meses (`AAAA-MM`) tocados pelo período, em ordem. */
export function monthsInPeriod(period: PanelPeriod): string[] {
  const out: string[] = [];
  let m = period.from.slice(0, 7);
  const end = period.to.slice(0, 7);
  while (m <= end) {
    out.push(m);
    m = addMonths(m, 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fechadas, gráfico mensal e meta
// ---------------------------------------------------------------------------

function closedDay(q: PanelQuotation): string | null {
  return q.state === 'FECHADA' && q.closedAt ? brtDay(q.closedAt) : null;
}

/** Cotações FECHADAS com fechamento dentro do período. */
export function closedInPeriod(
  rows: PanelQuotation[],
  period: PanelPeriod,
): PanelQuotation[] {
  return rows.filter((q) => {
    const day = closedDay(q);
    return day !== null && inPeriod(day, period);
  });
}

/**
 * Colunas do gráfico mensal. Período dentro de um ano só: os 12 meses daquele
 * ano ("eixo X = meses do ano"), com os de fora do período esmaecidos e
 * contados inteiros, como contexto. Período que cruza anos: só os meses dele.
 * Mês dentro do período conta só os dias do período.
 */
export function monthlyClosed(
  rows: PanelQuotation[],
  period: PanelPeriod,
  goals: MonthlyGoals,
  today: string,
): MonthBar[] {
  const sameYear = period.from.slice(0, 4) === period.to.slice(0, 4);
  const keys = sameYear
    ? Array.from(
        { length: 12 },
        (_, i) =>
          `${period.from.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`,
      )
    : monthsInPeriod(period);
  const touched = new Set(monthsInPeriod(period));
  const currentMonth = today.slice(0, 7);

  const counts = new Map<string, number>();
  for (const q of rows) {
    const day = closedDay(q);
    if (!day) continue;
    const key = day.slice(0, 7);
    if (touched.has(key) && !inPeriod(day, period)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return keys.map((key) => {
    const monthIndex = Number(key.slice(5, 7)) - 1;
    const goal = goals[key];
    return {
      key,
      label: sameYear
        ? MONTH_LABELS[monthIndex]
        : `${MONTH_LABELS[monthIndex]}/${key.slice(2, 4)}`,
      count: counts.get(key) ?? 0,
      goal: typeof goal === 'number' && goal > 0 ? goal : null,
      inPeriod: touched.has(key),
      future: key > currentMonth,
    };
  });
}

/**
 * Meta do período: soma das metas dos meses tocados, cada mês INTEIRO (a meta
 * de dezembro é a do mês, mesmo com o período parando no dia 10). `null` se
 * nenhum desses meses tem meta.
 */
export function periodGoal(
  goals: MonthlyGoals,
  period: PanelPeriod,
): number | null {
  let sum = 0;
  let any = false;
  for (const key of monthsInPeriod(period)) {
    const goal = goals[key];
    if (typeof goal === 'number' && goal > 0) {
      sum += goal;
      any = true;
    }
  }
  return any ? sum : null;
}

/** Fração da meta atingida; `null` sem meta. Pode passar de 1. */
export function goalAttainment(
  closed: number,
  goal: number | null,
): number | null {
  return goal && goal > 0 ? closed / goal : null;
}

/** Lê as metas guardadas no navegador, descartando o que não for meta válida. */
export function parseGoals(raw: string | null | undefined): MonthlyGoals {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: MonthlyGoals = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
      continue;
    out[key] = Math.round(value);
  }
  return out;
}

/** Metas do usuário por cima das metas padrão (meta 0 apaga o mês). */
export function mergeGoals(
  defaults: MonthlyGoals,
  saved: MonthlyGoals,
): MonthlyGoals {
  return { ...defaults, ...saved };
}

// ---------------------------------------------------------------------------
// Rankings
// ---------------------------------------------------------------------------

/** Contagem por chave, da maior para a menor; empate em ordem alfabética. */
export function rankBy(
  rows: PanelQuotation[],
  keyOf: (q: PanelQuotation) => string | null,
  limit = 10,
): Ranking {
  const counts = new Map<string, number>();
  let missing = 0;
  for (const q of rows) {
    const key = keyOf(q)?.trim();
    if (!key) {
      missing += 1;
      continue;
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const items = Array.from(counts, ([label, count]) => ({ label, count }))
    .sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'),
    )
    .slice(0, limit);
  return { items, missing };
}

export const agentKey = (q: PanelQuotation) => q.winnerAgent;
export const modalKey = (q: PanelQuotation) =>
  q.modal ? PANEL_MODAL_LABELS[q.modal] : null;
export const countryKey = (q: PanelQuotation) => q.country;

// ---------------------------------------------------------------------------
// Assertividade
// ---------------------------------------------------------------------------

/**
 * Assertividade = fechadas ÷ cotações com RFQ enviada no período.
 * Coorte pela data de envio da RFQ: das cotações cuja RFQ saiu no período,
 * quantas já estão FECHADAS. Contar as duas pontas por datas próprias poderia
 * passar de 100%. Cotação recente ainda em aberto pesa contra — é o retrato de
 * hoje, não o desfecho final.
 */
export function assertiveness(
  rows: PanelQuotation[],
  period: PanelPeriod,
): AssertivenessResult {
  let withRfq = 0;
  let closed = 0;
  for (const q of rows) {
    if (!q.rfqSentAt || !inPeriod(brtDay(q.rfqSentAt), period)) continue;
    withRfq += 1;
    if (q.state === 'FECHADA') closed += 1;
  }
  return { withRfq, closed, rate: withRfq > 0 ? closed / withRfq : null };
}

// ---------------------------------------------------------------------------
// SLA de envio das RFQs (horas úteis)
// ---------------------------------------------------------------------------

export interface BusinessHours {
  /** Hora de abertura em Brasília (inclusive). */
  startHour: number;
  /** Hora de fechamento em Brasília (exclusive). */
  endHour: number;
}

/** Expediente padrão: segunda a sexta, 8h às 18h de Brasília. Sem feriados. */
export const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  startHour: 8,
  endHour: 18,
};
/** Meta padrão de SLA, em horas úteis. Definição a confirmar com o Orsi. */
export const DEFAULT_SLA_HOURS = 4;

/** Instante ISO -> milissegundos no "relógio de Brasília" (lidos com getters UTC). */
function toBrtMs(iso: string): number {
  return new Date(iso).getTime() + BRT_OFFSET_HOURS * HOUR_MS;
}

function isWeekday(dayStartMs: number): boolean {
  const dow = new Date(dayStartMs).getUTCDay();
  return dow >= 1 && dow <= 5;
}

/** Horas úteis entre dois instantes (0 se o fim vem antes do início). */
export function businessHoursBetween(
  startIso: string,
  endIso: string,
  hours: BusinessHours = DEFAULT_BUSINESS_HOURS,
): number {
  const start = toBrtMs(startIso);
  const end = toBrtMs(endIso);
  if (!(end > start)) return 0;
  let total = 0;
  let day = Math.floor(start / DAY_MS) * DAY_MS;
  while (day < end) {
    if (isWeekday(day)) {
      const open = day + hours.startHour * HOUR_MS;
      const close = day + hours.endHour * HOUR_MS;
      const from = Math.max(open, start);
      const to = Math.min(close, end);
      if (to > from) total += to - from;
    }
    day += DAY_MS;
  }
  return total / HOUR_MS;
}

/**
 * O instante que fica `businessHours` horas úteis depois de `startIso`, em ISO
 * UTC. Usado pelos dados de demonstração para datar o envio da RFQ.
 */
export function addBusinessHours(
  startIso: string,
  businessHours: number,
  hours: BusinessHours = DEFAULT_BUSINESS_HOURS,
): string {
  let cursor = toBrtMs(startIso);
  let left = businessHours * HOUR_MS;
  for (let guard = 0; guard < 3660; guard += 1) {
    const day = Math.floor(cursor / DAY_MS) * DAY_MS;
    const open = day + hours.startHour * HOUR_MS;
    const close = day + hours.endHour * HOUR_MS;
    if (isWeekday(day) && cursor < close) {
      const from = Math.max(cursor, open);
      if (close - from >= left) {
        cursor = from + left;
        left = 0;
        break;
      }
      left -= close - from;
    }
    cursor = day + DAY_MS;
  }
  return new Date(cursor - BRT_OFFSET_HOURS * HOUR_MS).toISOString();
}

/**
 * SLA de envio: tempo entre o pedido do cliente e o envio das RFQs, em horas
 * úteis. Coorte pela data do PEDIDO no período. Pedido ainda sem RFQ fica fora
 * da média e é contado em `pending`.
 */
export function slaSummary(
  rows: PanelQuotation[],
  period: PanelPeriod,
  goalHours: number,
  hours: BusinessHours = DEFAULT_BUSINESS_HOURS,
): SlaResult {
  let measured = 0;
  let within = 0;
  let pending = 0;
  let sum = 0;
  for (const q of rows) {
    if (!inPeriod(brtDay(q.requestedAt), period)) continue;
    if (!q.rfqSentAt) {
      if (q.state !== 'CANCELADO' && q.state !== 'DECLINADA') pending += 1;
      continue;
    }
    const h = businessHoursBetween(q.requestedAt, q.rfqSentAt, hours);
    measured += 1;
    sum += h;
    if (h <= goalHours) within += 1;
  }
  return {
    measured,
    within,
    pending,
    avgHours: measured > 0 ? sum / measured : null,
    withinRate: measured > 0 ? within / measured : null,
  };
}

// ---------------------------------------------------------------------------
// Lista detalhada
// ---------------------------------------------------------------------------

export function routeLabel(q: PanelQuotation): string {
  if (!q.origin && !q.destination) return '—';
  return `${q.origin ?? '—'} → ${q.destination ?? '—'}`;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Busca por referência, cliente, rota, modal ou agente; sem acento e sem caixa. */
export function searchClosed(
  rows: PanelQuotation[],
  query: string,
): PanelQuotation[] {
  const q = normalize(query.trim());
  if (!q) return rows;
  return rows.filter((row) =>
    normalize(
      [
        row.reference,
        row.client,
        routeLabel(row),
        row.country ?? '',
        row.modal ? PANEL_MODAL_LABELS[row.modal] : '',
        row.winnerAgent ?? '',
      ].join(' '),
    ).includes(q),
  );
}

function sortValue(
  q: PanelQuotation,
  key: ClosedSortKey,
): string | number | null {
  switch (key) {
    case 'reference':
      return q.reference;
    case 'client':
      return q.client;
    case 'route':
      return routeLabel(q);
    case 'modal':
      return q.modal ? PANEL_MODAL_LABELS[q.modal] : null;
    case 'agent':
      return q.winnerAgent;
    case 'value':
      return q.valueBrl;
    case 'closedAt':
      return q.closedAt ? new Date(q.closedAt).getTime() : null;
  }
}

/** Ordena sem mutar; valor ausente vai sempre para o fim, nas duas direções. */
export function sortClosed(
  rows: PanelQuotation[],
  key: ClosedSortKey,
  dir: 'asc' | 'desc',
): PanelQuotation[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va === null && vb === null)
      return a.reference.localeCompare(b.reference);
    if (va === null) return 1;
    if (vb === null) return -1;
    const cmp =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'pt-BR');
    return cmp !== 0 ? sign * cmp : a.reference.localeCompare(b.reference);
  });
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

/** Fração -> "73%"; `null` -> "—". */
export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}

/** Horas decimais -> "3h20"; `null` -> "—". */
export function formatHours(hours: number | null): string {
  if (hours === null) return '—';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** "10/12/2026" a partir de um ISO, no dia de Brasília. */
export function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = brtDay(iso).split('-');
  return `${d}/${m}/${y}`;
}

/** "01/10/2026 a 10/12/2026" */
export function formatPeriod(period: PanelPeriod): string {
  const fmt = (day: string) => day.split('-').reverse().join('/');
  return period.from === period.to
    ? fmt(period.from)
    : `${fmt(period.from)} a ${fmt(period.to)}`;
}

/** "09/12/2026 às 14h30" a partir de um ISO, no horário de Brasília. */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const shifted = new Date(
    new Date(iso).getTime() + BRT_OFFSET_HOURS * HOUR_MS,
  );
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${formatDay(iso)} às ${hh}h${mm}`;
}
