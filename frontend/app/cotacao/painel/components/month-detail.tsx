'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { MonthBar, PanelQuotation } from '@/types/quotation-panel';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatDay, formatRate, sortClosed } from '../lib/panel-metrics';
import { QuotationDetail } from './quotation-detail';

// Sanfona aberta pelo clique numa coluna do gráfico mensal: as fechadas daquele
// mês, com os filtros de agora, e cada uma abre o mesmo detalhe da lista.

const PAGE = 10;

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

export function MonthDetail({
  bar,
  title,
  rows,
  goalApplies,
  slaHours,
  onClose,
}: {
  bar: MonthBar;
  title: string;
  rows: PanelQuotation[];
  goalApplies: boolean;
  slaHours: number;
  onClose: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => {
    setOpenId(null);
    setLimit(PAGE);
  }, [bar.key]);
  const sorted = sortClosed(rows, 'closedAt', 'desc');
  const shown = sorted.slice(0, limit);
  const goal = goalApplies ? bar.goal : null;

  return (
    <div
      role="region"
      aria-label={`Cotações fechadas em ${title}`}
      className="mt-4 overflow-hidden rounded-lg border"
    >
      <div className="flex items-start justify-between gap-3 border-b bg-muted/40 px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-brand-indigo">{title}</h3>
          <p className="text-sm text-muted-foreground">
            {rows.length} {rows.length === 1 ? 'fechada' : 'fechadas'}
            {goal !== null
              ? ` · meta ${goal} · ${formatRate(rows.length / goal)} da meta`
              : ''}
            {bar.inPeriod ? '' : ' · fora do período (contexto)'}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 shrink-0 px-2"
          onClick={onClose}
          aria-label={`Fechar o detalhe de ${title}`}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          Nenhuma cotação fechada neste mês com os filtros de agora.
        </p>
      ) : (
        <ul className="divide-y">
          {shown.map((q) => {
            const open = openId === q.id;
            return (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : q.id)}
                  aria-expanded={open}
                  aria-controls={`mes-${q.id}`}
                  className={cn(
                    'grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-left text-sm hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid-cols-[8rem_1fr_1fr_7rem_6rem_1rem]',
                    open && 'bg-muted/30',
                  )}
                >
                  <span className="font-medium text-brand-indigo">
                    {q.reference}
                  </span>
                  <span className="text-right tabular-nums md:hidden">
                    {q.valueBrl === null ? '—' : BRL.format(q.valueBrl)}
                  </span>
                  <span className="min-w-0 truncate text-muted-foreground md:text-foreground">
                    {q.client}
                  </span>
                  <span className="hidden min-w-0 truncate md:block">
                    {q.winnerAgent ?? '—'}
                  </span>
                  <span className="hidden text-right tabular-nums md:block">
                    {q.valueBrl === null ? '—' : BRL.format(q.valueBrl)}
                  </span>
                  <span className="text-right text-xs tabular-nums text-muted-foreground md:text-sm">
                    {formatDay(q.closedAt)}
                  </span>
                  <ChevronDown
                    className={cn(
                      'hidden h-4 w-4 text-muted-foreground transition-transform md:block',
                      open && 'rotate-180',
                    )}
                    aria-hidden
                  />
                </button>
                {open ? (
                  <QuotationDetail
                    id={`mes-${q.id}`}
                    quotation={q}
                    slaHours={slaHours}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > limit ? (
        <div className="border-t p-3 text-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLimit((l) => l + PAGE)}
          >
            Mostrar mais ({rows.length - limit} restantes)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
