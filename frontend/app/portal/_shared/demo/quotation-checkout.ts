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
// - `deadlinePhrase`: o prazo dos passos ③ e ④ como frase ("sex, 11/12 às 18h").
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
 * O prazo de resposta como frase, A MESMA nos passos ③ e ④:
 * "2026-12-11T18:00" -> "sex, 11/12 às 18h"; "…T18:30" -> "sex, 11/12 às 18h30".
 *
 * Duas grafias de entrada, e só duas:
 * - a do `datetime-local`, sem fuso ("2026-12-11T18:00"): a hora que o cliente
 *   escolheu, lida como está, NUNCA convertida;
 * - um instante absoluto, com `Z` ou deslocamento ("2026-12-11T21:00:00.000Z",
 *   como o payload devolve): vira a hora local do navegador.
 *
 * Em 09/12/2026 o ④ mostrava "às 21h" para o "às 18h" do ③ (navegador em
 * America/Sao_Paulo): lia o prazo do snapshot da revisão, que o normaliza para
 * UTC SEM o `Z` (`quotation-form-snapshot.ts::canonical`), e esta função tomava
 * aquilo por hora local. Os dois passos agora passam o MESMO valor (o do
 * campo); não alimente esta função com o prazo do snapshot. Vazio ou inválido
 * -> `null`.
 */
export function deadlinePhrase(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(raw);
  if (!match) return null;
  const [, y, mo, d, h, mi, zone] = match;
  if (zone) {
    const at = new Date(raw);
    if (!Number.isFinite(at.getTime())) return null;
    return phrase(at.getDay(), at.getDate(), at.getMonth() + 1, at.getHours(), at.getMinutes());
  }
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (date.getUTCDate() !== Number(d) || Number(h) > 23 || Number(mi) > 59) return null;
  return phrase(date.getUTCDay(), Number(d), Number(mo), Number(h), Number(mi));
}

function phrase(weekday: number, day: number, month: number, hour: number, minute: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${WEEKDAYS[weekday]}, ${pad(day)}/${pad(month)} às ${hour}h${minute === 0 ? '' : pad(minute)}`;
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

/**
 * As perguntas que o ② já fez nesta visita: as pendentes de agora somadas às
 * que já foram respondidas. Só cresce — uma pergunta respondida continua
 * contando, e uma que aparece depois (o número UN de quem marcou "perigosa")
 * entra no total. Devolve o MESMO conjunto quando nada mudou.
 */
export function askedQuestions(previous: ReadonlySet<string>, pending: readonly string[]): ReadonlySet<string> {
  if (pending.every((field) => previous.has(field))) return previous;
  return new Set([...Array.from(previous), ...pending]);
}

/**
 * O rodapé do ②: um progresso que anda, no lugar de "Faltam N" parado.
 * "2 de 5 respondidas"; "0 de 1 respondida"; sem pendência, "Tudo certo".
 */
export function answeredProgress(asked: number, pending: number): { label: string; answered: number; total: number } {
  const total = Math.max(asked, pending);
  const answered = total - pending;
  if (pending <= 0) return { label: 'Tudo certo', answered: total, total };
  return { label: `${answered} de ${total} ${total === 1 ? 'respondida' : 'respondidas'}`, answered, total };
}
