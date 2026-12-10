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
  /** Fechamento. Só cotação FECHADA tem. */
  closedAt: string | null;
  winnerAgent: string | null;
  valueBrl: number | null;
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

export interface AssertivenessResult {
  withRfq: number;
  closed: number;
  /** `null` quando nenhuma RFQ foi enviada no período (a tela mostra "—"). */
  rate: number | null;
}

export interface SlaResult {
  /** Pedidos do período com RFQ enviada (entram na média). */
  measured: number;
  /** Desses, quantos dentro da meta. */
  within: number;
  /** Pedidos do período ainda sem RFQ: fora da média. */
  pending: number;
  avgHours: number | null;
  withinRate: number | null;
}

export type ClosedSortKey =
  | 'reference'
  | 'client'
  | 'route'
  | 'modal'
  | 'agent'
  | 'value'
  | 'closedAt';
