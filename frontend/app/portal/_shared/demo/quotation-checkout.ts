// Leituras curtas da Nova Cotação em passos (refino de 09/12/2026).
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// Três coisas que a tela precisa dizer numa linha, e que por isso não podem
// errar em silêncio:
//
// - `quotationSummaryLine`: o topo do recibo do passo ④ ("Marítimo LCL ·
//   Shanghai → Santos · FOB · chegada até 08/01/2027"). Parte ausente SOME da
//   linha em vez de virar "não informado": a linha resume, quem detalha são as
//   seções abaixo dela.
// - `deadlinePhrase`: o prazo do passo ③ como frase ("qui, 11/12 às 18h").
// - `visibleQuestions`: quais perguntas pendentes o topo do passo ② mostra.
//   A lista é a dos hardblocks, MAIS a pergunta que o cliente está digitando:
//   uma resposta de texto fica completa na primeira letra, e a pergunta não
//   pode sumir debaixo do cursor.

/** Mesmo formato do snapshot do formulário (`quotation-form-snapshot.ts`). */
type Snapshot = Record<string, string | string[] | undefined>;

const MODAL_LABELS: Record<string, string> = {
  MARITIMO: 'Marítimo',
  AEREO: 'Aéreo',
  RODOVIARIO: 'Rodoviário',
};

const SHIPMENT_LABELS: Record<string, string> = {
  FCL: 'FCL',
  LCL: 'LCL',
  BREAK_BULK: 'Break Bulk',
};

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value.find((item) => item && item.trim()) ?? '').trim();
  return (value ?? '').trim();
}

/** "Shanghai, China (CNSHA)" -> "Shanghai"; "GRU - Guarulhos" fica como está. */
export function placeName(value: string): string {
  const name = value.split(',')[0].trim();
  return name || value.trim();
}

/** "2027-01-08" -> "08/01/2027"; qualquer outra coisa volta como veio. */
export function brDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function quotationSummaryLine(snapshot: Snapshot): string {
  const parts: string[] = [];

  const modal = MODAL_LABELS[first(snapshot.modal)] ?? '';
  const shipment = SHIPMENT_LABELS[first(snapshot.tipo_embarque)] ?? '';
  const transport = [modal, modal === 'Marítimo' ? shipment : ''].filter(Boolean).join(' ');
  if (transport) parts.push(transport);

  const origin = first(snapshot.porto_embarque) || first(snapshot.aeroporto_embarque) || first(snapshot.origin);
  const agentsPickDestination =
    first(snapshot.agente_define_porto_destino) === 'true' ||
    first(snapshot.agente_define_aeroporto_destino) === 'true';
  const destination =
    first(snapshot.porto_destino) ||
    first(snapshot.aeroporto_destino) ||
    (agentsPickDestination ? 'destino a definir' : '');
  if (origin || destination) {
    parts.push(
      [origin ? placeName(origin) : 'origem a definir', destination ? placeName(destination) : 'destino a definir'].join(' → '),
    );
  }

  const incoterm = first(snapshot.incoterm).toUpperCase();
  if (incoterm) parts.push(incoterm);

  const arrival = first(snapshot.data_limite_necessidade);
  if (arrival) parts.push(`chegada até ${brDate(arrival)}`);

  return parts.join(' · ');
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/**
 * "2026-12-11T18:00" -> "qui, 11/12 às 18h"; "…T18:30" -> "qui, 11/12 às 18h30".
 * O valor é o do `datetime-local`, sem fuso: lido como a hora local que o
 * cliente escolheu, nunca convertido. Vazio ou inválido -> `null`.
 */
export function deadlinePhrase(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((value ?? '').trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (date.getUTCDate() !== Number(d)) return null;
  const hour = `${Number(h)}h${mi === '00' ? '' : mi}`;
  return `${WEEKDAYS[date.getUTCDay()]}, ${d}/${mo} às ${hour}`;
}

/**
 * As perguntas do topo do passo ②, por campo.
 *
 * `blocks` são os campos pendentes agora, na ordem do formulário; `previous`
 * é o que estava na tela; `held` são as perguntas que o cliente está
 * respondendo (foco num campo de texto). Uma pergunta segurada continua no
 * mesmo lugar em que estava, mesmo já respondida; solta, ela some.
 */
export function visibleQuestions(
  blocks: readonly string[],
  previous: readonly string[],
  held: ReadonlySet<string>,
): string[] {
  const out = [...blocks];
  previous.forEach((field, index) => {
    if (out.includes(field) || !held.has(field)) return;
    let at = 0;
    for (let j = index - 1; j >= 0; j -= 1) {
      const k = out.indexOf(previous[j]);
      if (k !== -1) {
        at = k + 1;
        break;
      }
    }
    out.splice(at, 0, field);
  });
  return out;
}

/** "Faltam 3", "Falta 1", "Tudo certo". */
export function pendingCountLabel(count: number): string {
  if (count <= 0) return 'Tudo certo';
  return count === 1 ? 'Falta 1' : `Faltam ${count}`;
}
