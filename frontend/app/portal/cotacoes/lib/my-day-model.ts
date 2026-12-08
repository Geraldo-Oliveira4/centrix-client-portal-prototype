// "Meu dia" da Home de Cotação (/portal/cotacoes, 08/12/2026): só o que pede
// ação do cliente, em quatro etapas. Não confundir com o "Meu dia" da Central de
// trabalho (/portal/visao-geral), que é outra tela, com outro texto.
//
// De onde vem cada etapa (baldes JÁ realocados pela V2, os mesmos do Kanban):
//
//   Em cotação             aguardando_dados + buscando_propostas
//   Prontas para comparar  aguardando_aprovacao, comparativo ainda não aberto
//   Para aprovar           aguardando_aprovacao, comparativo já aberto
//   Aprovadas (30 dias)    a mesma lista da aba Aprovadas, aprovada nos
//                          últimos 30 dias
//
// "Prontas para comparar" e "Para aprovar" são a MESMA coluna do Kanban
// ("Escolha sua proposta"), separadas por um fato deste navegador: o cliente já
// abriu o mapa comparativo daquela cotação (`markCompared`, gravado pelo
// detalhe). Cotação em COTANDO com proposta fica em "Em cotação": o detalhe dela
// é a tela de preparo, sem o mapa comparativo, e o botão "Comparar" levaria a
// outro lugar.
//
// APROVADA_PELO_CLIENTE fica fora das duas pela mesma razão que fica fora do
// Kanban (`cotacoes/page.tsx`): o cliente já decidiu, e ela é contada em
// Aprovadas.
//
// Nenhum preço, selo ou recomendação é calculado aqui: comparar é abrir o mapa
// do detalhe (`comparison-map-model.ts`, a única fonte). As linhas só dizem
// quantas propostas chegaram e para onde ir.
//
// PURO, sem `@/` (node --test).

import { decodeDemoValue } from '../../_shared/demo/demo-store.ts';
import type { PortalBucketKey, PortalQuotation } from '../../../../types/portal';

// ---------------------------------------------------------------- abas ---

export type CotacoesTab = 'meu-dia' | 'funil' | 'aprovadas' | 'historico';

/**
 * A aba a partir da URL. Sem `tab`, abre o Meu dia. Os links antigos continuam
 * onde estavam: `?tab=funil` abre o Kanban, `fechadas`/`negadas` o Histórico,
 * e `?destaque=<id>` (o cartão recém-enviado, que só existe no Kanban) também
 * abre o Kanban, porque esse link nunca levou `tab`.
 */
export function resolveCotacoesTab(params: { get(name: string): string | null }): CotacoesTab {
  const tab = params.get('tab') || '';
  if (tab === 'meu-dia') return 'meu-dia';
  if (tab === 'aprovadas') return 'aprovadas';
  if (['historico', 'fechadas', 'negadas'].includes(tab)) return 'historico';
  if (tab === 'funil' || tab === 'kanban' || params.get('destaque')) return 'funil';
  return 'meu-dia';
}

// -------------------------------------------------------------- etapas ---

export const APPROVED_WINDOW_DAYS = 30;
/** Quantas linhas cada etapa mostra antes do "Ver todas". */
export const MY_DAY_ROWS = 3;

export type MyDayStageId = 'em_cotacao' | 'comparar' | 'aprovar' | 'aprovadas';

export interface MyDayStage<Q> {
  id: MyDayStageId;
  rows: Q[];
}

type Row = Pick<PortalQuotation, 'id' | 'state' | 'closed_at' | 'updated_at' | 'created_at'>;

const DAY_MS = 86_400_000;
const dayOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

/** Quando a aprovação aconteceu: o fechamento, senão a última atualização. */
export function approvedOn(q: Pick<PortalQuotation, 'closed_at' | 'updated_at'>): string | null {
  return dayOf(q.closed_at) ?? dayOf(q.updated_at);
}

const newestFirst = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');

export function groupMyDay<Q extends Row>(input: {
  buckets: Partial<Record<PortalBucketKey, Q[]>>;
  approved: Q[];
  /** Ids cujo mapa comparativo já foi aberto neste navegador. */
  compared: readonly string[];
  today: string;
}): MyDayStage<Q>[] {
  const { buckets, approved, compared, today } = input;
  const deciding = (buckets.aguardando_aprovacao ?? []).filter((q) => q.state !== 'APROVADA_PELO_CLIENTE');
  const byCreated = (a: Q, b: Q) => newestFirst(a.created_at, b.created_at);
  const limit = new Date(today + 'T12:00:00Z').getTime() - APPROVED_WINDOW_DAYS * DAY_MS;
  const recent = approved
    .filter((q) => {
      const day = approvedOn(q);
      return !!day && day <= today && new Date(day + 'T12:00:00Z').getTime() >= limit;
    })
    .sort((a, b) => newestFirst(approvedOn(a), approvedOn(b)));
  return [
    {
      id: 'em_cotacao',
      // Os dados pendentes primeiro: são a única linha desta etapa em que a vez é do cliente.
      rows: [
        ...(buckets.aguardando_dados ?? []).slice().sort(byCreated),
        ...(buckets.buscando_propostas ?? []).slice().sort(byCreated),
      ],
    },
    { id: 'comparar', rows: deciding.filter((q) => !compared.includes(q.id)).sort(byCreated) },
    { id: 'aprovar', rows: deciding.filter((q) => compared.includes(q.id)).sort(byCreated) },
    { id: 'aprovadas', rows: recent },
  ];
}

/** Âncora da seção de comparação no detalhe (`/portal/cotacao/[id]`). */
export const COMPARE_ANCHOR = 'comparar';

/** Detalhe da cotação já na comparação, voltando para o Meu dia. */
export function compareHref(id: string): string {
  return `/portal/cotacao/${id}?retorno=${encodeURIComponent('/portal/cotacoes?tab=meu-dia')}#${COMPARE_ANCHOR}`;
}

// ------------------------------------------------- comparativo já aberto ---
// Só neste navegador. Lista de ids, a mais recente por último, com teto: é
// marca de leitura, não histórico.

export const COMPARED_STORE_NAME = 'quotation-compared';
const COMPARED_MAX = 200;

export function parseCompared(raw: string | null): string[] {
  return decodeDemoValue<string[]>(raw, [], (v) =>
    Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string'))) : [],
  );
}

/** A lista com `id` acrescentado; a mesma referência se ele já estava lá. */
export function withCompared(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) return list;
  return [...list, id].slice(-COMPARED_MAX);
}

// ------------------------------------------------------ avisos de cotação ---
// Só neste navegador, no store de demonstração. Nenhum aviso é enviado.

export const QUOTATION_NOTICES_STORE_NAME = 'quotation-notices';

export const QUOTATION_NOTICES = [
  {
    id: 'comparativo',
    label: 'Comparativo pronto',
    hint: 'Aviso quando o comparativo puder ser aberto, sem precisar cobrar ninguém.',
  },
  {
    id: 'vencendo',
    label: 'Proposta vence em até 2 dias',
    hint: 'Aviso antes de uma proposta expirar.',
  },
  {
    id: 'aprovada',
    label: 'Cotação aprovada e embarque criado',
    hint: 'Aviso quando a aprovação vira embarque.',
  },
] as const;
export type QuotationNoticeId = (typeof QUOTATION_NOTICES)[number]['id'];

export const COMPARE_THRESHOLDS = [2, 3, 4] as const;

export interface QuotationNotices {
  on: Record<QuotationNoticeId, boolean>;
  /** "Comparativo pronto" a partir de quantas propostas. */
  minProposals: (typeof COMPARE_THRESHOLDS)[number];
}

export const DEFAULT_QUOTATION_NOTICES: QuotationNotices = {
  on: { comparativo: true, vencendo: true, aprovada: true },
  minProposals: 2,
};

export function normalizeQuotationNotices(raw: unknown): QuotationNotices {
  const base = DEFAULT_QUOTATION_NOTICES;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { on: { ...base.on }, minProposals: base.minProposals };
  const d = raw as { on?: unknown; minProposals?: unknown };
  const on = d.on && typeof d.on === 'object' && !Array.isArray(d.on) ? (d.on as Record<string, unknown>) : {};
  return {
    on: Object.fromEntries(
      QUOTATION_NOTICES.map(({ id }) => [id, typeof on[id] === 'boolean' ? on[id] : base.on[id]]),
    ) as QuotationNotices['on'],
    minProposals: (COMPARE_THRESHOLDS as readonly unknown[]).includes(d.minProposals)
      ? (d.minProposals as QuotationNotices['minProposals'])
      : base.minProposals,
  };
}

export function parseQuotationNotices(raw: string | null): QuotationNotices {
  return decodeDemoValue(raw, normalizeQuotationNotices(null), normalizeQuotationNotices);
}
