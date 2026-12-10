// "Começar de uma cotação frequente" (Nova Cotação, passo 1 — 10/12/2026).
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// Pedido do Vinicius ("tem que ser touchless"): quem cota sempre a mesma carga
// na mesma rota não deveria digitar tudo de novo. As cotações anteriores DO
// PRÓPRIO CLIENTE são agrupadas por rota (origem -> destino) + modal +
// mercadoria e ordenadas por frequência; a tela mostra até três cartões.
//
// Duas regras sustentam o módulo, e as duas têm teste:
//
// 1. O CARTÃO SÓ PREENCHE CAMPO VAZIO. Documento lido vence o cartão, e nada que
//    o cliente digitou é sobrescrito (`applyFrequentQuotation`).
// 2. VALOR E PESO NUNCA VÊM DO CARTÃO. Eles mudam a cada embarque; a lista
//    `CARD_FIELDS` é uma lista de PERMISSÃO, não de exclusão, para um campo novo
//    do formulário não entrar por descuido.

export interface PastQuotation {
  id: string;
  reference: string;
  state: string;
  created_at: string;
  modal?: string | null;
  origin?: string | null;
  porto_embarque?: string | null;
  aeroporto_embarque?: string | null;
  porto_destino?: string[] | null;
  aeroporto_destino?: string[] | null;
  incoterm?: string | null;
  product?: string | null;
  ncm?: string | null;
  insurance_required?: boolean | null;
  observations?: string | null;
  exporter_name?: string | null;
}

/** Os campos do formulário que um cartão pode preencher. Nada além disto. */
export const CARD_FIELDS = [
  'modal',
  'origin',
  'porto_embarque',
  'aeroporto_embarque',
  'porto_destino',
  'aeroporto_destino',
  'incoterm',
  'product',
  'ncm',
  'insurance_required',
  'observations',
] as const;

export type CardField = (typeof CARD_FIELDS)[number];
export type CardValues = Partial<Record<CardField, string | string[]>>;

export interface FrequentQuotation {
  /** Estável: a chave do agrupamento. */
  id: string;
  /** "Shanghai, China -> Santos" (com a seta da tela). */
  route: string;
  modal: string;
  product: string;
  /** Quantas cotações anteriores caem neste grupo. */
  count: number;
  /** Data da mais recente, `AAAA-MM-DD`. */
  lastDate: string;
  /** "Usada 3 vezes, última em 04/11", ou "Última em 04/11" com um uso só. */
  usage: string;
  /** Valores no código do formulário, tirados da cotação MAIS RECENTE do grupo. */
  values: CardValues;
  /** Nome do exportador da mais recente, quando houver. */
  exporterName: string | null;
}

export const MAX_FREQUENT_QUOTATIONS = 3;

/** Cancelada não foi usada: o cliente desistiu dela. */
const IGNORED_STATES = new Set(['CANCELADO']);

/** Minúsculas, sem acento, sem pontuação, espaços colapsados. */
function normalize(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function clean(text: string | null | undefined): string {
  return (text ?? '').trim();
}

function originOf(q: PastQuotation): string {
  return (
    clean(q.porto_embarque) || clean(q.aeroporto_embarque) || clean(q.origin)
  );
}

function destinationOf(q: PastQuotation): string {
  return clean(q.porto_destino?.[0]) || clean(q.aeroporto_destino?.[0]);
}

/** O que vai no cartão: nome do lugar sem o código ("Santos, Brazil (BRSSZ)" -> "Santos, Brazil"). */
function placeLabel(place: string): string {
  return place.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
}

export const MODAL_LABELS: Record<string, string> = {
  MARITIMO: 'Marítimo',
  AEREO: 'Aéreo',
  RODOVIARIO: 'Rodoviário',
};

/** "2026-11-04T12:00:00Z" -> "2026-11-04", sem fuso: é a data que o backend gravou. */
function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

/** "2026-11-04" -> "04/11". */
export function shortDate(day: string): string {
  const [, m, d] = day.split('-');
  return m && d ? `${d}/${m}` : day;
}

/** "Usada 3 vezes, última em 04/11"; com um uso só, "Última em 04/11". */
export function usageLine(count: number, lastDate: string): string {
  if (count <= 1) return `Última em ${shortDate(lastDate)}`;
  return `Usada ${count} vezes, última em ${shortDate(lastDate)}`;
}

function valuesOf(q: PastQuotation): CardValues {
  const values: CardValues = {};
  const text = (field: CardField, value: string | null | undefined) => {
    if (clean(value)) values[field] = clean(value);
  };
  const list = (field: CardField, value: string[] | null | undefined) => {
    const items = (value ?? []).map(clean).filter(Boolean);
    if (items.length > 0) values[field] = items;
  };
  text('modal', q.modal);
  text('origin', q.origin);
  text('porto_embarque', q.porto_embarque);
  text('aeroporto_embarque', q.aeroporto_embarque);
  list('porto_destino', q.porto_destino);
  list('aeroporto_destino', q.aeroporto_destino);
  text('incoterm', q.incoterm);
  text('product', q.product);
  text('ncm', q.ncm);
  if (q.insurance_required === true) values.insurance_required = 'true';
  if (q.insurance_required === false) values.insurance_required = 'false';
  text('observations', q.observations);
  return values;
}

/**
 * Até `limit` cartões, do grupo mais usado para o menos usado. Empate em
 * frequência: o usado mais recentemente primeiro; empate também na data: a
 * rota em ordem alfabética, para a ordem nunca depender da ordem da API.
 *
 * Uma cotação só entra se tiver origem, destino, modal e mercadoria: o cartão
 * mostra os quatro, e um grupo sem um deles juntaria operações diferentes.
 */
export function frequentQuotations(
  history: readonly PastQuotation[],
  limit: number = MAX_FREQUENT_QUOTATIONS,
): FrequentQuotation[] {
  const groups = new Map<string, { latest: PastQuotation; count: number }>();
  for (const q of history) {
    if (IGNORED_STATES.has(q.state)) continue;
    const origin = originOf(q);
    const destination = destinationOf(q);
    const modal = clean(q.modal);
    const product = clean(q.product);
    if (!origin || !destination || !modal || !product) continue;
    const key = [
      normalize(placeLabel(origin)),
      normalize(placeLabel(destination)),
      modal,
      normalize(product),
    ].join('|');
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { latest: q, count: 1 });
    } else {
      group.count += 1;
      if (q.created_at > group.latest.created_at) group.latest = q;
    }
  }

  return Array.from(groups, ([key, { latest, count }]) => {
    const lastDate = dayOf(latest.created_at);
    const modal = clean(latest.modal);
    return {
      id: key,
      route: `${placeLabel(originOf(latest))} → ${placeLabel(destinationOf(latest))}`,
      modal: MODAL_LABELS[modal] ?? modal,
      product: clean(latest.product),
      count,
      lastDate,
      usage: usageLine(count, lastDate),
      values: valuesOf(latest),
      exporterName: clean(latest.exporter_name) || null,
    };
  })
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastDate.localeCompare(a.lastDate) ||
        a.route.localeCompare(b.route, 'pt-BR'),
    )
    .slice(0, Math.max(0, limit));
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value))
    return value.every((item) => clean(String(item ?? '')) === '');
  return clean(String(value)) === '';
}

/**
 * Os valores do passo 2 com o cartão aplicado.
 *
 * Prioridade, da mais forte para a mais fraca: o que já está no formulário (o
 * que o cliente digitou, ou o que a leitura já pôs lá) -> o que a leitura dos
 * documentos trouxe -> o cartão. O cartão só escreve em campo que está vazio
 * no formulário E que os documentos não trouxeram, e só nos campos de
 * `CARD_FIELDS`. Devolve um objeto novo; não muta a entrada.
 */
export function applyFrequentQuotation<T extends Record<string, unknown>>(
  current: T,
  card: Pick<FrequentQuotation, 'values'> | null,
  documents: Record<string, unknown> = {},
): T {
  const next: Record<string, unknown> = { ...current };
  if (!card) return next as T;
  for (const field of CARD_FIELDS) {
    const value = card.values[field];
    if (isEmpty(value) || !isEmpty(next[field]) || !isEmpty(documents[field]))
      continue;
    next[field] = Array.isArray(value) ? [...value] : value;
  }
  return next as T;
}

/**
 * Painel de demonstração: "Simular cliente sem histórico". O cliente demo
 * sempre tem cotações anteriores (seed e fixtures offline); sem este
 * interruptor não haveria como mostrar o passo 1 de quem ainda não cotou.
 */
export const NO_HISTORY_KEY = 'nova-cotacao:sem-historico';

export function parseNoHistory(raw: string | null): boolean {
  if (raw == null) return false;
  try {
    return JSON.parse(raw) === true;
  } catch {
    return false;
  }
}
