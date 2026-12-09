'use client';

// Passo ④ da Nova Cotação: revisar e enviar (o checkout).
//
// SÓ LEITURA, em blocos, cada um com "Editar" que volta ao passo certo
// (`REVIEW_BLOCK_STEP`, testado). Os rótulos e a formatação dos valores são
// os do snapshot (`quotation-form-snapshot.ts`) — o mesmo vocabulário que a
// revisão da Freitas e o histórico de edições usam.
//
// SEM CAIXA VERMELHA. O passo ② já travou as pendências; se mesmo assim o
// hardblock acusar alguma no envio, quem trata é a página, devolvendo o
// cliente ao passo ② com a lista (`guardSubmit`). Este componente nunca
// desenha erro de dado.

import { Loader2, Pencil, Send } from 'lucide-react';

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
  insurance_required: 'Seguro obrigatório',
  desired_deadline: 'Receber propostas até',
};

const BLOCK_FIELDS: Record<Exclude<ReviewBlock, 'agentes'>, SnapshotField[]> = {
  rota: [
    'client_reference',
    'supplier',
    'tipo_cotacao',
    'service_type',
    'modal',
    'tipo_embarque',
    'incoterm',
    'price_or_performance',
    'origin',
    'agente_define_local_coleta',
    'porto_embarque',
    'aeroporto_embarque',
    'porto_destino',
    'agente_define_porto_destino',
    'aeroporto_destino',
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
  'modal',
  'incoterm',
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
  rota: 'Rota',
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

export function ReviewStep({
  snapshot,
  agentNames,
  documents,
  submitting,
  onEdit,
  onSubmit,
}: {
  snapshot: FormSnapshot;
  agentNames: string[];
  documents: string[];
  submitting: boolean;
  onEdit: (block: ReviewBlock) => void;
  onSubmit: () => void;
}) {
  const rows = (block: Exclude<ReviewBlock, 'agentes'>) =>
    BLOCK_FIELDS[block]
      .filter((field) => SHOW_ALWAYS.has(field) || filled(snapshot[field]))
      // The currency has a default (BRL): alone, without a value, it says nothing.
      .filter((field) => field !== 'declared_value_currency' || filled(snapshot.declared_value))
      .map((field) => ({
        term: CLIENT_LABELS[field] ?? SNAPSHOT_FIELD_LABELS[field],
        value: display(field, snapshot[field]),
        multiline: field === 'observations',
      }));

  const agentRows = [
    {
      term: 'Agentes',
      value:
        agentNames.length > 0
          ? agentNames.join(' · ')
          : 'A Freitas escolhe os agentes desta rota',
      multiline: false,
    },
    {
      term: CLIENT_LABELS.desired_deadline!,
      value: formatSnapshotValue('desired_deadline', snapshot.desired_deadline),
      multiline: false,
    },
  ];

  const seguroRows = rows('seguro');
  if (documents.length > 0) {
    seguroRows.push({
      term: 'Documentos anexados',
      value: documents.join(' · '),
      multiline: false,
    });
  }

  return (
    <div className="space-y-6">
      <p className="portal-body text-foreground/80">
        Confira os dados antes de enviar. Para mudar algo, use “Editar” no bloco:
        depois de continuar, você volta para esta revisão.
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        <ReviewCard block="rota" rows={rows('rota')} onEdit={onEdit} />
        <ReviewCard block="carga" rows={rows('carga')} onEdit={onEdit} />
        <ReviewCard block="datas" rows={rows('datas')} onEdit={onEdit} />
        <ReviewCard block="seguro" rows={seguroRows} onEdit={onEdit} />
        <ReviewCard block="agentes" rows={agentRows} onEdit={onEdit} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-4">
        <p className="portal-small text-portal-neutral">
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
    </div>
  );
}

function ReviewCard({
  block,
  rows,
  onEdit,
}: {
  block: ReviewBlock;
  rows: { term: string; value: string; multiline: boolean }[];
  onEdit: (block: ReviewBlock) => void;
}) {
  const title = BLOCK_TITLES[block];
  const headingId = `revisar-${block}`;
  return (
    <section className="portal-card p-6" aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="portal-h3">
          {title}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onEdit(block)}
          aria-label={`Editar ${title}`}
          className="min-h-11 text-brand-indigo"
        >
          <Pencil className="mr-1 h-4 w-4" />
          Editar
        </Button>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
        {rows.map((row) => (
          <div key={row.term} className="contents">
            <dt className="portal-small text-portal-neutral">{row.term}</dt>
            <dd
              className={
                row.multiline
                  ? 'portal-body whitespace-pre-line break-words text-foreground'
                  : 'portal-body break-words text-foreground'
              }
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
