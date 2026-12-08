'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { History, KanbanSquare, CheckCircle2, LayoutDashboard } from 'lucide-react';
import { LoaderComponent } from '@arboria-tech/arboria-ui';
import { useMyQuotations, useMyClient } from '@/hooks/use-portal-quotations';
import { Button } from '@/components/ui';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PagePortalHeader } from '../_shared/page-header';
import { FunnelTab } from './components/funnel-tab';
import { OverviewTab } from './components/overview-tab';
import { OVERVIEW_TAB, resolveCotacoesTab } from './lib/overview-model';
import { HistoryTab } from './components/history-tab';
import { useLocalRequests } from './lib/local-requests';
import { ApprovedTab } from './components/approved-tab';
import { isApprovedQuotation } from './lib/approved-model';
import { usePreparationData } from './lib/use-preparation-data';
import { useQuotationReviewStore } from '../_shared/demo/use-quotation-review';
import { usePortalModuleReleased } from '../_shared/demo/use-feature-flags';
import { PortalLoadError } from '@/app/portal/_shared/portal-load-error';

function PortalCotacoesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: apiData, isLoading, isError, mutate } = useMyQuotations();
  const { client } = useMyClient();
  const data = usePreparationData(apiData, client?.id);
  const local = useLocalRequests(client?.id);
  const v2Released = usePortalModuleReleased('cotacaoV2');
  const rawReviews = useQuotationReviewStore();
  const reviews = v2Released ? rawReviews : {};
  if (isLoading) return <LoaderComponent />;
  if (isError || !data) return <PortalLoadError />;
  const closed = [...data.buckets.finalizadas, ...data.buckets.cancelada];
  // "Aprovadas" = o que o backend fechou MAIS o que a jornada V2 aprovou no
  // overlay (RQ-18). As duas parcelas nao se sobrepoem: uma cotacao com overlay
  // `approved` foi aprovada aqui justamente porque o backend nao tinha proposta
  // real para fechar.
  const approved = Object.values(data.buckets)
    .flat()
    .filter((q) => isApprovedQuotation(q) || reviews[q.id]?.stage === 'approved');
  const funnelData = {
    ...data,
    buckets: Object.fromEntries(
      Object.entries(data.buckets).map(([key, rows]) => [
        key,
        rows.filter((q) => q.state !== 'APROVADA_PELO_CLIENTE'),
      ]),
    ) as typeof data.buckets,
  };
  // Sem `tab`, abre a Visão geral; `?tab=meu-dia` (o nome até 08/12/2026)
  // também. `?tab=funil` (e `?destaque=`, que nunca levou `tab`) continua
  // abrindo o Kanban: ver `resolveCotacoesTab`.
  const tab = resolveCotacoesTab(params);
  const changeTab = (value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set('tab', value);
    router.push(`/portal/cotacoes?${next}`, { scroll: false });
  };
  return (
    <div className="space-y-8">
      <PagePortalHeader
        title="Minhas Cotações"
        action={
          <Button onClick={() => router.push('/portal/nova-cotacao')}>
            Solicitar nova cotação
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={changeTab} className="space-y-6">
        <TabsList className="max-sm:[&>button]:mx-0 max-sm:[&>button]:flex-1 max-sm:[&>button]:gap-1 max-sm:[&>button]:px-1 max-sm:[&>button]:text-xs max-sm:[&>button>svg]:hidden">
          <TabsTrigger value={OVERVIEW_TAB} className="gap-2">
            <LayoutDashboard className="h-4 w-4" />
            Visão geral
          </TabsTrigger>
          <TabsTrigger value="funil" className="gap-2">
            <KanbanSquare className="h-4 w-4" />
            Kanban
          </TabsTrigger>
          <TabsTrigger value="aprovadas" className="gap-2">
            <CheckCircle2 className="h-4 w-4" /> Aprovadas
            <span className="portal-small text-portal-neutral">
              {approved.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="historico" className="gap-2">
            <History className="h-4 w-4" />
            Histórico{' '}
            <span className="portal-small text-portal-neutral">
              {closed.length}
            </span>
          </TabsTrigger>
        </TabsList>
        <TabsContent value={OVERVIEW_TAB}>
          <OverviewTab
            data={data}
            approved={approved}
            reviews={reviews}
            localRequests={local.rows}
            onRefresh={mutate}
          />
        </TabsContent>
        <TabsContent value="funil">
          {local.error && (
            <p
              role="alert"
              className="mb-4 portal-small text-portal-warning-ink"
            >
              {local.error}
            </p>
          )}
          <FunnelTab data={funnelData} localRequests={local.rows} />
        </TabsContent>
        <TabsContent value="aprovadas">
          <ApprovedTab quotations={approved} clientId={client?.id} />
        </TabsContent>
        <TabsContent value="historico">
          <HistoryTab quotations={closed} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
export default function PortalCotacoesPage() {
  return (
    <Suspense fallback={<LoaderComponent />}>
      <PortalCotacoesContent />
    </Suspense>
  );
}
