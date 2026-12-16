// Os quatro passos da Nova Cotação do portal (checkout, 09/12/2026).
//
// PURE, sem o alias `@/`: roda sob `npm run test:unit`.
//
// Documentos -> Dados da carga -> Agentes e prazo -> Revisar e enviar.
//
// TRÊS REGRAS, e todas moram aqui, não no componente:
//
// 1. A barra só leva PARA TRÁS. O cliente volta a qualquer passo anterior ao
//    atual clicando nela; nunca pula para a frente. Avançar é sempre o botão
//    "Continuar" do passo, que é onde a checagem acontece.
// 2. "Dados da carga" não deixa passar com pendência. A lista de pendências é a
//    dos hardblocks (`quotation-hardblocks.ts`); este módulo recebe só a
//    CONTAGEM, para não existir uma segunda lista de obrigatórios.
// 3. Depois que o cliente chegou ao checkout uma vez, "Continuar" num passo
//    anterior o devolve ao checkout. É o que faz o "Editar" de cada bloco do
//    passo 4 funcionar como ida e volta, e não como recomeço do fluxo.
//
// O envio passa por `guardSubmit`: se por algum motivo o hardblock acusar
// pendência no checkout, o cliente volta ao passo 2 com a lista, em vez de ver
// um erro no passo 4.

export const QUOTATION_STEPS = [
  'documentos',
  'dados',
  'agentes',
  'revisar',
] as const;

export type QuotationStep = (typeof QUOTATION_STEPS)[number];

export const QUOTATION_STEP_LABELS: Record<QuotationStep, string> = {
  documentos: 'Documentos',
  dados: 'Dados da carga',
  agentes: 'Agentes e prazo',
  revisar: 'Revisar e enviar',
};

export interface StepState {
  current: QuotationStep;
  /** O cliente já chegou ao checkout pelo menos uma vez. */
  reviewReached: boolean;
}

export const INITIAL_STEP_STATE: StepState = {
  current: 'documentos',
  reviewReached: false,
};

export function stepIndex(step: QuotationStep): number {
  return QUOTATION_STEPS.indexOf(step);
}

/** Um passo da barra é clicável só se vier ANTES do atual. */
export function canNavigateTo(state: StepState, step: QuotationStep): boolean {
  return stepIndex(step) < stepIndex(state.current);
}

/** Passo já percorrido: a barra o mostra como concluído. */
export function isStepDone(state: StepState, step: QuotationStep): boolean {
  if (step === state.current) return false;
  return state.reviewReached || stepIndex(step) < stepIndex(state.current);
}

/** Clique na barra. Para a frente, nada acontece. */
export function navigateTo(state: StepState, step: QuotationStep): StepState {
  return canNavigateTo(state, step) ? { ...state, current: step } : state;
}

export type AdvanceResult =
  | { ok: true; state: StepState }
  | { ok: false; state: StepState; reason: 'pendencias' };

/**
 * "Continuar" do passo atual. `pendingCount` é o tamanho da lista de
 * hardblocks; só pesa no passo "dados".
 */
export function advance(state: StepState, pendingCount: number): AdvanceResult {
  if (state.current === 'dados' && pendingCount > 0) {
    return { ok: false, state, reason: 'pendencias' };
  }
  if (state.current === 'revisar') return { ok: true, state };
  const next = state.reviewReached
    ? 'revisar'
    : QUOTATION_STEPS[stepIndex(state.current) + 1];
  return {
    ok: true,
    state: { current: next, reviewReached: state.reviewReached || next === 'revisar' },
  };
}

/**
 * Os blocos do checkout, na ordem do recibo, e o passo que cada "Editar" abre
 * (16/12/2026: "Datas e seguro" num bloco; Particularidades no seu).
 */
export const REVIEW_BLOCKS = [
  'rota',
  'carga',
  'datas',
  'agentes',
  'particularidades',
] as const;

export type ReviewBlock = (typeof REVIEW_BLOCKS)[number];

export const REVIEW_BLOCK_STEP: Record<ReviewBlock, QuotationStep> = {
  rota: 'dados',
  carga: 'dados',
  datas: 'dados',
  agentes: 'agentes',
  particularidades: 'dados',
};

/** "Editar" de um bloco do checkout. */
export function editBlock(state: StepState, block: ReviewBlock): StepState {
  return { ...state, current: REVIEW_BLOCK_STEP[block] };
}

/**
 * "Enviar solicitação". Com pendência, o cliente volta para "dados" — o
 * checkout nunca mostra erro de dado.
 */
export function guardSubmit(
  state: StepState,
  pendingCount: number,
): { ok: true } | { ok: false; state: StepState } {
  if (pendingCount > 0) return { ok: false, state: { ...state, current: 'dados' } };
  return { ok: true };
}
