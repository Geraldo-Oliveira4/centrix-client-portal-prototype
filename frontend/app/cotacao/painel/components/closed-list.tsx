'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  Search,
} from 'lucide-react';
import type { ClosedSortKey, PanelQuotation } from '@/types/quotation-panel';
import { PANEL_MODAL_LABELS } from '@/types/quotation-panel';
import { Button, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  formatDay,
  routeLabel,
  searchClosed,
  sortClosed,
} from '../lib/panel-metrics';
import { QuotationDetail } from './quotation-detail';

const PAGE = 25;

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

const COLUMNS: { key: ClosedSortKey; label: string; align?: 'right' }[] = [
  { key: 'reference', label: 'Referência' },
  { key: 'client', label: 'Cliente' },
  { key: 'route', label: 'Rota' },
  { key: 'modal', label: 'Modal' },
  { key: 'agent', label: 'Agente vencedor' },
  { key: 'value', label: 'Valor', align: 'right' },
  { key: 'sentToClientAt', label: 'Envio ao cliente', align: 'right' },
  { key: 'closedAt', label: 'Fechada em', align: 'right' },
];

const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: 'closedAt:desc', label: 'Fechamento mais recente' },
  { value: 'closedAt:asc', label: 'Fechamento mais antigo' },
  { value: 'value:desc', label: 'Maior valor' },
  { value: 'value:asc', label: 'Menor valor' },
  { value: 'sentToClientAt:desc', label: 'Envio ao cliente mais recente' },
  { value: 'client:asc', label: 'Cliente (A–Z)' },
  { value: 'agent:asc', label: 'Agente (A–Z)' },
  { value: 'reference:asc', label: 'Referência' },
];

function modalLabel(q: PanelQuotation) {
  return q.modal ? PANEL_MODAL_LABELS[q.modal] : '—';
}

function NotHomologated({
  q,
  block,
}: {
  q: PanelQuotation;
  /** Na tabela vai para a linha de baixo, para a coluna não alargar. */
  block?: boolean;
}) {
  return q.winnerHomologated === false ? (
    <span
      className={cn(
        'whitespace-nowrap rounded border border-dashed px-1.5 py-px text-[11px] text-muted-foreground',
        block ? 'mt-1 block w-fit' : 'ml-1.5',
      )}
    >
      não homologado
    </span>
  ) : null;
}

function value(q: PanelQuotation) {
  return q.valueBrl === null ? '—' : BRL.format(q.valueBrl);
}

export function ClosedList({
  rows,
  slaHours,
}: {
  rows: PanelQuotation[];
  slaHours: number;
}) {
  // Uma cotação aberta por vez, em sanfona logo abaixo da linha.
  const [openId, setOpenId] = useState<string | null>(null);
  const toggle = (id: string) => setOpenId((cur) => (cur === id ? null : id));
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<ClosedSortKey>('closedAt');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [rows]);

  const visible = useMemo(
    () => sortClosed(searchClosed(rows, query), sortKey, dir),
    [rows, query, sortKey, dir],
  );
  const shown = visible.slice(0, limit);

  const toggleSort = (key: ClosedSortKey) => {
    if (key === sortKey) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setDir(
        key === 'value' || key === 'closedAt' || key === 'sentToClientAt'
          ? 'desc'
          : 'asc',
      );
    }
  };

  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b p-5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-brand-indigo">
            Cotações fechadas no período
          </h2>
          <p className="text-sm text-muted-foreground">
            {visible.length === rows.length
              ? `${rows.length} ${rows.length === 1 ? 'cotação' : 'cotações'}`
              : `${visible.length} de ${rows.length} cotações`}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Buscar referência, cliente, rota, agente…"
              aria-label="Buscar nas cotações fechadas"
              className="pl-9"
            />
          </div>
          <label className="md:hidden">
            <span className="sr-only">Ordenar por</span>
            <select
              value={`${sortKey}:${dir}`}
              onChange={(e) => {
                const [k, d] = e.target.value.split(':');
                setSortKey(k as ClosedSortKey);
                setDir(d as 'asc' | 'desc');
              }}
              className="h-10 w-full rounded-md border bg-card px-3 text-sm"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {rows.length === 0
            ? 'Nenhuma cotação fechada no período.'
            : 'Nenhuma cotação encontrada para essa busca.'}
        </p>
      ) : (
        <>
          {/* Desktop: tabela */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left">
                  {COLUMNS.map((c) => {
                    const active = c.key === sortKey;
                    const Icon = active
                      ? dir === 'asc'
                        ? ArrowUp
                        : ArrowDown
                      : ArrowUpDown;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={
                          active
                            ? dir === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                        className={cn(
                          'px-3 py-2.5 align-bottom font-medium',
                          c.align === 'right' && 'text-right',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(c.key)}
                          className={cn(
                            'inline-flex items-end gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            c.align === 'right' ? 'text-right' : 'text-left',
                            active
                              ? 'text-foreground'
                              : 'text-muted-foreground',
                          )}
                        >
                          {c.label}
                          <Icon
                            className={cn(
                              'mb-0.5 h-3.5 w-3.5 shrink-0',
                              !active && 'opacity-40',
                            )}
                            aria-hidden
                          />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((q) => {
                  const open = openId === q.id;
                  return (
                    <Fragment key={q.id}>
                      <tr
                        onClick={() => toggle(q.id)}
                        className={cn(
                          'cursor-pointer border-b hover:bg-muted/30',
                          open && 'border-b-0 bg-muted/30',
                        )}
                      >
                        <td className="whitespace-nowrap px-3 py-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(q.id);
                            }}
                            aria-expanded={open}
                            aria-controls={`detalhe-${q.id}`}
                            className="inline-flex items-center gap-1.5 rounded font-medium text-brand-indigo underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ChevronDown
                              className={cn(
                                'h-4 w-4 shrink-0 transition-transform',
                                open && 'rotate-180',
                              )}
                              aria-hidden
                            />
                            {q.reference}
                          </button>
                        </td>
                        <td className="px-3 py-3">{q.client}</td>
                        <td className="min-w-[8rem] px-3 py-3 text-muted-foreground">
                          {routeLabel(q)}
                        </td>
                        <td className="px-3 py-3">{modalLabel(q)}</td>
                        <td className="px-3 py-3">
                          {q.winnerAgent ?? '—'}
                          <NotHomologated q={q} block />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                          {value(q)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                          {formatDay(q.sentToClientAt)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                          {formatDay(q.closedAt)}
                        </td>
                      </tr>
                      {open ? (
                        <tr className="border-b">
                          <td colSpan={COLUMNS.length} className="p-0">
                            <QuotationDetail
                              id={`detalhe-${q.id}`}
                              quotation={q}
                              slaHours={slaHours}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Celular: cartões */}
          <ul className="divide-y md:hidden">
            {shown.map((q) => {
              const open = openId === q.id;
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    onClick={() => toggle(q.id)}
                    aria-expanded={open}
                    aria-controls={`detalhe-m-${q.id}`}
                    className={cn(
                      'flex w-full items-start gap-3 p-4 text-left hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      open && 'bg-muted/30',
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-brand-indigo">
                          {q.reference}
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {value(q)}
                        </span>
                      </div>
                      <p className="text-sm text-foreground">{q.client}</p>
                      <p className="break-words text-sm text-muted-foreground">
                        {routeLabel(q)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {modalLabel(q)} ·{' '}
                        <span className="whitespace-nowrap">
                          {q.winnerAgent ?? '—'}
                        </span>
                        <NotHomologated q={q} />
                      </p>
                      <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span className="whitespace-nowrap">
                          Envio ao cliente {formatDay(q.sentToClientAt)}
                        </span>
                        <span className="whitespace-nowrap">
                          Fechada em {formatDay(q.closedAt)}
                        </span>
                      </p>
                    </div>
                    <ChevronDown
                      className={cn(
                        'mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                        open && 'rotate-180',
                      )}
                      aria-hidden
                    />
                  </button>
                  {open ? (
                    <QuotationDetail
                      id={`detalhe-m-${q.id}`}
                      quotation={q}
                      slaHours={slaHours}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>

          {visible.length > limit ? (
            <div className="border-t p-4 text-center">
              <Button
                variant="outline"
                onClick={() => setLimit((l) => l + PAGE)}
              >
                Mostrar mais ({visible.length - limit} restantes)
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
