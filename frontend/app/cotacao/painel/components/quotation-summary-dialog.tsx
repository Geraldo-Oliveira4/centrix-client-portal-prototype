'use client';

import type { ReactNode } from 'react';
import type { PanelQuotation } from '@/types/quotation-panel';
import { PANEL_SOURCE_LABELS } from '@/types/quotation-panel';
import { PANEL_MODAL_LABELS } from '@/types/quotation-panel';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui';
import { STATE_LABELS } from '@/types/quotation';
import {
  businessHoursBetween,
  formatDateTime,
  formatHours,
  hoursBetween,
  routeLabel,
} from '../lib/panel-metrics';

// Resumo da cotação a partir dos próprios dados do painel. Substitui o link
// para /cotacao/{id}, que depende do backend do analista (sem modo offline).

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

function Step({
  label,
  when,
  note,
  last,
}: {
  label: string;
  when: string;
  note?: string;
  last?: boolean;
}) {
  return (
    <li className="relative pl-6">
      <span
        className="absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full bg-brand-indigo"
        aria-hidden
      />
      {!last ? (
        <span
          className="absolute left-[4px] top-4 h-[calc(100%-0.25rem)] w-px bg-border"
          aria-hidden
        />
      ) : null}
      <p className="text-sm font-medium text-foreground">{label}</p>
      <p className="text-sm text-muted-foreground">{when}</p>
      {note ? (
        <p className="pb-3 text-xs text-muted-foreground">{note}</p>
      ) : (
        <div className="pb-3" />
      )}
    </li>
  );
}

interface Props {
  quotation: PanelQuotation | null;
  slaHours: number;
  onOpenChange: (open: boolean) => void;
}

export function QuotationSummaryDialog({
  quotation: q,
  slaHours,
  onOpenChange,
}: Props) {
  const rfqHours = q?.rfqSentAt
    ? businessHoursBetween(q.requestedAt, q.rfqSentAt)
    : null;
  // SLA de envio: RFQ -> cotação ao cliente, meta em horas corridas.
  const slaRun =
    q?.rfqSentAt && q.sentToClientAt
      ? hoursBetween(q.rfqSentAt, q.sentToClientAt)
      : null;
  const slaBusiness =
    q?.rfqSentAt && q.sentToClientAt
      ? businessHoursBetween(q.rfqSentAt, q.sentToClientAt)
      : null;

  return (
    <Dialog open={q !== null} onOpenChange={onOpenChange}>
      <DialogContent size="md" className="max-h-[90dvh] overflow-y-auto">
        {q ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-brand-indigo">
                {q.reference}
              </DialogTitle>
              <DialogDescription>
                {q.client} · {STATE_LABELS[q.state]}
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-lg bg-muted/50 p-4">
              <p className="text-xs text-muted-foreground">
                Valor da proposta vencedora
              </p>
              <p className="text-2xl font-semibold tabular-nums text-brand-indigo">
                {q.valueBrl === null ? '—' : BRL.format(q.valueBrl)}
              </p>
            </div>

            <dl className="divide-y">
              <Row label="Cliente">{q.client}</Row>
              <Row label="Rota">{routeLabel(q)}</Row>
              <Row label="Procedência">{q.country ?? '—'}</Row>
              <Row label="Modal">
                {q.modal ? PANEL_MODAL_LABELS[q.modal] : '—'}
              </Row>
              <Row label="Agente vencedor">
                {q.winnerAgent ?? '—'}
                {q.winnerHomologated === null
                  ? null
                  : q.winnerHomologated
                    ? ' · homologado'
                    : ' · não homologado'}
              </Row>

              <Row label="Analista">{q.analyst ?? '—'}</Row>
              <Row label="Origem do pedido">
                {PANEL_SOURCE_LABELS[q.source]}
              </Row>
            </dl>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-brand-indigo">
                Datas
              </h3>
              <ol>
                <Step
                  label="Pedido do cliente"
                  when={formatDateTime(q.requestedAt)}
                />
                <Step
                  label="RFQ enviada aos agentes"
                  when={formatDateTime(q.rfqSentAt)}
                  note={
                    rfqHours === null
                      ? 'RFQ ainda não enviada'
                      : `${formatHours(rfqHours)} úteis após o pedido`
                  }
                />
                <Step
                  label="Cotação enviada ao cliente"
                  when={formatDateTime(q.sentToClientAt)}
                  note={
                    slaRun === null || slaBusiness === null
                      ? 'Cotação ainda não enviada ao cliente'
                      : `${formatHours(slaRun)} corridas (${formatHours(slaBusiness)} úteis) após a RFQ · ${
                          slaRun <= slaHours ? 'dentro' : 'fora'
                        } da meta de ${slaHours}h corridas`
                  }
                />
                <Step
                  label="Fechamento"
                  when={formatDateTime(q.closedAt)}
                  last
                />
              </ol>
            </div>

            <p className="text-xs text-muted-foreground">
              Dados de demonstração, fictícios.
            </p>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
