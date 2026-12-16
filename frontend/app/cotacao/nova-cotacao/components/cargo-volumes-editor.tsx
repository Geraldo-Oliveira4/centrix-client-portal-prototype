'use client';

// Bloco "Volumes" de cada carga da Nova Cotação do portal (16/12/2026).
//
// Linhas que o cliente adiciona e remove: quantidade, tipo, C × L × A, peso
// bruto da linha e o CBM, que se calcula sozinho. A unidade das medidas (cm ou
// mm) é escolhida UMA vez para a carga. Embaixo, o total da carga.
//
// Só o portal (`ManualForm multiCargo` e `ExtraCargoCard`) o renderiza; a tela
// do analista continua com a tabela e o diálogo de sempre.
//
// A conta não mora aqui: CBM, totais e completude vêm de
// `_shared/demo/quotation-volumes.ts`, a mesma fonte do recibo e do payload. A
// obrigatoriedade também não: é o hardblock `volumes` de
// `quotation-hardblocks.ts`, cujo motivo aparece embaixo do bloco.
//
// SEM ROLAGEM LATERAL. A grade se ajusta à LARGURA DO BLOCO (container query
// em `globals.css`, `.volume-editor`), não da janela: o mesmo bloco vive na
// coluna de 760px do portal e no cartão da carga extra. Estreito, cada linha
// vira um cartão de três fileiras com rótulos visíveis; largo, uma linha só
// com o cabeçalho em cima.

import { FileCheck2, Plus, Trash2 } from 'lucide-react';

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import type { CreateVolumeItem, TipoEmbalagem } from '@/types/quotation';
import {
  PORTAL_VOLUME_TYPES,
  cargoDimensionUnit,
  cargoVolumeTotals,
  emptyVolumeLine,
  formatVolumeTotals,
  isBlankVolumeLine,
  isCompleteVolumeLine,
  lineCbm,
  roundCbm,
  setCargoDimensionUnit,
  withComputedCbm,
} from '@/app/portal/_shared/demo/quotation-volumes';
import { FieldBlockHint, fieldAnchor } from './field-blocks';
import { SegmentedChoice } from './segmented-choice';

const UNIT_OPTIONS = [
  { value: 'CM', label: 'cm' },
  { value: 'MM', label: 'mm' },
];

const cbmFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

function numberOrUndefined(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const value = Number(raw.replace(',', '.'));
  return Number.isFinite(value) ? value : undefined;
}

export function CargoVolumesEditor({
  field,
  cargoTitle,
  volumes,
  onChange,
  read,
  optional,
  disabled,
}: {
  /** The hardblock field: `volumes` (carga 1) or `carga2_volumes` ... */
  field: string;
  /** "Carga 1": names the rows for screen readers and the totals line. */
  cargoTitle: string;
  volumes: CreateVolumeItem[];
  onChange: (volumes: CreateVolumeItem[]) => void;
  /** The rows are still exactly what the document reading put there. */
  read?: boolean;
  /** FCL: shown, not required (the containers carry weight and size there). */
  optional?: boolean;
  disabled?: boolean;
}) {
  const unit = cargoDimensionUnit(volumes);
  // Always at least one row to type in: an empty cargo shows a blank row, and
  // nothing is stored until the client types in it.
  const rows = volumes.length > 0 ? volumes : [emptyVolumeLine(unit)];
  const totals = cargoVolumeTotals(volumes);
  const anchor = fieldAnchor(field);
  const unitLabel = unit === 'MM' ? 'mm' : 'cm';

  const update = (index: number, patch: Partial<CreateVolumeItem>) =>
    onChange(
      rows.map((line, i) =>
        i === index ? withComputedCbm({ ...line, ...patch }) : line,
      ),
    );
  const remove = (index: number) =>
    onChange(rows.filter((_, i) => i !== index));
  const add = () => onChange([...rows, emptyVolumeLine(unit)]);
  const changeUnit = (next: string) =>
    onChange(
      setCargoDimensionUnit(rows, next === 'MM' ? 'MM' : 'CM').map(
        withComputedCbm,
      ),
    );

  const inputId = (index: number, name: string) => `${anchor}-${index}-${name}`;
  const cellLabel = (index: number, name: string, text: string) => (
    <label htmlFor={inputId(index, name)} className="volume-cell-label">
      {text}
      <span className="sr-only">
        , linha {index + 1} da {cargoTitle}
      </span>
    </label>
  );

  return (
    <div id={anchor} className="volume-editor flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 className="flex items-center gap-1.5 text-base font-semibold text-foreground">
          Volumes
          {optional && (
            <span className="text-[13px] font-normal text-portal-neutral">
              (opcional no FCL)
            </span>
          )}
          {read && (
            <span
              title="Lido do documento"
              className="inline-flex items-center text-portal-neutral"
            >
              <FileCheck2 aria-hidden="true" className="h-4 w-4" />
              <span className="text-[13px] font-normal">lido do documento</span>
            </span>
          )}
        </h4>
        <div className="flex items-center gap-2">
          <span
            id={`${anchor}-unidade`}
            className="whitespace-nowrap text-sm text-foreground/75"
          >
            Medidas em
          </span>
          <SegmentedChoice
            labelledBy={`${anchor}-unidade`}
            options={UNIT_OPTIONS}
            value={unit}
            onChange={changeUnit}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="volume-grid volume-head" aria-hidden="true">
        <span>Qtd.</span>
        <span>Tipo</span>
        <span>C ({unitLabel})</span>
        <span>L ({unitLabel})</span>
        <span>A ({unitLabel})</span>
        <span>Peso bruto (kg)</span>
        <span className="text-right">CBM (m³)</span>
        <span />
      </div>

      <ul
        className="flex flex-col gap-3"
        aria-label={`Volumes da ${cargoTitle}`}
      >
        {rows.map((line, index) => {
          const cbm = lineCbm(line);
          // Pending (questions mode): only the empty cells of an incomplete
          // row get the amber border, never the whole block (`globals.css`).
          const incomplete = !isCompleteVolumeLine(line);
          const missing = (empty: boolean) =>
            incomplete && empty ? '' : undefined;
          const onlyBlankRow = rows.length === 1 && isBlankVolumeLine(line);
          return (
            <li key={index} className="volume-grid volume-row">
              <div
                className="volume-cell volume-qty"
                data-missing={missing(!(line.quantity > 0))}
              >
                {cellLabel(index, 'qtd', 'Qtd.')}
                <Input
                  id={inputId(index, 'qtd')}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  disabled={disabled}
                  value={line.quantity > 0 ? line.quantity : ''}
                  onChange={(e) =>
                    update(index, {
                      quantity: Math.max(
                        0,
                        Math.trunc(numberOrUndefined(e.target.value) ?? 0),
                      ),
                    })
                  }
                />
              </div>
              <div
                className="volume-cell volume-type"
                data-missing={missing(!line.embalagem)}
              >
                {cellLabel(index, 'tipo', 'Tipo')}
                <Select
                  value={line.embalagem ?? ''}
                  onValueChange={(value) =>
                    update(index, { embalagem: value as TipoEmbalagem })
                  }
                  disabled={disabled}
                >
                  <SelectTrigger id={inputId(index, 'tipo')}>
                    <SelectValue placeholder="Escolher" />
                  </SelectTrigger>
                  <SelectContent>
                    {PORTAL_VOLUME_TYPES.map((type) => (
                      <SelectItem key={type.code} value={type.code}>
                        {type.label}
                      </SelectItem>
                    ))}
                    {line.embalagem &&
                      !PORTAL_VOLUME_TYPES.some(
                        (type) => type.code === line.embalagem,
                      ) && (
                        <SelectItem value={line.embalagem}>
                          {line.embalagem}
                        </SelectItem>
                      )}
                  </SelectContent>
                </Select>
              </div>
              {(['comprimento', 'largura', 'altura'] as const).map((dim) => (
                <div
                  key={dim}
                  className={`volume-cell volume-${dim}`}
                  data-missing={missing(!(Number(line[dim]) > 0))}
                >
                  {cellLabel(
                    index,
                    dim,
                    `${dim === 'comprimento' ? 'C' : dim === 'largura' ? 'L' : 'A'} (${unitLabel})`,
                  )}
                  <Input
                    id={inputId(index, dim)}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    disabled={disabled}
                    value={line[dim] ?? ''}
                    onChange={(e) =>
                      update(index, {
                        [dim]: numberOrUndefined(e.target.value),
                      })
                    }
                  />
                </div>
              ))}
              <div
                className="volume-cell volume-weight"
                data-missing={missing(!(Number(line.peso_bruto) > 0))}
              >
                {cellLabel(index, 'peso', 'Peso bruto (kg)')}
                <Input
                  id={inputId(index, 'peso')}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  disabled={disabled}
                  value={line.peso_bruto ?? ''}
                  onChange={(e) =>
                    update(index, {
                      peso_bruto: numberOrUndefined(e.target.value),
                      peso_unidade: 'KG',
                    })
                  }
                />
              </div>
              <div className="volume-cell volume-cbm">
                <span
                  className="volume-cell-label"
                  id={inputId(index, 'cbm-rotulo')}
                >
                  CBM (m³)
                </span>
                <output
                  aria-labelledby={inputId(index, 'cbm-rotulo')}
                  className={cn(
                    'flex h-10 items-center justify-end rounded-md bg-muted/40 px-3 text-sm tabular-nums',
                    cbm === null ? 'text-portal-neutral' : 'text-foreground',
                  )}
                >
                  {cbm === null ? '—' : cbmFormat.format(roundCbm(cbm))}
                </output>
              </div>
              <div className="volume-cell volume-remove">
                {!onlyBlankRow && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    onClick={() => remove(index)}
                    aria-label={`Remover linha ${index + 1} da ${cargoTitle}`}
                    className="min-h-10 text-portal-neutral hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span className="volume-remove-text ml-1.5">
                      Remover linha
                    </span>
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10 gap-1.5"
          onClick={add}
          disabled={disabled}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Adicionar linha
        </Button>
        <p className="text-sm text-foreground" aria-live="polite">
          <span className="text-foreground/75">
            Total da {cargoTitle.toLowerCase()}:{' '}
          </span>
          <span className="font-medium tabular-nums">
            {formatVolumeTotals(totals)}
          </span>
        </p>
      </div>
      {/* Wrapped: as a direct child of the anchor it would turn every control
          of the block amber (the generic `.pending-borders` rule). */}
      <div className="volume-hint">
        <FieldBlockHint field={field} />
      </div>
    </div>
  );
}
