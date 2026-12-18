'use client';

import { KanbanColumnShell } from '@/components/kanban-column-shell';
import type { KanbanCard as KanbanCardType, KanbanColumnKey, QuotationState } from '@/types/quotation';
import { COLUMN_CONFIG } from '../constants';
import { KanbanCard } from './kanban-card';
import type { ClosedWinner } from '../lib/closing-filters';

interface KanbanColumnProps {
  columnKey: KanbanColumnKey;
  items: KanbanCardType[];
  count: number;
  onTransition: (cardId: string, targetState: QuotationState) => void;
  winnerOf: (card: KanbanCardType) => ClosedWinner | null;
  demo?: boolean;
}

export function KanbanColumn({ columnKey, items, count, onTransition, winnerOf, demo }: KanbanColumnProps) {
  const config = COLUMN_CONFIG[columnKey];

  return (
    <KanbanColumnShell
      label={config.label}
      headerColor={config.headerColor}
      headerBg={config.headerBg}
      darkHeaderBg={config.darkHeaderBg}
      count={count}
      emptyLabel="Nenhuma cotacao"
    >
      {items.map((card) => (
        <KanbanCard
          key={card.id}
          card={card}
          columnKey={columnKey}
          onTransition={onTransition}
          winner={winnerOf(card)}
          demo={demo}
        />
      ))}
    </KanbanColumnShell>
  );
}
