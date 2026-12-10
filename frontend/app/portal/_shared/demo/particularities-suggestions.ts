// Sugestões a partir do texto de "Particularidades" (Nova Cotação, passo 2).
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// HIPÓTESE PARA TESTAR COM O CLIENTE, não regra de produto. O cliente escreve
// em Particularidades coisas que têm campo próprio ("precisamos receber até
// 08/01/2027", "não é perigosa", "temos seguro próprio") e o campo fica vazio.
// Aqui, uma regra simples por palavras-chave propõe o campo; a tela mostra
// "Usar" e "Ignorar". NUNCA preenche sozinha: o cliente decide.
//
// Três detectores, cada um conservador de propósito. Na dúvida não sugere: uma
// sugestão errada ensina o cliente a ignorar todas.

export type SuggestionField =
  | 'data_limite_necessidade'
  | 'carga_perigosa'
  | 'insurance_required';

export interface ParticularitySuggestion {
  /** Estável por campo + valor: é a chave do "Ignorar". */
  id: string;
  field: SuggestionField;
  /** No código do formulário (`2027-01-08`, `NAO`, `false`). */
  value: string;
  /** A pergunta que a tela mostra. */
  question: string;
  /** O texto do botão de aceitar, quando "Usar" não basta. */
  acceptLabel?: string;
}

/** O que o formulário já tem, para não sugerir o que já está marcado. */
export type CurrentValues = Partial<Record<SuggestionField, string | undefined>>;

/** Minúsculas e sem acento: "Não É" e "nao e" são a mesma frase. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Frases: data com barra não quebra, ponto final e quebra de linha sim. */
function sentences(text: string): string[] {
  return text
    .split(/(?<!\d)[.;!?\n]+|[.;!?\n]+(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const ARRIVAL_WORDS = /\b(receber|recebimento|chegada|chegar|chegue|entrega|entregue)\b/;
const DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/;

function isoDate(day: number, month: number, year: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function arrivalSuggestion(text: string): ParticularitySuggestion | null {
  for (const sentence of sentences(normalize(text))) {
    if (!ARRIVAL_WORDS.test(sentence)) continue;
    const match = sentence.match(DATE);
    if (!match) continue;
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
    const iso = isoDate(day, month, year);
    if (!iso) continue;
    const shown = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    return {
      id: `data_limite_necessidade:${iso}`,
      field: 'data_limite_necessidade',
      value: iso,
      question: `Usar ${shown} como data de chegada exigida?`,
    };
  }
  return null;
}

// "não é perigosa", "nao perigosa", "carga não-perigosa", "sem carga perigosa",
// "não é carga perigosa". A negação precisa estar colada: "não sabemos se é
// perigosa" não sugere nada.
const NOT_DANGEROUS =
  /\b(nao\s+(e\s+)?(uma\s+)?(carga\s+)?-?\s*perigosa|nao-perigosa|sem\s+carga\s+perigosa|nao\s+(e\s+)?(carga\s+)?(imo|haz(ardous)?))\b/;

function dangerousSuggestion(text: string): ParticularitySuggestion | null {
  if (!NOT_DANGEROUS.test(normalize(text))) return null;
  return {
    id: 'carga_perigosa:NAO',
    field: 'carga_perigosa',
    value: 'NAO',
    question: 'Marcar carga perigosa: Não?',
  };
}

const OWN_INSURANCE =
  /\b(seguro\s+proprio|temos\s+seguro|ja\s+temos\s+seguro|nao\s+(precisa|precisamos|contratar|contratem)\s+(de\s+)?seguro|sem\s+seguro)\b/;

function insuranceSuggestion(text: string): ParticularitySuggestion | null {
  if (!OWN_INSURANCE.test(normalize(text))) return null;
  return {
    id: 'insurance_required:false',
    field: 'insurance_required',
    value: 'false',
    // Diz o que o cliente escreveu e o que vai acontecer, sem exigir que ele
    // traduza "seguro próprio" para a resposta da pergunta (10/12/2026).
    question: 'Você escreveu que tem seguro próprio. Responder “Não” ao seguro do agente de cargas?',
    acceptLabel: 'Sim, responder Não',
  };
}

/**
 * As sugestões para o texto, na ordem dos campos na tela. Some a que já está
 * marcada com o mesmo valor e a que o cliente ignorou.
 */
export function suggestFromParticularities(
  text: string | null | undefined,
  current: CurrentValues = {},
  ignored: ReadonlySet<string> = new Set(),
): ParticularitySuggestion[] {
  if (!text || !text.trim()) return [];
  return [arrivalSuggestion(text), dangerousSuggestion(text), insuranceSuggestion(text)]
    .filter((s): s is ParticularitySuggestion => s !== null)
    .filter((s) => (current[s.field] ?? '') !== s.value)
    .filter((s) => !ignored.has(s.id));
}

/** O valor sugerido, como o cliente o lê: "08/01/2027" ou "Não". */
export function suggestionValueLabel(suggestion: ParticularitySuggestion): string {
  if (suggestion.field === 'data_limite_necessidade') {
    const [y, m, d] = suggestion.value.split('-');
    return `${d}/${m}/${y}`;
  }
  return 'Não';
}

/**
 * Como o recibo do passo ④ oferece a sugestão num campo vazio: "usar
 * 08/01/2027?" ou "usar “Não”?" (perigosa); o seguro diz de onde veio o Não:
 * "Responder “Não” (seguro próprio)?". O texto curto é o
 * VALOR, não a pergunta do ②: ao lado do rótulo do campo, a pergunta inteira
 * repetiria o nome dele.
 */
export function reviewOfferLabel(suggestion: ParticularitySuggestion): string {
  if (suggestion.field === 'insurance_required') return 'Responder “Não” (seguro próprio)?';
  const value = suggestionValueLabel(suggestion);
  return suggestion.field === 'data_limite_necessidade' ? `usar ${value}?` : `usar “${value}”?`;
}

/**
 * Uma decisão, um lugar (polish de 09/12/2026). Quando a sugestão é do MESMO
 * campo de uma pergunta pendente do topo do ② ("A carga é perigosa?" e
 * "Marcar carga perigosa: Não?"), ela é oferecida DENTRO da pergunta e sai do
 * bloco "Encontramos no seu texto"; as duas juntas pediam a mesma resposta em
 * dois lugares. Usar a sugestão responde a pergunta.
 */
export function splitSuggestionsByQuestion<T extends { field: string }>(
  suggestions: readonly T[],
  pendingFields: ReadonlySet<string>,
): { inQuestion: Map<string, T>; inBlock: T[] } {
  const inQuestion = new Map<string, T>();
  const inBlock: T[] = [];
  for (const suggestion of suggestions) {
    if (pendingFields.has(suggestion.field)) inQuestion.set(suggestion.field, suggestion);
    else inBlock.push(suggestion);
  }
  return { inQuestion, inBlock };
}

/**
 * O que o cliente ignorou, preso ao texto de Particularidades em que ignorou.
 *
 * Mora no FLUXO, não no formulário: o ② ignora e o ④ precisa saber, e o
 * formulário é remontado quando o ④ aplica uma sugestão. Sem isso, uma
 * sugestão ignorada no ② voltava como oferta no recibo.
 *
 * Editar Particularidades ZERA a lista: o texto novo é outra leitura, e as
 * sugestões dele são recalculadas do zero. `null` = nada ignorado.
 */
export interface IgnoredSuggestions {
  /** O texto de Particularidades quando a lista começou (aparado). */
  text: string;
  ids: readonly string[];
}

function sameText(state: IgnoredSuggestions, text: string | null | undefined): boolean {
  return state.text === (text ?? '').trim();
}

/** Os ids ignorados que valem para este texto; texto editado -> nenhum. */
export function ignoredFor(
  state: IgnoredSuggestions | null,
  text: string | null | undefined,
): ReadonlySet<string> {
  return state && sameText(state, text) ? new Set(state.ids) : new Set();
}

/** Ignora uma sugestão. Se o texto mudou desde a última, a lista recomeça. */
export function ignoreSuggestion(
  state: IgnoredSuggestions | null,
  text: string | null | undefined,
  id: string,
): IgnoredSuggestions {
  const base = state && sameText(state, text) ? state.ids : [];
  return { text: (text ?? '').trim(), ids: base.includes(id) ? base : [...base, id] };
}

/**
 * Chamada a cada mudança de Particularidades: texto editado zera a lista (e
 * ela não volta se o cliente desfizer a edição). Mesmo texto: nada muda.
 */
export function reconcileIgnored(
  state: IgnoredSuggestions | null,
  text: string | null | undefined,
): IgnoredSuggestions | null {
  return state && !sameText(state, text) ? null : state;
}
