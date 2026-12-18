'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import useSWR, { type KeyedMutator } from 'swr';
import { PageTitle } from '@arboria-tech/arboria-ui';
import { LoaderComponent } from '@arboria-tech/arboria-ui';
import { ErrorComponent } from '@arboria-tech/arboria-ui';
import { useQuotationKanban } from '@/hooks/use-quotations';
import { useFreightAgents } from '@/hooks/use-freight-agents';
import { session } from '@/lib/session';
import { isDemoSession } from '@/lib/demo-session';
import { requestDemoToday } from '@/lib/demo-clock';
import type { FreightAgent } from '@/types/freight-agent';
import type { QuotationKanban, QuotationState } from '@/types/quotation';
import { QuotationTransitionModal } from '@/app/cotacao/components/quotation-transition-modal';
import { KanbanBoard } from './components/kanban-board';
import { KanbanFilters } from './components/kanban-filters';
import {
  INITIAL_KANBAN_FILTERS,
  type FilterChip,
  type KanbanFilterState,
  type ModalFilter,
} from './constants';
import {
  buildDemoFreightAgents,
  buildKanbanFixtures,
} from './lib/kanban-fixtures';

function useKanbanFilters() {
  const [filters, setFilters] = useState<KanbanFilterState>(
    INITIAL_KANBAN_FILTERS,
  );

  const setFilter = useCallback(
    <K extends keyof KanbanFilterState>(
      key: K,
      value: KanbanFilterState[K],
    ) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  // Modal change resets tipoEmbarqueFilter to avoid stale FCL/LCL selection.
  const setModalFilter = useCallback((v: ModalFilter) => {
    setFilters((prev) => ({
      ...prev,
      modalFilter: v,
      tipoEmbarqueFilter: 'TODOS',
    }));
  }, []);

  const toggleChip = useCallback((chip: FilterChip) => {
    setFilters((prev) => {
      const next = new Set(prev.activeChips);
      next.has(chip) ? next.delete(chip) : next.add(chip);
      return { ...prev, activeChips: next };
    });
  }, []);

  const clearFilters = useCallback(() => {
    // Ordenação e "mostrar cancelados" são preferência de visualização, não
    // filtro: ficam como estão.
    setFilters((prev) => ({
      ...INITIAL_KANBAN_FILTERS,
      activeChips: new Set(),
      sort: prev.sort,
      showCancelled: prev.showCancelled,
    }));
  }, []);

  return { filters, setFilter, setModalFilter, toggleChip, clearFilters };
}

interface KanbanSource {
  board: QuotationKanban | undefined;
  agents: FreightAgent[] | undefined;
  isLoading: boolean;
  isError: boolean;
  isValidating: boolean;
  mutate: KeyedMutator<QuotationKanban>;
  /** Modo demonstração: dados fictícios, sem detalhe nem transição. */
  demo: boolean;
}

// Com login real, a API (como sempre). No modo demonstração (sessão fictícia
// do portão em `app/context/auth/auth-context.tsx`), os dados de
// `lib/kanban-fixtures.ts`, a mesma carteira do Painel. Dois componentes, e não
// um hook condicional, para nenhuma chamada à API sair no modo demonstração.
export default function KanbanPage({
  searchParams,
}: {
  searchParams: { hoje?: string };
}) {
  const [demo, setDemo] = useState<boolean | null>(null);
  useEffect(() => {
    setDemo(isDemoSession(session.readSession()));
  }, []);

  if (demo === null) return <LoaderComponent />;
  return demo ? (
    <DemoKanban today={requestDemoToday(searchParams.hoje)} />
  ) : (
    <LiveKanban />
  );
}

function LiveKanban() {
  const { board, isLoading, isError, mutate, isValidating } =
    useQuotationKanban();
  const { agents } = useFreightAgents();
  return (
    <KanbanScreen
      source={{
        board,
        agents,
        isLoading,
        isError,
        isValidating: isValidating ?? false,
        mutate,
        demo: false,
      }}
    />
  );
}

function DemoKanban({ today }: { today: string }) {
  const { data, mutate, isValidating } = useSWR(
    ['demo:cotacao-kanban', today],
    () => buildKanbanFixtures(today),
  );
  const agents = useMemo(() => buildDemoFreightAgents(), []);
  return (
    <KanbanScreen
      source={{
        board: data,
        agents,
        isLoading: !data,
        isError: false,
        isValidating,
        mutate,
        demo: true,
      }}
    />
  );
}

function KanbanScreen({ source }: { source: KanbanSource }) {
  const { board, agents, isLoading, isError, mutate, isValidating, demo } =
    source;
  const { filters, setFilter, setModalFilter, toggleChip, clearFilters } =
    useKanbanFilters();
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [transitionModal, setTransitionModal] = useState<{
    quotationId: string;
    targetState: QuotationState;
  } | null>(null);

  useEffect(() => {
    if (board) setLastRefreshed(new Date());
  }, [board]);

  const handleTransitionRequest = useCallback(
    (quotationId: string, targetState: QuotationState) => {
      setTransitionModal({ quotationId, targetState });
    },
    [],
  );

  const handleRefresh = useCallback(() => {
    mutate();
  }, [mutate]);

  if (isLoading) return <LoaderComponent />;
  if (isError) return <ErrorComponent />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PageTitle title="Kanban de Cotacoes" />
        {demo && (
          <span className="rounded-full border border-dashed border-brand-indigo/40 px-2.5 py-0.5 text-xs font-medium text-brand-indigo">
            Dados de demonstração
          </span>
        )}
      </div>

      <KanbanFilters
        filters={filters}
        agents={agents}
        onFilterChange={setFilter}
        onModalFilterChange={setModalFilter}
        onToggleChip={toggleChip}
        onClearFilters={clearFilters}
        refresh={{
          lastRefreshed,
          isRefreshing: isValidating,
          onRefresh: handleRefresh,
        }}
      />

      {board && (
        <KanbanBoard
          board={board}
          mutate={mutate}
          filters={filters}
          agents={agents}
          demo={demo}
          onTransitionRequest={handleTransitionRequest}
        />
      )}

      {transitionModal && (
        <QuotationTransitionModal
          open
          onOpenChange={(open) => {
            if (!open) setTransitionModal(null);
          }}
          quotationId={transitionModal.quotationId}
          targetState={transitionModal.targetState}
          onSuccess={() => mutate()}
        />
      )}
    </div>
  );
}
