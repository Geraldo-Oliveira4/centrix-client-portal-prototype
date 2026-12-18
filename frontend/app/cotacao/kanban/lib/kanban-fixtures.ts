// Dados de demonstração do Kanban da Cotação (lado da Freitas).
//
// O protótipo não serve `/quotations/kanban` nem `/freight-agents` (o backend
// daqui só tem as rotas do portal). Sem isto o Kanban não abre na demonstração.
// Mesma regra do Painel: só no modo demonstração (sessão fictícia criada pelo
// portão de `app/context/auth/auth-context.tsx`); com login real, a API manda.
//
// TUDO FICTÍCIO. A fonte é a MESMA carteira do Painel (`buildPanelQuotations`)
// e a MESMA lista de agentes (`lib/demo-freight-agents.ts`), recortadas aos
// últimos `KANBAN_WINDOW_DAYS` dias: as duas telas concordam sobre quem fechou,
// quando e com qual agente homologado. O que o Painel não tem (produto, peso,
// exportador, prioridade, agentes da RFQ) é derivado aqui por hash da
// referência, sem sorteio.
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`.

import type { FreightAgent } from '../../../../types/freight-agent.ts';
import type {
  KanbanCard,
  KanbanColumnKey,
  QuotationKanban,
  QuotationModal,
  QuotationState,
  TipoEmbarque,
} from '../../../../types/quotation.ts';
import type { PanelQuotation } from '../../../../types/quotation-panel.ts';
import {
  DEMO_FREIGHT_AGENTS,
  demoAgentByName,
} from '../../../../lib/demo-freight-agents.ts';
import { buildPanelQuotations } from '../../painel/lib/panel-fixtures.ts';
import { brtDay } from '../../painel/lib/panel-metrics.ts';

/** Janela do Kanban: o que foi pedido, fechado ou perdido nestes dias. */
export const KANBAN_WINDOW_DAYS = 60;

const COLUMN_OF: Record<QuotationState, KanbanColumnKey> = {
  TRIAGEM_IA: 'PARA_COTAR',
  AGUARDANDO_DADOS: 'PARA_COTAR',
  COTANDO: 'COTANDO',
  PARA_ANALISE: 'PARA_ANALISE',
  REVISAO_AGENTE: 'PARA_ANALISE',
  ENVIADA_CLIENTE: 'ENVIADA_CLIENTE',
  APROVADA_PELO_CLIENTE: 'APROVADA_PELO_CLIENTE',
  FECHADA: 'FECHADA',
  DECLINADA: 'DECLINADA',
  CANCELADO: 'CANCELADO',
};

const COLUMNS: KanbanColumnKey[] = [
  'PARA_COTAR',
  'COTANDO',
  'PARA_ANALISE',
  'ENVIADA_CLIENTE',
  'APROVADA_PELO_CLIENTE',
  'FECHADA',
  'DECLINADA',
  'CANCELADO',
];

const PRODUCTS: [string, string][] = [
  ['Rolamentos de esferas', '8482.10.10'],
  ['Componentes eletrônicos', '8542.31.90'],
  ['Tecido de poliéster', '5407.61.00'],
  ['Peças automotivas', '8708.99.90'],
  ['Resina plástica', '3907.61.00'],
  ['Máquinas têxteis', '8445.19.29'],
  ['Insumo farmacêutico', '2941.10.10'],
  ['Painéis de MDF', '4411.13.10'],
];

const EXPORTERS = [
  'Exportadora Exemplo Ltd.',
  'Fábrica Fictícia Co.',
  'Industrial Modelo GmbH',
  'Comercial Demonstração S.A.',
  'Manufatura Exemplo Inc.',
];

/** Hash estável (FNV-1a 32 bits), o mesmo do Painel. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function pick<T>(list: T[], reference: string, salt: string): T {
  return list[hash(reference + ':' + salt) % list.length];
}

function modalOf(q: PanelQuotation): {
  modal: QuotationModal | null;
  tipo: TipoEmbarque | null;
} {
  switch (q.modal) {
    case 'MARITIMO_FCL':
      return { modal: 'MARITIMO', tipo: 'FCL' };
    case 'MARITIMO_LCL':
      return { modal: 'MARITIMO', tipo: 'LCL' };
    case 'AEREO':
      return { modal: 'AEREO', tipo: null };
    case 'RODOVIARIO':
      return { modal: 'RODOVIARIO', tipo: null };
    default:
      return { modal: null, tipo: null };
  }
}

/** Agentes da RFQ: o vencedor (se houver) e mais dois, pela referência. */
function rfqAgentIds(q: PanelQuotation, winnerId: string | null): string[] {
  if (!q.rfqSentAt) return [];
  const ids = new Set<string>(winnerId ? [winnerId] : []);
  let salt = 0;
  while (ids.size < 3) {
    ids.add(pick(DEMO_FREIGHT_AGENTS, q.reference, `rfq${salt}`).id);
    salt += 1;
  }
  return Array.from(ids);
}

/** Câmbio fixo de demonstração para o valor fechado em USD. */
const DEMO_BRL_PER_USD = 5.4;

export function toKanbanCard(q: PanelQuotation): KanbanCard {
  const { modal, tipo } = modalOf(q);
  const [product, ncm] = pick(PRODUCTS, q.reference, 'produto');
  const winnerId = q.winnerAgent
    ? (demoAgentByName(q.winnerAgent)?.id ?? null)
    : null;
  const air = modal === 'AEREO';
  const weight = 100 * (1 + (hash(q.reference + ':peso') % (air ? 30 : 250)));
  const priority = hash(q.reference + ':prioridade') % 100;
  return {
    id: q.id,
    reference: q.reference,
    state: q.state,
    priority_score: priority,
    completeness_score: 80 + (hash(q.reference + ':completo') % 21),
    service_type: 'IMPORTACAO',
    modal,
    tipo_embarque: tipo,
    tipo_cotacao: null,
    data_cotacao: brtDay(q.requestedAt),
    origin: q.origin && q.country ? `${q.origin}, ${q.country}` : q.origin,
    porto_embarque: air ? null : q.origin,
    porto_destino: !air && q.destination ? [q.destination] : null,
    aeroporto_embarque: air ? q.origin : null,
    aeroporto_destino: air && q.destination ? [q.destination] : null,
    incluir_entrega_destino_final: null,
    incoterm: pick(['FOB', 'EXW', 'FCA', 'CIF'], q.reference, 'incoterm'),
    product,
    desired_deadline: null,
    data_prontidao: null,
    data_limite_necessidade: null,
    declared_value: null,
    declared_value_currency: null,
    stackability: null,
    carga_tombavel: null,
    insurance_required: null,
    destination_yard: null,
    endereco_entrega_final: null,
    necessidade_descarga: null,
    ncm,
    exportador: pick(EXPORTERS, q.reference, 'exportador'),
    pais_procedencia: q.country,
    peso_taxado: weight,
    observations: null,
    carga_perigosa: null,
    un_number: null,
    imo_class: null,
    temperatura_min: null,
    temperatura_max: null,
    client_reference: null,
    agente_define_porto_embarque: null,
    agente_define_porto_destino: null,
    agente_define_aeroporto_embarque: null,
    agente_define_aeroporto_destino: null,
    agente_define_local_coleta: null,
    ptax_negociada: null,
    price_or_performance: null,
    urgency: priority >= 90 ? 'URGENTE' : null,
    analyst_id: null,
    analyst_name: q.analyst,
    client_id: null,
    exporter_id: null,
    sender_email: null,
    client_match_status: 'matched',
    client_match_candidates: null,
    confidence_scores: null,
    extraction_status: null,
    extraction_model: null,
    extracted_at: null,
    original_email_s3_key: null,
    attachments_s3_keys: {},
    created_at: q.requestedAt,
    updated_at: q.closedAt ?? q.lostAt ?? q.sentToClientAt ?? q.requestedAt,
    sent_at: q.sentToClientAt,
    closed_at: q.closedAt,
    declined_at: q.state === 'DECLINADA' ? q.lostAt : null,
    client: {
      id: 'demo-client-' + hash(q.client).toString(16),
      name: q.client,
      sector: null,
      email: 'contato@exemplo.local',
      company_code: null,
      cnpj: null,
      razao_social: null,
      endereco: null,
      importador: null,
      adquirente: null,
      importacao_direta: false,
      tier: 'MANTER',
      is_vip: false,
      created_at: q.requestedAt,
    },
    decline_reason: null,
    winning_agent_id: winnerId,
    quoted_value_usd:
      q.valueBrl === null ? null : Math.round(q.valueBrl / DEMO_BRL_PER_USD),
    originated_from_id: null,
    recotacao_motivo: null,
    rfq_agent_ids: rfqAgentIds(q, winnerId),
    created_by_portal: q.source === 'PORTAL',
    proposal_count: q.rfqSentAt
      ? 2 + (hash(q.reference + ':propostas') % 3)
      : 0,
  };
}

function daysAgo(today: string, days: number): string {
  return new Date(new Date(today + 'T12:00:00Z').getTime() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Entra no Kanban: pedida, fechada ou perdida dentro da janela. */
function inWindow(q: PanelQuotation, since: string): boolean {
  return [q.requestedAt, q.closedAt, q.lostAt].some(
    (iso) => iso !== null && brtDay(iso) >= since,
  );
}

export function buildKanbanFixtures(today: string): QuotationKanban {
  const since = daysAgo(today, KANBAN_WINDOW_DAYS);
  const board = Object.fromEntries(
    COLUMNS.map((c) => [c, { count: 0, items: [] as KanbanCard[] }]),
  ) as QuotationKanban;
  for (const q of buildPanelQuotations(today)) {
    if (!inWindow(q, since)) continue;
    const column = board[COLUMN_OF[q.state]];
    column.items.push(toKanbanCard(q));
    column.count += 1;
  }
  return board;
}

/** Os agentes de demonstração no formato do cadastro, com `homologated`. */
export function buildDemoFreightAgents(): FreightAgent[] {
  return DEMO_FREIGHT_AGENTS.map((a) => ({
    id: a.id,
    name: a.name,
    email: `cotacao@${a.id.replace('demo-agent-', '')}.exemplo.local`,
    preferred_channel: null,
    reliability_score: null,
    total_quotations: 0,
    error_count: 0,
    modal_regions: null,
    certificacao_oea: null,
    data_validade_oea: null,
    carga_imo: null,
    homologated: a.homologated,
    contacts: [],
    created_at: '2026-01-01T12:00:00.000Z',
    updated_at: null,
  }));
}
