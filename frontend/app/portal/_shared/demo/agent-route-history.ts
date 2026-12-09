// Agentes no passo 3 da Nova Cotação: recomendados para a rota x outros, com
// uma linha de histórico de RESPOSTA na rota.
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// ILUSTRATIVO. Não existe tabela de RFQ por rota neste repositório. O número
// sai da MESMA semente determinística que a Inteligência e o detalhe da
// cotação usam para o histórico de agente (`seededInt`, em
// `inteligencia/lib/intel-helpers.ts`, e `illustrativeAgentHistory`), agora
// chaveada por agente + rota: o mesmo agente na mesma rota dá sempre a mesma
// linha, e muda quando a rota muda. Os agentes são os que o cliente já tem
// (pré-aprovados pela Freitas); nomes do seed e das fixtures, fictícios.
//
// Abaixo de `SMALL_SAMPLE` pedidos na rota, a linha diz "sem histórico nesta
// rota" — o mesmo limite da Inteligência, e a mesma regra de não afirmar taxa
// em cima de dois casos.

import { seededInt } from '../../inteligencia/lib/intel-helpers.ts';

export const SMALL_SAMPLE = 3;
/** Taxa de resposta mínima para um agente ir para "Recomendados". */
export const RECOMMEND_MIN_RATE = 0.7;
/** No máximo três recomendados: a lista é atalho, não ranking. */
export const MAX_RECOMMENDED = 3;

export interface RouteEnds {
  origin: string | null;
  destination: string | null;
}

export interface AgentResponseHistory {
  /** Pedidos de cotação enviados a ele nesta rota. */
  requested: number;
  /** Quantos ele respondeu. */
  responded: number;
  /** Tempo médio de resposta, em dias (uma casa). */
  avgDays: number;
}

export interface AgentLike {
  id: string;
  name: string;
}

export interface AgentOption<A extends AgentLike = AgentLike> {
  agent: A;
  history: AgentResponseHistory | null;
  line: string;
}

/** "Shanghai, China (CNSHA)" -> "Shanghai". */
export function placeName(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  return value.split(',')[0].replace(/\s*\([A-Z]{5}\)\s*$/, '').trim() || null;
}

/** A chave da rota: sem os dois lados não há rota, e não há histórico. */
export function routeKey(route: RouteEnds): string | null {
  const from = placeName(route.origin);
  const to = placeName(route.destination);
  return from && to ? `${from.toLowerCase()}>${to.toLowerCase()}` : null;
}

export function routeLabel(route: RouteEnds): string | null {
  const from = placeName(route.origin);
  const to = placeName(route.destination);
  return from && to ? `${from} → ${to}` : null;
}

export function agentResponseHistory(
  agentId: string,
  route: RouteEnds,
): AgentResponseHistory | null {
  const key = routeKey(route);
  if (!key) return null;
  const seed = `${agentId}|${key}`;
  const requested = seededInt(seed + ':rfq', 0, 12);
  if (requested < SMALL_SAMPLE) return null;
  const responded = Math.max(0, requested - seededInt(seed + ':miss', 0, 3));
  const avgDays = seededInt(seed + ':days', 6, 30) / 10;
  return { requested, responded, avgDays };
}

function days(value: number): string {
  const text = value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${text} ${value < 2 ? 'dia' : 'dias'}`;
}

/** "respondeu 9 de 10 nesta rota · 1,2 dia em média" */
export function responseLine(history: AgentResponseHistory | null): string {
  if (!history) return 'sem histórico nesta rota';
  return `respondeu ${history.responded} de ${history.requested} nesta rota · ${days(history.avgDays)} em média`;
}

function rate(history: AgentResponseHistory): number {
  return history.requested > 0 ? history.responded / history.requested : 0;
}

/**
 * Divide os agentes em "Recomendados para esta rota" (já marcados) e "Outros"
 * (desmarcados). Recomendado = tem histórico na rota e respondeu pelo menos
 * `RECOMMEND_MIN_RATE` dos pedidos; ordenados pela taxa, depois pelo tempo de
 * resposta, depois pelo nome. Sem rota definida, ninguém é recomendado.
 */
export function splitAgentsForRoute<A extends AgentLike>(
  agents: A[],
  route: RouteEnds,
): { recommended: AgentOption<A>[]; others: AgentOption<A>[] } {
  const options = agents.map((agent) => {
    const history = agentResponseHistory(agent.id, route);
    return { agent, history, line: responseLine(history) };
  });
  const eligible = options
    .filter((o) => o.history && rate(o.history) >= RECOMMEND_MIN_RATE)
    .sort(
      (a, b) =>
        rate(b.history!) - rate(a.history!) ||
        a.history!.avgDays - b.history!.avgDays ||
        a.agent.name.localeCompare(b.agent.name, 'pt-BR'),
    )
    .slice(0, MAX_RECOMMENDED);
  const picked = new Set(eligible.map((o) => o.agent.id));
  const others = options
    .filter((o) => !picked.has(o.agent.id))
    .sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'pt-BR'));
  return { recommended: eligible, others };
}
