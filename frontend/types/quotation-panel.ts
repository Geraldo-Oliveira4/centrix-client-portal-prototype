// Painel gerencial da Cotação (lado da Freitas, `/cotacao/painel`).
//
// Uma linha por cotação, já achatada para o painel: o painel não lê o payload
// de cotação direto, e sim esta projeção, montada pelos dados de demonstração
// (`app/cotacao/painel/lib/panel-fixtures.ts`). Quando houver endpoint, é ele
// que devolve este formato.

import type { QuotationState } from './quotation.ts';

/** Modal do painel: o marítimo se divide pelo tipo de embarque (FCL/LCL). */
export type PanelModal =
  | 'MARITIMO_FCL'
  | 'MARITIMO_LCL'
  | 'AEREO'
  | 'RODOVIARIO';

export const PANEL_MODAL_LABELS: Record<PanelModal, string> = {
  MARITIMO_FCL: 'Marítimo FCL',
  MARITIMO_LCL: 'Marítimo LCL',
  AEREO: 'Aéreo',
  RODOVIARIO: 'Rodoviário',
};

/** De onde veio o pedido: aberto pelo cliente no portal ou pela Freitas. */
export type PanelSource = 'PORTAL' | 'FREITAS';

export const PANEL_SOURCE_LABELS: Record<PanelSource, string> = {
  PORTAL: 'Portal do cliente',
  FREITAS: 'Freitas',
};

export interface PanelQuotation {
  id: string;
  reference: string;
  client: string;
  origin: string | null;
  destination: string | null;
  /** País de procedência da carga. */
  country: string | null;
  modal: PanelModal | null;
  state: QuotationState;
  /** Pedido do cliente (ISO com fuso). */
  requestedAt: string;
  /** Envio das RFQs aos agentes. `null`: RFQ ainda não enviada. */
  rfqSentAt: string | null;
  /**
   * Envio da cotação ao cliente. `null`: ainda não saiu,
   * ou a cotação parou antes (sem resposta dos agentes, cancelada no preparo).
   */
  sentToClientAt: string | null;
  /** Fechamento. Só cotação FECHADA tem. */
  closedAt: string | null;
  winnerAgent: string | null;
  /**
   * O agente vencedor é homologado pela Freitas (o fechamento que ela
   * rentabiliza). `null` quando não há agente vencedor.
   */
  winnerHomologated: boolean | null;
  /**
   * Agente principal da cotação, a referência do filtro "Agente homologado"
   * para TODAS as cotações (não só as fechadas): o vencedor na fechada; antes
   * disso, o da melhor proposta recebida (ou, sem proposta ainda, o primeiro
   * convidado na RFQ). `null` sem RFQ enviada.
   */
  leadAgent: string | null;
  /** O agente principal é homologado. `null` sem agente principal. */
  leadAgentHomologated: boolean | null;
  /**
   * Desfecho sem fechamento (DECLINADA ou CANCELADO depois de a cotação ter
   * sido enviada ao cliente): quando e por quê. `null` nos dois quando não se
   * aplica; motivo pode faltar mesmo com data (não registrado).
   */
  lostAt: string | null;
  lossReason: string | null;
  valueBrl: number | null;
  /** Analista responsável pela cotação. */
  analyst: string | null;
  source: PanelSource;
}

/**
 * Dimensões filtráveis. `countries` só entra pelo clique no ranking de país;
 * as outras também têm seletor na linha de filtros.
 */
export type PanelFilterKey =
  | 'clients'
  | 'modals'
  | 'agents'
  | 'homologated'
  | 'analysts'
  | 'sources'
  | 'countries';

/**
 * Valores do filtro "Agente homologado". Escolha única (Todos / Sim / Não):
 * guardado como lista de no máximo um valor, para entrar nos chips e no
 * "Limpar filtros" como as outras dimensões. Lista vazia = Todos.
 */
export type PanelHomologatedValue = 'SIM' | 'NAO';

export const PANEL_HOMOLOGATED_LABELS: Record<PanelHomologatedValue, string> = {
  SIM: 'Sim',
  NAO: 'Não',
};

/**
 * Data que posiciona uma cotação FECHADA no período: a do fechamento (padrão)
 * ou a da abertura (pedido do cliente). Vale para as métricas de fechadas;
 * RFQ, SLA e perdas seguem cada uma a própria data.
 */
export type ClosedDateBasis = 'fechamento' | 'abertura';

export const CLOSED_DATE_BASIS_LABELS: Record<ClosedDateBasis, string> = {
  abertura: 'Data de abertura',
  fechamento: 'Data de fechamento',
};

/**
 * Valores escolhidos por dimensão. Lista vazia = dimensão sem filtro. Modal e
 * origem guardam o CÓDIGO (`MARITIMO_FCL`, `PORTAL`), não o rótulo.
 */
export type PanelFilters = Record<PanelFilterKey, string[]>;

export interface PanelFilterOption {
  value: string;
  label: string;
}

/** Um filtro ativo, como o chip o mostra. */
export interface PanelFilterChip {
  key: PanelFilterKey;
  value: string;
  /** "Agente: Alpha Cargo" */
  label: string;
}

export type PanelPeriodPreset = 'mes' | '3m' | 'ano' | 'personalizado';

/** Período em dias de calendário de Brasília, `AAAA-MM-DD`, ambos inclusive. */
export interface PanelPeriod {
  from: string;
  to: string;
}

/** Meta de cotações fechadas por mês, chave `AAAA-MM`. */
export type MonthlyGoals = Record<string, number>;

export interface MonthBar {
  /** `AAAA-MM` */
  key: string;
  /** "jan", "fev"... (com o ano quando o gráfico cruza anos) */
  label: string;
  count: number;
  goal: number | null;
  inPeriod: boolean;
  /** Mês que ainda não começou. */
  future: boolean;
}

export interface RankingItem {
  label: string;
  count: number;
}

export interface Ranking {
  items: RankingItem[];
  /** Linhas que ficaram fora por não terem o campo (nunca viram balde no topo). */
  missing: number;
}

/** As duas visões do cartão de assertividade. */
export type AssertivenessScope = 'homologados' | 'todos';

export interface AssertivenessResult {
  /** Cotações com RFQ enviada aos agentes no período (pela data da RFQ). */
  rfqSent: number;
  /** Fechadas no período, qualquer agente. */
  closedAll: number;
  /** Fechadas no período com agente homologado. */
  closedHomologated: number;
  /**
   * `null` quando nenhuma RFQ foi enviada no período (a tela mostra "—").
   * Pode passar de 1: cada ponta conta pela própria data.
   */
  rateAll: number | null;
  rateHomologated: number | null;
}

/** Fatia das fechadas no período com agente homologado. */
export interface HomologatedShare {
  closed: number;
  homologated: number;
  /** `null` sem fechadas no período ou sem dado de homologação. */
  rate: number | null;
  /** Os dados carregados trazem a homologação? Sem ela, a taxa é "—", nunca 0%. */
  known: boolean;
}

export interface SlaResult {
  /** Cotações com RFQ no período já enviadas ao cliente (entram na média). */
  measured: number;
  /** Desses, quantos dentro da meta (em horas corridas). */
  within: number;
  /** RFQ enviada no período e cotação ainda não enviada ao cliente. */
  pending: number;
  /** Média em horas corridas. */
  avgHours: number | null;
  /** Média em horas úteis (seg–sex, 8h–18h de Brasília). */
  avgBusinessHours: number | null;
  withinRate: number | null;
}

export type ClosedSortKey =
  | 'reference'
  | 'client'
  | 'route'
  | 'modal'
  | 'agent'
  | 'value'
  | 'sentToClientAt'
  | 'closedAt';
