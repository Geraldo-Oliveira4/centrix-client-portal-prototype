'use client';

import type { Ranking } from '@/types/quotation-panel';

// Barras horizontais em HTML (não SVG): o nome fica legível em qualquer largura
// e quebra de linha em vez de ser cortado num eixo.
interface Props {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  ranking: Ranking;
  missingLabel: string;
  /** Fechadas no período: base do percentual de cada linha. */
  total: number;
}

export function RankingCard({
  title,
  subtitle,
  icon: Icon,
  ranking,
  missingLabel,
  total,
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
          Nenhuma cotação fechada no período.
        </p>
      ) : (
        <ol className="space-y-3">
          {ranking.items.map((item, i) => {
            const share =
              total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <li key={item.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    <span className="min-w-0 break-words font-medium text-foreground">
                      {item.label}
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
                </div>
                <div className="ml-7 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-brand-indigo"
                    style={{
                      width: `${max > 0 ? (item.count / max) * 100 : 0}%`,
                      opacity: i === 0 ? 1 : 0.75,
                    }}
                  />
                </div>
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
