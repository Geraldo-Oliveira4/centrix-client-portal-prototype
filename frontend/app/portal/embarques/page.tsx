'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Map as MapIcon, List, Hourglass, Package, Plus } from 'lucide-react';
import { LoaderComponent } from '@arboria-tech/arboria-ui';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useMyQuotations } from '@/hooks/use-portal-quotations';
import { useMyShipments } from '@/hooks/use-portal-shipments';

import { PagePortalHeader } from '../_shared/page-header';
import { usePortalModuleReleased } from '../_shared/demo/use-feature-flags';
import { NewShipmentDialog } from '../_shared/demo/new-shipment-dialog';
import { ShipmentPoReviewTab } from '../_shared/demo/shipment-po-review-tab';
import { PoOverviewTab } from '../_shared/demo/po-overview-tab';
import { usePoReviewView } from '../_shared/demo/po-review-view';
import { useShipmentsWithPo } from '../_shared/demo/use-shipment-po-review';
import { countShipmentsInPoReview } from '../_shared/demo/shipment-po-merge';
import { flattenQuotations } from '../inteligencia/lib/intel-helpers';

import { ShipmentMapWorkspace } from './components/shipment-map-workspace';
import { ShipmentUpdatesFeed } from './components/shipment-updates-feed';
import { ShipmentListTab } from './components/shipment-list-tab';
import { ConcludedShipments } from './components/concluded-shipments';

import {
  SHIPMENT_FILTERS,
  type ShipmentFilterKey,
} from './lib/shipment-filters';
import { isShipmentListRecorte } from './lib/shipment-indicators';
import { PortalLoadError } from '@/app/portal/_shared/portal-load-error';

// Navegação do panorama da carteira ao detalhe.
//
// A aba "Alertas" SAIU em 02/10/2026 (feedback do Orsi: "quanto menos to-do
// list, melhor"). `?tab=alertas` continua chegando por link salvo e é
// redirecionado para a lista com o recorte equivalente ("Minha ação" =
// "Precisam de você"); os outros dois filtros úteis dela viraram recortes da
// lista (`?indicador=delayed`, `?indicador=documentos`). O que era leitura virou
// o feed "Atualizações", no Panorama.
const TABS = ['mapa', 'lista', 'analise', 'pos'] as const;
type ShipmentTab = (typeof TABS)[number];

const isShipmentTab = (value: string | null): value is ShipmentTab =>
  value != null && (TABS as readonly string[]).includes(value);

// Chaves válidas para `?filtro=`, derivadas de `SHIPMENT_FILTERS` em vez de
// digitadas aqui: um chip novo passa a ser deep-linkável sozinho, e um removido
// deixa de ser aceito sem ninguém precisar lembrar desta linha.
const isShipmentFilterKey = (value: string | null): value is ShipmentFilterKey =>
  value != null && SHIPMENT_FILTERS.some((f) => f.key === value);

function PortalEmbarquesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // `shipments` é a carteira EM ANDAMENTO; os concluídos vêm à parte e só
  // aparecem no total do cabeçalho e na seção "Concluídos" do fim da tela.
  const {
    shipments: apiShipments,
    concludedShipments,
    isLoading,
    isError,
  } = useMyShipments();
  const quotationReleased = usePortalModuleReleased('cotacao');
  // EMBARQUE VIA PO. `useShipmentsWithPo` devolve o MESMO array quando a flag
  // esta desligada ou nao ha overlay, entao a tela inteira continua identica
  // fora da jornada.
  const poReleased = usePortalModuleReleased('embarqueViaPo');
  const shipments = useShipmentsWithPo(apiShipments);
  const poView = usePoReviewView();
  const inReview = countShipmentsInPoReview(shipments);
  const showReviewTab = poReleased && poView === 'aba' && inReview > 0;
  const [newShipmentOpen, setNewShipmentOpen] = useState(false);

  // Deep link from the header's "Verificar embarque" shortcut. It used to point
  // at `#verificar`, an anchor that disappeared when this screen was rebuilt as
  // three tabs — clicking it navigated here and did nothing. It now selects the
  // Lista tab and expands its search field.
  const tabParam = searchParams.get('tab');
  const buscaParam = searchParams.get('busca');
  // `?filtro=` semeia o recorte do Panorama (links salvos do antigo farol da
  // Home). "atraso" e "excecao" tinham regra própria e agora abrem os
  // INDICADORES equivalentes da fonte única, para o Panorama nunca mostrar um
  // "Com atraso" que discorde de "Com chegada atrasada". Valor desconhecido vira
  // null — um filtro que ninguém reconhece não pode esvaziar a tela.
  const filtroParam = searchParams.get('filtro');
  const initialMapIndicator =
    filtroParam === 'atraso'
      ? ('delayed' as const)
      : filtroParam === 'excecao'
        ? ('exception' as const)
        : null;
  const initialMapFilter =
    !initialMapIndicator && isShipmentFilterKey(filtroParam) ? filtroParam : null;
  const [tab, setTab] = useState<ShipmentTab>(
    isShipmentTab(tabParam)
      ? tabParam
      : tabParam === 'alertas' || searchParams.get('indicador')
        ? 'lista'
        : 'mapa',
  );
  const [searchOpen, setSearchOpen] = useState(buscaParam === '1');
  // `?indicador=` abre a lista já recortada (deep links da Home e da antiga
  // aba Alertas). Chave desconhecida vira null: não pode esvaziar a tela.
  const indicadorParam = searchParams.get('indicador');
  const initialRecorte = isShipmentListRecorte(indicadorParam)
    ? indicadorParam
    : tabParam === 'alertas'
      ? 'action'
      : null;

  useEffect(() => {
    if (tabParam === 'alertas') {
      setTab('lista');
      router.replace('/portal/embarques?tab=lista&indicador=action', {
        scroll: false,
      });
      return;
    }
    if (isShipmentTab(tabParam)) setTab(tabParam);
    if (buscaParam !== '1') return;
    setSearchOpen(true);
    // Drop the flag so a second click on the shortcut is a real navigation and
    // re-opens the field even if the user closed it in the meantime.
    router.replace('/portal/embarques?tab=lista', { scroll: false });
  }, [tabParam, buscaParam, router]);

  // The existing shipment list uses its originating quotation context.
  const { data: quotationsData } = useMyQuotations();

  if (isError) return <PortalLoadError />;

  const concludedCount = concludedShipments.length;
  const concludedNote =
    concludedCount > 0
      ? ` ${concludedCount} ${concludedCount === 1 ? 'concluído' : 'concluídos'}.`
      : '';
  const subtitle = isLoading
    ? undefined
    : shipments.length === 0
      ? `Nenhum embarque em andamento.${concludedNote}`
      : `${shipments.length} ${
          shipments.length === 1
            ? 'embarque em acompanhamento'
            : 'embarques em acompanhamento'
        }.${concludedNote}`;

  return (
    <div className="space-y-9">
      {/* RQ-1: "Card correspondente em Meus Embarques". O mesmo modal de
          escolha da Central, para quem chega por aqui. */}
      <PagePortalHeader
        title="Meus Embarques"
        subtitle={subtitle}
        action={
          poReleased ? (
            <Button onClick={() => setNewShipmentOpen(true)}>
              <Plus className="mr-2 h-5 w-5" />
              Abrir novo embarque
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : shipments.length === 0 ? (
        <div className="space-y-4 rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center">
          <div className="space-y-1">
            <p className="portal-h3">
              Você ainda não tem embarques ativos
            </p>
            <p className="portal-small text-portal-neutral">
              Eles aparecem aqui assim que uma cotação aprovada é fechada pela
              Freitas.
            </p>
          </div>
          {/* O embarque nasce de uma cotacao fechada, entao o vazio desta tela
              so tem CTA quando a Cotacao esta liberada. Sem ela o texto acima
              continua explicando de onde o embarque vem. */}
          {poReleased ? (
            <Button onClick={() => setNewShipmentOpen(true)}>
              <Plus className="mr-2 h-5 w-5" />
              Abrir novo embarque
            </Button>
          ) : quotationReleased ? (
            <Button asChild>
              <Link href="/portal/nova-cotacao">
                <Plus className="mr-2 h-5 w-5" />
                Criar cotação
              </Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(v) => { setTab(v as ShipmentTab); router.replace(`/portal/embarques?tab=${v}`, { scroll: false }); }}
          className="space-y-6"
        >
          {/* A tira ROLA no estreito. A tela nasceu com tres abas e cabia em
              390px; os prompts do protótipo V2 acrescentaram "Em análise"
              (opção B) e "Visão por PO", e sem isto a última aba ficava fora do
              viewport e inalcançável no celular. */}
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="mapa" className="gap-1.5 data-[state=active]:border-brand-indigo-800">
              <MapIcon className="h-4 w-4" />
              Panorama
            </TabsTrigger>
            <TabsTrigger value="lista" className="gap-1.5 data-[state=active]:border-brand-indigo-800">
              <List className="h-4 w-4" />
              Embarques
            </TabsTrigger>
            {/* Opção B (Tela 8). A aba só existe quando o seletor do painel
                escolhe "aba" E há algo em análise — uma aba permanentemente
                vazia seria pior que não ter aba. */}
            {showReviewTab && (
              <TabsTrigger value="analise" className="gap-1.5 data-[state=active]:border-brand-indigo-800">
                <Hourglass className="h-4 w-4" />
                Em análise
                <span className="portal-small rounded bg-muted px-1.5 text-portal-neutral">
                  {inReview}
                </span>
              </TabsTrigger>
            )}
            {/* RQ-12, so protótipo. Ela vive ao lado das abas existentes e
                respeita a escolha A/B: a aba "Em analise" continua sendo
                decidida pelo seletor do painel, independente desta. */}
            {poReleased && (
              <TabsTrigger value="pos" className="gap-1.5 data-[state=active]:border-brand-indigo-800">
                <Package className="h-4 w-4" />
                Visão por PO
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="lista" className="space-y-4">
            <p className="portal-small text-portal-neutral">
              Compare seus embarques e veja quais precisam de atenção primeiro.
            </p>
            <ShipmentListTab
              shipments={shipments}
              quotations={flattenQuotations(quotationsData)}
              isLoading={false}
              searchOpen={searchOpen}
              onSearchOpenChange={setSearchOpen}
              initialRecorte={initialRecorte}
            />
          </TabsContent>

          {showReviewTab && (
            <TabsContent value="analise" className="space-y-4">
              <ShipmentPoReviewTab />
            </TabsContent>
          )}

          {poReleased && (
            <TabsContent value="pos" className="space-y-4">
              <PoOverviewTab shipments={shipments} />
            </TabsContent>
          )}

          {/* Mapa amplo, resumo contextual e a mesma carteira priorizada. */}
          <TabsContent value="mapa" className="space-y-4">
            <p className="portal-small text-portal-neutral">
              Selecione uma origem no mapa ou um embarque na lista para ver um resumo.
            </p>
            <ShipmentMapWorkspace
              shipments={shipments}
              initialFilter={initialMapFilter}
              initialIndicator={initialMapIndicator}
            />
            {/* O feed de leitura que substituiu a aba Alertas. Mesmo
                componente das Atualizações da Central (Operação). */}
            <ShipmentUpdatesFeed shipments={shipments} />
          </TabsContent>
        </Tabs>
      )}

      {!isLoading && (
        <ConcludedShipments
          shipments={concludedShipments}
          quotations={flattenQuotations(quotationsData)}
        />
      )}

      <NewShipmentDialog
        open={newShipmentOpen}
        onOpenChange={setNewShipmentOpen}
      />
    </div>
  );
}

export default function PortalEmbarquesPage() {
  // useSearchParams (the ?tab=lista&busca=1 deep link from the header) needs a
  // Suspense boundary for the static prerender of this route.
  return (
    <Suspense fallback={<LoaderComponent />}>
      <PortalEmbarquesContent />
    </Suspense>
  );
}
