// Volumes de cada carga da Nova Cotação do portal (16/12/2026): quantidade,
// tipo, medidas C × L × A, peso bruto da linha e o CBM calculado.
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`. O único import de fora
// é TIPO (apagado antes do runner do Node).
//
// UMA CONTA SÓ. O CBM de cada linha, o total da carga e o total do embarque
// saem daqui para o formulário (passo ②), para o recibo (passo ④), para o
// snapshot que a revisão da Freitas lê e para o payload de criação — onde o
// `volume_m3` da linha é este mesmo número, e é ele que o resumo do RFQ e o
// cartão da proposta somam depois. Não recalcule em outro lugar.
//
// O CBM É SEMPRE m³. O diálogo de volume do analista grava, no aéreo, o peso
// taxado no mesmo campo `volume_m3`; o portal não faz isso: no portal o campo
// é o que o nome diz.

import type {
  CreateVolumeItem,
  DimensaoUnidade,
  PesoUnidade,
  TipoEmbalagem,
} from '../../../../types/quotation.ts';

/** O que o cliente escolhe. Códigos do catálogo do Centrix, rótulos curtos. */
export const PORTAL_VOLUME_TYPES: readonly {
  code: TipoEmbalagem;
  label: string;
}[] = [
  { code: 'CAIXA', label: 'Caixa' },
  { code: 'PALLET', label: 'Pallet' },
  { code: 'ENGRADADO_OUTROS', label: 'Engradado' },
  { code: 'FARDO', label: 'Fardo' },
  { code: 'BOBINA', label: 'Bobina' },
  { code: 'TAMBOR_OUTROS', label: 'Tambor' },
  { code: 'OUTRO', label: 'Outro' },
];

/** As duas unidades que o portal oferece, escolhidas uma vez por carga. */
export const PORTAL_DIMENSION_UNITS: readonly ('CM' | 'MM')[] = ['CM', 'MM'];

/** Uma linha de volume, nos campos que o portal usa. */
export type VolumeLine = Pick<
  CreateVolumeItem,
  | 'quantity'
  | 'embalagem'
  | 'peso_bruto'
  | 'peso_unidade'
  | 'comprimento'
  | 'largura'
  | 'altura'
  | 'dimensao_unidade'
  | 'volume_m3'
>;

const M_PER_UNIT: Record<DimensaoUnidade, number> = {
  CM: 0.01,
  MM: 0.001,
  M: 1,
  POL: 0.0254,
};

const KG_PER_UNIT: Record<PesoUnidade, number> = { KG: 1, LB: 0.45359237 };

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Arredonda para 3 casas, a precisão em que o CBM é mostrado e enviado. */
export function roundCbm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * CBM da linha: quantidade × C × L × A, em m³, SEM arredondar (o total soma os
 * valores exatos e só arredonda no fim). `null` enquanto faltar quantidade ou
 * uma das três medidas.
 */
export function lineCbm(line: VolumeLine): number | null {
  if (!positive(line.quantity)) return null;
  if (
    !positive(line.comprimento) ||
    !positive(line.largura) ||
    !positive(line.altura)
  )
    return null;
  const k = M_PER_UNIT[line.dimensao_unidade ?? 'CM'] ?? M_PER_UNIT.CM;
  return (
    line.quantity *
    line.comprimento *
    k *
    (line.largura * k) *
    (line.altura * k)
  );
}

/** Peso bruto da linha em kg (o portal grava kg; LB vem do analista). */
export function lineKg(line: VolumeLine): number | null {
  if (!positive(line.peso_bruto)) return null;
  return line.peso_bruto * (KG_PER_UNIT[line.peso_unidade ?? 'KG'] ?? 1);
}

/** Completa = quantidade, tipo, as três medidas e o peso. É o que o hardblock pede. */
export function isCompleteVolumeLine(line: VolumeLine): boolean {
  return !!line.embalagem && lineCbm(line) !== null && lineKg(line) !== null;
}

/** Linha que o cliente abriu e não preencheu: não vai para o backend. */
export function isBlankVolumeLine(line: VolumeLine): boolean {
  return (
    !line.embalagem &&
    !positive(line.comprimento) &&
    !positive(line.largura) &&
    !positive(line.altura) &&
    !positive(line.peso_bruto)
  );
}

/** A linha com o `volume_m3` que o payload leva: o CBM desta conta, 3 casas. */
export function withComputedCbm<T extends VolumeLine>(line: T): T {
  const cbm = lineCbm(line);
  const next = { ...line };
  if (cbm === null) delete next.volume_m3;
  else next.volume_m3 = roundCbm(cbm);
  return next;
}

/** As linhas que vão para o backend: sem as em branco, com o CBM calculado. */
export function volumesForPayload<T extends VolumeLine>(
  lines: readonly T[],
): T[] {
  return lines.filter((line) => !isBlankVolumeLine(line)).map(withComputedCbm);
}

export interface VolumeTotals {
  /** Soma das quantidades das linhas que têm quantidade. */
  volumes: number;
  /** kg; 0 quando nenhuma linha tem peso. */
  grossKg: number;
  /** m³, já com 3 casas; 0 quando nenhuma linha tem as medidas. */
  cbm: number;
  /** Linhas completas (o hardblock pede ao menos uma por carga). */
  completeLines: number;
}

/** Total de uma carga. */
export function cargoVolumeTotals(lines: readonly VolumeLine[]): VolumeTotals {
  let volumes = 0;
  let grossKg = 0;
  let cbm = 0;
  let completeLines = 0;
  for (const line of lines) {
    if (positive(line.quantity)) volumes += line.quantity;
    grossKg += lineKg(line) ?? 0;
    cbm += lineCbm(line) ?? 0;
    if (isCompleteVolumeLine(line)) completeLines += 1;
  }
  return {
    volumes,
    grossKg: Math.round(grossKg * 1000) / 1000,
    cbm: roundCbm(cbm),
    completeLines,
  };
}

/**
 * Total do embarque: a soma das linhas de TODAS as cargas, não a soma dos
 * totais já arredondados (senão o embarque poderia divergir da carga em 0,001).
 */
export function shipmentVolumeTotals(
  cargos: readonly (readonly VolumeLine[])[],
): VolumeTotals {
  return cargoVolumeTotals(cargos.flat());
}

/** A unidade da carga: a da primeira linha; sem linha, cm. */
export function cargoDimensionUnit(lines: readonly VolumeLine[]): 'CM' | 'MM' {
  return lines[0]?.dimensao_unidade === 'MM' ? 'MM' : 'CM';
}

/**
 * Troca a unidade da carga em todas as linhas. Os NÚMEROS ficam como estão: o
 * cliente escolhe em que unidade digitou, não pede conversão.
 */
export function setCargoDimensionUnit<T extends VolumeLine>(
  lines: readonly T[],
  unit: 'CM' | 'MM',
): T[] {
  return lines.map((line) => ({ ...line, dimensao_unidade: unit }));
}

/** Linha nova: 1 volume, na unidade da carga, peso em kg. */
export function emptyVolumeLine(unit: 'CM' | 'MM'): CreateVolumeItem {
  return { quantity: 1, peso_unidade: 'KG', dimensao_unidade: unit };
}

export function volumeTypeLabel(code: string | null | undefined): string {
  if (!code) return '';
  return PORTAL_VOLUME_TYPES.find((type) => type.code === code)?.label ?? code;
}

const nf3 = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});
const nfKg = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const nfDim = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** "2,160 m³". */
export function formatCbm(value: number): string {
  return `${nf3.format(value)} m³`;
}

/** "1.520 kg". */
export function formatKg(value: number): string {
  return `${nfKg.format(value)} kg`;
}

/** "12 volumes · 1.520 kg · 5,280 m³"; partes zeradas ficam de fora. */
export function formatVolumeTotals(totals: VolumeTotals): string {
  if (totals.volumes === 0 && totals.grossKg === 0 && totals.cbm === 0)
    return 'sem volumes';
  const parts = [
    `${totals.volumes} ${totals.volumes === 1 ? 'volume' : 'volumes'}`,
  ];
  if (totals.grossKg > 0) parts.push(formatKg(totals.grossKg));
  if (totals.cbm > 0) parts.push(formatCbm(totals.cbm));
  return parts.join(' · ');
}

/** "120 × 100 × 110 cm"; vazio sem as três medidas. */
export function formatDimensions(line: VolumeLine): string {
  if (
    !positive(line.comprimento) ||
    !positive(line.largura) ||
    !positive(line.altura)
  )
    return '';
  const unit = (line.dimensao_unidade ?? 'CM').toLowerCase();
  return `${nfDim.format(line.comprimento)} × ${nfDim.format(line.largura)} × ${nfDim.format(line.altura)} ${unit}`;
}

/** "4 Pallet · 120 × 100 × 110 cm · 1.520 kg · 5,280 m³" — uma linha completa, por extenso. */
export function volumeLineSummary(line: VolumeLine): string {
  const parts = [
    `${positive(line.quantity) ? line.quantity : '?'} ${volumeTypeLabel(line.embalagem) || 'volume'}`,
  ];
  const dims = formatDimensions(line);
  if (dims) parts.push(dims);
  const kg = lineKg(line);
  if (kg !== null) parts.push(formatKg(kg));
  const cbm = lineCbm(line);
  if (cbm !== null) parts.push(formatCbm(roundCbm(cbm)));
  return parts.join(' · ');
}

/**
 * O que entra no snapshot (campo `volumes`) e o que o hardblock lê: só as
 * linhas COMPLETAS, uma frase cada. Vazio = nenhuma linha completa.
 */
export function completeVolumeSummaries(
  lines: readonly VolumeLine[],
): string[] {
  return lines.filter(isCompleteVolumeLine).map(volumeLineSummary);
}

/**
 * O texto que o agente recebe quando a cotação tem mais de uma carga: o
 * backend de hoje não conhece cargas, então os volumes de cada uma e o total
 * do embarque vão nas observações ("Carga 1: Válvulas · 10 volumes · ...").
 */
export function cargoVolumeBrief(
  cargos: readonly { product: string; volumes: readonly VolumeLine[] }[],
): string[] {
  const lines = cargos.map((cargo, index) => {
    const name = cargo.product.trim() || 'sem descrição';
    return `Carga ${index + 1}: ${name} · ${formatVolumeTotals(cargoVolumeTotals(cargo.volumes))}`;
  });
  if (cargos.length > 1) {
    lines.push(
      `Total do embarque: ${formatVolumeTotals(shipmentVolumeTotals(cargos.map((cargo) => cargo.volumes)))}`,
    );
  }
  return lines;
}
