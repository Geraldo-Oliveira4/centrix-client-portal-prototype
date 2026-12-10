'use client';

// Passo ④ da Nova Cotação: revisar e enviar (o checkout).
//
// UM RECIBO, uma coluna (refino de 09/12/2026): no topo, a linha que resume a
// cotação (`quotationSummaryLine`); embaixo, seções curtas com "Editar" à
// direita. Era uma grade de cinco cards de alturas diferentes.
//
// SÓ LEITURA, em seções, cada uma com "Editar" que volta ao passo certo
// (`REVIEW_BLOCK_STEP`, testado). Os rótulos e a formatação dos valores são
// os do snapshot (`quotation-form-snapshot.ts`) — o mesmo vocabulário que a
// revisão da Freitas e o histórico de edições usam.
//
// SEM CAIXA VERMELHA. O passo ② já travou as pendências; se mesmo assim o
// hardblock acusar alguma no envio, quem trata é a página, devolvendo o
// cliente ao passo ② com a lista (`guardSubmit`). Este componente nunca
// desenha erro de dado.

import { Loader2, Pencil, Send } from 'lucide-react';

import { WhatHappensNextPanel } from '@/app/portal/_shared/demo/what-happens-next';
import { deadlinePhrase, quotationSummaryLine } from '@/app/portal/_shared/demo/quotation-checkout';

import { Button } from '@/components/ui';
import {
  SNAPSHOT_FIELD_LABELS,
  formatSnapshotValue,
  type FormSnapshot,
  type SnapshotField,
} from '@/app/portal/_shared/demo/quotation-form-snapshot';
import type { ReviewBlock } from '@/app/portal/_shared/demo/quotation-steps';

/** O que o cliente lê; os rótulos do snapshot falam com a Freitas. */
const CLIENT_LABELS: Partial<Record<SnapshotField, string>> = {
  supplier: 'Exportador',
  client_reference: 'Sua referência (PO)',
  observations: 'Particularidades',
  data_limite_necessidade: 'Chegada necessária no destino',
  data_prontidao: 'Carga pronta em',
  insurance_required: 'Seguro do agente de cargas',
  desired_deadline: 'Receber propostas até',
};

const BLOCK_FIELDS: Record<Exclude<ReviewBlock, 'agentes'>, SnapshotField[]> = {
  // Modal, tipo, portos e Incoterm já estão na linha do topo do recibo.
  rota: [
    'client_reference',
    'supplier',
    'tipo_cotacao',
    'service_type',
    'price_or_performance',
    'origin',
    'agente_define_local_coleta',
    'agente_define_porto_destino',
    'agente_define_aeroporto_destino',
    'endereco_entrega_final',
  ],
  carga: [
    'product',
    'ncm',
    'carga_perigosa',
    'un_number',
    'imo_class',
    'stackability',
    'carga_tombavel',
    'carga_refrigerada',
    'temperatura_min',
    'temperatura_max',
    'cargo',
    'declared_value_currency',
    'declared_value',
  ],
  datas: ['data_prontidao', 'data_limite_necessidade'],
  seguro: ['insurance_required', 'observations'],
};

/** Campos que só aparecem quando preenchidos: o resto lê "não informado". */
const SHOW_ALWAYS = new Set<SnapshotField>([
  'client_reference',
  'tipo_cotacao',
  'service_type',
  'price_or_performance',
  'product',
  'carga_perigosa',
  'stackability',
  'carga_tombavel',
  'data_prontidao',
  'data_limite_necessidade',
  'insurance_required',
]);

const BLOCK_TITLES: Record<ReviewBlock, string> = {
  rota: 'Rota e referência',
  carga: 'Carga',
  datas: 'Datas',
  seguro: 'Seguro e particularidades',
  agentes: 'Agentes e prazo',
};

function filled(value: FormSnapshot[string] | undefined): boolean {
  if (Array.isArray(value)) return value.some(Boolean);
  // "false" of a switch nobody turned on says nothing the client needs to read.
  return !!value && value.trim() !== '' && value !== 'false';
}

/** "2027-01-08" -> "08/01/2027"; anything else as `formatSnapshotValue` says. */
function display(field: SnapshotField, value: FormSnapshot[string] | undefined): string {
  if (
    (field === 'data_prontidao' || field === 'data_limite_necessidade') &&
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  }
  return formatSnapshotValue(field, value);
}

type Row = { term: string; value: string; multiline: boolean; empty: boolean; action?: React.ReactNode };

export function ReviewStep({
  snapshot,
  agentNames,
  documents,
  submitting,
  onEdit,
  onSubmit,
  deadline,
  offers,
}: {
  snapshot: FormSnapshot;
  /**
   * The deadline exactly as step ③ holds it (the `datetime-local` value). NOT
   * `snapshot.desired_deadline`: the snapshot keeps it as UTC without a zone
   * (for edit diffs), and reading that as local time showed "às 21h" for the
   * "às 18h" of step ③.
   */
  deadline: string;
  agentNames: string[];
  documents: string[];
  submitting: boolean;
  onEdit: (block: ReviewBlock) => void;
  onSubmit: () => void;
  /**
   * A blank field that Particularidades has a suggestion for: the row offers
   * it ("usar 08/01/2027?") instead of a bare "não informado".
   */
  offers?: Partial<Record<SnapshotField, { label: string; apply: () => void }>>;
}) {
  const rows = (block: Exclude<ReviewBlock, 'agentes'>): Row[] =>
    BLOCK_FIELDS[block]
      .filter((field) => SHOW_ALWAYS.has(field) || filled(snapshot[field]))
      // The currency has a default (BRL): alone, without a value, it says nothing.
      .filter((field) => field !== 'declared_value_currency' || filled(snapshot.declared_value))
      .map((field) => {
        const value = display(field, snapshot[field]);
        // "Não" is an answer; only what reads "não informado" goes grey.
        const empty = value === 'não informado';
        const offer = empty ? offers?.[field] : undefined;
        return {
          term: CLIENT_LABELS[field] ?? SNAPSHOT_FIELD_LABELS[field],
          value,
          multiline: field === 'observations',
          empty,
          action: offer ? (
            <>
              {' · '}
              <button
                type="button"
                onClick={offer.apply}
                className="min-h-9 font-medium text-brand-indigo underline underline-offset-4"
              >
                {offer.label}
              </button>
            </>
          ) : undefined,
        };
      });

  const agentRows: Row[] = [
    {
      term: 'Agentes',
      value:
        agentNames.length > 0
          ? agentNames.join(' · ')
          : 'A Freitas escolhe os agentes desta rota',
      multiline: false,
      empty: false,
    },
    {
      term: CLIENT_LABELS.desired_deadline!,
      // Same function and same value as step ③: one phrase for one deadline.
      value: deadlinePhrase(deadline) ?? 'não informado',
      multiline: false,
      empty: !deadlinePhrase(deadline),
    },
  ];

  const seguroRows = rows('seguro');
  if (documents.length > 0) {
    seguroRows.push({
      term: 'Documentos anexados',
      value: documents.join(' · '),
      multiline: false,
      empty: false,
    });
  }

  const summary = quotationSummaryLine(snapshot);

  return (
    <div className="space-y-8">
      <article className="portal-card" aria-labelledby="recibo-titulo">
        <header className="flex items-start justify-between gap-3 px-6 pb-4 pt-6">
          <div className="min-w-0 space-y-1">
            <p className="portal-small font-medium uppercase tracking-wide text-foreground/70">
              Sua solicitação
            </p>
            <h3 id="recibo-titulo" className="text-lg font-semibold leading-snug text-foreground">
              {summary || 'Rota e modal a definir'}
            </h3>
          </div>
          <EditButton title={BLOCK_TITLES.rota} onClick={() => onEdit('rota')} />
        </header>
        <div className="px-6 pb-2">
          <Rows rows={rows('rota')} />
        </div>
        <ReceiptSection block="carga" rows={rows('carga')} onEdit={onEdit} />
        <ReceiptSection block="datas" rows={rows('datas')} onEdit={onEdit} />
        <ReceiptSection block="seguro" rows={seguroRows} onEdit={onEdit} />
        <ReceiptSection block="agentes" rows={agentRows} onEdit={onEdit} />
      </article>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-foreground/75">
          A Freitas revisa a solicitação antes de acionar os agentes.
        </p>
        <Button type="button" onClick={onSubmit} disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Enviando…
            </>
          ) : (
            <>
              <Send className="mr-2 h-5 w-5" />
              Enviar solicitação
            </>
          )}
        </Button>
      </div>

      <WhatHappensNextPanel clientPicksAgents />
    </div>
  );
}

function EditButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={`Editar ${title}`}
      className="min-h-11 shrink-0 text-brand-indigo"
    >
      <Pencil className="mr-1 h-4 w-4" />
      Editar
    </Button>
  );
}

function ReceiptSection({
  block,
  rows,
  onEdit,
}: {
  block: ReviewBlock;
  rows: Row[];
  onEdit: (block: ReviewBlock) => void;
}) {
  const title = BLOCK_TITLES[block];
  const headingId = `revisar-${block}`;
  return (
    <section className="border-t border-border px-6 py-5" aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-2">
        <h4 id={headingId} className="text-base font-semibold text-foreground">
          {title}
        </h4>
        <EditButton title={title} onClick={() => onEdit(block)} />
      </div>
      <Rows rows={rows} />
    </section>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-y-2.5">
      {rows.map((row) => (
        <div key={row.term} className="contents">
          <dt className="pt-2 text-sm text-foreground/75 sm:pt-0">{row.term}</dt>
          <dd
            className={[
              'text-base break-words',
              row.multiline ? 'whitespace-pre-line' : '',
              row.empty ? 'italic text-portal-neutral' : 'text-foreground',
            ].join(' ')}
          >
            {row.value}
            {row.action && <span className="not-italic">{row.action}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
