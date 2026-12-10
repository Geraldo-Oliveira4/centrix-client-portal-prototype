'use client';

// Embarques concluídos (entregues), à parte da carteira em andamento.
//
// Eles NÃO entram no Panorama, na lista, nos indicadores, no mapa nem nas
// Atualizações: `useMyShipments` os separa (`concludedShipments`). Aqui ficam
// só para consulta, recolhidos, no fim da tela. Hoje só a demonstração tem
// embarque concluído (`concluded_at`, ver `types/portal-shipment.ts`).

import Link from 'next/link';
import { CheckCircle2, ChevronDown } from 'lucide-react';

import { formatDate, formatRoute } from '@/lib/portal-formatters';
import type { PortalQuotation } from '@/types/portal';
import {
  shipmentDetailHref,
  type PortalShipment,
} from '@/types/portal-shipment';

export function ConcludedShipments({
  shipments,
  quotations,
}: {
  shipments: PortalShipment[];
  quotations: PortalQuotation[];
}) {
  if (shipments.length === 0) return null;
  const byId = new Map(quotations.map((q) => [q.id, q]));
  const rows = [...shipments].sort((a, b) =>
    (b.concluded_at ?? '').localeCompare(a.concluded_at ?? ''),
  );

  return (
    <details className="portal-card-muted group rounded-lg">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-6 py-4">
        <span className="flex items-center gap-2 text-base font-semibold text-foreground">
          <CheckCircle2
            aria-hidden="true"
            className="h-5 w-5 text-portal-success"
          />
          Concluídos ({shipments.length})
        </span>
        <ChevronDown
          aria-hidden="true"
          className="h-5 w-5 text-portal-neutral transition-transform group-open:rotate-180"
        />
      </summary>
      <ul className="divide-y divide-border border-t border-border">
        {rows.map((s) => {
          const q = s.quotation_id ? byId.get(s.quotation_id) : undefined;
          return (
            <li
              key={s.id}
              className="flex flex-col gap-1 px-6 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <p className="portal-body font-medium text-foreground">
                  {s.referencia}
                  {s.client_reference && (
                    <span className="portal-small ml-2 font-normal text-portal-neutral">
                      PO {s.client_reference.replace(/^PO-?/i, '')}
                    </span>
                  )}
                </p>
                {q && (
                  <p className="portal-small break-words text-foreground/75">
                    {[q.product, formatRoute(q)].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-4">
                <span className="portal-small text-portal-neutral">
                  Entregue em {formatDate(s.concluded_at)}
                </span>
                <Link
                  href={shipmentDetailHref(s)}
                  className="portal-small inline-flex min-h-11 items-center font-medium text-brand-indigo underline underline-offset-4"
                >
                  Ver embarque
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
