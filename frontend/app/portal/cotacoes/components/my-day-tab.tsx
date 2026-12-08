'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useMyShipments } from '@/hooks/use-portal-shipments';
import { demoToday } from '@/lib/demo-clock';
import { formatShortDate } from '@/lib/portal-formatters';
import type { PortalQuotationsResponse, PortalQuotation } from '@/types/portal';

import { ClientReferenceTag } from '../../_shared/client-reference-tag';
import { relocateBucketsV2, type QuotationReviewStore } from '../../_shared/demo/quotation-review';
import { setDemoValue, useDemoValue } from '../../_shared/demo/use-demo-store';
import type { LocalRequest } from '../lib/repeat-model';
import {
  COMPARE_THRESHOLDS,
  MY_DAY_ROWS,
  QUOTATION_NOTICES,
  QUOTATION_NOTICES_STORE_NAME,
  approvedOn,
  compareHref,
  groupMyDay,
  parseQuotationNotices,
  type MyDayStageId,
  type QuotationNotices,
} from '../lib/my-day-model';

/**
 * "Meu dia" da Home de Cotação: só o que pede ação do cliente, em três
 * etapas. A regra de cada etapa mora em `lib/my-day-model.ts`; aqui só se
 * desenha. Comparar NÃO acontece nesta tela: o botão leva ao mapa comparativo
 * do detalhe (`#comparar`), o mesmo de sempre.
 */

const STAGES: Record<
  MyDayStageId,
  { title: string; empty: string; more: { href: string; label: (n: number) => string } }
> = {
  em_cotacao: {
    title: 'Em cotação',
    empty: 'Nenhuma cotação em andamento.',
    more: { href: '/portal/cotacoes?tab=funil', label: (n) => `Ver as ${n} no Kanban` },
  },
  decidir: {
    title: 'Prontas para decidir',
    empty: 'Nenhuma cotação esperando a sua escolha.',
    more: { href: '/portal/cotacoes?tab=funil', label: (n) => `Ver as ${n} no Kanban` },
  },
  aprovadas: {
    title: 'Aprovadas (últimos 30 dias)',
    empty: 'Nenhuma aprovação nos últimos 30 dias.',
    more: { href: '/portal/cotacoes?tab=aprovadas', label: (n) => `Ver as ${n} aprovadas` },
  },
};

// Uma coluna por bloco no desktop (lg): texto e ação empilham, senão a ação
// espreme a rota. Entre sm e lg os blocos ocupam a largura toda e ficam lado a lado.
const ROW_CLASS =
  'flex flex-col gap-2 border-t py-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between lg:flex-col lg:items-start lg:justify-start';

const proposalCount = (q: PortalQuotation) => q.proposals?.length || q.proposals_count || 0;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// A mesma origem e o mesmo destino do cartão do Kanban (`quotation-card.tsx`).
const routeOf = (q: PortalQuotation) =>
  `${q.origin || q.porto_embarque || q.aeroporto_embarque || 'Origem a confirmar'} → ${
    q.porto_destino?.[0] || q.aeroporto_destino?.[0] || 'Destino a confirmar'
  }`;

function Row({
  q,
  status,
  action,
}: {
  q: PortalQuotation;
  status: string;
  action: { href: string; label: string };
}) {
  return (
    <li className={ROW_CLASS}>
      <div className="min-w-0 max-w-full space-y-1 lg:w-full">
        <p className="portal-body flex flex-wrap items-center gap-2 font-medium">
          <span>{q.reference}</span>
          <ClientReferenceTag value={q.client_reference} />
        </p>
        <p className="portal-small truncate text-portal-neutral">
          {[q.product, routeOf(q)].filter(Boolean).join(' · ')}
        </p>
        <p className="portal-small">{status}</p>
      </div>
      <Link
        href={action.href}
        className="portal-small inline-flex shrink-0 items-center gap-1 font-medium text-brand-indigo underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {action.label}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </li>
  );
}

function StageCard({
  id,
  count,
  children,
}: {
  id: MyDayStageId;
  count: number;
  children: ReactNode;
}) {
  const stage = STAGES[id];
  const headingId = `meu-dia-${id}`;
  return (
    <section className="portal-card flex h-full flex-col gap-4 p-6" aria-labelledby={headingId}>
      <header className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="portal-h3">
          {stage.title}
        </h2>
        <span className="portal-small rounded bg-muted px-2 py-0.5 tabular-nums text-portal-neutral">
          {count}
        </span>
      </header>
      {count === 0 ? <p className="portal-small text-portal-neutral">{stage.empty}</p> : children}
      {count > MY_DAY_ROWS && (
        <Link href={stage.more.href} className="portal-small mt-auto text-brand-indigo underline underline-offset-2">
          {stage.more.label(count)}
        </Link>
      )}
    </section>
  );
}

function QuotationNoticesCard() {
  const notices = useDemoValue(QUOTATION_NOTICES_STORE_NAME, parseQuotationNotices);
  const save = (next: QuotationNotices) => setDemoValue(QUOTATION_NOTICES_STORE_NAME, next);
  return (
    <section className="portal-card-muted space-y-4 p-6" aria-labelledby="meu-dia-avisos">
      <h2 id="meu-dia-avisos" className="portal-h3">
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
        <Link
          href="/portal/preferencias/alertas"
          className="portal-small inline-flex shrink-0 items-center gap-1 font-medium text-brand-indigo underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Mais preferências
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export function MyDayTab({
  data,
  approved,
  reviews,
  localRequests = [],
}: {
  data: PortalQuotationsResponse;
  approved: PortalQuotation[];
  reviews: QuotationReviewStore;
  localRequests?: LocalRequest[];
}) {
  const [today] = useState(() => demoToday(typeof window === 'undefined' ? '' : window.location.search));
  const { shipments } = useMyShipments();
  // A MESMA realocação da V2 que o Kanban usa: "de quem é a vez" tem de dar a
  // mesma resposta nas duas abas.
  const stages = useMemo(
    () =>
      groupMyDay({
        buckets: relocateBucketsV2(data.buckets, reviews) as PortalQuotationsResponse['buckets'],
        approved,
        today,
      }),
    [data.buckets, reviews, approved, today],
  );
  const shipmentOf = (q: PortalQuotation) => shipments?.find((s) => s.quotation_id === q.id);

  const rowFor = (id: MyDayStageId, q: PortalQuotation) => {
    const detail = `/portal/cotacao/${q.id}?retorno=${encodeURIComponent('/portal/cotacoes?tab=meu-dia')}`;
    const n = proposalCount(q);
    if (id === 'em_cotacao') {
      if (q.state === 'AGUARDANDO_DADOS' || reviews[q.id]?.stage === 'draft' || reviews[q.id]?.stage === 'returned')
        return <Row key={q.id} q={q} status="Faltam dados da solicitação" action={{ href: detail, label: 'Completar dados' }} />;
      return (
        <Row
          key={q.id}
          q={q}
          status={n ? `${plural(n, 'proposta recebida', 'propostas recebidas')} · aguardando os demais agentes` : 'Aguardando os agentes'}
          action={{ href: detail, label: 'Acompanhar' }}
        />
      );
    }
    if (id === 'decidir')
      return (
        <Row
          key={q.id}
          q={q}
          status={`${plural(n, 'proposta recebida', 'propostas recebidas')} · falta escolher`}
          action={{ href: compareHref(q.id), label: 'Comparar e escolher' }}
        />
      );
    const shipment = shipmentOf(q);
    const day = approvedOn(q);
    return (
      <Row
        key={q.id}
        q={q}
        status={`Aprovada${day ? ` em ${formatShortDate(day)}` : ''}${shipment ? ` · embarque ${shipment.referencia}` : ' · embarque a abrir'}`}
        action={
          shipment
            ? { href: `/portal/embarques/${shipment.id}`, label: 'Ver embarque' }
            : { href: '/portal/cotacoes?tab=aprovadas', label: 'Abrir embarque' }
        }
      />
    );
  };

  const drafts = localRequests;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {stages.map((stage) => {
          const extra = stage.id === 'em_cotacao' ? drafts.length : 0;
          const quotationRows = stage.rows.slice(0, Math.max(0, MY_DAY_ROWS - Math.min(extra, MY_DAY_ROWS)));
          return (
            <StageCard key={stage.id} id={stage.id} count={stage.rows.length + extra}>
              <ul>
                {stage.id === 'em_cotacao' &&
                  drafts.slice(0, MY_DAY_ROWS).map((r) => (
                    <li key={r.id} className={ROW_CLASS}>
                      <div className="min-w-0 max-w-full space-y-1 lg:w-full">
                        <p className="portal-body font-medium">{r.quote.po || 'Nova solicitação'}</p>
                        <p className="portal-small truncate text-portal-neutral">
                          {[r.quote.product, `${r.quote.origin} → ${r.quote.destination}`].filter(Boolean).join(' · ')}
                        </p>
                        <p className="portal-small">
                          {r.stage === 'draft' ? 'Rascunho · ainda não enviado' : 'Aguardando agentes · simulação'}
                        </p>
                      </div>
                      <Link
                        href={`/portal/cotacoes/repetir/${r.sourceId}?rascunho=${r.id}`}
                        className="portal-small inline-flex shrink-0 items-center gap-1 font-medium text-brand-indigo underline-offset-4 hover:underline"
                      >
                        {r.stage === 'draft' ? 'Continuar' : 'Acompanhar'}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                {quotationRows.map((q) => rowFor(stage.id, q))}
              </ul>
            </StageCard>
          );
        })}
      </div>
      <QuotationNoticesCard />
    </div>
  );
}
