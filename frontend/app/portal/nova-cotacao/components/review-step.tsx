'use client';

// Passo ④ da Nova Cotação: revisar e enviar (o checkout).
//
// UM RECIBO, uma coluna (refino de 09/12/2026): no topo, a linha que resume a
// cotação (`quotationSummaryLine`); embaixo, seções curtas com "Editar" à
// direita, que volta ao passo certo (`REVIEW_BLOCK_STEP`, testado).
//
// CHECKLIST COMPLETO (16/12/2026). Cada grupo mostra TODOS os seus campos, não
// só os preenchidos: Rota, Carga (por carga, com a tabela de volumes e os
// totais), Datas e seguro, Agentes e prazo e Particularidades. Campo vazio que
// não é obrigatório lê "não informado", em cinza; os obrigatórios não chegam
// vazios aqui (o passo ② trava). Campos condicionais (UN, classe IMO,
// temperaturas, NCM) só aparecem quando a condição existe ou estão preenchidos.
//
// Rótulos e formatação vêm do snapshot (`quotation-form-snapshot.ts`), o mesmo
// vocabulário da revisão da Freitas; volumes, CBM e totais vêm de
// `quotation-volumes.ts`, a mesma conta do passo ② e do payload.
//
// SEM CAIXA VERMELHA. Se mesmo assim o hardblock acusar algo no envio, quem
// trata é a página, devolvendo o cliente ao passo ② (`guardSubmit`).

import { Loader2, Pencil, Send } from 'lucide-react';

import { WhatHappensNextPanel } from '@/app/portal/_shared/demo/what-happens-next';
import {
  deadlinePhrase,
  quotationSummaryLine,
} from '@/app/portal/_shared/demo/quotation-checkout';

import { Button } from '@/components/ui';
import {
  SNAPSHOT_FIELD_LABELS,
  formatSnapshotValue,
  type FormSnapshot,
  type SnapshotField,
} from '@/app/portal/_shared/demo/quotation-form-snapshot';
import {
  cargoVolumeTotals,
  formatCbm,
  formatDimensions,
  formatKg,
  formatVolumeTotals,
  isBlankVolumeLine,
  lineCbm,
  lineKg,
  roundCbm,
  shipmentVolumeTotals,
  volumeLineSummary,
  volumeTypeLabel,
} from '@/app/portal/_shared/demo/quotation-volumes';
import type { ReviewBlock } from '@/app/portal/_shared/demo/quotation-steps';
import type { CreateVolumeItem } from '@/types/quotation';

/** Uma carga como o recibo a lê: o snapshot dela e as linhas de volume. */
export interface ReviewCargo {
  title: string;
  snapshot: FormSnapshot;
  volumes: CreateVolumeItem[];
}

const BLOCK_TITLES: Record<ReviewBlock, string> = {
  rota: 'Rota',
  carga: 'Carga',
  datas: 'Datas e seguro',
  agentes: 'Agentes e prazo',
  particularidades: 'Particularidades',
};

const NOT_INFORMED = 'não informado';

type Row = {
  term: string;
  value: string;
  multiline?: boolean;
  empty: boolean;
  action?: React.ReactNode;
};

function one(snapshot: FormSnapshot, field: string): string {
  const value = snapshot[field];
  if (Array.isArray(value)) return value.filter(Boolean).join(' · ').trim();
  return (value ?? '').trim();
}

/** "2027-01-08" -> "08/01/2027"; anything else as `formatSnapshotValue` says. */
function display(
  field: SnapshotField,
  value: FormSnapshot[string] | undefined,
): string {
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

function row(term: string, value: string, extra: Partial<Row> = {}): Row {
  return { term, value, empty: value === NOT_INFORMED, ...extra };
}

function fieldRow(
  snapshot: FormSnapshot,
  field: SnapshotField,
  term?: string,
): Row {
  return row(
    term ?? SNAPSHOT_FIELD_LABELS[field],
    display(field, snapshot[field]),
  );
}

/** Rota: coleta, origem, destino, entrega, modal, incoterm — e a referência. */
function routeRows(s: FormSnapshot): Row[] {
  const modal = one(s, 'modal');
  const isAir = modal === 'AEREO';
  const place = isAir ? 'Aeroporto' : modal ? 'Porto' : 'Porto ou aeroporto';
  const modalValue = [
    formatSnapshotValue('modal', s.modal),
    modal === 'MARITIMO' && one(s, 'tipo_embarque')
      ? formatSnapshotValue('tipo_embarque', s.tipo_embarque)
      : '',
  ]
    .filter((part) => part && part !== NOT_INFORMED)
    .join(' · ');
  const byAgents = (flag: string) => one(s, flag) === 'true';
  const origin = isAir ? 'aeroporto_embarque' : 'porto_embarque';
  const destination = isAir ? 'aeroporto_destino' : 'porto_destino';
  return [
    row(
      'Local de coleta',
      byAgents('agente_define_local_coleta')
        ? 'A critério dos agentes'
        : display('origin', s.origin),
    ),
    row(`${place} de origem`, display(origin, s[origin])),
    row(
      `${place} de destino`,
      byAgents(
        isAir
          ? 'agente_define_aeroporto_destino'
          : 'agente_define_porto_destino',
      )
        ? 'A critério dos agentes'
        : display(destination, s[destination]),
    ),
    row(
      'Local de entrega',
      display('endereco_entrega_final', s.endereco_entrega_final),
    ),
    row('Modal', modalValue || NOT_INFORMED),
    fieldRow(s, 'incoterm'),
    fieldRow(s, 'service_type'),
    fieldRow(s, 'tipo_cotacao'),
    fieldRow(s, 'price_or_performance'),
    fieldRow(s, 'client_reference', 'Sua referência (PO)'),
    fieldRow(s, 'supplier'),
  ];
}

/** Os campos de UMA carga, sem os volumes (que vão na tabela). */
function cargoRows(s: FormSnapshot): Row[] {
  const dangerous = one(s, 'carga_perigosa');
  const refrigerated = one(s, 'carga_refrigerada') === 'true';
  const value = one(s, 'declared_value');
  const rows: Row[] = [fieldRow(s, 'product')];
  if (one(s, 'ncm')) rows.push(fieldRow(s, 'ncm'));
  rows.push(fieldRow(s, 'carga_perigosa'));
  if (dangerous && dangerous !== 'NAO') {
    rows.push(fieldRow(s, 'un_number', 'Número UN'));
    if (dangerous === 'IMO' || one(s, 'imo_class'))
      rows.push(fieldRow(s, 'imo_class'));
  }
  rows.push(fieldRow(s, 'stackability'), fieldRow(s, 'carga_tombavel'));
  rows.push(row('Refrigerada', refrigerated ? 'Sim' : 'Não'));
  if (refrigerated) {
    rows.push(
      row(
        'Temperatura',
        [
          one(s, 'temperatura_min')
            ? `mín. ${one(s, 'temperatura_min')} °C`
            : '',
          one(s, 'temperatura_max')
            ? `máx. ${one(s, 'temperatura_max')} °C`
            : '',
        ]
          .filter(Boolean)
          .join(' · ') || NOT_INFORMED,
      ),
    );
  }
  rows.push(
    row(
      'Valor da carga',
      value
        ? `${one(s, 'declared_value_currency') || 'BRL'} ${formatSnapshotValue('declared_value', value)}`
        : NOT_INFORMED,
    ),
  );
  return rows;
}

export function ReviewStep({
  snapshot,
  cargos,
  fcl,
  agentNames,
  documents,
  submitting,
  onEdit,
  onSubmit,
  deadline,
  offers,
}: {
  /** The shipment snapshot (what goes to the Freitas review). */
  snapshot: FormSnapshot;
  /** Carga 1..N, each with its own snapshot and volume rows. */
  cargos: ReviewCargo[];
  /**
   * FCL: the containers are listed too, and the volumes are optional (an
   * empty table reads "não informado", never as something missing).
   */
  fcl: boolean;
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
  const withOffer = (field: SnapshotField, base: Row): Row => {
    const offer = base.empty ? offers?.[field] : undefined;
    if (!offer) return base;
    return {
      ...base,
      action: (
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
      ),
    };
  };

  const dateRows: Row[] = [
    fieldRow(snapshot, 'data_prontidao', 'Carga pronta em'),
    withOffer(
      'data_limite_necessidade',
      fieldRow(
        snapshot,
        'data_limite_necessidade',
        'Chegada necessária no destino',
      ),
    ),
    withOffer(
      'insurance_required',
      fieldRow(snapshot, 'insurance_required', 'Seguro do agente de cargas'),
    ),
  ];

  const agentRows: Row[] = [
    row(
      'Agentes',
      agentNames.length > 0
        ? agentNames.join(' · ')
        : 'A Freitas escolhe os agentes desta rota',
    ),
    // Same function and same value as step ③: one phrase for one deadline.
    row('Receber propostas até', deadlinePhrase(deadline) ?? NOT_INFORMED),
  ];

  const particularRows: Row[] = [
    {
      ...fieldRow(snapshot, 'observations', 'Particularidades'),
      multiline: true,
    },
    row(
      'Documentos anexados',
      documents.length > 0 ? documents.join(' · ') : NOT_INFORMED,
    ),
  ];

  const summary = quotationSummaryLine(snapshot);
  const several = cargos.length > 1;

  return (
    <div className="space-y-8">
      <article className="portal-card" aria-labelledby="recibo-titulo">
        <header className="flex items-start justify-between gap-3 px-6 pb-4 pt-6">
          <div className="min-w-0 space-y-1">
            <p className="portal-small font-medium uppercase tracking-wide text-foreground/70">
              Sua solicitação
            </p>
            <h3
              id="recibo-titulo"
              className="text-lg font-semibold leading-snug text-foreground"
            >
              {summary || 'Rota e modal a definir'}
            </h3>
          </div>
        </header>

        <ReceiptSection block="rota" onEdit={onEdit}>
          <Rows rows={routeRows(snapshot)} />
        </ReceiptSection>

        <ReceiptSection block="carga" onEdit={onEdit}>
          <div className="mt-2 space-y-5">
            {cargos.map((cargo) => (
              <section
                key={cargo.title}
                aria-label={cargo.title}
                className={
                  several ? 'rounded-lg border border-border p-4' : undefined
                }
              >
                {several && (
                  <h5 className="text-base font-semibold text-foreground">
                    {cargo.title}
                  </h5>
                )}
                <Rows rows={cargoRows(cargo.snapshot)} />
                <VolumesReceipt title={cargo.title} volumes={cargo.volumes} />
              </section>
            ))}
            {fcl && (
              <Rows rows={[fieldRow(snapshot, 'cargo', 'Equipamentos')]} />
            )}
            {several && (
              <p className="rounded-lg bg-muted/40 px-4 py-3 text-base text-foreground">
                <span className="text-foreground/75">
                  Total do embarque ({cargos.length} cargas):{' '}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatVolumeTotals(
                    shipmentVolumeTotals(cargos.map((cargo) => cargo.volumes)),
                  )}
                </span>
              </p>
            )}
          </div>
        </ReceiptSection>

        <ReceiptSection block="datas" onEdit={onEdit}>
          <Rows rows={dateRows} />
        </ReceiptSection>
        <ReceiptSection block="agentes" onEdit={onEdit}>
          <Rows rows={agentRows} />
        </ReceiptSection>
        <ReceiptSection block="particularidades" onEdit={onEdit}>
          <Rows rows={particularRows} />
        </ReceiptSection>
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

/**
 * The volume rows of one cargo, with its total. A real table (it IS tabular
 * data), `table-fixed` so the measures wrap inside their cell instead of
 * pushing the page sideways on a phone.
 */
function VolumesReceipt({
  title,
  volumes,
}: {
  title: string;
  volumes: CreateVolumeItem[];
}) {
  const lines = volumes.filter((line) => !isBlankVolumeLine(line));
  if (lines.length === 0) {
    return <Rows rows={[row('Volumes', NOT_INFORMED)]} />;
  }
  const totals = cargoVolumeTotals(lines);
  const cell = 'px-2 py-2 align-top break-words';
  return (
    <div className="mt-3">
      {/* Phone: one line per volume row. Five columns at 390px broke the
          words inside their cells ("Pall et"). */}
      <div className="sm:hidden">
        <p className="pb-1 text-sm text-foreground/75">
          Volumes da {title.toLowerCase()}
        </p>
        <ul className="divide-y divide-border/60 border-y border-border/60">
          {lines.map((line, index) => (
            <li key={index} className="py-2 text-base text-foreground">
              {volumeLineSummary(line)}
            </li>
          ))}
        </ul>
        <p className="pt-2 text-base font-medium text-foreground">
          Total: {formatVolumeTotals(totals)}
        </p>
      </div>
      <table className="hidden w-full table-fixed border-collapse text-sm sm:table">
        <caption className="pb-2 text-left text-sm text-foreground/75">
          Volumes da {title.toLowerCase()}
        </caption>
        <thead>
          <tr className="border-b border-border text-left text-[13px] text-foreground/75">
            <th scope="col" className={`${cell} w-[3.25rem] font-normal`}>
              Qtd.
            </th>
            <th scope="col" className={`${cell} font-normal`}>
              Tipo
            </th>
            <th scope="col" className={`${cell} w-[34%] font-normal`}>
              Medidas
            </th>
            <th scope="col" className={`${cell} font-normal text-right`}>
              Peso
            </th>
            <th scope="col" className={`${cell} font-normal text-right`}>
              CBM
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => {
            const kg = lineKg(line);
            const cbm = lineCbm(line);
            const dims = formatDimensions(line);
            return (
              <tr key={index} className="border-b border-border/60">
                <td className={`${cell} tabular-nums`}>
                  {line.quantity > 0 ? line.quantity : '—'}
                </td>
                <td className={cell}>
                  {volumeTypeLabel(line.embalagem) || <Missing />}
                </td>
                <td className={`${cell} tabular-nums`}>
                  {dims || <Missing />}
                </td>
                <td className={`${cell} text-right tabular-nums`}>
                  {kg !== null ? formatKg(kg) : <Missing />}
                </td>
                <td className={`${cell} text-right tabular-nums`}>
                  {cbm !== null ? formatCbm(roundCbm(cbm)) : <Missing />}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-medium text-foreground">
            <th
              scope="row"
              colSpan={3}
              className={`${cell} text-left font-medium`}
            >
              Total: {totals.volumes}{' '}
              {totals.volumes === 1 ? 'volume' : 'volumes'}
            </th>
            <td className={`${cell} text-right tabular-nums`}>
              {formatKg(totals.grossKg)}
            </td>
            <td className={`${cell} text-right tabular-nums`}>
              {formatCbm(totals.cbm)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Missing() {
  return <span className="italic text-portal-neutral">{NOT_INFORMED}</span>;
}

function EditButton({
  title,
  onClick,
}: {
  title: string;
  onClick: () => void;
}) {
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
  onEdit,
  children,
}: {
  block: ReviewBlock;
  onEdit: (block: ReviewBlock) => void;
  children: React.ReactNode;
}) {
  const title = BLOCK_TITLES[block];
  const headingId = `revisar-${block}`;
  return (
    <section
      className="border-t border-border px-6 py-5"
      aria-labelledby={headingId}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 id={headingId} className="text-base font-semibold text-foreground">
          {title}
        </h4>
        <EditButton title={title} onClick={() => onEdit(block)} />
      </div>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-y-2.5">
      {rows.map((row) => (
        <div key={row.term} className="contents">
          <dt className="pt-2 text-sm text-foreground/75 sm:pt-0">
            {row.term}
          </dt>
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
