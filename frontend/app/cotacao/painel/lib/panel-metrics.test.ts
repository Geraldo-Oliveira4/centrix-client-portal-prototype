import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { PanelQuotation } from '../../../../types/quotation-panel.ts';
import {
  addBusinessHours,
  assertiveness,
  brtDay,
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
    closedAt: '2026-11-10T15:00:00.000Z',
    winnerAgent: 'Alpha Cargo',
    valueBrl: 10000,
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

test('assertividade: fechadas ÷ com RFQ enviada no período (coorte da RFQ)', () => {
  const rows = [
    q({ rfqSentAt: '2026-11-03T12:00:00.000Z', state: 'FECHADA' }),
    q({ rfqSentAt: '2026-11-04T12:00:00.000Z', state: 'FECHADA' }),
    q({
      rfqSentAt: '2026-11-05T12:00:00.000Z',
      state: 'DECLINADA',
      closedAt: null,
    }),
    q({
      rfqSentAt: '2026-11-06T12:00:00.000Z',
      state: 'ENVIADA_CLIENTE',
      closedAt: null,
    }),
    q({ rfqSentAt: null, state: 'AGUARDANDO_DADOS', closedAt: null }),
    q({ rfqSentAt: '2026-10-28T12:00:00.000Z', state: 'FECHADA' }), // RFQ fora do período
  ];
  const r = assertiveness(rows, { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(r, { withRfq: 4, closed: 2, rate: 0.5 });
  assert.equal(formatRate(r.rate), '50%');
});

test('assertividade sem RFQ no período: null e "—", nunca 0%', () => {
  const r = assertiveness([q({ rfqSentAt: null })], {
    from: '2026-11-01',
    to: '2026-11-30',
  });
  assert.deepEqual(r, { withRfq: 0, closed: 0, rate: null });
  assert.equal(formatRate(r.rate), '—');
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

test('SLA: média em horas úteis, % dentro da meta e pedidos sem RFQ à parte', () => {
  const day = '2026-11-02';
  const rows = [
    q({
      requestedAt: `${day}T09:00:00-03:00`,
      rfqSentAt: `${day}T11:00:00-03:00`,
    }), // 2h
    q({
      requestedAt: `${day}T09:00:00-03:00`,
      rfqSentAt: `${day}T13:00:00-03:00`,
    }), // 4h (no limite)
    q({
      requestedAt: `${day}T09:00:00-03:00`,
      rfqSentAt: `${day}T15:00:00-03:00`,
    }), // 6h
    q({
      requestedAt: `${day}T09:00:00-03:00`,
      rfqSentAt: null,
      state: 'AGUARDANDO_DADOS',
    }),
    q({
      requestedAt: `${day}T09:00:00-03:00`,
      rfqSentAt: null,
      state: 'CANCELADO',
    }),
    q({
      requestedAt: '2026-10-30T09:00:00-03:00',
      rfqSentAt: '2026-11-02T09:00:00-03:00',
    }), // fora
  ];
  const r = slaSummary(rows, { from: '2026-11-01', to: '2026-11-30' }, 4);
  assert.equal(r.measured, 3);
  assert.equal(r.within, 2);
  assert.equal(r.pending, 1);
  assert.equal(r.avgHours, 4);
  assert.equal(formatRate(r.withinRate), '67%');
  assert.equal(formatHours(r.avgHours), '4h');
});

test('SLA sem medição: null e "—"; meta configurável muda o % dentro', () => {
  const empty = slaSummary([], { from: '2026-11-01', to: '2026-11-30' }, 4);
  assert.equal(empty.avgHours, null);
  assert.equal(formatHours(empty.avgHours), '—');
  assert.equal(formatRate(empty.withinRate), '—');
  const rows = [
    q({
      requestedAt: '2026-11-02T09:00:00-03:00',
      rfqSentAt: '2026-11-02T15:00:00-03:00',
    }),
  ];
  assert.equal(
    slaSummary(rows, { from: '2026-11-01', to: '2026-11-30' }, 4).within,
    0,
  );
  assert.equal(
    slaSummary(rows, { from: '2026-11-01', to: '2026-11-30' }, 8).within,
    1,
  );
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
