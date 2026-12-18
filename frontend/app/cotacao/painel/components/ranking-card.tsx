'use client';

import type { Ranking } from '@/types/quotation-panel';
import { cn } from '@/lib/utils';

// Barras horizontais em HTML (não SVG): o nome fica legível em qualquer largura
// e quebra de linha em vez de ser cortado num eixo. Cada linha é um botão:
// clicar aplica aquele valor como filtro da tela (regra em `applyRankingClick`).
interface Props {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  ranking: Ranking;
  missingLabel: string;
  /** Fechadas no período: base do percentual de cada linha. */
  total: number;
  /** Clique numa barra aplica aquele valor como filtro. */
  onSelect?: (label: string) => void;
  isActive?: (label: string) => boolean;
  /** "agente", "modal", "país": completa o rótulo acessível do botão. */
  dimensionLabel?: string;
  /** Texto quando não há nenhuma linha. */
  emptyLabel?: string;
  /** Singular e plural do que cada linha conta ("fechada", "fechadas"). */
  countNoun?: [string, string];
  /** Selo ao lado do rótulo (ex.: "Homologado" no ranking de agentes). */
  badge?: (label: string) => string | null;
}

export function RankingCard({
  title,
  subtitle,
  icon: Icon,
  ranking,
  missingLabel,
  total,
  onSelect,
  isActive,
  dimensionLabel = 'item',
  emptyLabel = 'Nenhuma cotação fechada no período.',
  countNoun = ['fechada', 'fechadas'],
  badge,
}: Props) {
  const max = ranking.items[0]?.count ?? 0;

  return (
    <section className="flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <span className="rounded-lg bg-brand-indigo-100 p-2 text-brand-indigo">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-brand-indigo">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>

      {ranking.items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {emptyLabel}
        </p>
      ) : (
        <ol className="space-y-1.5">
          {ranking.items.map((item, i) => {
            const share =
              total > 0 ? Math.round((item.count / total) * 100) : 0;
            const active = isActive?.(item.label) ?? false;
            return (
              <li key={item.label}>
                <button
                  type="button"
                  disabled={!onSelect}
                  onClick={() => onSelect?.(item.label)}
                  aria-pressed={active}
                  aria-label={`${item.label}${badge?.(item.label) ? ` (${badge(item.label)})` : ''}: ${item.count} ${item.count === 1 ? countNoun[0] : countNoun[1]}, ${share}%.${onSelect ? (active ? ` Tirar filtro de ${dimensionLabel}` : ` Filtrar por este ${dimensionLabel}`) : ''}`}
                  title={
                    !onSelect
                      ? undefined
                      : active
                        ? 'Clique para tirar o filtro'
                        : 'Clique para filtrar'
                  }
                  className={cn(
                    '-mx-2 block w-[calc(100%+1rem)] space-y-1 rounded-md px-2 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
                    onSelect && 'hover:bg-muted/70',
                    active && 'bg-brand-indigo-100 ring-1 ring-brand-indigo/40',
                  )}
                >
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <span className="min-w-0 break-words font-medium text-foreground">
                        {item.label}
                        {badge?.(item.label) ? (
                          <span className="ml-1.5 inline-block whitespace-nowrap rounded border border-brand-indigo/30 bg-brand-indigo-100 px-1.5 py-px align-middle text-[11px] font-medium text-brand-indigo">
                            {badge(item.label)}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-semibold text-foreground">
                        {item.count}
                      </span>
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {share}%
                      </span>
                    </span>
                  </span>
                  <span className="ml-7 block h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-brand-indigo"
                      style={{
                        width: `${max > 0 ? (item.count / max) * 100 : 0}%`,
                        opacity: i === 0 || active ? 1 : 0.75,
                      }}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {ranking.missing > 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">
          {ranking.missing} {ranking.missing === 1 ? 'cotação' : 'cotações'}{' '}
          {missingLabel}, fora do ranking.
        </p>
      ) : null}
    </section>
  );
}
