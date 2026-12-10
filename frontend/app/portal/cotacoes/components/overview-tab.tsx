'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { Check, Filter, Search, TriangleAlert } from 'lucide-react';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  approveProposal,
  useMyQuotation,
  useMyRecommendation,
  useQuotationAgents,
} from '@/hooks/use-portal-quotations';
import { useMyShipments } from '@/hooks/use-portal-shipments';
import { demoToday } from '@/lib/demo-clock';
import { formatBRL, formatShortDate } from '@/lib/portal-formatters';
import { TIPO_CONTAINER_LABELS } from '@/types/quotation';
import type {
  PortalProposal,
  PortalQuotation,
  PortalQuotationsResponse,
} from '@/types/portal';
import { shipmentDetailHref, type PortalShipment } from '@/types/portal-shipment';

import {
  CLIENT_COMPANIES,
  IMPORTER_STORE_NAME,
  companyOf,
  hasManyCompanies,
  parseImporterOverrides,
} from '../../_shared/demo/client-companies';
import {
  effectiveProposals,
  isDemoProposal,
} from '../../_shared/demo/quotation-demo-proposals';
import {
  approveQuotation,
  mergeQuotationV2,
  relocateBucketsV2,
  type QuotationReviewStore,
} from '../../_shared/demo/quotation-review';
import { updateQuotationReview } from '../../_shared/demo/use-quotation-review';
import {
  approvalShipmentId,
  shipmentFromApproval,
} from '../../_shared/demo/quotation-approval';
import { nextPoReference } from '../../_shared/demo/shipment-po-review';
import {
  putShipmentPoReview,
  readShipmentPoStore,
} from '../../_shared/demo/use-shipment-po-review';
import { setDemoValue, useDemoValue } from '../../_shared/demo/use-demo-store';
import { usePortalModuleReleased } from '../../_shared/demo/use-feature-flags';
import {
  COMPARE_THRESHOLDS,
  NOTICES_ANCHOR,
  OVERVIEW_MODALS,
  OVERVIEW_STAGES,
  OVERVIEW_STAGE_STORAGE_KEY,
  OVERVIEW_ROWS,
  QUOTATION_NOTICES,
  QUOTATION_NOTICES_STORE_NAME,
  agentsAnswered,
  answeredRatio,
  approvedArrival,
  approvedOn,
  approvedProposal,
  compareHref,
  decisionSummary,
  detailHref,
  groupOverview,
  groupScenarios,
  matchesCompany,
  matchesModal,
  matchesOverviewSearch,
  parseQuotationNotices,
  pickOverviewStage,
  readyCount,
  readyToCompare,
  scenariosValidity,
  shipmentStatus,
  validityBadge,
  type OverviewStage,
  type QuotationNotices,
  type ValidityBadge,
  type ScenarioGroup,
} from '../lib/overview-model';

/**
 * "Visão geral" da Home de Cotação, desenho "A3 · Resolver na home"
 * (08/12/2026; visual fiel ao desenho em 09/12/2026: duas colunas, uma caixa
 * por seção com linhas separadas por divisória, preço em destaque). As regras moram em `lib/overview-model.ts`; preço, chegada e a
 * recomendada saem do mapa comparativo (`comparison-map-model.ts`). Aqui só se
 * desenha e se liga as ações às mesmas portas do detalhe da cotação.
 */

// Peças do desenho A3, em tokens: texto principal `foreground`, apoio em cinza
// (`portal-ink-2`), divisória `portal-divider`. Escala: corpo 14, apoio 13,
// rótulo 12, título de seção 17, preço 19.
const LINK =
  'inline-flex shrink-0 items-center text-[13px] font-semibold text-brand-indigo underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BTN =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';
/** Ação da linha: contorno laranja sobre placa clara (o laranja cheio é só "Solicitar nova cotação"). */
export const BTN_SOFT = `${BTN} border border-primary bg-primary/15 text-foreground hover:bg-primary/25`;
export const BTN_OUTLINE = `${BTN} border border-input bg-card text-foreground hover:bg-muted`;
const BTN_SOLID = `${BTN} bg-foreground text-background hover:opacity-90`;
const PILL =
  'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold';
const PILL_SM =
  'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold';
const ROW =
  'flex flex-wrap items-center gap-x-5 gap-y-4 border-t border-portal-divider px-6 py-[18px]';

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const ddmm = (iso: string | null | undefined) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—';

// A mesma origem e o mesmo destino do cartão do Kanban (`quotation-card.tsx`).
const routeOf = (q: PortalQuotation) =>
  `${q.origin || q.porto_embarque || q.aeroporto_embarque || 'Origem a confirmar'} → ${
    q.porto_destino?.[0] || q.aeroporto_destino?.[0] || 'Destino a confirmar'
  }`;

function modalOf(q: PortalQuotation): string | null {
  if (q.modal === 'AEREO') return 'Aéreo';
  if (q.modal === 'RODOVIARIO') return 'Rodoviário';
  if (!q.modal) return null;
  const equipment = q.equipments?.[0];
  const container = equipment
    ? `${equipment.quantity}× ${TIPO_CONTAINER_LABELS[equipment.tipo_container] ?? equipment.tipo_container}`
    : null;
  return ['Marítimo', q.tipo_embarque, container].filter(Boolean).join(' · ');
}

const modalName = (q: PortalQuotation) =>
  q.modal === 'AEREO'
    ? 'Aéreo'
    : q.modal === 'RODOVIARIO'
      ? 'Rodoviário'
      : q.modal
        ? 'Marítimo'
        : null;

/** "Marítimo e Aéreo": os modais dos cenários, sem repetir. */
function modalsOf(rows: PortalQuotation[]): string {
  const names = Array.from(
    new Set(rows.map(modalName).filter(Boolean)),
  ) as string[];
  return names.length <= 1
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Coluna da esquerda: pedido em negrito, cotação em cinza, e a linha de rota. */
function Identity({
  q,
  title,
  refs,
  line,
}: {
  q: PortalQuotation;
  title?: string;
  refs?: string;
  line?: string;
}) {
  return (
    <div className="min-w-0 flex-[1_1_220px]">
      <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="text-[15px] font-semibold text-foreground">
          {title ??
            (q.client_reference ? `Pedido ${q.client_reference}` : q.reference)}
        </span>
        {(refs ?? (q.client_reference ? q.reference : null)) && (
          <span className="text-xs text-portal-ink-2">
            {refs ?? q.reference}
          </span>
        )}
      </p>
      <p className="mt-1 break-words text-[13px] text-portal-ink-2">
        {line ??
          [q.exporter_name, routeOf(q), modalOf(q)].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
}

/** Preço em destaque: o valor grande e "preço all-in" em cinza. */
function Price({ value }: { value: number }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className="text-[19px] font-bold tabular-nums text-foreground">
        {formatBRL(value)}
      </span>
      <span className="text-xs text-portal-ink-2">preço all-in</span>
    </span>
  );
}

/** Uma caixa por seção; cada item é uma linha separada por divisória. */
function Section({
  id,
  title,
  count,
  empty,
  more,
  aside,
  children,
}: {
  id: string;
  title: string;
  count: number;
  empty: string;
  more?: { href: string; label: string } | null;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="overflow-hidden rounded-2xl border border-border bg-card"
      aria-labelledby={id}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-[18px]">
        <h2 id={id} className="qh-title text-[17px] text-foreground">
          {title}
        </h2>
        {aside}
      </header>
      {count === 0 ? (
        <p className="border-t border-portal-divider px-6 py-[18px] text-sm text-portal-ink-2">
          {empty}
        </p>
      ) : (
        <ul>{children}</ul>
      )}
      {more && (
        <div className="border-t border-portal-divider px-6 py-1">
          <Link
            href={more.href}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-indigo underline underline-offset-4 hover:no-underline"
          >
            {more.label}
          </Link>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------- faixa ---

function MissingDataBanner({
  q,
  onSave,
}: {
  q: PortalQuotation;
  onSave: (company: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [company, setCompany] = useState('');
  const [saved, setSaved] = useState(false);
  const label = q.client_reference
    ? `Pedido ${q.client_reference}`
    : q.reference;
  const fieldId = `importador-${q.id}`;
  return (
    <section
      aria-label="Faltam dados para enviar"
      className="overflow-hidden rounded-xl border border-portal-warning/40 bg-portal-warning/10"
    >
      {saved ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-portal-success/10 py-2 pl-4 pr-2"
        >
          <p className="min-w-0 flex-[1_1_220px] text-sm font-semibold text-portal-success-ink">
            CNPJ salvo · {label} segue para os agentes
          </p>
          <Link
            href={detailHref(q.id)}
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand-indigo underline underline-offset-4"
          >
            Ver pedido completo
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 pl-4 pr-2">
            <TriangleAlert
              className="h-5 w-5 shrink-0 text-portal-warning-ink"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-[1_1_220px] text-sm font-semibold text-foreground">
              {label} · falta o CNPJ do importador
            </p>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className={BTN_SOFT}
            >
              {open ? 'Fechar' : 'Preencher'}
            </button>
          </div>
          {open && (
            <form
              className="flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-portal-warning/40 bg-card px-4 pb-4 pt-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!company) return;
                onSave(company);
                setSaved(true);
              }}
            >
              <label
                htmlFor={fieldId}
                className="flex min-w-0 max-w-[360px] flex-[1_1_240px] flex-col gap-1.5 text-[13px] text-portal-ink-2"
              >
                CNPJ do importador
                <select
                  id={fieldId}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="h-11 w-full min-w-0 rounded-[10px] border border-input bg-card px-3 text-sm text-foreground"
                >
                  <option value="">Selecione a empresa</option>
                  {CLIENT_COMPANIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={!company} className={BTN_SOFT}>
                Salvar
              </button>
              <Link
                href={detailHref(q.id)}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-indigo underline underline-offset-4"
              >
                Ver pedido completo
              </Link>
              <p className="basis-full text-xs text-portal-ink-2">
                Sem ele a cotação não segue para os agentes. Nesta demonstração
                o salvamento é simulado.
              </p>
            </form>
          )}
        </>
      )}
    </section>
  );
}

// ------------------------------------------------- aguardam aprovação ---

/**
 * As mesmas propostas que o detalhe mostra: as do detalhe da cotação (o
 * payload da lista pode vir sem elas), as ilustrativas da V2 quando não há
 * nenhuma real, e só as liberadas pela revisão.
 */
function useDecisionProposals(
  q: PortalQuotation,
  reviews: QuotationReviewStore,
) {
  const v2Released = usePortalModuleReleased('cotacaoV2');
  const { quotation } = useMyQuotation(q.id);
  const full = quotation ?? q;
  const overlay = v2Released ? (reviews[q.id] ?? null) : null;
  const all = overlay ? effectiveProposals(full) : (full.proposals ?? []);
  const proposals = v2Released
    ? (mergeQuotationV2({ ...full, proposals: all }, overlay)
        .visibleProposals as PortalProposal[])
    : all;
  return { quotation: full, proposals };
}

/** A recomendada da cotação e a aprovação dela, com o mesmo efeito do detalhe. */
function useDecision(
  q: PortalQuotation,
  reviews: QuotationReviewStore,
  today: string,
  onApproved: (proposalId: string) => void,
) {
  const { quotation, proposals } = useDecisionProposals(q, reviews);
  const { recommendation } = useMyRecommendation(q.id);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const summary = useMemo(
    () =>
      decisionSummary(proposals, {
        today,
        readyDate: quotation.data_prontidao,
        needBy: quotation.data_limite_necessidade,
        apiRecommendedId:
          recommendation?.recommended_proposal_id ??
          proposals.find((p) => p.is_recommended)?.id ??
          null,
      }),
    [
      proposals,
      today,
      quotation.data_prontidao,
      quotation.data_limite_necessidade,
      recommendation,
    ],
  );
  const rec = summary.recommended;

  const approve = async () => {
    if (!rec) return;
    setBusy(true);
    const p = rec.proposal;
    if (isDemoProposal(p)) {
      // A MESMA aprovação ilustrativa do detalhe (`approveIllustrative`).
      const at = new Date().toISOString();
      updateQuotationReview(q.id, (review) =>
        approveQuotation(review, p.id, at),
      );
      const reference = nextPoReference(readShipmentPoStore(), []);
      putShipmentPoReview(
        approvalShipmentId(q.id),
        shipmentFromApproval(reference, quotation, p, at),
      );
      onApproved(p.id);
    } else if (await approveProposal(q.id, p.id)) {
      onApproved(p.id);
    }
    setBusy(false);
    setConfirming(false);
  };
  return { summary, rec, confirming, setConfirming, busy, approve };
}

type Decision = ReturnType<typeof useDecision>;

/** Selo, preço, prazo e a comparação com a de menor custo. */
function DecisionFigures({ d }: { d: Decision }) {
  const { rec, summary } = d;
  if (!rec)
    return (
      <p className="text-[13px] text-portal-ink-2">
        Ainda sem proposta válida para indicar.
      </p>
    );
  return (
    <div className="flex min-w-0 flex-col gap-[3px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`${PILL_SM} bg-brand-indigo-100 text-brand-indigo`}>
          Recomendada
        </span>
        <Price value={rec.proposal.total_brl} />
      </div>
      <p className="text-[13px] text-foreground">
        {plural(rec.proposal.transit_time ?? 0, 'dia', 'dias')} · chega à
        fábrica em {ddmm(rec.arrival)}
        {rec.onTime === false && (
          <span className="text-portal-warning-ink">
            {' '}
            (após a sua necessidade)
          </span>
        )}
      </p>
      <p className="text-xs text-portal-ink-2">
        {summary.cheapest
          ? `Menor custo: ${formatBRL(summary.cheapest.proposal.total_brl)} · ${plural(
              summary.cheapest.proposal.transit_time ?? 0,
              'dia',
              'dias',
            )} · chega em ${ddmm(summary.cheapest.arrival)}`
          : summary.sameAsCheapest
            ? 'Também é o menor custo'
            : 'Única proposta válida até agora'}
      </p>
    </div>
  );
}

/** "Aprovar esta" → Confirmar/Cancelar → "Aprovada", e o comparativo como link pequeno. */
function DecisionActions({
  q,
  d,
  approvedId,
}: {
  q: PortalQuotation;
  d: Decision;
  approvedId: string | null;
}) {
  const { rec, confirming, setConfirming, busy, approve } = d;
  const done = !!rec && approvedId === rec.proposal.id;
  // O comparativo é link pequeno EMBAIXO do botão: ao lado, alargava a coluna
  // da direita e a empurrava para uma segunda linha.
  return (
    <div className="flex flex-col items-start gap-1.5">
      {rec &&
        (done ? (
          <span
            role="status"
            className={`${PILL} gap-1 bg-portal-success/10 text-sm text-portal-success-ink`}
          >
            <Check className="h-4 w-4" aria-hidden="true" /> Aprovada
          </span>
        ) : confirming ? (
          <span className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={approve}
              disabled={busy}
              className={BTN_SOLID}
            >
              Confirmar
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className={BTN_OUTLINE}
            >
              Cancelar
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={!!approvedId}
            className={BTN_SOFT}
          >
            Aprovar esta
          </button>
        ))}
      <Link href={compareHref(q.id)} className={`${LINK} min-h-6`}>
        Ver comparativo completo
      </Link>
    </div>
  );
}

function ValidityTag({ badge }: { badge: ValidityBadge | null }) {
  if (!badge) return null;
  return badge.urgent ? (
    <span className={`${PILL} bg-portal-danger/10 text-portal-danger-ink`}>
      {badge.label}
    </span>
  ) : (
    <span className="text-[13px] text-portal-ink-2">{badge.label}</span>
  );
}

/** Uma cotação só: identidade | recomendada | validade e ação. */
function DecisionRow({
  q,
  reviews,
  today,
}: {
  q: PortalQuotation;
  reviews: QuotationReviewStore;
  today: string;
}) {
  const [approved, setApproved] = useState<string | null>(null);
  const d = useDecision(q, reviews, today, setApproved);
  return (
    <li className={ROW}>
      <Identity q={q} />
      <div className="min-w-0 flex-[1_1_230px]">
        <DecisionFigures d={d} />
      </div>
      <div className="flex flex-none flex-col items-start gap-2">
        <ValidityTag
          badge={d.rec ? validityBadge(d.rec.proposal.validity, today) : null}
        />
        <DecisionActions q={q} d={d} approvedId={approved} />
      </div>
    </li>
  );
}

/** Um cenário do pedido: rota e modal, a recomendada e a ação. */
function ScenarioCard({
  q,
  reviews,
  today,
  approvedId,
  onApproved,
  onValidity,
}: {
  q: PortalQuotation;
  reviews: QuotationReviewStore;
  today: string;
  approvedId: string | null;
  onApproved: (proposalId: string) => void;
  onValidity: (id: string, validity: string | null) => void;
}) {
  const d = useDecision(q, reviews, today, onApproved);
  const validity = d.rec?.proposal.validity ?? null;
  useEffect(() => onValidity(q.id, validity), [q.id, validity, onValidity]);
  return (
    <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <p className="text-[13px] text-portal-ink-2">
        {[routeOf(q), modalOf(q)].filter(Boolean).join(' · ')}
        <span className="sr-only"> · {q.reference}</span>
      </p>
      <DecisionFigures d={d} />
      <DecisionActions q={q} d={d} approvedId={approvedId} />
    </div>
  );
}

function DecisionGroup({
  group,
  reviews,
  today,
}: {
  group: ScenarioGroup<PortalQuotation>;
  reviews: QuotationReviewStore;
  today: string;
}) {
  // Aprovar um cenário fecha o pedido: os outros cenários deixam de ter "Aprovar".
  const [approved, setApproved] = useState<string | null>(null);
  const [validities, setValidities] = useState<Record<string, string | null>>(
    {},
  );
  const onValidity = useCallback(
    (id: string, v: string | null) =>
      setValidities((prev) => (prev[id] === v ? prev : { ...prev, [id]: v })),
    [],
  );
  const [first] = group.quotations;
  if (group.quotations.length === 1)
    return <DecisionRow q={first} reviews={reviews} today={today} />;
  const refs = group.quotations.map((q) => q.reference);
  const header = scenariosValidity(Object.values(validities), today);
  return (
    <li>
      <div className={ROW}>
        <Identity
          q={first}
          title={`${plural(group.quotations.length, 'cenário', 'cenários')} · ${
            first.client_reference
              ? `Pedido ${first.client_reference}`
              : first.reference
          }`}
          refs={`${refs.slice(0, -1).join(', ')} e ${refs[refs.length - 1]}`}
          line={[
            first.exporter_name,
            modalsOf(group.quotations),
            header && !header.urgent ? header.label : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {header?.urgent && <ValidityTag badge={header} />}
      </div>
      <div className="flex flex-wrap gap-3.5 border-t border-portal-divider bg-portal-canvas/60 px-6 pb-[18px] pt-3.5">
        {group.quotations.map((q) => (
          <ScenarioCard
            key={q.id}
            q={q}
            reviews={reviews}
            today={today}
            approvedId={approved}
            onApproved={setApproved}
            onValidity={onValidity}
          />
        ))}
      </div>
    </li>
  );
}

// ------------------------------------------------- aguardam propostas ---

function WaitingRow({
  q,
  minProposals,
}: {
  q: PortalQuotation;
  minProposals: number;
}) {
  const { agents, selectedAgentIds } = useQuotationAgents(q.id);
  const valid = (q.proposals ?? []).filter((p) => p.total_brl > 0).length;
  const received = q.proposals?.length || q.proposals_count || 0;
  // Convidados: os escolhidos no RFQ; sem essa lista, os agentes ativos do cliente.
  const invited = selectedAgentIds.length || agents.length;
  const ready = readyToCompare(valid, minProposals);
  const ratio = answeredRatio(received, invited);
  return (
    <li className={ROW}>
      <Identity q={q} />
      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-1.5">
        <p className="text-[13px] text-foreground">
          {agentsAnswered(received, invited)}
        </p>
        {ratio !== null && (
          <div
            role="progressbar"
            aria-label="Agentes que responderam"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
            className="h-1.5 overflow-hidden rounded-full bg-portal-divider"
          >
            <div
              className="h-full rounded-full bg-brand-indigo"
              style={{ width: `${ratio * 100}%` }}
            />
          </div>
        )}
      </div>
      <div className="flex flex-none flex-col items-start gap-2">
        {ready ? (
          <span
            className={`${PILL} bg-portal-success/10 text-portal-success-ink`}
          >
            Pronta para comparar
          </span>
        ) : (
          <span className="text-[13px] text-portal-ink-2">
            Aguardando agentes
          </span>
        )}
        <Link
          href={ready ? compareHref(q.id) : detailHref(q.id)}
          className={ready ? BTN_SOFT : BTN_OUTLINE}
        >
          {ready ? 'Ver propostas' : 'Acompanhar'}
        </Link>
      </div>
    </li>
  );
}

// --------------------------------------------------------- aprovadas ---

function ApprovedRow({
  q,
  shipment,
  overlayProposalId,
  today,
}: {
  q: PortalQuotation;
  shipment: PortalShipment | undefined;
  overlayProposalId: string | null;
  today: string;
}) {
  const proposals = overlayProposalId
    ? effectiveProposals(q)
    : (q.proposals ?? []);
  const proposal = approvedProposal({ ...q, proposals }, overlayProposalId);
  const arrival = approvedArrival(q, proposal, today);
  const day = approvedOn(q);
  return (
    <li className={ROW}>
      <Identity q={q} />
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-[3px]">
        <p className="text-xs text-portal-ink-2">
          {day ? `Aprovada em ${ddmm(day)}` : 'Aprovada'}
        </p>
        {proposal && proposal.total_brl > 0 && (
          <Price value={proposal.total_brl} />
        )}
        {proposal && (
          <p className="text-[13px] text-foreground">
            {[
              proposal.transit_time
                ? plural(proposal.transit_time, 'dia', 'dias')
                : null,
              arrival ? `chega à fábrica em ${ddmm(arrival)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
      <div className="flex flex-none flex-col items-start gap-2">
        <span className={`${PILL} bg-brand-indigo-100 text-brand-indigo`}>
          {/* Concluído (demonstração, `concluded_at`): "Em trânsito" mentiria. */}
          {shipment?.concluded_at ? 'Concluído' : shipmentStatus(shipment?.estado)}
        </span>
        <Link
          href={
            shipment
              ? shipmentDetailHref(shipment)
              : '/portal/cotacoes?tab=aprovadas'
          }
          className={BTN_SOFT}
        >
          {shipment ? 'Ver embarque' : 'Abrir embarque'}
        </Link>
      </div>
    </li>
  );
}

// --------------------------------------------------- avisos de cotação ---

function QuotationNoticesCard() {
  const notices = useDemoValue(
    QUOTATION_NOTICES_STORE_NAME,
    parseQuotationNotices,
  );
  const save = (next: QuotationNotices) =>
    setDemoValue(QUOTATION_NOTICES_STORE_NAME, next);
  return (
    <section
      id={NOTICES_ANCHOR}
      className="scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-card"
      aria-labelledby="visao-geral-avisos"
    >
      <h2
        id="visao-geral-avisos"
        className="qh-title px-5 pb-2.5 pt-4 text-[17px] text-foreground"
      >
        Avisos de cotação
      </h2>
      <ul>
        {QUOTATION_NOTICES.map((n) => (
          <li
            key={n.id}
            className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-portal-divider px-5 py-2.5"
          >
            <div className="flex min-w-0 flex-[1_1_170px] flex-col gap-1">
              <Label
                htmlFor={`aviso-${n.id}`}
                className="text-sm font-semibold text-foreground"
              >
                {n.label}
              </Label>
              {n.id === 'comparativo' && notices.on.comparativo && (
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-portal-ink-2">
                  a partir de
                  <select
                    aria-label="Número de propostas para o aviso"
                    value={notices.minProposals}
                    onChange={(e) =>
                      save({
                        ...notices,
                        minProposals: Number(
                          e.target.value,
                        ) as QuotationNotices['minProposals'],
                      })
                    }
                    className="h-9 rounded-lg border border-input bg-card px-2 text-[13px] text-foreground"
                  >
                    {COMPARE_THRESHOLDS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  propostas
                </span>
              )}
            </div>
            <Switch
              id={`aviso-${n.id}`}
              aria-describedby={`aviso-${n.id}-dica`}
              checked={notices.on[n.id]}
              onCheckedChange={(on) =>
                save({ ...notices, on: { ...notices.on, [n.id]: on } })
              }
            />
            <span id={`aviso-${n.id}-dica`} className="sr-only">
              {n.hint}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-portal-divider px-5 py-3">
        <p className="text-xs text-portal-ink-2">
          Fica salvo neste navegador. Nesta demonstração nenhum aviso é enviado.
        </p>
        <Link href="/portal/preferencias/alertas" className={LINK}>
          Mais preferências
        </Link>
      </div>
    </section>
  );
}

// ------------------------------------------------------------ filtros ---

function FiltersButton({
  modal,
  onModal,
}: {
  modal: string;
  onModal: (v: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={BTN_OUTLINE}>
          <Filter className="h-4 w-4" aria-hidden="true" />
          Filtros
          {modal && (
            <span className="rounded-full bg-brand-indigo-100 px-1.5 text-xs text-brand-indigo">
              1
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 space-y-2 p-4">
        <p
          id="filtro-modal"
          className="text-[13px] font-semibold text-foreground"
        >
          Modal
        </p>
        <div
          role="radiogroup"
          aria-labelledby="filtro-modal"
          className="flex flex-col gap-1"
        >
          {[{ value: '', label: 'Todos os modais' }, ...OVERVIEW_MODALS].map(
            (m) => (
              <label
                key={m.value}
                className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground"
              >
                <input
                  type="radio"
                  name="filtro-modal"
                  checked={modal === m.value}
                  onChange={() => onModal(m.value)}
                  className="h-4 w-4 accent-[hsl(var(--indigo))]"
                />
                {m.label}
              </label>
            ),
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ------------------------------------------------------ chips de etapa ---

const STAGE_LABEL: Record<OverviewStage, string> = {
  cotando: 'Em cotação',
  aprovar: 'Para aprovar',
  aprovadas: 'Aprovadas · 30 dias',
};
const STAGE_PANEL = 'visao-geral-etapa';

function readStoredStage(): unknown {
  try {
    return window.localStorage.getItem(OVERVIEW_STAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeStage(stage: OverviewStage) {
  try {
    window.localStorage.setItem(OVERVIEW_STAGE_STORAGE_KEY, stage);
  } catch {
    // Sem localStorage (modo privado, cota): a escolha vale só nesta visita.
  }
}

function StageChips({
  active,
  counts,
  ready,
  onPick,
}: {
  active: OverviewStage;
  counts: Record<OverviewStage, number>;
  ready: number;
  onPick: (stage: OverviewStage) => void;
}) {
  const move = (from: OverviewStage, step: number) => {
    const i = OVERVIEW_STAGES.indexOf(from);
    const next =
      OVERVIEW_STAGES[
        (i + step + OVERVIEW_STAGES.length) % OVERVIEW_STAGES.length
      ];
    onPick(next);
    document.getElementById(`etapa-${next}`)?.focus();
  };
  return (
    // No celular os chips rolam DENTRO da linha; a página não rola de lado.
    <div className="-mx-1 overflow-x-auto px-1 py-1">
      <div
        role="tablist"
        aria-label="Etapas das cotações"
        className="flex w-max gap-3"
      >
        {OVERVIEW_STAGES.map((stage) => {
          const on = stage === active;
          return (
            <button
              key={stage}
              id={`etapa-${stage}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={STAGE_PANEL}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(stage)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') move(stage, 1);
                if (e.key === 'ArrowLeft') move(stage, -1);
              }}
              className={`flex min-h-12 shrink-0 items-center gap-x-2.5 whitespace-nowrap rounded-full border-2 px-[18px] py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                on
                  ? 'border-brand-navy bg-brand-navy text-white dark:border-brand-indigo'
                  : 'border-border bg-card text-foreground hover:bg-muted'
              }`}
            >
              <span>{STAGE_LABEL[stage]}</span>
              <span
                className={`qh-title text-base tabular-nums ${on ? 'text-white' : 'text-brand-indigo'}`}
              >
                {counts[stage]}
              </span>
              {stage === 'cotando' && ready > 0 && (
                <span
                  className={`text-[13px] font-medium ${on ? 'text-brand-indigo-200' : 'text-portal-ink-2'}`}
                >
                  · {plural(ready, 'pronta', 'prontas')} para comparar
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- aba ---

const NARROW_QUERY = '(max-width: 479.98px)';

function useNarrow(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return match;
}

export function OverviewTab({
  data,
  approved,
  reviews,
  company,
  onCompanyChange,
}: {
  data: PortalQuotationsResponse;
  approved: PortalQuotation[];
  reviews: QuotationReviewStore;
  /** Filtro de empresa: mora na página, porque o total do cabeçalho o segue. */
  company: string;
  onCompanyChange: (company: string) => void;
}) {
  const [today] = useState(() =>
    demoToday(typeof window === 'undefined' ? '' : window.location.search),
  );
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState('');
  // Abaixo de 480px a frase longa é cortada no campo; vira a curta. Placeholder
  // não troca por CSS, daí a media query em JS.
  const narrow = useNarrow(NARROW_QUERY);
  // O chip clicado nesta visita; o guardado no navegador entra no pick.
  const [clicked, setClicked] = useState<OverviewStage | null>(null);
  const [stored, setStored] = useState<unknown>(null);
  useEffect(() => setStored(readStoredStage()), []);
  // Vínculo cotação -> embarque: inclui os concluídos.
  const { allShipments: shipments } = useMyShipments();
  const overrides = useDemoValue(IMPORTER_STORE_NAME, parseImporterOverrides);
  const notices = useDemoValue(
    QUOTATION_NOTICES_STORE_NAME,
    parseQuotationNotices,
  );

  // Os MESMOS baldes do Kanban, já realocados pela V2: os números batem.
  const buckets = useMemo(
    () =>
      relocateBucketsV2(
        data.buckets,
        reviews,
      ) as PortalQuotationsResponse['buckets'],
    [data.buckets, reviews],
  );
  const keep = (q: PortalQuotation) =>
    matchesOverviewSearch(q, query) &&
    matchesCompany(companyOf(q, overrides), company) &&
    matchesModal(q.modal, modal);
  const groups = useMemo(() => {
    const filtered = Object.fromEntries(
      Object.entries(buckets).map(([k, rows]) => [k, rows.filter(keep)]),
    ) as PortalQuotationsResponse['buckets'];
    return groupOverview({
      buckets: filtered,
      approved: approved.filter(keep),
      today,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buckets, approved, today, query, company, modal, overrides]);

  // A faixa só mostra o que falta e o cliente pode resolver aqui: o importador.
  // A salva nesta visita continua na tela, agora como confirmação.
  const [savedHere, setSavedHere] = useState<string[]>([]);
  const missing = groups.missing.filter(
    (q) => companyOf(q, overrides) == null || savedHere.includes(q.id),
  );
  const saveImporter = (id: string, value: string) => {
    setSavedHere((ids) => [...ids, id]);
    setDemoValue(IMPORTER_STORE_NAME, {
      ...overrides,
      [id]: value,
    } satisfies Record<string, string>);
  };

  const decisionGroups = groupScenarios(groups.deciding);
  const shownDecisions = decisionGroups.slice(0, OVERVIEW_ROWS);
  const shipmentOf = (q: PortalQuotation) =>
    shipments?.find((s) => s.quotation_id === q.id);
  const filtering = !!query.trim() || !!company || !!modal;
  const counts: Record<OverviewStage, number> = {
    cotando: groups.waiting.length,
    aprovar: groups.deciding.length,
    aprovadas: groups.approved.length,
  };
  const stage = pickOverviewStage({ counts, clicked, stored });
  const pick = (next: OverviewStage) => {
    setClicked(next);
    storeStage(next);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block min-w-0 flex-[1_1_320px]">
          <span className="sr-only">Buscar cotação</span>
          <Search
            className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-portal-ink-2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              narrow
                ? 'Buscar cotação ou pedido'
                : 'Nº da cotação, pedido, produto ou exportador'
            }
            className="h-11 w-full rounded-[10px] border border-input bg-card pl-10 pr-3.5 text-sm text-foreground placeholder:text-portal-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
        {hasManyCompanies() && (
          <select
            aria-label="Empresa"
            value={company}
            onChange={(e) => onCompanyChange(e.target.value)}
            className="h-11 min-w-0 max-w-full flex-[1_1_auto] rounded-[10px] border border-input bg-card px-3.5 text-sm text-foreground sm:flex-none"
          >
            <option value="">Todas as empresas</option>
            {CLIENT_COMPANIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        <FiltersButton modal={modal} onModal={setModal} />
      </div>

      <StageChips
        active={stage}
        counts={counts}
        ready={readyCount(groups.waiting, notices.minProposals)}
        onPick={pick}
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          {missing.map((q) => (
            <MissingDataBanner
              key={q.id}
              q={q}
              onSave={(value) => saveImporter(q.id, value)}
            />
          ))}

          <div
            id={STAGE_PANEL}
            role="tabpanel"
            aria-labelledby={`etapa-${stage}`}
            className="min-w-0"
          >
            {stage === 'aprovar' && (
              <Section
                id="visao-geral-aprovacao"
                title={`${groups.deciding.length} ${groups.deciding.length === 1 ? 'aguarda' : 'aguardam'} a sua aprovação`}
                count={groups.deciding.length}
                empty={
                  filtering
                    ? 'Nenhuma cotação neste filtro aguarda a sua aprovação.'
                    : 'Nenhuma cotação esperando a sua escolha.'
                }
                more={
                  decisionGroups.length > OVERVIEW_ROWS
                    ? {
                        href: '/portal/cotacoes?tab=funil',
                        label: `Ver as ${groups.deciding.length} cotações`,
                      }
                    : null
                }
              >
                {shownDecisions.map((g) => (
                  <DecisionGroup
                    key={g.key}
                    group={g}
                    reviews={reviews}
                    today={today}
                  />
                ))}
              </Section>
            )}

            {stage === 'cotando' && (
              <Section
                id="visao-geral-propostas"
                title={`${groups.waiting.length} ${groups.waiting.length === 1 ? 'aguarda' : 'aguardam'} propostas`}
                count={groups.waiting.length}
                empty="Nenhuma cotação esperando os agentes."
                aside={
                  <a
                    href={`#${NOTICES_ANCHOR}`}
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-indigo underline underline-offset-4 hover:no-underline"
                  >
                    Configurar avisos
                  </a>
                }
                more={
                  groups.waiting.length > OVERVIEW_ROWS
                    ? {
                        href: '/portal/cotacoes?tab=funil',
                        label: `Ver as ${groups.waiting.length} cotações`,
                      }
                    : null
                }
              >
                {groups.waiting.slice(0, OVERVIEW_ROWS).map((q) => (
                  <WaitingRow
                    key={q.id}
                    q={q}
                    minProposals={notices.minProposals}
                  />
                ))}
              </Section>
            )}

            {stage === 'aprovadas' && (
              <Section
                id="visao-geral-aprovadas"
                title={`${groups.approved.length} ${groups.approved.length === 1 ? 'aprovada' : 'aprovadas'} nos últimos 30 dias`}
                count={groups.approved.length}
                empty="Nenhuma aprovação nos últimos 30 dias."
                more={
                  groups.approved.length > OVERVIEW_ROWS
                    ? {
                        href: '/portal/cotacoes?tab=aprovadas',
                        label: `Ver as ${groups.approved.length} aprovadas`,
                      }
                    : null
                }
              >
                {groups.approved.slice(0, OVERVIEW_ROWS).map((q) => (
                  <ApprovedRow
                    key={q.id}
                    q={q}
                    shipment={shipmentOf(q)}
                    overlayProposalId={
                      reviews[q.id]?.approvedProposalId ?? null
                    }
                    today={today}
                  />
                ))}
              </Section>
            )}
          </div>
        </div>

        <aside className="min-w-0">
          <QuotationNoticesCard />
        </aside>
      </div>
    </div>
  );
}
