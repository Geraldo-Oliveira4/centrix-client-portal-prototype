// A leitura simulada dos documentos da cotação (Nova Cotação, passo 1).
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// NÃO HÁ OCR AQUI, e no protótipo não há extração de verdade (a extração por
// IA é fronteira mockada — ver o CLAUDE.md da raiz). Mesmo arranjo de
// `shipment-po-read.ts`: os NOMES dos arquivos viram um conjunto fixo de
// campos, para a demonstração mostrar o passo 2 com o que "a IA leu" marcado e
// com pendências de verdade para o cliente resolver. Mesmo arquivo, mesmo
// resultado, sempre.
//
// O que a leitura deixa em branco é escolha, não descuido: empilhável,
// tombável, destino e PO ficam pendentes para o passo 2 abrir com "Faltam N
// itens", e o texto de Particularidades traz três frases que têm campo próprio
// (data de chegada, carga perigosa, seguro) — é o caso que as sugestões
// existem para resolver. Tudo fictício.

/** Quanto tempo a barra de leitura leva, em milissegundos. */
export const DOCUMENT_READ_DURATION_MS = 1800;

export interface DocumentReadResult {
  /** Valores no código do formulário (`MARITIMO`, `FOB`, ...). */
  values: Record<string, string | string[]>;
  /** Os campos que a leitura preencheu, para a marca "lido do documento". */
  fields: string[];
  /** Os arquivos que foram lidos, para a tela dizer de onde veio. */
  sources: string[];
}

const READ_VALUES: Record<string, string | string[]> = {
  tipo_cotacao: 'REAL',
  service_type: 'IMPORTACAO',
  modal: 'MARITIMO',
  tipo_embarque: 'LCL',
  incoterm: 'FOB',
  price_or_performance: 'PRECO',
  porto_embarque: 'Shanghai, China (CNSHA)',
  product: 'Válvulas industriais de aço inox',
  observations:
    'Precisamos receber a carga até 08/01/2027. A carga não é perigosa. Temos seguro próprio, não precisa contratar.',
};

/**
 * Lê os documentos enviados. Sem arquivo, não há leitura: devolve vazio, e o
 * passo 2 abre em branco como no preenchimento manual.
 */
export function readQuotationDocuments(fileNames: string[]): DocumentReadResult {
  const sources = fileNames.filter((name) => name.trim().length > 0);
  if (sources.length === 0) return { values: {}, fields: [], sources: [] };
  return {
    values: { ...READ_VALUES },
    fields: Object.keys(READ_VALUES),
    sources,
  };
}
