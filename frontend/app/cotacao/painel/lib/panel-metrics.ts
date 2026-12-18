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
  AssertivenessScope,
  ClosedDateBasis,
  ClosedSortKey,
  HomologatedShare,
  MonthBar,
  MonthlyGoals,
  PanelFilterChip,
  PanelFilterKey,
  PanelFilterOption,
  PanelFilters,
  PanelPeriod,
  PanelPeriodPreset,
  PanelQuotation,
  Ranking,
  SlaResult,
} from '../../../../types/quotation-panel.ts';
import {
  PANEL_HOMOLOGATED_LABELS,
  PANEL_MODAL_LABELS,
  PANEL_SOURCE_LABELS,
} from '../../../../types/quotation-panel.ts';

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

/**
 * Dia que posiciona uma FECHADA no período, pela data escolhida no seletor
 * "Data de abertura / Data de fechamento". Fechamento é o padrão (e era a
 * única base até 18/12/2026). Abertura = pedido do cliente (`requestedAt`).
 * Só cotação FECHADA com data de fechamento entra, nas duas bases.
 */
function closedDay(
  q: PanelQuotation,
  basis: ClosedDateBasis = 'fechamento',
): string | null {
  if (q.state !== 'FECHADA' || !q.closedAt) return null;
  return brtDay(basis === 'abertura' ? q.requestedAt : q.closedAt);
}

export const DEFAULT_CLOSED_DATE_BASIS: ClosedDateBasis = 'fechamento';

/** Cotações FECHADAS com a data da base escolhida dentro do período. */
export function closedInPeriod(
  rows: PanelQuotation[],
  period: PanelPeriod,
  basis: ClosedDateBasis = DEFAULT_CLOSED_DATE_BASIS,
): PanelQuotation[] {
  return rows.filter((q) => {
    const day = closedDay(q, basis);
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
  basis: ClosedDateBasis = DEFAULT_CLOSED_DATE_BASIS,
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
    const day = closedDay(q, basis);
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
 * As fechadas que compõem a coluna de um mês do gráfico (o detalhe ao clicar
 * na barra). Mesma regra de `monthlyClosed`: mês tocado pelo período conta só
 * os dias do período; mês fora dele conta inteiro.
 */
export function closedInMonth(
  rows: PanelQuotation[],
  monthKey: string,
  period: PanelPeriod,
  basis: ClosedDateBasis = DEFAULT_CLOSED_DATE_BASIS,
): PanelQuotation[] {
  const touched = monthsInPeriod(period).includes(monthKey);
  return rows.filter((q) => {
    const day = closedDay(q, basis);
    if (!day || day.slice(0, 7) !== monthKey) return false;
    return !touched || inPeriod(day, period);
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
// Filtros (cliente, modal, agente, analista, origem e país)
// ---------------------------------------------------------------------------
//
// Regras:
//   - Dimensões se combinam com E; valores da mesma dimensão, com OU.
//   - Lista vazia = dimensão sem filtro. Linha sem o campo (sem agente
//     vencedor, sem país) nunca casa com um filtro ativo naquela dimensão.
//   - Agente é o agente VENCEDOR, que só existe na cotação fechada. Com filtro
//     de agente sobram só fechadas, e a assertividade daria 100% por
//     construção: por isso ela não se aplica (`assertivenessApplies`).
//   - A meta mensal é da operação inteira. Com qualquer filtro ativo, comparar
//     um recorte com ela seria comparar coisas diferentes (`goalApplies`).

export const FILTER_KEYS: PanelFilterKey[] = [
  'clients',
  'modals',
  'agents',
  'homologated',
  'analysts',
  'sources',
  'countries',
];

export const FILTER_DIMENSION_LABELS: Record<PanelFilterKey, string> = {
  clients: 'Cliente',
  modals: 'Modal',
  agents: 'Agente',
  homologated: 'Agente homologado',
  analysts: 'Analista',
  sources: 'Origem',
  countries: 'País',
};

export const EMPTY_FILTERS: PanelFilters = {
  clients: [],
  modals: [],
  agents: [],
  homologated: [],
  analysts: [],
  sources: [],
  countries: [],
};

function fieldOf(q: PanelQuotation, key: PanelFilterKey): string | null {
  switch (key) {
    case 'clients':
      return q.client;
    case 'modals':
      return q.modal;
    case 'agents':
      return q.winnerAgent;
    case 'homologated':
      // Agente PRINCIPAL, não só o vencedor: assim o filtro recorta também RFQ,
      // SLA e perdas, como os outros filtros (18/12/2026).
      return q.leadAgentHomologated === null
        ? null
        : q.leadAgentHomologated
          ? 'SIM'
          : 'NAO';
    case 'analysts':
      return q.analyst;
    case 'sources':
      return q.source;
    case 'countries':
      return q.country;
  }
}

/** Rótulo de um valor de filtro (modal e origem guardam código). */
export function filterValueLabel(key: PanelFilterKey, value: string): string {
  if (key === 'modals')
    return (
      PANEL_MODAL_LABELS[value as keyof typeof PANEL_MODAL_LABELS] ?? value
    );
  if (key === 'sources')
    return (
      PANEL_SOURCE_LABELS[value as keyof typeof PANEL_SOURCE_LABELS] ?? value
    );
  if (key === 'homologated')
    return (
      PANEL_HOMOLOGATED_LABELS[
        value as keyof typeof PANEL_HOMOLOGATED_LABELS
      ] ?? value
    );
  return value;
}

/**
 * "Agente homologado" é escolha única: escolher um valor substitui o outro, e
 * escolher o que já está ativo volta para Todos.
 */
export function setHomologatedFilter(
  filters: PanelFilters,
  value: 'SIM' | 'NAO' | null,
): PanelFilters {
  return { ...filters, homologated: value ? [value] : [] };
}

export function matchesFilters(
  q: PanelQuotation,
  filters: PanelFilters,
): boolean {
  for (const key of FILTER_KEYS) {
    const wanted = filters[key];
    if (wanted.length === 0) continue;
    const field = fieldOf(q, key);
    if (field === null || !wanted.includes(field)) return false;
  }
  return true;
}

export function applyFilters(
  rows: PanelQuotation[],
  filters: PanelFilters,
): PanelQuotation[] {
  return hasActiveFilters(filters)
    ? rows.filter((q) => matchesFilters(q, filters))
    : rows;
}

export function activeFilterCount(filters: PanelFilters): number {
  return FILTER_KEYS.reduce((n, key) => n + filters[key].length, 0);
}

export function hasActiveFilters(filters: PanelFilters): boolean {
  return activeFilterCount(filters) > 0;
}

/**
 * Liga ou desliga um valor numa dimensão (seleção múltipla). "Agente
 * homologado" é a exceção: escolha única.
 */
export function toggleFilterValue(
  filters: PanelFilters,
  key: PanelFilterKey,
  value: string,
): PanelFilters {
  const current = filters[key];
  if (key === 'homologated')
    return {
      ...filters,
      homologated: current.includes(value) ? [] : [value],
    };
  return {
    ...filters,
    [key]: current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value],
  };
}

/** O X do chip: tira um valor. */
export function removeFilterValue(
  filters: PanelFilters,
  key: PanelFilterKey,
  value: string,
): PanelFilters {
  return { ...filters, [key]: filters[key].filter((v) => v !== value) };
}

/** "Limpar filtros": tudo, inclusive o país vindo do ranking. O período fica. */
export function clearFilters(): PanelFilters {
  return { ...EMPTY_FILTERS };
}

export type RankingDimension = 'agent' | 'modal' | 'country';

const RANKING_FILTER_KEY: Record<RankingDimension, PanelFilterKey> = {
  agent: 'agents',
  modal: 'modals',
  country: 'countries',
};

/** Rótulo de linha do ranking -> valor do filtro (modal volta a ser código). */
function rankingValue(dimension: RankingDimension, label: string): string {
  if (dimension !== 'modal') return label;
  const found = (Object.entries(PANEL_MODAL_LABELS) as [string, string][]).find(
    ([, l]) => l === label,
  );
  return found ? found[0] : label;
}

/**
 * Clique numa barra de ranking: aquele valor passa a ser o filtro da dimensão
 * (substitui o que havia nela, é um recorte "só este"). Clicar de novo na barra
 * que já é o filtro único da dimensão tira o filtro.
 */
export function applyRankingClick(
  filters: PanelFilters,
  dimension: RankingDimension,
  label: string,
): PanelFilters {
  const key = RANKING_FILTER_KEY[dimension];
  const value = rankingValue(dimension, label);
  const current = filters[key];
  const only = current.length === 1 && current[0] === value;
  return { ...filters, [key]: only ? [] : [value] };
}

/** A barra do ranking está ativa como filtro? */
export function isRankingActive(
  filters: PanelFilters,
  dimension: RankingDimension,
  label: string,
): boolean {
  return filters[RANKING_FILTER_KEY[dimension]].includes(
    rankingValue(dimension, label),
  );
}

/** Chips dos filtros ativos, na ordem das dimensões e da escolha. */
export function filterChips(filters: PanelFilters): PanelFilterChip[] {
  return FILTER_KEYS.flatMap((key) =>
    filters[key].map((value) => ({
      key,
      value,
      label: `${FILTER_DIMENSION_LABELS[key]}: ${filterValueLabel(key, value)}`,
    })),
  );
}

/**
 * Opções de um seletor: os valores que existem na carteira inteira (não só no
 * período, para a lista não mudar ao trocar o período), em ordem alfabética;
 * modal e origem na ordem fixa dos rótulos. Valor já escolhido que não existe
 * mais nos dados continua na lista, para poder ser desmarcado.
 */
export function filterOptions(
  rows: PanelQuotation[],
  key: PanelFilterKey,
  selected: string[] = [],
): PanelFilterOption[] {
  const present = new Set<string>(selected);
  for (const q of rows) {
    const v = fieldOf(q, key);
    if (v) present.add(v);
  }
  const fixedOrder =
    key === 'modals'
      ? Object.keys(PANEL_MODAL_LABELS)
      : key === 'sources'
        ? Object.keys(PANEL_SOURCE_LABELS)
        : key === 'homologated'
          ? Object.keys(PANEL_HOMOLOGATED_LABELS)
          : null;
  const values = fixedOrder
    ? fixedOrder.filter((v) => present.has(v))
    : Array.from(present).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return values.map((value) => ({
    value,
    label: filterValueLabel(key, value),
  }));
}

/**
 * Com filtro de AGENTE a assertividade é "—": ele olha o vencedor, que só
 * existe na fechada, e a taxa daria 100%. O filtro de homologado não entra
 * aqui: ele olha o agente principal, que toda cotação com RFQ tem, então
 * numerador e denominador são recortados juntos.
 */
export function assertivenessApplies(filters: PanelFilters): boolean {
  return filters.agents.length === 0;
}

/**
 * Visão da assertividade que vale com os filtros de agora. Com "Agente
 * homologado" ativo o recorte já escolheu os agentes: "Só homologados" daria o
 * mesmo número (Sim) ou 0% (Não), então a tela usa "Todos" e esconde o seletor.
 */
export function effectiveAssertivenessScope(
  scope: AssertivenessScope,
  filters: Pick<PanelFilters, 'homologated'>,
): AssertivenessScope {
  return filters.homologated.length > 0 ? 'todos' : scope;
}

/**
 * Os dados carregados dizem algo sobre homologação? Basta uma cotação com
 * `winnerHomologated` preenchido. Sem nenhuma, o filtro "Agente homologado"
 * some: com Sim ou Não ele zeraria a tela, porque `null` não casa.
 */
export function homologationKnown(rows: PanelQuotation[]): boolean {
  return rows.some(
    (q) => q.winnerHomologated !== null || q.leadAgentHomologated !== null,
  );
}

/**
 * % fechado com homologados = FECHADAS no período com agente vencedor
 * homologado ÷ total de FECHADAS no período (mesma base de data das fechadas).
 * Recebe as fechadas já recortadas (`closedInPeriod`). Fechada sem agente
 * vencedor conta no total e não no numerador: não há como afirmar homologação.
 */
export function homologatedShare(
  closed: PanelQuotation[],
  known = true,
): HomologatedShare {
  const homologated = closed.filter((q) => q.winnerHomologated === true).length;
  return {
    closed: closed.length,
    homologated,
    rate: known && closed.length > 0 ? homologated / closed.length : null,
    known,
  };
}

/**
 * Texto dos cartões que dependem da homologação quando os dados carregados não
 * a trazem (`homologationKnown` falso). Ausência não vira zero: "0% com
 * homologados" afirmaria que nenhum agente é homologado.
 */
export const HOMOLOGATION_MISSING_NOTE =
  'Sem dado de homologação dos agentes nos dados carregados.';

export function goalApplies(filters: PanelFilters): boolean {
  return !hasActiveFilters(filters);
}

/**
 * Nada para mostrar no período: nenhuma cotação pedida, com RFQ enviada,
 * enviada ao cliente, fechada ou perdida dentro dele. É o que decide o estado
 * vazio da tela inteira.
 */
export function isPanelEmpty(
  rows: PanelQuotation[],
  period: PanelPeriod,
): boolean {
  const hit = (iso: string | null) =>
    iso !== null && inPeriod(brtDay(iso), period);
  return !rows.some(
    (q) =>
      hit(q.requestedAt) ||
      hit(q.rfqSentAt) ||
      hit(q.sentToClientAt) ||
      hit(q.closedAt) ||
      hit(q.lostAt),
  );
}

// ---------------------------------------------------------------------------
// Assertividade (D036, 14/12/2026)
// ---------------------------------------------------------------------------

/**
 * Assertividade = cotações FECHADAS no período ÷ cotações com RFQ ENVIADA aos
 * agentes no período. Cada ponta conta pela própria data (fechamento e envio
 * da RFQ): as fechadas NÃO são filtradas pelas RFQs do período. Por isso, num
 * período curto, a taxa pode passar de 100% (fechamentos de RFQs enviadas
 * antes) — e não é limitada: a tela mostra o valor real com uma nota.
 *
 * Duas visões, com o mesmo denominador: "Só homologados" conta no numerador só
 * o fechamento com agente homologado (o que a Freitas rentabiliza); "Todos"
 * conta qualquer fechamento.
 */
export function assertiveness(
  rows: PanelQuotation[],
  period: PanelPeriod,
  basis: ClosedDateBasis = DEFAULT_CLOSED_DATE_BASIS,
): AssertivenessResult {
  let rfqSent = 0;
  let closedAll = 0;
  let closedHomologated = 0;
  for (const q of rows) {
    if (q.rfqSentAt && inPeriod(brtDay(q.rfqSentAt), period)) rfqSent += 1;
    const day = closedDay(q, basis);
    if (day !== null && inPeriod(day, period)) {
      closedAll += 1;
      if (q.winnerHomologated === true) closedHomologated += 1;
    }
  }
  return {
    rfqSent,
    closedAll,
    closedHomologated,
    rateAll: rfqSent > 0 ? closedAll / rfqSent : null,
    rateHomologated: rfqSent > 0 ? closedHomologated / rfqSent : null,
  };
}

/** A taxa e o numerador da visão escolhida no cartão. */
/**
 * A taxa e o numerador da visão escolhida no cartão. Sem dado de homologação
 * (`homologationKnown` falso), "Só homologados" não tem taxa: `rate` null e
 * `missingHomologation` true, nunca 0%. "Todos" não depende dela.
 */
export function assertivenessView(
  r: AssertivenessResult,
  scope: AssertivenessScope,
  homologationKnown = true,
): { closed: number; rate: number | null; missingHomologation: boolean } {
  if (scope === 'homologados')
    return homologationKnown
      ? {
          closed: r.closedHomologated,
          rate: r.rateHomologated,
          missingHomologation: false,
        }
      : { closed: r.closedHomologated, rate: null, missingHomologation: true };
  return { closed: r.closedAll, rate: r.rateAll, missingHomologation: false };
}

// ---------------------------------------------------------------------------
// Motivos de não fechamento
// ---------------------------------------------------------------------------

/**
 * Cotações enviadas ao cliente que não fecharam (DECLINADA ou CANCELADO depois
 * do envio), com o desfecho dentro do período. Sem motivo registrado, a linha
 * sai do ranking e conta em `missing`.
 */
export function lostInPeriod(
  rows: PanelQuotation[],
  period: PanelPeriod,
): PanelQuotation[] {
  return rows.filter(
    (q) => q.lostAt !== null && inPeriod(brtDay(q.lostAt), period),
  );
}

export const lossReasonKey = (q: PanelQuotation) => q.lossReason;

// ---------------------------------------------------------------------------
// SLA de envio: da RFQ aos agentes até a cotação ao cliente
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
/** Meta padrão de SLA, em horas CORRIDAS (Orsi, 11/12/2026). */
export const DEFAULT_SLA_HOURS = 24;

/** Instante ISO -> milissegundos no "relógio de Brasília" (lidos com getters UTC). */
function toBrtMs(iso: string): number {
  return new Date(iso).getTime() + BRT_OFFSET_HOURS * HOUR_MS;
}

function isWeekday(dayStartMs: number): boolean {
  const dow = new Date(dayStartMs).getUTCDay();
  return dow >= 1 && dow <= 5;
}

/** Horas corridas entre dois instantes (0 se o fim vem antes do início). */
export function hoursBetween(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return ms > 0 ? ms / HOUR_MS : 0;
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

/** Estados em que a cotação parou sem ser enviada ao cliente nem estar a caminho. */
const STOPPED_STATES = new Set(['CANCELADO', 'DECLINADA']);

/**
 * SLA de envio = do envio da RFQ aos agentes até o envio da cotação ao cliente.
 * Coorte pela data da RFQ no período. A meta é em horas CORRIDAS; a média sai
 * nas duas réguas (corridas e úteis). RFQ enviada e cotação ainda não enviada
 * fica fora da média e conta em `pending` (cotação que parou antes, cancelada
 * ou declinada, não conta em lugar nenhum).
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
  let sumBusiness = 0;
  for (const q of rows) {
    if (!q.rfqSentAt || !inPeriod(brtDay(q.rfqSentAt), period)) continue;
    if (!q.sentToClientAt) {
      if (!STOPPED_STATES.has(q.state)) pending += 1;
      continue;
    }
    const h = hoursBetween(q.rfqSentAt, q.sentToClientAt);
    measured += 1;
    sum += h;
    sumBusiness += businessHoursBetween(q.rfqSentAt, q.sentToClientAt, hours);
    if (h <= goalHours) within += 1;
  }
  return {
    measured,
    within,
    pending,
    avgHours: measured > 0 ? sum / measured : null,
    avgBusinessHours: measured > 0 ? sumBusiness / measured : null,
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

/** Busca por referência, cliente, rota, modal, agente ou analista; sem acento e sem caixa. */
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
        row.analyst ?? '',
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
    case 'sentToClientAt':
      return q.sentToClientAt ? new Date(q.sentToClientAt).getTime() : null;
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
// Linha do tempo do detalhe (sanfona da lista e do gráfico)
// ---------------------------------------------------------------------------

export interface TimelineStep {
  key: 'pedido' | 'rfq' | 'envio' | 'fechamento';
  label: string;
  /** ISO, ou `null` quando a etapa ainda não aconteceu. */
  at: string | null;
  /** Intervalo desde a etapa anterior, por extenso. */
  note: string | null;
  /** Só no envio ao cliente: dentro ou fora da meta de SLA (horas corridas). */
  sla: 'dentro' | 'fora' | null;
}

/**
 * As quatro datas da cotação, na ordem. Os intervalos usam as MESMAS contas
 * dos cartões: horas úteis até a RFQ e SLA em horas corridas contra a meta.
 */
export function quotationTimeline(
  q: PanelQuotation,
  slaHours: number,
): TimelineStep[] {
  const rfqHours = q.rfqSentAt
    ? businessHoursBetween(q.requestedAt, q.rfqSentAt)
    : null;
  const slaRun =
    q.rfqSentAt && q.sentToClientAt
      ? hoursBetween(q.rfqSentAt, q.sentToClientAt)
      : null;
  const closeDays =
    q.sentToClientAt && q.closedAt
      ? Math.round(hoursBetween(q.sentToClientAt, q.closedAt) / 24)
      : null;
  return [
    {
      key: 'pedido',
      label: 'Pedido do cliente',
      at: q.requestedAt,
      note: null,
      sla: null,
    },
    {
      key: 'rfq',
      label: 'RFQ aos agentes',
      at: q.rfqSentAt,
      note: rfqHours === null ? null : `${formatHours(rfqHours)} úteis depois`,
      sla: null,
    },
    {
      key: 'envio',
      label: 'Enviada ao cliente',
      at: q.sentToClientAt,
      note: slaRun === null ? null : `${formatHours(slaRun)} corridas depois`,
      sla: slaRun === null ? null : slaRun <= slaHours ? 'dentro' : 'fora',
    },
    {
      key: 'fechamento',
      label: 'Fechamento',
      at: q.closedAt,
      note:
        closeDays === null
          ? null
          : closeDays <= 0
            ? 'no mesmo dia'
            : `${closeDays} ${closeDays === 1 ? 'dia' : 'dias'} depois`,
      sla: null,
    },
  ];
}

/** "09/12 · 14h30": a data curta da linha do tempo, no horário de Brasília. */
export function formatShortDateTime(iso: string | null): string {
  if (!iso) return '—';
  const full = formatDateTime(iso); // "09/12/2026 às 14h30"
  return `${full.slice(0, 5)} · ${full.slice(-5)}`;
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
