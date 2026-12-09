// "Visão geral" da Home de Cotação (/portal/cotacoes), desenho "A3 · Resolver
// na home" (08/12/2026). Substitui o "Meu dia" do PR #41 com o mesmo lugar (a
// primeira aba, a que abre por padrão) e o conteúdo do desenho aprovado. Não
// confundir com o "Meu dia" da Central de trabalho (/portal/visao-geral), que é
// outra tela e não muda.
//
// De onde vem cada bloco (baldes JÁ realocados pela V2, os mesmos do Kanban, por
// isso os números batem com as colunas):
//
//   faixa "dado que falta"      aguardando_dados        ("Preencher detalhes")
//   X aguardam a sua aprovação  aguardando_aprovacao    ("Escolha sua proposta")
//   X aguardam propostas        buscando_propostas      ("Aguardando agentes")
//   X aprovadas (30 dias)       a lista da aba Aprovadas, aprovada nos últimos 30 dias
//
// APROVADA_PELO_CLIENTE fica fora de "aguardam a sua aprovação" pela mesma razão
// que fica fora do Kanban (`cotacoes/page.tsx`): o cliente já decidiu.
//
// NENHUM PREÇO É ESCOLHIDO AQUI. A recomendada e a de menor custo saem de
// `pickRecommendation` + `buildComparisonMap` (`cotacao/lib/comparison-map-model.ts`),
// a mesma fonte do mapa comparativo do detalhe. Este módulo só lê as colunas.
//
// PURO, sem `@/` (node --test).

import { decodeDemoValue } from '../../_shared/demo/demo-store.ts';
import {
  arrivalDate,
  buildComparisonMap,
  pickRecommendation,
  type MapProposal,
} from '../../cotacao/lib/comparison-map-model.ts';
import type { PortalBucketKey, PortalQuotation } from '../../../../types/portal';

// ---------------------------------------------------------------- abas ---

export const OVERVIEW_TAB = 'visao-geral';
export type CotacoesTab = typeof OVERVIEW_TAB | 'funil' | 'aprovadas' | 'historico';

/**
 * A aba a partir da URL. Sem `tab`, abre a Visão geral. Os links antigos
 * continuam onde estavam: `?tab=meu-dia` (o nome até 08/12/2026) abre a Visão
 * geral, `?tab=funil` o Kanban, `fechadas`/`negadas` o Histórico, e
 * `?destaque=<id>` (o cartão recém-enviado, que só existe no Kanban) também
 * abre o Kanban, porque esse link nunca levou `tab`.
 */
export function resolveCotacoesTab(params: { get(name: string): string | null }): CotacoesTab {
  const tab = params.get('tab') || '';
  if (tab === OVERVIEW_TAB || tab === 'meu-dia') return OVERVIEW_TAB;
  if (tab === 'aprovadas') return 'aprovadas';
  if (['historico', 'fechadas', 'negadas'].includes(tab)) return 'historico';
  if (tab === 'funil' || tab === 'kanban' || params.get('destaque')) return 'funil';
  return OVERVIEW_TAB;
}

export const OVERVIEW_HREF = `/portal/cotacoes?tab=${OVERVIEW_TAB}`;

/** Âncora da seção de comparação no detalhe (`/portal/cotacao/[id]`). */
export const COMPARE_ANCHOR = 'comparar';

/** Detalhe da cotação, voltando para a Visão geral. */
export function detailHref(id: string): string {
  return `/portal/cotacao/${id}?retorno=${encodeURIComponent(OVERVIEW_HREF)}`;
}

/** Detalhe da cotação já no mapa comparativo, voltando para a Visão geral. */
export function compareHref(id: string): string {
  return `${detailHref(id)}#${COMPARE_ANCHOR}`;
}

/** Âncora do bloco Avisos de cotação, destino do "Configurar avisos". */
export const NOTICES_ANCHOR = 'avisos-de-cotacao';

// -------------------------------------------------------------- blocos ---

export const APPROVED_WINDOW_DAYS = 30;
/** Quantos itens cada bloco mostra antes do "Ver as N". */
export const OVERVIEW_ROWS = 3;

type Row = Pick<PortalQuotation, 'id' | 'state' | 'closed_at' | 'updated_at' | 'created_at'>;

const DAY_MS = 86_400_000;
const dayOf = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const toMs = (day: string) => new Date(day + 'T12:00:00Z').getTime();

/** Quando a aprovação aconteceu: o fechamento, senão a última atualização. */
export function approvedOn(q: Pick<PortalQuotation, 'closed_at' | 'updated_at'>): string | null {
  return dayOf(q.closed_at) ?? dayOf(q.updated_at);
}

const newestFirst = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');

export interface OverviewGroups<Q> {
  missing: Q[];
  deciding: Q[];
  waiting: Q[];
  approved: Q[];
}

export function groupOverview<Q extends Row>(input: {
  buckets: Partial<Record<PortalBucketKey, Q[]>>;
  approved: Q[];
  today: string;
}): OverviewGroups<Q> {
  const { buckets, approved, today } = input;
  const byCreated = (a: Q, b: Q) => newestFirst(a.created_at, b.created_at);
  const limit = toMs(today) - APPROVED_WINDOW_DAYS * DAY_MS;
  return {
    missing: (buckets.aguardando_dados ?? []).slice().sort(byCreated),
    deciding: (buckets.aguardando_aprovacao ?? [])
      .filter((q) => q.state !== 'APROVADA_PELO_CLIENTE')
      .sort(byCreated),
    waiting: (buckets.buscando_propostas ?? []).slice().sort(byCreated),
    approved: approved
      .filter((q) => {
        const day = approvedOn(q);
        return !!day && day <= today && toMs(day) >= limit;
      })
      .sort((a, b) => newestFirst(approvedOn(a), approvedOn(b))),
  };
}

// --------------------------------------------------- busca e empresa ---

const digits = (v: string) => v.replace(/\D+/g, '');
const fold = (v: string) => v.toLocaleLowerCase('pt-BR').replace(/[\s./_-]+/g, '');
const plain = (v: string) => fold(v.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

/**
 * "Nº da cotação, pedido, produto ou exportador". Números acham pelo número da
 * cotação (COT-2026-0016, 0016, 16) ou do pedido (PO-4596, 4596); texto acha
 * também pelo produto e pelo exportador, sem caixa e sem acento. Só números e
 * letras contam; separador não.
 */
export function matchesOverviewSearch(
  q: Pick<PortalQuotation, 'reference' | 'client_reference'> &
    Partial<Pick<PortalQuotation, 'product' | 'exporter_name'>>,
  query: string,
): boolean {
  const term = query.trim();
  if (!term) return true;
  const fields = [q.reference, q.client_reference ?? ''];
  // Com letra ("COT-2026-0016", "po4596", "válvula", "alpha"): trecho do texto.
  if (/[a-zà-ú]/i.test(term)) {
    const words = [...fields, q.product ?? '', q.exporter_name ?? ''];
    return words.some((f) => plain(f).includes(plain(term)));
  }
  const n = digits(term);
  if (!n) return false;
  // Três dígitos ou mais: trecho do número. Menos que isso: o número curto da
  // cotação ou do pedido ("16" acha COT-2026-0016, não toda referência com 16).
  return fields.some((f) => {
    const d = digits(f);
    if (!d) return false;
    return n.length >= 3 ? d.includes(n) : Number(d.slice(-4)) === Number(n);
  });
}

/** Filtro "Filtros > Modal": `''` é "Todos os modais". */
export const OVERVIEW_MODALS = [
  { value: 'MARITIMO', label: 'Marítimo' },
  { value: 'AEREO', label: 'Aéreo' },
  { value: 'RODOVIARIO', label: 'Rodoviário' },
] as const;

export function matchesModal(modal: string | null | undefined, selected: string): boolean {
  return !selected || modal === selected;
}

/** Filtro de empresa: `''` é "Todas as empresas". Cotação sem empresa só aparece em "Todas". */
export function matchesCompany(company: string | null, selected: string): boolean {
  return !selected || company === selected;
}

/**
 * "N cotações no total": cada cotação uma vez (um id pode aparecer em mais de
 * um balde) mais os rascunhos locais. Segue o filtro de empresa, como os
 * blocos: com uma empresa escolhida, só as cotações dela; rascunho local ainda
 * não tem empresa e por isso só conta em "Todas as empresas". A busca não
 * entra: ela acha uma cotação, não recorta a carteira.
 */
export function overviewTotal<Q extends { id: string }>(
  rows: readonly Q[],
  localDrafts: number,
  companyOf: (q: Q) => string | null,
  selected: string,
): number {
  const ids = new Set(rows.filter((q) => matchesCompany(companyOf(q), selected)).map((q) => q.id));
  return ids.size + (selected ? 0 : localDrafts);
}

// ------------------------------------------------------------ cenários ---

export interface ScenarioGroup<Q> {
  /** O pedido (PO) normalizado, ou o id da cotação quando ela não tem PO. */
  key: string;
  quotations: Q[];
}

/**
 * Cotações do MESMO pedido viram um cartão com "N cenários" (ex.: marítimo e
 * aéreo da mesma PO). A chave é a PO sem separadores e sem caixa; cotação sem PO
 * fica sozinha. A ordem dos grupos é a da primeira cotação de cada um, e dentro
 * do grupo a ordem de entrada é mantida.
 */
export function groupScenarios<Q extends Pick<PortalQuotation, 'id' | 'client_reference'>>(
  rows: readonly Q[],
): ScenarioGroup<Q>[] {
  const groups = new Map<string, ScenarioGroup<Q>>();
  for (const q of rows) {
    const po = q.client_reference ? fold(q.client_reference) : '';
    const key = po ? `po:${po}` : `id:${q.id}`;
    const g = groups.get(key) ?? { key, quotations: [] };
    g.quotations.push(q);
    groups.set(key, g);
  }
  return Array.from(groups.values());
}

// ---------------------------------------------- recomendada x menor custo ---

export interface DecisionOption<P> {
  proposal: P;
  /** `AAAA-MM-DD`, a mesma "Chegada prevista" do mapa. */
  arrival: string | null;
  onTime: boolean | null;
}

export interface DecisionSummary<P> {
  recommended: DecisionOption<P> | null;
  /** A de menor custo, só quando é OUTRA que não a recomendada. */
  cheapest: DecisionOption<P> | null;
  /** A recomendada também é a de menor custo (e havia com quem comparar). */
  sameAsCheapest: boolean;
  /** Propostas que podem ser escolhidas. */
  validCount: number;
}

/**
 * A recomendada e a de menor custo de UMA cotação, lidas do mapa comparativo.
 * `pickRecommendation` decide a recomendada (a necessidade de chegada vem antes
 * do custo); `buildComparisonMap` marca a mais barata e calcula a chegada. Nada
 * é recalculado aqui.
 */
export function decisionSummary<P extends MapProposal>(
  proposals: readonly P[],
  options: {
    today: string;
    readyDate?: string | null;
    needBy?: string | null;
    apiRecommendedId?: string | null;
  },
): DecisionSummary<P> {
  const list = [...proposals];
  const recommendedId = pickRecommendation({
    proposals: list,
    readyDate: options.readyDate,
    needDate: options.needBy,
    apiRecommendedId: options.apiRecommendedId,
    today: options.today,
  });
  const map = buildComparisonMap(list, {
    recommendedId,
    today: options.today,
    readyDate: options.readyDate,
    needBy: options.needBy,
    historyOf: () => null,
  });
  const valid = map.columns.filter((c) => !c.issue);
  const option = (c: (typeof map.columns)[number]): DecisionOption<P> => ({
    proposal: c.proposal,
    arrival: c.arrival,
    onTime: c.onTime,
  });
  const rec = map.columns.find((c) => c.recommended) ?? null;
  const cheap = valid.find((c) => c.cheapest) ?? null;
  return {
    recommended: rec ? option(rec) : null,
    cheapest: cheap && rec && !rec.cheapest ? option(cheap) : null,
    sameAsCheapest: !!rec && rec.cheapest,
    validCount: valid.length,
  };
}

export interface ValidityBadge {
  label: string;
  /** Vence hoje ou amanhã: a tela destaca. */
  urgent: boolean;
}

/** "Vence amanhã", "Vence hoje", "Válida até 24/12"; `null` sem data. */
export function validityBadge(validity: string | null | undefined, today: string): ValidityBadge | null {
  const day = dayOf(validity);
  if (!day || !Number.isFinite(Date.parse(day))) return null;
  const left = Math.round((toMs(day) - toMs(today)) / DAY_MS);
  if (left < 0) return { label: 'Vencida', urgent: true };
  if (left === 0) return { label: 'Vence hoje', urgent: true };
  if (left === 1) return { label: 'Vence amanhã', urgent: true };
  return { label: `Válida até ${day.slice(8, 10)}/${day.slice(5, 7)}`, urgent: false };
}

// ------------------------------------------------------- chips de etapa ---
// Abaixo da busca, três chips escolhem qual seção a coluna principal mostra,
// uma por vez (desenho A3, 09/12/2026). A faixa de dado faltante e os Avisos de
// cotação ficam sempre visíveis. Os números são os das próprias seções, já com
// os filtros de empresa e de modal aplicados.

export const OVERVIEW_STAGES = ['cotando', 'aprovar', 'aprovadas'] as const;
export type OverviewStage = (typeof OVERVIEW_STAGES)[number];
export const OVERVIEW_STAGE_STORAGE_KEY = 'centrix-proto-v2:cotacoes:visao-geral:etapa';

export const isOverviewStage = (v: unknown): v is OverviewStage =>
  (OVERVIEW_STAGES as readonly unknown[]).includes(v);

/**
 * Qual chip está ativo:
 *   1. o clicado nesta visita, sempre (mesmo com a seção vazia: foi pedido);
 *   2. o guardado no navegador, se a seção dele tiver item;
 *   3. "Para aprovar", se tiver item;
 *   4. o primeiro chip, na ordem da tela, que tiver item;
 *   5. sem item em nenhum, "Para aprovar".
 */
export function pickOverviewStage(input: {
  counts: Record<OverviewStage, number>;
  clicked?: OverviewStage | null;
  stored?: unknown;
}): OverviewStage {
  const { counts, clicked, stored } = input;
  if (clicked) return clicked;
  if (isOverviewStage(stored) && counts[stored] > 0) return stored;
  if (counts.aprovar > 0) return 'aprovar';
  return OVERVIEW_STAGES.find((s) => counts[s] > 0) ?? 'aprovar';
}

/** Quantas das que aguardam propostas já estão prontas para comparar (`readyToCompare`). */
export function readyCount(
  waiting: readonly { proposals?: readonly { total_brl: number }[] | null }[],
  minProposals: number,
): number {
  return waiting.filter((q) =>
    readyToCompare((q.proposals ?? []).filter((p) => p.total_brl > 0).length, minProposals),
  ).length;
}

// ------------------------------------------------------ aguardam propostas ---

/**
 * "2 de 4 agentes responderam". Sem a lista de convidados (o RFQ não diz a
 * quem foi), conta as propostas recebidas. Nunca diz menos convidados do que
 * respostas.
 */
export function agentsAnswered(responded: number, invited: number): string {
  const r = Math.max(0, responded);
  if (invited <= 0) return r === 1 ? '1 proposta recebida' : `${r} propostas recebidas`;
  const of = Math.max(invited, r);
  return `${r} de ${of} ${of === 1 ? 'agente respondeu' : 'agentes responderam'}`;
}

/**
 * Quanto da barra de "N de M agentes responderam" está cheio, de 0 a 1. Sem a
 * lista de convidados não há barra (`null`): o texto diz só "N propostas
 * recebidas", e uma barra cheia ali afirmaria que todos responderam.
 */
export function answeredRatio(responded: number, invited: number): number | null {
  if (invited <= 0) return null;
  const r = Math.max(0, responded);
  return Math.min(1, r / Math.max(invited, r));
}

/**
 * A validade no cabeçalho de "N cenários": a do cenário que vence primeiro, no
 * plural ("Válidas até 10/12"). Se ela já é urgente, o selo é o dela ("Vence
 * amanhã"), igual ao da linha de uma cotação só.
 */
export function scenariosValidity(
  validities: readonly (string | null | undefined)[],
  today: string,
): ValidityBadge | null {
  const days = validities
    .map((v) => dayOf(v))
    .filter((d): d is string => !!d && Number.isFinite(Date.parse(d)))
    .sort();
  if (days.length === 0) return null;
  const badge = validityBadge(days[0], today);
  if (!badge || badge.urgent || days.length === 1) return badge;
  return { label: badge.label.replace('Válida até', 'Válidas até'), urgent: false };
}

/**
 * "Pronta para comparar" quando já há propostas válidas suficientes para abrir o
 * comparativo: o MESMO limite do aviso "Comparativo pronto, a partir de N
 * propostas", para a tela e o aviso dizerem a mesma coisa.
 */
export function readyToCompare(validProposals: number, minProposals: number): boolean {
  return validProposals >= Math.max(2, minProposals);
}

// --------------------------------------------------------------- aprovadas ---

export type ShipmentStage =
  | 'solicitado'
  | 'aguardando_prontidao'
  | 'coletado'
  | 'analise_booking'
  | 'embarcado'
  | 'postergado'
  | 'booking_divergente';

const SHIPMENT_STATUS: Record<ShipmentStage, string> = {
  solicitado: 'Booking solicitado',
  aguardando_prontidao: 'Aguardando prontidão da carga',
  coletado: 'Carga coletada',
  analise_booking: 'Booking em análise',
  embarcado: 'Em trânsito',
  postergado: 'Embarque postergado',
  booking_divergente: 'Booking divergente',
};

/** O status do embarque na linguagem da Visão geral; sem embarque, "Embarque a abrir". */
export function shipmentStatus(estado: ShipmentStage | null | undefined): string {
  return estado ? SHIPMENT_STATUS[estado] ?? 'Embarque em andamento' : 'Embarque a abrir';
}

/** A proposta aprovada: a vencedora do payload, a escolhida no overlay V2, ou a `best_proposal` de uma FECHADA. */
export function approvedProposal<P extends { id: string; is_winner?: boolean | null }>(
  q: { state: string; proposals?: P[] | null; best_proposal?: P | null },
  overlayProposalId?: string | null,
): P | null {
  const list = q.proposals ?? [];
  return (
    list.find((p) => p.is_winner) ??
    (overlayProposalId ? list.find((p) => p.id === overlayProposalId) : undefined) ??
    (q.state === 'FECHADA' ? q.best_proposal ?? null : null)
  );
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

/**
 * Chegada na fábrica da proposta aprovada: a MESMA conta do mapa
 * (`arrivalDate`: carga pronta + transit time). Sem data de prontidão, a base é
 * o dia da aprovação, não hoje: a chegada de uma aprovação antiga não anda com
 * o calendário. A proposta aprovada pode já ter vencido, e por isso não passa
 * pelo `buildComparisonMap`, que descarta proposta vencida.
 */
export function approvedArrival(
  q: Pick<PortalQuotation, 'data_prontidao' | 'closed_at' | 'updated_at'>,
  proposal: { transit_time?: number | null } | null,
  today: string,
): string | null {
  if (!proposal) return null;
  return arrivalDate(proposal.transit_time, q.data_prontidao, approvedOn(q) ?? today);
}
