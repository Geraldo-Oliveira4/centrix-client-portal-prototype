// Filtros de fechamento do Kanban da Cotação (pedido de 18/12/2026): "Agente
// homologado" (Todos / Sim / Não) e "Data de fechamento" (período).
//
// Os dois olham a PROPOSTA FECHADA: o agente vencedor (`winning_agent_id`) e
// `closed_at`. Cotação sem fechamento não tem nenhum dos dois, então nunca casa
// com um desses filtros ativo — mesma regra do Painel ("linha sem o campo não
// casa"). Homologação desconhecida (agente sem o campo) também não casa: o
// filtro afirma homologação, não a supõe.
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`.

import type { FreightAgent } from '../../../../types/freight-agent.ts';
import type { KanbanCard } from '../../../../types/quotation.ts';

export type HomologadoFilter = 'TODOS' | 'SIM' | 'NAO';

export const HOMOLOGADO_FILTER_OPTIONS: {
  value: HomologadoFilter;
  label: string;
}[] = [
  { value: 'TODOS', label: 'Todos' },
  { value: 'SIM', label: 'Sim' },
  { value: 'NAO', label: 'Não' },
];

/**
 * Os agentes carregados dizem algo sobre homologação? Hoje só os de
 * demonstração trazem o campo; a API do Centrix ainda não. Sem nenhum agente
 * com o campo, o filtro "Agente homologado" some da tela: com Sim ou Não ele
 * esvaziaria o quadro inteiro, porque homologação desconhecida não casa.
 */
export function hasHomologationData(
  agents: Pick<FreightAgent, 'homologated'>[] | undefined,
): boolean {
  return (agents ?? []).some((a) => typeof a.homologated === 'boolean');
}

export type AgentIndex = Map<
  string,
  Pick<FreightAgent, 'name' | 'homologated'>
>;

export function indexAgents(
  agents: Pick<FreightAgent, 'id' | 'name' | 'homologated'>[] | undefined,
): AgentIndex {
  return new Map((agents ?? []).map((a) => [a.id, a]));
}

export interface ClosedWinner {
  name: string;
  /** `null`: o cadastro do agente não diz. */
  homologated: boolean | null;
}

/** Agente da proposta fechada. Só cotação FECHADA com vencedor conhecido. */
export function closedWinner(
  card: Pick<KanbanCard, 'state' | 'winning_agent_id'>,
  agents: AgentIndex,
): ClosedWinner | null {
  if (card.state !== 'FECHADA' || !card.winning_agent_id) return null;
  const agent = agents.get(card.winning_agent_id);
  if (!agent) return null;
  return {
    name: agent.name,
    homologated:
      typeof agent.homologated === 'boolean' ? agent.homologated : null,
  };
}

export function matchesHomologado(
  card: Pick<KanbanCard, 'state' | 'winning_agent_id'>,
  agents: AgentIndex,
  filter: HomologadoFilter,
): boolean {
  if (filter === 'TODOS') return true;
  const winner = closedWinner(card, agents);
  if (!winner || winner.homologated === null) return false;
  return winner.homologated === (filter === 'SIM');
}

/**
 * `closed_at` dentro do período, limites `AAAA-MM-DD` inclusivos (lidos como
 * dia local, no mesmo padrão do filtro de recebimento). Sem limites: passa
 * tudo. Com limite e sem `closed_at` (cotação não fechada): não casa.
 */
export function isWithinClosingRange(
  closedAt: string | null | undefined,
  from: string,
  to: string,
): boolean {
  if (!from && !to) return true;
  if (!closedAt) return false;
  const t = new Date(closedAt).getTime();
  if (from && t < new Date(`${from}T00:00:00`).getTime()) return false;
  if (to && t > new Date(`${to}T23:59:59.999`).getTime()) return false;
  return true;
}
