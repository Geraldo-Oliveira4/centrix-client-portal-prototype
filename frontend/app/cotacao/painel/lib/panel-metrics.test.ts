import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { PanelQuotation } from '../../../../types/quotation-panel.ts';
import {
  activeFilterCount,
  applyFilters,
  applyRankingClick,
  assertivenessApplies,
  clearFilters,
  EMPTY_FILTERS,
  filterChips,
  filterOptions,
  goalApplies,
  closedInMonth,
  effectiveAssertivenessScope,
  formatShortDateTime,
  homologatedShare,
  homologationKnown,
  quotationTimeline,
  HOMOLOGATION_MISSING_NOTE,
  isPanelEmpty,
  setHomologatedFilter,
  isRankingActive,
  removeFilterValue,
  toggleFilterValue,
  addBusinessHours,
  assertiveness,
  assertivenessView,
  brtDay,
  DEFAULT_SLA_HOURS,
  hoursBetween,
  lossReasonKey,
  lostInPeriod,
  businessHoursBetween,
  closedInPeriod,
  countryKey,
  formatDateTime,
  formatHours,
  formatRate,
  goalAttainment,
  agentKey,
  modalKey,
  monthlyClosed,
  parseGoals,
  periodGoal,
  rankBy,
  resolvePeriod,
  searchClosed,
  slaSummary,
  sortClosed,
} from './panel-metrics.ts';

let seq = 0;
function q(over: Partial<PanelQuotation>): PanelQuotation {
  seq += 1;
  return {
    id: 'q' + seq,
    reference: 'COT-2026-' + String(seq).padStart(4, '0'),
    client: 'Cliente Teste',
    origin: 'Shanghai',
    destination: 'Santos',
    country: 'China',
    modal: 'MARITIMO_FCL',
    state: 'FECHADA',
    requestedAt: '2026-11-02T12:00:00.000Z',
    rfqSentAt: '2026-11-02T14:00:00.000Z',
    sentToClientAt: '2026-11-03T10:00:00.000Z',
    closedAt: '2026-11-10T15:00:00.000Z',
    winnerAgent: 'Alpha Cargo',
    winnerHomologated: true,
    leadAgent: 'Alpha Cargo',
    leadAgentHomologated: true,
    lostAt: null,
    lossReason: null,
    valueBrl: 10000,
    analyst: 'Ana Exemplo',
    source: 'FREITAS',
    ...over,
  };
}

const TODAY = '2026-12-10';

// --- Filtro de período -----------------------------------------------------

test('presets de período terminam hoje e começam onde o nome diz', () => {
  assert.deepEqual(resolvePeriod('mes', TODAY), {
    from: '2026-12-01',
    to: TODAY,
  });
  assert.deepEqual(resolvePeriod('3m', TODAY), {
    from: '2026-10-01',
    to: TODAY,
  });
  assert.deepEqual(resolvePeriod('3m', '2027-01-15'), {
    from: '2026-11-01',
    to: '2027-01-15',
  });
  assert.deepEqual(resolvePeriod('ano', TODAY), {
    from: '2026-01-01',
    to: TODAY,
  });
});

test('personalizado: troca de/até invertidos e cai em "este mês" se inválido', () => {
  assert.deepEqual(
    resolvePeriod('personalizado', TODAY, {
      from: '2026-05-31',
      to: '2026-03-01',
    }),
    { from: '2026-03-01', to: '2026-05-31' },
  );
  assert.deepEqual(
    resolvePeriod('personalizado', TODAY, {
      from: '2026-02-30',
      to: '2026-03-01',
    }),
    { from: '2026-12-01', to: TODAY },
  );
  assert.deepEqual(resolvePeriod('personalizado', TODAY, {}), {
    from: '2026-12-01',
    to: TODAY,
  });
});

test('fechamento conta pelo dia de Brasília, não pelo dia UTC', () => {
  // 31/10 às 22h em Brasília = 01/11 01h UTC
  const late = q({ closedAt: '2026-11-01T01:00:00.000Z' });
  assert.equal(brtDay(late.closedAt!), '2026-10-31');
  const oct = { from: '2026-10-01', to: '2026-10-31' };
  assert.equal(closedInPeriod([late], oct).length, 1);
  assert.equal(
    closedInPeriod([late], { from: '2026-11-01', to: '2026-11-30' }).length,
    0,
  );
});

test('só FECHADA entra nas fechadas do período, com as duas pontas inclusivas', () => {
  const rows = [
    q({ closedAt: '2026-11-01T12:00:00.000Z' }),
    q({ closedAt: '2026-11-30T20:00:00.000Z' }),
    q({ state: 'DECLINADA', closedAt: null }),
    q({ state: 'ENVIADA_CLIENTE', closedAt: null }),
  ];
  assert.equal(
    closedInPeriod(rows, { from: '2026-11-01', to: '2026-11-30' }).length,
    2,
  );
});

// --- Agrupamento por mês e meta ----------------------------------------------

test('gráfico mensal: período num ano mostra os 12 meses, com o período destacado', () => {
  const rows = [
    q({ closedAt: '2026-03-10T12:00:00.000Z' }),
    q({ closedAt: '2026-11-05T12:00:00.000Z' }),
    q({ closedAt: '2026-11-25T12:00:00.000Z' }),
  ];
  const bars = monthlyClosed(
    rows,
    { from: '2026-11-01', to: '2026-11-30' },
    { '2026-11': 4 },
    TODAY,
  );
  assert.equal(bars.length, 12);
  assert.equal(bars[0].label, 'jan');
  const nov = bars[10];
  assert.deepEqual(
    { count: nov.count, goal: nov.goal, inPeriod: nov.inPeriod },
    { count: 2, goal: 4, inPeriod: true },
  );
  // Março fora do período continua contado, como contexto esmaecido.
  assert.deepEqual(
    { count: bars[2].count, inPeriod: bars[2].inPeriod },
    { count: 1, inPeriod: false },
  );
  assert.equal(bars[11].future, false); // dezembro é o mês corrente
  assert.equal(bars[2].goal, null); // sem meta: null, não 0
});

test('gráfico mensal: mês tocado pelo período conta só os dias do período', () => {
  const rows = [
    q({ closedAt: '2026-11-05T12:00:00.000Z' }),
    q({ closedAt: '2026-11-25T12:00:00.000Z' }),
  ];
  const bars = monthlyClosed(
    rows,
    { from: '2026-11-20', to: '2026-12-10' },
    {},
    TODAY,
  );
  assert.equal(bars[10].count, 1);
});

test('gráfico mensal: período que cruza anos mostra só os meses dele', () => {
  const bars = monthlyClosed(
    [],
    { from: '2025-11-15', to: '2026-02-10' },
    {},
    '2026-02-10',
  );
  assert.deepEqual(
    bars.map((b) => b.label),
    ['nov/25', 'dez/25', 'jan/26', 'fev/26'],
  );
  assert.ok(bars.every((b) => b.inPeriod && !b.future));
});

test('meta do período soma os meses tocados, inteiros; sem meta é null', () => {
  const goals = { '2026-10': 20, '2026-11': 25, '2026-12': 30 };
  assert.equal(periodGoal(goals, { from: '2026-10-01', to: '2026-12-10' }), 75);
  assert.equal(periodGoal(goals, { from: '2026-12-01', to: '2026-12-10' }), 30);
  assert.equal(periodGoal({}, { from: '2026-12-01', to: '2026-12-10' }), null);
  assert.equal(
    periodGoal({ '2026-12': 0 }, { from: '2026-12-01', to: '2026-12-10' }),
    null,
  );
});

test('% da meta: fração simples, pode passar de 100%, e sem meta vira "—"', () => {
  assert.equal(goalAttainment(15, 20), 0.75);
  assert.equal(formatRate(goalAttainment(30, 20)), '150%');
  assert.equal(goalAttainment(15, null), null);
  assert.equal(formatRate(goalAttainment(15, 0)), '—');
});

test('metas guardadas: descarta chave e valor inválidos', () => {
  assert.deepEqual(
    parseGoals(
      '{"2026-11":20,"2026-13":5,"x":3,"2026-12":-1,"2026-10":"9","2026-09":12.6}',
    ),
    {
      '2026-11': 20,
      '2026-09': 13,
    },
  );
  assert.deepEqual(parseGoals('não é json'), {});
  assert.deepEqual(parseGoals('[1,2]'), {});
  assert.deepEqual(parseGoals(null), {});
});

// --- Rankings ----------------------------------------------------------------

test('ranking: maior primeiro, empate alfabético, top N e sem balde de ausentes', () => {
  const rows = [
    q({ winnerAgent: 'Gamma Logistics' }),
    q({ winnerAgent: 'Beta Shipping' }),
    q({ winnerAgent: 'Gamma Logistics' }),
    q({ winnerAgent: 'Alpha Cargo' }),
    q({ winnerAgent: null }),
    q({ winnerAgent: '  ' }),
  ];
  const r = rankBy(rows, agentKey);
  assert.deepEqual(r.items, [
    { label: 'Gamma Logistics', count: 2 },
    { label: 'Alpha Cargo', count: 1 },
    { label: 'Beta Shipping', count: 1 },
  ]);
  assert.equal(r.missing, 2);
  assert.equal(rankBy(rows, agentKey, 1).items.length, 1);
});

test('ranking de modal separa FCL e LCL; ranking de país usa a procedência', () => {
  const rows = [
    q({ modal: 'MARITIMO_FCL', country: 'China' }),
    q({ modal: 'MARITIMO_LCL', country: 'Alemanha' }),
    q({ modal: 'MARITIMO_LCL', country: 'China' }),
    q({ modal: 'RODOVIARIO', country: null }),
  ];
  assert.deepEqual(rankBy(rows, modalKey).items[0], {
    label: 'Marítimo LCL',
    count: 2,
  });
  assert.deepEqual(
    rankBy(rows, modalKey).items.map((i) => i.label),
    ['Marítimo LCL', 'Marítimo FCL', 'Rodoviário'],
  );
  const countries = rankBy(rows, countryKey);
  assert.deepEqual(countries.items[0], { label: 'China', count: 2 });
  assert.equal(countries.missing, 1);
});

// --- Assertividade -------------------------------------------------------------

const NOV = { from: '2026-11-01', to: '2026-11-30' };

test('assertividade: fechadas no período ÷ com RFQ enviada no período (D036)', () => {
  const rows = [
    // RFQ e fechamento no período, homologado
    q({ rfqSentAt: '2026-11-03T12:00:00.000Z' }),
    // RFQ e fechamento no período, NÃO homologado
    q({
      rfqSentAt: '2026-11-04T12:00:00.000Z',
      winnerAgent: 'Theta Freight',
      winnerHomologated: false,
    }),
    // RFQ no período, ainda com o cliente
    q({
      rfqSentAt: '2026-11-05T12:00:00.000Z',
      state: 'ENVIADA_CLIENTE',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
    }),
    // RFQ no período e perdida
    q({
      rfqSentAt: '2026-11-06T12:00:00.000Z',
      state: 'DECLINADA',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
      lostAt: '2026-11-09T12:00:00.000Z',
      lossReason: 'Preço acima da concorrência',
    }),
    // RFQ no período, ainda cotando: NUNCA foi enviada ao cliente, mas conta
    // no denominador (a base agora é a RFQ, não o envio ao cliente)
    q({
      rfqSentAt: '2026-11-20T12:00:00.000Z',
      sentToClientAt: null,
      state: 'COTANDO',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
    }),
    // RFQ em outubro, fechada em novembro: conta só no numerador
    q({
      requestedAt: '2026-10-28T11:00:00.000Z',
      rfqSentAt: '2026-10-28T12:00:00.000Z',
      sentToClientAt: '2026-10-29T12:00:00.000Z',
      closedAt: '2026-11-02T15:00:00.000Z',
    }),
    // RFQ em novembro, fechada em dezembro: conta só no denominador
    q({
      rfqSentAt: '2026-11-27T12:00:00.000Z',
      sentToClientAt: '2026-11-27T18:00:00.000Z',
      closedAt: '2026-12-02T15:00:00.000Z',
    }),
    // RFQ ainda não enviada: não entra em lugar nenhum
    q({
      rfqSentAt: null,
      sentToClientAt: null,
      state: 'AGUARDANDO_DADOS',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
    }),
  ];
  const r = assertiveness(rows, NOV);
  assert.deepEqual(r, {
    rfqSent: 6,
    closedAll: 3,
    closedHomologated: 2,
    rateAll: 0.5,
    rateHomologated: 2 / 6,
  });
  assert.deepEqual(assertivenessView(r, 'todos'), {
    closed: 3,
    rate: 0.5,
    missingHomologation: false,
  });
  assert.deepEqual(assertivenessView(r, 'homologados'), {
    closed: 2,
    rate: 2 / 6,
    missingHomologation: false,
  });
  assert.equal(formatRate(r.rateHomologated), '33%');
});

test('assertividade: a data do envio ao cliente não decide nada', () => {
  // RFQ em novembro, cotação enviada ao cliente em dezembro: é de novembro.
  const r = assertiveness(
    [
      q({
        rfqSentAt: '2026-11-30T20:00:00.000Z',
        sentToClientAt: '2026-12-01T15:00:00.000Z',
        closedAt: '2026-12-05T15:00:00.000Z',
      }),
    ],
    NOV,
  );
  assert.equal(r.rfqSent, 1);
  assert.equal(r.closedAll, 0);
  // RFQ pelo dia de Brasília: 01/12 às 01h UTC ainda é 30/11 em Brasília.
  const brt = assertiveness(
    [
      q({
        rfqSentAt: '2026-12-01T01:00:00.000Z',
        closedAt: null,
        state: 'COTANDO',
      }),
    ],
    NOV,
  );
  assert.equal(brt.rfqSent, 1);
});

test('assertividade: fechadas não são filtradas pelas RFQs do período e a taxa passa de 100%', () => {
  // Semana curta: 2 RFQs na semana, 3 fechamentos na semana (de RFQs antigas).
  const WEEK = { from: '2026-11-23', to: '2026-11-27' };
  const rows = [
    q({
      rfqSentAt: '2026-11-24T12:00:00.000Z',
      closedAt: null,
      state: 'COTANDO',
    }),
    q({
      rfqSentAt: '2026-11-25T12:00:00.000Z',
      closedAt: null,
      state: 'COTANDO',
    }),
    q({
      rfqSentAt: '2026-11-05T12:00:00.000Z',
      closedAt: '2026-11-23T15:00:00.000Z',
    }),
    q({
      rfqSentAt: '2026-11-09T12:00:00.000Z',
      closedAt: '2026-11-24T15:00:00.000Z',
    }),
    q({
      rfqSentAt: '2026-11-10T12:00:00.000Z',
      closedAt: '2026-11-26T15:00:00.000Z',
    }),
  ];
  const r = assertiveness(rows, WEEK);
  assert.equal(r.rfqSent, 2);
  assert.equal(r.closedAll, 3);
  assert.equal(r.rateAll, 1.5);
  assert.equal(formatRate(r.rateAll), '150%');
});

test('assertividade: as duas visões têm o mesmo denominador; homologados nunca passa de todos', () => {
  const rows = [
    q({ winnerHomologated: false }),
    q({ winnerHomologated: true }),
  ];
  const r = assertiveness(rows, NOV);
  assert.equal(r.rfqSent, 2);
  assert.ok(r.rateHomologated! <= r.rateAll!);
});

test('assertividade sem RFQ enviada no período: null e "—", nunca 0%', () => {
  const r = assertiveness(
    [
      q({
        rfqSentAt: null,
        sentToClientAt: null,
        closedAt: null,
        state: 'AGUARDANDO_DADOS',
      }),
    ],
    NOV,
  );
  assert.equal(r.rfqSent, 0);
  assert.equal(r.rateAll, null);
  assert.equal(r.rateHomologated, null);
  assert.equal(formatRate(r.rateAll), '—');
  // Fechamento no período sem nenhuma RFQ no período: ainda "—" (sem base).
  const onlyClosed = assertiveness(
    [q({ rfqSentAt: '2026-10-20T12:00:00.000Z' })],
    NOV,
  );
  assert.equal(onlyClosed.closedAll, 1);
  assert.equal(onlyClosed.rateAll, null);
});

// --- Motivos de não fechamento -------------------------------------------------

test('motivos: só desfechos sem fechamento no período, ranking sem balde de ausentes', () => {
  const lost = (day: string, reason: string | null) =>
    q({
      state: 'DECLINADA',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
      lostAt: `${day}T15:00:00.000Z`,
      lossReason: reason,
    });
  const rows = [
    lost('2026-11-03', 'Preço acima da concorrência'),
    lost('2026-11-04', 'Preço acima da concorrência'),
    lost('2026-11-05', 'Prazo de trânsito longo'),
    lost('2026-11-06', null),
    lost('2026-10-20', 'Prazo de trânsito longo'), // fora do período
    q({}), // fechada
  ];
  const inNov = lostInPeriod(rows, NOV);
  assert.equal(inNov.length, 4);
  const r = rankBy(inNov, lossReasonKey);
  assert.deepEqual(r.items, [
    { label: 'Preço acima da concorrência', count: 2 },
    { label: 'Prazo de trânsito longo', count: 1 },
  ]);
  assert.equal(r.missing, 1);
});

// --- SLA -----------------------------------------------------------------------

test('horas úteis: só seg–sex, 8h–18h de Brasília', () => {
  // seg 02/11/2026 09h -> 11h30 (Brasília)
  assert.equal(
    businessHoursBetween(
      '2026-11-02T09:00:00-03:00',
      '2026-11-02T11:30:00-03:00',
    ),
    2.5,
  );
  // sex 06/11 17h -> seg 09/11 09h: 1h na sexta + 1h na segunda
  assert.equal(
    businessHoursBetween(
      '2026-11-06T17:00:00-03:00',
      '2026-11-09T09:00:00-03:00',
    ),
    2,
  );
  // pedido no sábado conta a partir de segunda 8h
  assert.equal(
    businessHoursBetween(
      '2026-11-07T10:00:00-03:00',
      '2026-11-09T10:00:00-03:00',
    ),
    2,
  );
  // fora do expediente não conta; fim antes do início é 0
  assert.equal(
    businessHoursBetween(
      '2026-11-02T19:00:00-03:00',
      '2026-11-02T23:00:00-03:00',
    ),
    0,
  );
  assert.equal(
    businessHoursBetween(
      '2026-11-02T12:00:00-03:00',
      '2026-11-02T10:00:00-03:00',
    ),
    0,
  );
});

test('addBusinessHours é o inverso de businessHoursBetween', () => {
  const start = '2026-11-06T16:30:00-03:00'; // sexta
  const end = addBusinessHours(start, 3);
  assert.equal(end, new Date('2026-11-09T09:30:00-03:00').toISOString());
  assert.equal(businessHoursBetween(start, end), 3);
});

test('meta padrão de SLA: 24h corridas', () => {
  assert.equal(DEFAULT_SLA_HOURS, 24);
});

test('horas corridas: diferença simples, sem expediente; fim antes do início é 0', () => {
  assert.equal(
    hoursBetween('2026-11-06T17:00:00-03:00', '2026-11-09T09:00:00-03:00'),
    64,
  );
  assert.equal(
    hoursBetween('2026-11-02T12:00:00-03:00', '2026-11-02T10:00:00-03:00'),
    0,
  );
});

test('SLA: da RFQ ao envio ao cliente, média corrida e útil, % na meta corrida', () => {
  const rows = [
    // seg 09h -> seg 19h: 10h corridas, 9h úteis
    q({
      rfqSentAt: '2026-11-02T09:00:00-03:00',
      sentToClientAt: '2026-11-02T19:00:00-03:00',
    }),
    // seg 09h -> ter 09h: 24h corridas (no limite), 10h úteis
    q({
      rfqSentAt: '2026-11-02T09:00:00-03:00',
      sentToClientAt: '2026-11-03T09:00:00-03:00',
    }),
    // sex 17h -> seg 09h: 64h corridas, 2h úteis (fora da meta corrida)
    q({
      rfqSentAt: '2026-11-06T17:00:00-03:00',
      sentToClientAt: '2026-11-09T09:00:00-03:00',
    }),
    // RFQ enviada, cotação ainda não: pendente
    q({
      rfqSentAt: '2026-11-10T09:00:00-03:00',
      sentToClientAt: null,
      state: 'COTANDO',
      closedAt: null,
    }),
    // parou antes de ir ao cliente: nem média nem pendente
    q({
      rfqSentAt: '2026-11-10T09:00:00-03:00',
      sentToClientAt: null,
      state: 'CANCELADO',
      closedAt: null,
    }),
    // RFQ fora do período
    q({
      rfqSentAt: '2026-10-30T09:00:00-03:00',
      sentToClientAt: '2026-11-02T09:00:00-03:00',
    }),
    // sem RFQ
    q({ rfqSentAt: null, sentToClientAt: null, state: 'AGUARDANDO_DADOS' }),
  ];
  const r = slaSummary(rows, NOV, 24);
  assert.equal(r.measured, 3);
  assert.equal(r.within, 2);
  assert.equal(r.pending, 1);
  assert.equal(r.avgHours, (10 + 24 + 64) / 3);
  assert.equal(r.avgBusinessHours, (9 + 10 + 2) / 3);
  assert.equal(formatRate(r.withinRate), '67%');
  assert.equal(formatHours(r.avgBusinessHours), '7h');
});

test('SLA sem medição: null e "—"; meta configurável muda o % dentro', () => {
  const empty = slaSummary([], NOV, 24);
  assert.equal(empty.avgHours, null);
  assert.equal(empty.avgBusinessHours, null);
  assert.equal(formatHours(empty.avgHours), '—');
  assert.equal(formatRate(empty.withinRate), '—');
  const rows = [
    q({
      rfqSentAt: '2026-11-02T09:00:00-03:00',
      sentToClientAt: '2026-11-03T15:00:00-03:00', // 30h
    }),
  ];
  assert.equal(slaSummary(rows, NOV, 24).within, 0);
  assert.equal(slaSummary(rows, NOV, 36).within, 1);
});

test('formatHours: minutos, horas cheias e horas com minutos', () => {
  assert.equal(formatHours(0.5), '30 min');
  assert.equal(formatHours(3), '3h');
  assert.equal(formatHours(3.3333), '3h20');
});

// --- Lista ---------------------------------------------------------------------

test('busca ignora acento e caixa e olha cliente, rota, modal e agente', () => {
  const rows = [
    q({ client: 'Metalúrgica Exemplo' }),
    q({ origin: 'Gênova', country: 'Itália', winnerAgent: 'Delta Freight' }),
    q({ modal: 'AEREO' }),
  ];
  assert.equal(searchClosed(rows, 'metalurgica').length, 1);
  assert.equal(searchClosed(rows, 'GENOVA').length, 1);
  assert.equal(searchClosed(rows, 'delta').length, 1);
  assert.equal(searchClosed(rows, 'aéreo').length, 1);
  assert.equal(searchClosed(rows, '  ').length, 3);
});

test('ordenação por valor e data, sem mutar, com ausentes no fim', () => {
  const rows = [
    q({ valueBrl: 300, closedAt: '2026-11-03T12:00:00.000Z' }),
    q({ valueBrl: null, closedAt: '2026-11-01T12:00:00.000Z' }),
    q({ valueBrl: 100, closedAt: '2026-11-02T12:00:00.000Z' }),
  ];
  const copy = [...rows];
  assert.deepEqual(
    sortClosed(rows, 'value', 'asc').map((r) => r.valueBrl),
    [100, 300, null],
  );
  assert.deepEqual(
    sortClosed(rows, 'value', 'desc').map((r) => r.valueBrl),
    [300, 100, null],
  );
  assert.deepEqual(
    sortClosed(rows, 'closedAt', 'desc').map((r) => r.valueBrl),
    [300, 100, null],
  );
  assert.deepEqual(rows, copy);
});

test('formatDateTime mostra o horário de Brasília', () => {
  assert.equal(
    formatDateTime('2026-11-01T01:05:00.000Z'),
    '31/10/2026 às 22h05',
  );
  assert.equal(formatDateTime(null), '—');
});

// --- Filtros ---------------------------------------------------------------

function filterRows() {
  return [
    q({
      reference: 'F-1',
      client: 'Têxtil Modelo',
      modal: 'AEREO',
      winnerAgent: 'Alpha Cargo',
      analyst: 'Ana Exemplo',
      source: 'PORTAL',
      country: 'China',
    }),
    q({
      reference: 'F-2',
      client: 'Têxtil Modelo',
      modal: 'MARITIMO_FCL',
      winnerAgent: 'Beta Shipping',
      analyst: 'Ana Exemplo',
      source: 'FREITAS',
      country: 'Alemanha',
    }),
    q({
      reference: 'F-3',
      client: 'Agro Modelo',
      modal: 'AEREO',
      winnerAgent: 'Beta Shipping',
      analyst: 'Bruno Modelo',
      source: 'FREITAS',
      country: 'China',
    }),
    q({
      reference: 'F-4',
      client: 'Agro Modelo',
      modal: 'AEREO',
      state: 'COTANDO',
      closedAt: null,
      winnerAgent: null,
      valueBrl: null,
      analyst: 'Bruno Modelo',
      source: 'PORTAL',
      country: null,
    }),
  ];
}
const refs = (rows: PanelQuotation[]) => rows.map((r) => r.reference).sort();

test('sem filtro, nada sai; a mesma lista volta', () => {
  const rows = filterRows();
  assert.equal(applyFilters(rows, EMPTY_FILTERS), rows);
  assert.equal(activeFilterCount(EMPTY_FILTERS), 0);
});

test('valores da mesma dimensão se somam (OU)', () => {
  const f = { ...EMPTY_FILTERS, clients: ['Têxtil Modelo', 'Agro Modelo'] };
  assert.deepEqual(refs(applyFilters(filterRows(), f)), [
    'F-1',
    'F-2',
    'F-3',
    'F-4',
  ]);
});

test('dimensões diferentes se cruzam (E): cliente + modal + origem + analista', () => {
  let f = toggleFilterValue(EMPTY_FILTERS, 'modals', 'AEREO');
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-1', 'F-3', 'F-4']);
  f = toggleFilterValue(f, 'sources', 'PORTAL');
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-1', 'F-4']);
  f = toggleFilterValue(f, 'analysts', 'Bruno Modelo');
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-4']);
  f = toggleFilterValue(f, 'clients', 'Têxtil Modelo');
  assert.deepEqual(applyFilters(filterRows(), f), []);
  assert.equal(activeFilterCount(f), 4);
});

test('toggle liga e desliga o mesmo valor', () => {
  const on = toggleFilterValue(EMPTY_FILTERS, 'agents', 'Alpha Cargo');
  assert.deepEqual(on.agents, ['Alpha Cargo']);
  assert.deepEqual(toggleFilterValue(on, 'agents', 'Alpha Cargo').agents, []);
  assert.deepEqual(EMPTY_FILTERS.agents, [], 'não muta o original');
});

test('linha sem o campo não casa com filtro ativo naquela dimensão', () => {
  const f = { ...EMPTY_FILTERS, countries: ['China'] };
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-1', 'F-3']);
  const g = { ...EMPTY_FILTERS, agents: ['Beta Shipping'] };
  assert.ok(!applyFilters(filterRows(), g).some((r) => r.state !== 'FECHADA'));
});

test('clique no ranking: vira o filtro "só este" da dimensão; de novo, sai', () => {
  let f = applyRankingClick(EMPTY_FILTERS, 'agent', 'Beta Shipping');
  assert.deepEqual(f.agents, ['Beta Shipping']);
  assert.ok(isRankingActive(f, 'agent', 'Beta Shipping'));
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-2', 'F-3']);
  f = applyRankingClick(f, 'agent', 'Beta Shipping');
  assert.deepEqual(f.agents, []);
});

test('clique no ranking de modal grava o código, não o rótulo', () => {
  const f = applyRankingClick(EMPTY_FILTERS, 'modal', 'Aéreo');
  assert.deepEqual(f.modals, ['AEREO']);
  assert.ok(isRankingActive(f, 'modal', 'Aéreo'));
  assert.deepEqual(filterChips(f), [
    { key: 'modals', value: 'AEREO', label: 'Modal: Aéreo' },
  ]);
});

test('clique no ranking substitui a seleção múltipla da dimensão e preserva as outras', () => {
  const start = {
    ...EMPTY_FILTERS,
    modals: ['AEREO', 'MARITIMO_FCL'],
    clients: ['Têxtil Modelo'],
  };
  const f = applyRankingClick(start, 'modal', 'Marítimo FCL');
  assert.deepEqual(f.modals, ['MARITIMO_FCL']);
  assert.deepEqual(f.clients, ['Têxtil Modelo']);
});

test('país só por clique: vira chip e entra na combinação', () => {
  const f = applyRankingClick(
    { ...EMPTY_FILTERS, sources: ['FREITAS'] },
    'country',
    'China',
  );
  assert.deepEqual(refs(applyFilters(filterRows(), f)), ['F-3']);
  assert.deepEqual(
    filterChips(f).map((c) => c.label),
    ['Origem: Freitas', 'País: China'],
  );
});

test('X do chip tira só aquele valor', () => {
  const f = {
    ...EMPTY_FILTERS,
    clients: ['Têxtil Modelo', 'Agro Modelo'],
    modals: ['AEREO'],
  };
  const g = removeFilterValue(f, 'clients', 'Agro Modelo');
  assert.deepEqual(g.clients, ['Têxtil Modelo']);
  assert.deepEqual(g.modals, ['AEREO']);
});

test('limpar filtros zera todas as dimensões, inclusive país', () => {
  const f = {
    clients: ['Têxtil Modelo'],
    modals: ['AEREO'],
    agents: ['Alpha Cargo'],
    homologated: ['SIM'],
    analysts: ['Ana Exemplo'],
    sources: ['PORTAL'],
    countries: ['China'],
  };
  const cleared = clearFilters();
  assert.deepEqual(cleared, EMPTY_FILTERS);
  assert.equal(activeFilterCount(cleared), 0);
  assert.equal(applyFilters(filterRows(), cleared).length, 4);
  assert.equal(activeFilterCount(f), 7);
});

test('opções dos seletores: alfabéticas; modal e origem em ordem fixa; escolhido sem dado fica', () => {
  const rows = filterRows();
  assert.deepEqual(
    filterOptions(rows, 'clients').map((o) => o.value),
    ['Agro Modelo', 'Têxtil Modelo'],
  );
  assert.deepEqual(
    filterOptions(rows, 'modals').map((o) => o.label),
    ['Marítimo FCL', 'Aéreo'],
  );
  assert.deepEqual(
    filterOptions(rows, 'sources').map((o) => o.label),
    ['Portal do cliente', 'Freitas'],
  );
  assert.ok(
    filterOptions(rows, 'clients', ['Sumiu Ltda']).some(
      (o) => o.value === 'Sumiu Ltda',
    ),
  );
});

test('assertividade não se aplica com filtro de agente; meta não se aplica com filtro nenhum', () => {
  assert.ok(assertivenessApplies(EMPTY_FILTERS));
  assert.ok(assertivenessApplies({ ...EMPTY_FILTERS, clients: ['X'] }));
  assert.ok(
    !assertivenessApplies({ ...EMPTY_FILTERS, agents: ['Alpha Cargo'] }),
  );
  assert.ok(goalApplies(EMPTY_FILTERS));
  assert.ok(!goalApplies({ ...EMPTY_FILTERS, countries: ['China'] }));
});

test('filtro que zera os dados: tela vazia; período sem movimento também', () => {
  const period = resolvePeriod('mes', '2026-11-30');
  const rows = filterRows();
  assert.ok(!isPanelEmpty(rows, period));
  const none = applyFilters(rows, {
    ...EMPTY_FILTERS,
    clients: ['Agro Modelo'],
    agents: ['Alpha Cargo'],
  });
  assert.equal(none.length, 0);
  assert.ok(isPanelEmpty(none, period));
  assert.ok(isPanelEmpty(rows, resolvePeriod('mes', '2026-06-15')));
  // Só um pedido no período, ainda sem RFQ: não é vazio.
  const pedido = [
    q({
      requestedAt: '2026-11-20T12:00:00.000Z',
      rfqSentAt: null,
      state: 'AGUARDANDO_DADOS',
      closedAt: null,
    }),
  ];
  assert.ok(!isPanelEmpty(pedido, period));
});

test('lista: ordena pela data de envio ao cliente, ausentes no fim', () => {
  const rows = [
    q({ reference: 'A', sentToClientAt: '2026-11-05T12:00:00.000Z' }),
    q({ reference: 'B', sentToClientAt: null }),
    q({ reference: 'C', sentToClientAt: '2026-11-07T12:00:00.000Z' }),
  ];
  assert.deepEqual(
    sortClosed(rows, 'sentToClientAt', 'desc').map((r) => r.reference),
    ['C', 'A', 'B'],
  );
});

test('período com só um envio ao cliente ou só um desfecho não é vazio', () => {
  const period = resolvePeriod('mes', '2026-11-30');
  const base = {
    requestedAt: '2026-10-01T12:00:00.000Z',
    rfqSentAt: '2026-10-01T15:00:00.000Z',
    closedAt: null,
    state: 'DECLINADA' as const,
  };
  assert.ok(
    !isPanelEmpty(
      [q({ ...base, sentToClientAt: '2026-11-03T12:00:00.000Z' })],
      period,
    ),
  );
  assert.ok(
    !isPanelEmpty(
      [
        q({
          ...base,
          sentToClientAt: '2026-10-02T12:00:00.000Z',
          lostAt: '2026-11-03T12:00:00.000Z',
        }),
      ],
      period,
    ),
  );
});

// --- Agente homologado e base de data das fechadas (18/12/2026) -----------------

function closedBy(
  agent: string,
  homologated: boolean,
): Partial<PanelQuotation> {
  return {
    winnerAgent: agent,
    winnerHomologated: homologated,
    leadAgent: agent,
    leadAgentHomologated: homologated,
  };
}

function homologRows(): PanelQuotation[] {
  return [
    q(closedBy('Alpha Cargo', true)),
    q(closedBy('Gamma Logistics', true)),
    q(closedBy('Theta Freight', false)),
    // Com o cliente: sem vencedor, mas com agente principal (melhor proposta).
    q({
      reference: 'COT-ABERTA',
      state: 'ENVIADA_CLIENTE',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
      leadAgent: 'Theta Freight',
      leadAgentHomologated: false,
    }),
  ];
}

test('filtro "Agente homologado": olha o agente principal, então vale também para a cotação não fechada', () => {
  const rows = homologRows();
  const sim = setHomologatedFilter(EMPTY_FILTERS, 'SIM');
  assert.deepEqual(
    applyFilters(rows, sim).map((r) => r.leadAgent),
    ['Alpha Cargo', 'Gamma Logistics'],
  );
  const nao = setHomologatedFilter(EMPTY_FILTERS, 'NAO');
  assert.deepEqual(
    applyFilters(rows, nao).map((r) => r.reference.startsWith('COT-ABERTA')),
    [false, true],
    'a aberta com melhor proposta de não homologado entra no Não',
  );
  assert.equal(
    applyFilters(rows, setHomologatedFilter(sim, null)).length,
    4,
    'Todos',
  );
  // Sem RFQ não há agente principal: não casa com Sim nem com Não.
  const semRfq = q({
    state: 'AGUARDANDO_DADOS',
    rfqSentAt: null,
    sentToClientAt: null,
    closedAt: null,
    winnerAgent: null,
    winnerHomologated: null,
    leadAgent: null,
    leadAgentHomologated: null,
  });
  assert.equal(applyFilters([semRfq], sim).length, 0);
  assert.equal(applyFilters([semRfq], nao).length, 0);
});

test('filtro "Agente homologado" recorta RFQ, SLA, perdas e assertividade, não só as fechadas', () => {
  const rows = [
    ...homologRows(),
    // Perdida com melhor proposta de homologado.
    q({
      state: 'DECLINADA',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
      leadAgent: 'Alpha Cargo',
      leadAgentHomologated: true,
      lostAt: '2026-11-12T12:00:00.000Z',
      lossReason: 'Preço acima da concorrência',
    }),
  ];
  const sim = applyFilters(rows, setHomologatedFilter(EMPTY_FILTERS, 'SIM'));
  const nao = applyFilters(rows, setHomologatedFilter(EMPTY_FILTERS, 'NAO'));
  const aSim = assertiveness(sim, NOV);
  const aNao = assertiveness(nao, NOV);
  assert.equal(aSim.rfqSent, 3, 'duas fechadas e a perdida');
  assert.equal(aSim.closedAll, 2);
  assert.equal(aNao.rfqSent, 2, 'a fechada e a aberta');
  assert.equal(aNao.closedAll, 1);
  assert.equal(aSim.rfqSent + aNao.rfqSent, assertiveness(rows, NOV).rfqSent);
  assert.equal(lostInPeriod(sim, NOV).length, 1);
  assert.equal(lostInPeriod(nao, NOV).length, 0);
  assert.equal(slaSummary(sim, NOV, 24).measured, 3);
  assert.equal(slaSummary(nao, NOV, 24).measured, 2);
});

test('filtro "Agente homologado": escolha única, vira chip, combina com os outros e sai no limpar', () => {
  let f = toggleFilterValue(EMPTY_FILTERS, 'homologated', 'SIM');
  f = toggleFilterValue(f, 'homologated', 'NAO');
  assert.deepEqual(f.homologated, ['NAO'], 'troca, não acumula');
  assert.deepEqual(toggleFilterValue(f, 'homologated', 'NAO').homologated, []);
  assert.deepEqual(
    filterChips(f).map((c) => c.label),
    ['Agente homologado: Não'],
  );
  const combined = {
    ...setHomologatedFilter(EMPTY_FILTERS, 'SIM'),
    agents: ['Theta Freight'],
  };
  assert.equal(
    applyFilters(homologRows(), combined).length,
    0,
    'E entre dimensões',
  );
  assert.deepEqual(
    filterOptions(homologRows(), 'homologated').map((o) => o.label),
    ['Sim', 'Não'],
  );
  // A assertividade vale com o filtro de homologado (numerador e denominador
  // recortados juntos), na visão "Todos"; só o filtro de AGENTE a tira.
  assert.equal(assertivenessApplies(f), true);
  assert.equal(effectiveAssertivenessScope('homologados', f), 'todos');
  assert.equal(
    effectiveAssertivenessScope('homologados', EMPTY_FILTERS),
    'homologados',
  );
  assert.equal(
    assertivenessApplies({ ...EMPTY_FILTERS, agents: ['Alpha Cargo'] }),
    false,
  );
  // A meta continua saindo, como com qualquer filtro.
  assert.equal(goalApplies(f), false);
  assert.deepEqual(clearFilters().homologated, []);
});

test('% fechado com homologados: homologadas ÷ fechadas; sem fechadas, null', () => {
  const closed = closedInPeriod(homologRows(), NOV);
  assert.deepEqual(homologatedShare(closed), {
    closed: 3,
    homologated: 2,
    rate: 2 / 3,
    known: true,
  });
  assert.equal(formatRate(homologatedShare(closed).rate), '67%');
  assert.deepEqual(homologatedShare([]), {
    closed: 0,
    homologated: 0,
    rate: null,
    known: true,
  });
  // Com o filtro aplicado o cartão segue calculado sobre o recorte.
  const sim = applyFilters(
    homologRows(),
    setHomologatedFilter(EMPTY_FILTERS, 'SIM'),
  );
  assert.equal(homologatedShare(closedInPeriod(sim, NOV)).rate, 1);
});

test('base de data: fechamento é o padrão; abertura posiciona a fechada pelo pedido', () => {
  const rows = [
    // pedida em outubro, fechada em novembro
    q({
      requestedAt: '2026-10-20T12:00:00.000Z',
      rfqSentAt: '2026-10-20T15:00:00.000Z',
      closedAt: '2026-11-05T12:00:00.000Z',
    }),
    // pedida e fechada em novembro
    q({ closedAt: '2026-11-10T12:00:00.000Z' }),
    // pedida em novembro, ainda aberta: não é fechada em nenhuma base
    q({
      state: 'COTANDO',
      closedAt: null,
      winnerAgent: null,
      winnerHomologated: null,
    }),
  ];
  const OCT = { from: '2026-10-01', to: '2026-10-31' };
  assert.equal(closedInPeriod(rows, NOV).length, 2);
  assert.equal(closedInPeriod(rows, NOV, 'fechamento').length, 2);
  assert.equal(closedInPeriod(rows, NOV, 'abertura').length, 1);
  assert.equal(closedInPeriod(rows, OCT, 'abertura').length, 1);
  assert.equal(closedInPeriod(rows, OCT).length, 0);
  // O numerador da assertividade segue a base; o denominador (RFQ), a data da RFQ.
  const a = assertiveness(rows, OCT, 'abertura');
  assert.equal(a.closedAll, 1);
  assert.equal(a.rfqSent, 1);
  const bars = monthlyClosed(
    rows,
    { from: '2026-01-01', to: '2026-12-31' },
    {},
    '2026-12-10',
    'abertura',
  );
  assert.equal(bars.find((b) => b.key === '2026-10')!.count, 1);
  assert.equal(bars.find((b) => b.key === '2026-11')!.count, 1);
});

test('filtro homologado só aparece quando os dados carregados trazem a homologação', () => {
  assert.equal(homologationKnown(homologRows()), true);
  const unknown = homologRows().map((r) => ({
    ...r,
    winnerHomologated: null,
    leadAgentHomologated: null,
  }));
  assert.equal(homologationKnown(unknown), false);
  assert.equal(homologationKnown([]), false);
});

test('sem dado de homologação: "% fechado com homologados" e "Só homologados" dão "—", nunca 0%', () => {
  const unknown = homologRows().map((r) => ({
    ...r,
    winnerHomologated: null,
    leadAgentHomologated: null,
  }));
  const known = homologationKnown(unknown);
  assert.equal(known, false);

  const share = homologatedShare(closedInPeriod(unknown, NOV), known);
  assert.equal(share.rate, null);
  assert.equal(share.known, false);
  assert.equal(formatRate(share.rate), '—');

  const r = assertiveness(unknown, NOV);
  const only = assertivenessView(r, 'homologados', known);
  assert.equal(only.rate, null);
  assert.equal(only.missingHomologation, true);
  assert.equal(formatRate(only.rate), '—');
  // "Todos" não depende da homologação.
  const all = assertivenessView(r, 'todos', known);
  assert.equal(all.missingHomologation, false);
  assert.equal(all.rate, r.rateAll);

  // Com o dado, nada muda.
  const withData = homologatedShare(closedInPeriod(homologRows(), NOV));
  assert.equal(withData.known, true);
  assert.equal(withData.rate, 2 / 3);
  assert.equal(
    assertivenessView(assertiveness(homologRows(), NOV), 'homologados')
      .missingHomologation,
    false,
  );
  assert.ok(HOMOLOGATION_MISSING_NOTE.length > 0);
});

// --- Detalhe em sanfona (18/12/2026) --------------------------------------------

test('detalhe do mês: as fechadas da coluna, com a mesma regra do gráfico', () => {
  const rows = [
    q({ closedAt: '2026-11-03T15:00:00.000Z' }),
    q({ closedAt: '2026-11-25T15:00:00.000Z' }),
    q({
      requestedAt: '2026-10-01T12:00:00.000Z',
      rfqSentAt: '2026-10-01T14:00:00.000Z',
      sentToClientAt: '2026-10-02T10:00:00.000Z',
      closedAt: '2026-10-20T15:00:00.000Z',
    }),
    q({ state: 'COTANDO', closedAt: null, winnerAgent: null }),
  ];
  const period = { from: '2026-11-10', to: '2026-11-30' };
  // Mês tocado pelo período: só os dias do período (como a coluna).
  assert.equal(closedInMonth(rows, '2026-11', period).length, 1);
  // Mês fora do período: inteiro, como contexto.
  assert.equal(closedInMonth(rows, '2026-10', period).length, 1);
  const bars = monthlyClosed(rows, period, {}, TODAY);
  for (const key of ['2026-10', '2026-11'])
    assert.equal(
      closedInMonth(rows, key, period).length,
      bars.find((b) => b.key === key)!.count,
      key,
    );
  // Base "abertura": a fechada de 20/10 pedida em 01/10 continua em outubro.
  assert.equal(closedInMonth(rows, '2026-10', period, 'abertura').length, 1);
});

test('linha do tempo: quatro datas na ordem, com as mesmas contas dos cartões', () => {
  const t = quotationTimeline(
    q({
      requestedAt: '2026-11-02T12:00:00.000Z', // seg 09h BRT
      rfqSentAt: '2026-11-02T14:00:00.000Z', // 11h BRT
      sentToClientAt: '2026-11-03T10:00:00.000Z', // +20h corridas
      closedAt: '2026-11-10T10:00:00.000Z', // +7 dias
    }),
    24,
  );
  assert.deepEqual(
    t.map((s) => s.key),
    ['pedido', 'rfq', 'envio', 'fechamento'],
  );
  assert.equal(t[0].note, null);
  assert.equal(t[1].note, '2h úteis depois');
  assert.equal(t[2].note, '20h corridas depois');
  assert.equal(t[2].sla, 'dentro');
  assert.equal(quotationTimeline(q({}), 12)[2].sla, 'fora');
  assert.equal(t[3].note, '7 dias depois');
  assert.equal(formatShortDateTime(t[0].at), '02/11 · 09h00');

  // Etapa que não aconteceu fica sem data e sem intervalo.
  const aberta = quotationTimeline(
    q({ sentToClientAt: null, closedAt: null, state: 'COTANDO' }),
    24,
  );
  assert.equal(aberta[2].at, null);
  assert.equal(aberta[2].sla, null);
  assert.equal(aberta[3].note, null);
});
