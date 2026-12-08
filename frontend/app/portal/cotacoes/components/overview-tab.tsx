'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, CircleAlert, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui';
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
import type { PortalProposal, PortalQuotation, PortalQuotationsResponse } from '@/types/portal';
import type { PortalShipment } from '@/types/portal-shipment';

import { ClientReferenceTag } from '../../_shared/client-reference-tag';
import { PortalSearchInput } from '../../_shared/portal-search-input';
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
import { approvalShipmentId, shipmentFromApproval } from '../../_shared/demo/quotation-approval';
import { nextPoReference } from '../../_shared/demo/shipment-po-review';
import { putShipmentPoReview, readShipmentPoStore } from '../../_shared/demo/use-shipment-po-review';
import { setDemoValue, useDemoValue } from '../../_shared/demo/use-demo-store';
import { usePortalModuleReleased } from '../../_shared/demo/use-feature-flags';
import type { LocalRequest } from '../lib/repeat-model';
import {
  COMPARE_THRESHOLDS,
  NOTICES_ANCHOR,
  OVERVIEW_ROWS,
  QUOTATION_NOTICES,
  QUOTATION_NOTICES_STORE_NAME,
  agentsAnswered,
  approvedArrival,
  approvedOn,
  approvedProposal,
  compareHref,
  decisionSummary,
  detailHref,
  groupOverview,
  groupScenarios,
  matchesCompany,
  matchesOverviewSearch,
  overviewTotal,
  parseQuotationNotices,
  readyToCompare,
  shipmentStatus,
  validityBadge,
  type QuotationNotices,
  type ScenarioGroup,
} from '../lib/overview-model';

/**
 * "Visão geral" da Home de Cotação, desenho "A3 · Resolver na home"
 * (08/12/2026). As regras moram em `lib/overview-model.ts`; preço, chegada e a
 * recomendada saem do mapa comparativo (`comparison-map-model.ts`). Aqui só se
 * desenha e se liga as ações às mesmas portas do detalhe da cotação.
 */

const LINK =
  'portal-small inline-flex shrink-0 items-center gap-1 font-medium text-brand-indigo underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');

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

/** Linha de identificação: PO, cotação, exportador, rota e modal. */
// Com vários cenários, cada um diz a própria cotação, rota e modal; o cabeçalho
// do pedido fica só com o que é comum (PO e exportador).
function Identity({ q, extra, scenarios = false }: { q: PortalQuotation; extra?: ReactNode; scenarios?: boolean }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="portal-body flex flex-wrap items-center gap-2 font-medium">
        {q.client_reference ? <span>Pedido {q.client_reference}</span> : <span>{q.reference}</span>}
        {q.client_reference && !scenarios && (
          <span className="portal-small font-normal text-portal-neutral">{q.reference}</span>
        )}
        {extra}
      </p>
      <p className="portal-small break-words text-portal-neutral">
        {(scenarios ? [q.exporter_name] : [q.exporter_name, routeOf(q), modalOf(q)]).filter(Boolean).join(' · ')}
      </p>
    </div>
  );
}

function Block({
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
    <section className="portal-card space-y-4 p-6" aria-labelledby={id}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="portal-h3">
          {title}
        </h2>
        {aside}
      </header>
      {count === 0 ? <p className="portal-small text-portal-neutral">{empty}</p> : children}
      {more && (
        <Link href={more.href} className={LINK}>
          {more.label}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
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
  const [company, setCompany] = useState('');
  const [saved, setSaved] = useState(false);
  const label = q.client_reference ? `Pedido ${q.client_reference}` : q.reference;
  if (saved)
    return (
      <div role="status" className="flex flex-col gap-2 rounded-lg border border-portal-success/40 bg-portal-success/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="portal-body flex items-center gap-2 font-medium">
          <Check className="h-4 w-4 shrink-0 text-portal-success" aria-hidden="true" />
          CNPJ salvo · {label} segue para os agentes
        </p>
        <Link href={detailHref(q.id)} className={LINK}>
          Ver pedido completo
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  const fieldId = `importador-${q.id}`;
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-portal-warning/50 bg-portal-warning/10 p-4 lg:flex-row lg:items-end lg:justify-between"
      onSubmit={(e) => {
        e.preventDefault();
        if (!company) return;
        onSave(company);
        setSaved(true);
      }}
    >
      <div className="min-w-0 space-y-1">
        <p className="portal-body flex items-center gap-2 font-medium">
          <CircleAlert className="h-4 w-4 shrink-0 text-portal-warning-ink" aria-hidden="true" />
          {label} · falta o CNPJ do importador
        </p>
        <p className="portal-small text-portal-neutral">
          Sem ele a cotação não segue para os agentes. Nesta demonstração o salvamento é simulado.
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={fieldId} className="portal-small">
            CNPJ do importador
          </Label>
          <select
            id={fieldId}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 portal-body sm:w-72"
          >
            <option value="">Selecione a empresa</option>
            {CLIENT_COMPANIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={!company}>
          Salvar
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------- aguardam aprovação ---

/**
 * As mesmas propostas que o detalhe mostra: as do detalhe da cotação (o
 * payload da lista pode vir sem elas), as ilustrativas da V2 quando não há
 * nenhuma real, e só as liberadas pela revisão.
 */
function useDecisionProposals(q: PortalQuotation, reviews: QuotationReviewStore) {
  const v2Released = usePortalModuleReleased('cotacaoV2');
  const { quotation } = useMyQuotation(q.id);
  const full = quotation ?? q;
  const overlay = v2Released ? reviews[q.id] ?? null : null;
  const all = overlay ? effectiveProposals(full) : full.proposals ?? [];
  const proposals = v2Released
    ? (mergeQuotationV2({ ...full, proposals: all }, overlay).visibleProposals as PortalProposal[])
    : all;
  return { quotation: full, proposals };
}

function ScenarioOption({
  q,
  reviews,
  today,
  label,
  approvedId,
  onApproved,
}: {
  q: PortalQuotation;
  reviews: QuotationReviewStore;
  today: string;
  label: string | null;
  approvedId: string | null;
  onApproved: (proposalId: string) => void;
}) {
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
          recommendation?.recommended_proposal_id ?? proposals.find((p) => p.is_recommended)?.id ?? null,
      }),
    [proposals, today, quotation.data_prontidao, quotation.data_limite_necessidade, recommendation],
  );
  const rec = summary.recommended;
  const validity = rec ? validityBadge(rec.proposal.validity, today) : null;

  const approve = async () => {
    if (!rec) return;
    setBusy(true);
    const p = rec.proposal;
    if (isDemoProposal(p)) {
      // A MESMA aprovação ilustrativa do detalhe (`approveIllustrative`).
      const at = new Date().toISOString();
      updateQuotationReview(q.id, (review) => approveQuotation(review, p.id, at));
      const reference = nextPoReference(readShipmentPoStore(), []);
      putShipmentPoReview(approvalShipmentId(q.id), shipmentFromApproval(reference, quotation, p, at));
      onApproved(p.id);
    } else if (await approveProposal(q.id, p.id)) {
      onApproved(p.id);
    }
    setBusy(false);
    setConfirming(false);
  };

  const done = approvedId === rec?.proposal.id;
  return (
    <div className="space-y-2 rounded-md border border-border p-4">
      {label && <p className="portal-small break-words font-medium text-portal-neutral">{label}</p>}
      {rec ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="portal-small rounded border border-portal-info/40 px-2 py-0.5 text-portal-info">
              Recomendada pela IA
            </span>
            <span className="portal-body font-medium">{rec.proposal.agent?.name ?? 'Agente'}</span>
          </div>
          <p className="portal-body">
            <span className="font-medium tabular-nums">{formatBRL(rec.proposal.total_brl)}</span> all-in ·{' '}
            {plural(rec.proposal.transit_time ?? 0, 'dia', 'dias')} · chega na fábrica em {ddmm(rec.arrival)}
            {rec.onTime === false && <span className="text-portal-warning-ink"> (após a sua necessidade)</span>}
          </p>
          <p className="portal-small text-portal-neutral">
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
          <div className="flex flex-wrap items-center gap-2">
            {validity && (
              <span
                className={
                  validity.urgent
                    ? 'portal-small rounded bg-portal-warning/10 px-2 py-0.5 font-medium text-portal-warning-ink'
                    : 'portal-small text-portal-neutral'
                }
              >
                {validity.label}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {done ? (
              <span className="portal-body inline-flex items-center gap-1 font-medium text-portal-success" role="status">
                <Check className="h-4 w-4" aria-hidden="true" /> Aprovada
              </span>
            ) : confirming ? (
              <>
                <Button size="sm" onClick={approve} disabled={busy}>
                  Confirmar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setConfirming(true)} disabled={!!approvedId}>
                Aprovar esta
              </Button>
            )}
            <Link href={compareHref(q.id)} className={LINK}>
              Ver comparativo completo
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="portal-small text-portal-neutral">Ainda sem proposta válida para indicar.</p>
          <Link href={compareHref(q.id)} className={LINK}>
            Ver comparativo completo
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}

function scenarioLabel(q: PortalQuotation): string {
  return [modalOf(q) ?? 'Cenário', routeOf(q), q.reference].join(' · ');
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
  const [first] = group.quotations;
  const many = group.quotations.length > 1;
  return (
    <li className="space-y-4 border-t pt-4 first:border-t-0 first:pt-0">
      <Identity
        q={first}
        scenarios={many}
        extra={
          many ? (
            <span className="portal-small rounded bg-brand-indigo-100 px-2 py-0.5 font-medium text-brand-indigo">
              {plural(group.quotations.length, 'cenário', 'cenários')}
            </span>
          ) : null
        }
      />
      <div className={many ? 'grid grid-cols-1 gap-4 md:grid-cols-2' : ''}>
        {group.quotations.map((q) => (
          <ScenarioOption
            key={q.id}
            q={q}
            reviews={reviews}
            today={today}
            label={many ? scenarioLabel(q) : null}
            approvedId={approved}
            onApproved={setApproved}
          />
        ))}
      </div>
    </li>
  );
}

// ------------------------------------------------- aguardam propostas ---

function WaitingRow({ q, minProposals }: { q: PortalQuotation; minProposals: number }) {
  const { agents, selectedAgentIds } = useQuotationAgents(q.id);
  const valid = (q.proposals ?? []).filter((p) => p.total_brl > 0).length;
  const received = q.proposals?.length || q.proposals_count || 0;
  // Convidados: os escolhidos no RFQ; sem essa lista, os agentes ativos do cliente.
  const invited = selectedAgentIds.length || agents.length;
  const ready = readyToCompare(valid, minProposals);
  return (
    <li className="flex flex-col gap-2 border-t pt-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <Identity q={q} />
        <p className="portal-small flex flex-wrap items-center gap-2">
          <span>{agentsAnswered(received, invited)}</span>
          <span
            className={
              ready
                ? 'rounded bg-portal-info/10 px-2 py-0.5 font-medium text-portal-info'
                : 'rounded bg-muted px-2 py-0.5 text-portal-neutral'
            }
          >
            {ready ? 'Pronta para comparar' : 'Aguardando agentes'}
          </span>
        </p>
      </div>
      <Link href={ready ? compareHref(q.id) : detailHref(q.id)} className={LINK}>
        {ready ? 'Ver propostas' : 'Acompanhar'}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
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
  const proposals = overlayProposalId ? effectiveProposals(q) : q.proposals ?? [];
  const proposal = approvedProposal({ ...q, proposals }, overlayProposalId);
  const arrival = approvedArrival(q, proposal, today);
  const day = approvedOn(q);
  return (
    <li className="flex flex-col gap-2 border-t pt-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <Identity q={q} />
        <p className="portal-small">
          {[
            day ? `Aprovada em ${ddmm(day)}` : 'Aprovada',
            proposal && proposal.total_brl > 0 ? `${formatBRL(proposal.total_brl)} all-in` : null,
            arrival ? `chega na fábrica em ${ddmm(arrival)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="portal-small font-medium text-portal-info">{shipmentStatus(shipment?.estado)}</p>
      </div>
      <Link
        href={shipment ? `/portal/embarques/${shipment.id}` : '/portal/cotacoes?tab=aprovadas'}
        className={LINK}
      >
        {shipment ? 'Ver embarque' : 'Abrir embarque'}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </li>
  );
}

// --------------------------------------------------- avisos de cotação ---

function QuotationNoticesCard() {
  const notices = useDemoValue(QUOTATION_NOTICES_STORE_NAME, parseQuotationNotices);
  const save = (next: QuotationNotices) => setDemoValue(QUOTATION_NOTICES_STORE_NAME, next);
  return (
    <section id={NOTICES_ANCHOR} className="portal-card-muted scroll-mt-24 space-y-4 p-6" aria-labelledby="visao-geral-avisos">
      <h2 id="visao-geral-avisos" className="portal-h3">
        Avisos de cotação
      </h2>
      <ul className="grid gap-4 md:grid-cols-3">
        {QUOTATION_NOTICES.map((n) => (
          <li key={n.id} className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <Label htmlFor={`aviso-${n.id}`} className="portal-body font-medium">
                {n.label}
              </Label>
              <p className="portal-small text-portal-neutral">{n.hint}</p>
              {n.id === 'comparativo' && notices.on.comparativo && (
                <label className="portal-small flex items-center gap-2 text-portal-neutral">
                  a partir de
                  <select
                    value={notices.minProposals}
                    onChange={(e) =>
                      save({ ...notices, minProposals: Number(e.target.value) as QuotationNotices['minProposals'] })
                    }
                    className="h-8 rounded-md border border-input bg-background px-2"
                  >
                    {COMPARE_THRESHOLDS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  propostas
                </label>
              )}
            </div>
            <Switch
              id={`aviso-${n.id}`}
              checked={notices.on[n.id]}
              onCheckedChange={(on) => save({ ...notices, on: { ...notices.on, [n.id]: on } })}
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="portal-small text-portal-neutral">
          Fica salvo neste navegador. Nesta demonstração nenhum aviso é enviado.
        </p>
        <Link href="/portal/preferencias/alertas" className={LINK}>
          Mais preferências
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

// -------------------------------------------------------------- aba ---

export function OverviewTab({
  data,
  approved,
  reviews,
  localRequests = [],
  onRefresh,
}: {
  data: PortalQuotationsResponse;
  approved: PortalQuotation[];
  reviews: QuotationReviewStore;
  localRequests?: LocalRequest[];
  onRefresh: () => Promise<unknown> | void;
}) {
  const [today] = useState(() => demoToday(typeof window === 'undefined' ? '' : window.location.search));
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const { shipments, mutate: refreshShipments } = useMyShipments();
  const overrides = useDemoValue(IMPORTER_STORE_NAME, parseImporterOverrides);
  const notices = useDemoValue(QUOTATION_NOTICES_STORE_NAME, parseQuotationNotices);

  // Os MESMOS baldes do Kanban, já realocados pela V2: os números batem.
  const buckets = useMemo(
    () => relocateBucketsV2(data.buckets, reviews) as PortalQuotationsResponse['buckets'],
    [data.buckets, reviews],
  );
  const total = useMemo(
    () =>
      overviewTotal(
        Object.values(data.buckets).flat(),
        localRequests.length,
        (q) => companyOf(q, overrides),
        company,
      ),
    [data.buckets, localRequests.length, overrides, company],
  );
  const keep = (q: PortalQuotation) =>
    matchesOverviewSearch(q, query) && matchesCompany(companyOf(q, overrides), company);
  const groups = useMemo(() => {
    const filtered = Object.fromEntries(
      Object.entries(buckets).map(([k, rows]) => [k, rows.filter(keep)]),
    ) as PortalQuotationsResponse['buckets'];
    return groupOverview({ buckets: filtered, approved: approved.filter(keep), today });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buckets, approved, today, query, company, overrides]);

  // A faixa só mostra o que falta e o cliente pode resolver aqui: o importador.
  // A salva nesta visita continua na tela, agora como confirmação.
  const [savedHere, setSavedHere] = useState<string[]>([]);
  const missing = groups.missing.filter((q) => companyOf(q, overrides) == null || savedHere.includes(q.id));
  const saveImporter = (id: string, value: string) => {
    setSavedHere((ids) => [...ids, id]);
    setDemoValue(IMPORTER_STORE_NAME, { ...overrides, [id]: value } satisfies Record<string, string>);
  };

  const decisionGroups = groupScenarios(groups.deciding);
  const shownDecisions = decisionGroups.slice(0, OVERVIEW_ROWS);
  const shipmentOf = (q: PortalQuotation) => shipments?.find((s) => s.quotation_id === q.id);
  const filtering = !!query.trim() || !!company;

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([onRefresh(), refreshShipments()]);
    setRefreshing(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <p className="portal-body font-medium tabular-nums">{plural(total, 'cotação no total', 'cotações no total')}</p>
          <Button variant="ghost" size="sm" onClick={refresh} disabled={refreshing} className="gap-1">
            <RefreshCw className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
            Atualizar
          </Button>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <PortalSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Buscar cotação"
            label="Buscar cotação pelo número da cotação ou do pedido"
          />
          {hasManyCompanies() && (
            <select
              aria-label="Empresa"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="h-10 min-w-0 rounded-md border border-input bg-background px-2 portal-body"
            >
              <option value="">Todas as empresas</option>
              {CLIENT_COMPANIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {missing.map((q) => (
        <MissingDataBanner key={q.id} q={q} onSave={(value) => saveImporter(q.id, value)} />
      ))}

      <Block
        id="visao-geral-aprovacao"
        title={`${groups.deciding.length} ${groups.deciding.length === 1 ? 'aguarda' : 'aguardam'} a sua aprovação`}
        count={groups.deciding.length}
        empty={filtering ? 'Nenhuma cotação neste filtro aguarda a sua aprovação.' : 'Nenhuma cotação esperando a sua escolha.'}
        more={
          decisionGroups.length > OVERVIEW_ROWS
            ? { href: '/portal/cotacoes?tab=funil', label: `Ver as ${groups.deciding.length} cotações` }
            : null
        }
      >
        <ul className="space-y-4">
          {shownDecisions.map((g) => (
            <DecisionGroup key={g.key} group={g} reviews={reviews} today={today} />
          ))}
        </ul>
      </Block>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Block
          id="visao-geral-propostas"
          title={`${groups.waiting.length} ${groups.waiting.length === 1 ? 'aguarda' : 'aguardam'} propostas`}
          count={groups.waiting.length}
          empty="Nenhuma cotação esperando os agentes."
          aside={
            <a href={`#${NOTICES_ANCHOR}`} className={LINK}>
              Configurar avisos
            </a>
          }
          more={
            groups.waiting.length > OVERVIEW_ROWS
              ? { href: '/portal/cotacoes?tab=funil', label: `Ver as ${groups.waiting.length} cotações` }
              : null
          }
        >
          <ul className="space-y-4">
            {groups.waiting.slice(0, OVERVIEW_ROWS).map((q) => (
              <WaitingRow key={q.id} q={q} minProposals={notices.minProposals} />
            ))}
          </ul>
        </Block>

        <Block
          id="visao-geral-aprovadas"
          title={`${groups.approved.length} ${groups.approved.length === 1 ? 'aprovada' : 'aprovadas'} nos últimos 30 dias`}
          count={groups.approved.length}
          empty="Nenhuma aprovação nos últimos 30 dias."
          more={
            groups.approved.length > OVERVIEW_ROWS
              ? { href: '/portal/cotacoes?tab=aprovadas', label: `Ver as ${groups.approved.length} aprovadas` }
              : null
          }
        >
          <ul className="space-y-4">
            {groups.approved.slice(0, OVERVIEW_ROWS).map((q) => (
              <ApprovedRow
                key={q.id}
                q={q}
                shipment={shipmentOf(q)}
                overlayProposalId={reviews[q.id]?.approvedProposalId ?? null}
                today={today}
              />
            ))}
          </ul>
        </Block>
      </div>

      <QuotationNoticesCard />
    </div>
  );
}
