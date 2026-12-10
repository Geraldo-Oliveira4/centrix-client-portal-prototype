// Dados de demonstração do Painel gerencial da Cotação.
//
// TUDO FICTÍCIO. O repositório é público: nenhum nome de cliente, agente,
// armador ou número real. Duas fontes, as duas puras e com datas relativas a
// `today` (`lib/demo-clock.ts`):
//
//   1. As cotações do modo offline (`lib/offline/fixtures.ts`), do Cliente Demo:
//      as mesmas que o portal mostra. São LIDAS, nunca alteradas — o painel não
//      muda contagem de nenhuma outra tela.
//   2. Uma carteira de outros clientes fictícios, só deste painel, para o gráfico
//      ter um ano inteiro (as cotações offline cobrem só os últimos 90 dias e
//      um cliente). Gerada por sorteio com semente fixa: mesma entrada, mesmos
//      dados.
//
// O que as cotações offline NÃO têm, e como é derivado aqui (só na projeção do
// painel, sem tocar no payload original):
//   - data de envio da RFQ: pedido + 1 a 5 horas úteis, pela referência. Só
//     para estados em que a RFQ já saiu (AGUARDANDO_DADOS e TRIAGEM_IA, não);
//   - país de procedência: o que vem depois da vírgula em `origin`
//     ("Hamburgo, Alemanha" -> Alemanha). Origem ausente: sem país.
//   - origem do pedido: todas vieram do PORTAL (são as cotações que o Cliente
//     Demo abriu no portal);
//   - analista responsável: o da carteira do cliente (`CLIENT_ANALYST`).
//
// Na carteira gerada, analista e origem também são derivados sem sortear (o
// sorteio com semente continua igual, então nenhum número antigo muda): o
// analista é o da carteira do cliente, e a origem sai do hash da referência
// contra a adesão ao portal daquele cliente (`PORTAL_SHARE`). Quatro analistas
// fictícios; a Agro Modelo nunca usa o portal, de propósito, para o filtro
// "Portal do cliente" ter um cliente que some.
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`.

import type { PortalQuotation } from '../../../../types/portal.ts';
import type { QuotationState } from '../../../../types/quotation.ts';
import type {
  MonthlyGoals,
  PanelModal,
  PanelQuotation,
  PanelSource,
} from '../../../../types/quotation-panel.ts';
import {
  buildOfflineFixtures,
  OFFLINE_CLIENT,
} from '../../../../lib/offline/fixtures.ts';
import { addBusinessHours, addMonths, brtDay } from './panel-metrics.ts';

/** Meses para trás que a carteira gerada cobre (além do corrente). */
export const PANEL_HISTORY_MONTHS = 14;
/** Meta de exemplo por mês, até o gestor digitar a dele. */
export const DEFAULT_MONTHLY_GOAL = 22;

// ---------------------------------------------------------------------------
// 1. Cotações do modo offline -> linhas do painel
// ---------------------------------------------------------------------------

/** Hash estável de um texto (FNV-1a 32 bits). */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const NO_RFQ_STATES: QuotationState[] = ['TRIAGEM_IA', 'AGUARDANDO_DADOS'];

export function countryFromOrigin(
  origin: string | null | undefined,
): string | null {
  if (!origin || !origin.includes(',')) return null;
  const country = origin.slice(origin.lastIndexOf(',') + 1).trim();
  return country || null;
}

function panelModal(q: PortalQuotation): PanelModal | null {
  if (q.modal === 'AEREO') return 'AEREO';
  if (q.modal === 'RODOVIARIO') return 'RODOVIARIO';
  if (q.modal === 'MARITIMO') {
    return q.tipo_embarque === 'LCL' ? 'MARITIMO_LCL' : 'MARITIMO_FCL';
  }
  return null;
}

function portalDestination(q: PortalQuotation): string | null {
  const list =
    q.modal === 'AEREO' && q.aeroporto_destino?.length
      ? q.aeroporto_destino
      : q.porto_destino;
  return list && list.length === 1 ? list[0] : null;
}

/** Analistas fictícios da Freitas, um por carteira de clientes. */
export const PANEL_ANALYSTS = [
  'Ana Exemplo',
  'Bruno Modelo',
  'Carla Demonstração',
  'Diego Fictício',
] as const;

const CLIENT_ANALYST: Record<string, (typeof PANEL_ANALYSTS)[number]> = {
  'Cliente Demo': 'Carla Demonstração',
  'Metalúrgica Exemplo': 'Ana Exemplo',
  'Eletro Fictícia': 'Ana Exemplo',
  'Têxtil Modelo': 'Bruno Modelo',
  'Agro Modelo': 'Bruno Modelo',
  'Química Demonstração': 'Carla Demonstração',
  'Móveis Exemplo': 'Carla Demonstração',
  'Autopeças Exemplo': 'Diego Fictício',
  'Farma Demonstração': 'Diego Fictício',
};

/** Fração (em %) dos pedidos de cada cliente que entram pelo portal. */
const PORTAL_SHARE: Record<string, number> = {
  'Metalúrgica Exemplo': 40,
  'Têxtil Modelo': 25,
  'Química Demonstração': 50,
  'Autopeças Exemplo': 15,
  'Eletro Fictícia': 35,
  'Agro Modelo': 0,
  'Móveis Exemplo': 20,
  'Farma Demonstração': 30,
};

export function analystFor(client: string): string | null {
  return CLIENT_ANALYST[client] ?? null;
}

function generatedSource(client: string, reference: string): PanelSource {
  return hash(reference + ':origem') % 100 < (PORTAL_SHARE[client] ?? 0)
    ? 'PORTAL'
    : 'FREITAS';
}

export function fromPortalQuotation(
  q: PortalQuotation,
  client: string,
): PanelQuotation {
  const rfqSentAt = NO_RFQ_STATES.includes(q.state)
    ? null
    : addBusinessHours(q.created_at, 1 + (hash(q.reference) % 5));
  const winner = q.state === 'FECHADA' ? q.best_proposal : undefined;
  return {
    id: q.id,
    reference: q.reference,
    client,
    origin: q.origin ? q.origin.split(',')[0].trim() : null,
    destination: portalDestination(q),
    country: countryFromOrigin(q.origin),
    modal: panelModal(q),
    state: q.state,
    requestedAt: q.created_at,
    rfqSentAt,
    closedAt: q.state === 'FECHADA' ? q.closed_at : null,
    winnerAgent: winner?.agent?.name ?? null,
    valueBrl: winner?.total_brl ?? null,
    analyst: analystFor(client),
    source: 'PORTAL',
  };
}

// ---------------------------------------------------------------------------
// 2. Carteira gerada de outros clientes fictícios
// ---------------------------------------------------------------------------

/** mulberry32: sorteio determinístico. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rand: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [item, w] of items) {
    r -= w;
    if (r < 0) return item;
  }
  return items[items.length - 1][0];
}

const CLIENTS: [string, number][] = [
  ['Metalúrgica Exemplo', 6],
  ['Têxtil Modelo', 5],
  ['Química Demonstração', 4],
  ['Autopeças Exemplo', 4],
  ['Eletro Fictícia', 3],
  ['Agro Modelo', 3],
  ['Móveis Exemplo', 2],
  ['Farma Demonstração', 2],
];

// Nomes de agente no mesmo padrão dos agentes de demonstração do portal
// (Alpha Cargo, Gamma Logistics, Delta Freight), que também entram aqui.
const AGENTS: [string, number][] = [
  ['Alpha Cargo', 9],
  ['Gamma Logistics', 8],
  ['Delta Freight', 7],
  ['Beta Shipping', 6],
  ['Epsilon Cargo', 5],
  ['Zeta Logistics', 4],
  ['Eta Forwarding', 4],
  ['Theta Freight', 3],
  ['Iota Cargo', 2],
  ['Kappa Logistics', 2],
  ['Lambda Freight', 1],
  ['Sigma Cargo', 1],
];

interface Lane {
  origin: string;
  country: string;
  destination: string;
  weight: number;
}

const LANES: Record<PanelModal, Lane[]> = {
  MARITIMO_FCL: [
    { origin: 'Shanghai', country: 'China', destination: 'Santos', weight: 6 },
    { origin: 'Ningbo', country: 'China', destination: 'Itajaí', weight: 4 },
    {
      origin: 'Busan',
      country: 'Coreia do Sul',
      destination: 'Santos',
      weight: 3,
    },
    {
      origin: 'Hamburgo',
      country: 'Alemanha',
      destination: 'Santos',
      weight: 3,
    },
    {
      origin: 'Gênova',
      country: 'Itália',
      destination: 'Paranaguá',
      weight: 2,
    },
    {
      origin: 'Nhava Sheva',
      country: 'Índia',
      destination: 'Santos',
      weight: 2,
    },
    { origin: 'Izmir', country: 'Turquia', destination: 'Santos', weight: 1 },
  ],
  MARITIMO_LCL: [
    { origin: 'Shanghai', country: 'China', destination: 'Santos', weight: 3 },
    {
      origin: 'Hamburgo',
      country: 'Alemanha',
      destination: 'Itajaí',
      weight: 2,
    },
    {
      origin: 'Valência',
      country: 'Espanha',
      destination: 'Santos',
      weight: 2,
    },
    {
      origin: 'Houston',
      country: 'Estados Unidos',
      destination: 'Santos',
      weight: 1,
    },
  ],
  AEREO: [
    {
      origin: 'Xangai (PVG)',
      country: 'China',
      destination: 'Campinas (VCP)',
      weight: 4,
    },
    {
      origin: 'Frankfurt (FRA)',
      country: 'Alemanha',
      destination: 'Guarulhos (GRU)',
      weight: 3,
    },
    {
      origin: 'Miami (MIA)',
      country: 'Estados Unidos',
      destination: 'Campinas (VCP)',
      weight: 3,
    },
    {
      origin: 'Milão (MXP)',
      country: 'Itália',
      destination: 'Guarulhos (GRU)',
      weight: 1,
    },
  ],
  RODOVIARIO: [
    {
      origin: 'Buenos Aires',
      country: 'Argentina',
      destination: 'São Paulo',
      weight: 3,
    },
    {
      origin: 'Santiago',
      country: 'Chile',
      destination: 'São Paulo',
      weight: 2,
    },
    {
      origin: 'Ciudad del Este',
      country: 'Paraguai',
      destination: 'Curitiba',
      weight: 1,
    },
  ],
};

const MODALS: [PanelModal, number][] = [
  ['MARITIMO_FCL', 45],
  ['MARITIMO_LCL', 18],
  ['AEREO', 25],
  ['RODOVIARIO', 12],
];

/** Faixa de valor (R$) da proposta vencedora, por modal. */
const VALUE_RANGE: Record<PanelModal, [number, number]> = {
  MARITIMO_FCL: [14000, 42000],
  MARITIMO_LCL: [4000, 12000],
  AEREO: [9000, 30000],
  RODOVIARIO: [5000, 16000],
};

/** ISO de um dia + hora de Brasília. */
function brtIso(day: string, hour: number, minute: number): string {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${day}T${hh}:${mm}:00-03:00`).toISOString();
}

function daysInMonth(monthKey: string): number {
  const next = new Date(addMonths(monthKey, 1) + '-01T12:00:00Z').getTime();
  const first = new Date(monthKey + '-01T12:00:00Z').getTime();
  return Math.round((next - first) / 86_400_000);
}

function addDaysIso(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

/** Carteira dos outros clientes: do mês corrente a `PANEL_HISTORY_MONTHS` atrás. */
export function buildGeneratedQuotations(today: string): PanelQuotation[] {
  const rand = rng(20261210);
  const rows: PanelQuotation[] = [];
  const currentMonth = today.slice(0, 7);
  const firstMonth = addMonths(currentMonth, -PANEL_HISTORY_MONTHS);
  let seq = 201;

  for (let m = firstMonth; m <= currentMonth; m = addMonths(m, 1)) {
    // Volume com sazonalidade leve: mais pedidos no segundo semestre.
    const monthIndex = Number(m.slice(5, 7));
    const volume = 50 + (monthIndex >= 7 ? 8 : 0) + Math.floor(rand() * 12);
    const days = daysInMonth(m);
    const year = m.slice(0, 4);

    for (let i = 0; i < volume; i += 1) {
      // Sorteia tudo antes de filtrar, para os meses passados não mudarem
      // conforme o dia de hoje avança.
      const day = `${m}-${String(1 + Math.floor(rand() * days)).padStart(2, '0')}`;
      const hour = 8 + Math.floor(rand() * 9);
      const minute = Math.floor(rand() * 60);
      const modal = pickWeighted(rand, MODALS);
      const lane = pickWeighted(
        rand,
        LANES[modal].map((l) => [l, l.weight] as [Lane, number]),
      );
      const client = pickWeighted(rand, CLIENTS);
      const agent = pickWeighted(rand, AGENTS);
      const rfqDraw = rand();
      const outcomeDraw = rand();
      const closeDays = 2 + Math.floor(rand() * 18);
      const [minV, maxV] = VALUE_RANGE[modal];
      const value = Math.round((minV + rand() * (maxV - minV)) / 10) * 10;
      const reference = `COT-${year}-${String(seq).padStart(4, '0')}`;
      seq += 1;

      const dow = new Date(day + 'T12:00:00Z').getUTCDay();
      if (dow === 0 || dow === 6) continue; // pedido só em dia útil
      if (day >= today) continue; // nada no futuro (nem hoje)

      const requestedAt = brtIso(day, hour, minute);
      const ageDays = Math.round(
        (new Date(today + 'T12:00:00Z').getTime() -
          new Date(day + 'T12:00:00Z').getTime()) /
          86_400_000,
      );

      // RFQ: 93% enviadas; a maioria dentro de 4h úteis.
      let rfqSentAt: string | null = null;
      if (rfqDraw < 0.93) {
        const h =
          rfqDraw < 0.62
            ? 0.5 + (rfqDraw / 0.62) * 3.4 // 0,5h a 3,9h
            : rfqDraw < 0.84
              ? 4.2 + ((rfqDraw - 0.62) / 0.22) * 4 // 4,2h a 8,2h
              : 9 + ((rfqDraw - 0.84) / 0.09) * 12; // 9h a 21h
        rfqSentAt = addBusinessHours(requestedAt, Math.round(h * 4) / 4);
        if (brtDay(rfqSentAt) >= today) rfqSentAt = null;
      }

      let state: QuotationState;
      let closedAt: string | null = null;
      if (!rfqSentAt) {
        state = ageDays > 30 ? 'CANCELADO' : 'AGUARDANDO_DADOS';
      } else if (outcomeDraw < 0.5) {
        closedAt = addDaysIso(rfqSentAt, closeDays);
        if (brtDay(closedAt) >= today) {
          closedAt = null;
          state = 'ENVIADA_CLIENTE';
        } else {
          state = 'FECHADA';
        }
      } else if (outcomeDraw < 0.74) {
        state = ageDays > closeDays ? 'DECLINADA' : 'ENVIADA_CLIENTE';
      } else if (outcomeDraw < 0.82) {
        state = 'CANCELADO';
      } else {
        state = ageDays > 45 ? 'DECLINADA' : 'COTANDO';
      }

      const closed = state === 'FECHADA';
      rows.push({
        id: `painel-${reference.toLowerCase()}`,
        reference,
        client,
        origin: lane.origin,
        destination: lane.destination,
        country: lane.country,
        modal,
        state,
        requestedAt,
        rfqSentAt,
        closedAt,
        winnerAgent: closed ? agent : null,
        valueBrl: closed ? value : null,
        analyst: analystFor(client),
        source: generatedSource(client, reference),
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Tudo junto
// ---------------------------------------------------------------------------

export function buildPanelQuotations(today: string): PanelQuotation[] {
  const offline = buildOfflineFixtures(today).quotations.map((q) =>
    fromPortalQuotation(q, OFFLINE_CLIENT.name),
  );
  return [...offline, ...buildGeneratedQuotations(today)];
}

/** Meta de exemplo para todo mês que o gráfico pode mostrar. */
export function defaultGoals(today: string): MonthlyGoals {
  const goals: MonthlyGoals = {};
  const current = today.slice(0, 7);
  const lastYearStart = `${Number(today.slice(0, 4)) - 1}-01`;
  const yearEnd = `${today.slice(0, 4)}-12`;
  const start =
    addMonths(current, -PANEL_HISTORY_MONTHS) < lastYearStart
      ? addMonths(current, -PANEL_HISTORY_MONTHS)
      : lastYearStart;
  for (let m = start; m <= yearEnd; m = addMonths(m, 1)) {
    goals[m] = DEFAULT_MONTHLY_GOAL;
  }
  return goals;
}
