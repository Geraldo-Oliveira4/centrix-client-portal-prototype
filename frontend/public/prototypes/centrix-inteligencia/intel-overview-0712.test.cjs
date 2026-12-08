'use strict';
// Ajustes da validação de 07/12/2026 na Visão geral: frete por modal, trânsito
// total por etapa e "Destaques do período". Só lógica pura (intel-engine.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('./data.js');
const E = require('./intel-engine.js');

const range90 = { start: '2026-06-16', end: D.cutoff };
const cur = E.inRange(D.operations, range90);
const num = (txt) => Number(txt.replace(',', '.'));

// ------------------------------------------------------------------ modal ---
test('modal: as opções saem dos dados (rotas da fixture), nunca de lista fixa', () => {
  const expected = [...new Set(D.routes.map((r) => (r.mode === 'Marítimo' ? `${r.mode} ${/LCL/.test(r.equipment) ? 'LCL' : 'FCL'}` : r.mode)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  assert.deepEqual(E.freightModals(D, cur).map((o) => o.value), expected);
  assert.deepEqual(expected, ['Aéreo', 'Marítimo FCL', 'Marítimo LCL'], 'a fixture tem aéreo, FCL e LCL');
  assert.ok(E.freightModals(D, cur).every((o) => o.count > 0), 'os três têm embarques no recorte padrão');
});
test('modal: o padrão é o de mais embarques no recorte, calculado', () => {
  const opts = E.freightModals(D, cur);
  const top = [...opts].sort((a, b) => b.count - a.count)[0].value;
  assert.equal(E.freightModal(D, cur, null), top);
  const lclOnly = E.applyFilters(cur, { rota: ['hamburgo'] });
  assert.equal(E.freightModal(D, lclOnly, null), 'Marítimo LCL', 'com o recorte só em LCL, o padrão muda junto');
  assert.equal(E.freightModal(D, E.applyFilters(cur, { rota: ['jfk'] }), null), 'Aéreo');
});
test('modal: a escolha da URL vale quando existe nos dados; lixo cai no padrão', () => {
  assert.equal(E.freightModal(D, cur, 'Marítimo LCL'), 'Marítimo LCL');
  assert.equal(E.freightModal(D, cur, 'Aéreo'), 'Aéreo');
  assert.equal(E.freightModal(D, cur, 'Rodoviário'), E.freightModal(D, cur, null), 'modal que não existe nos dados cai no padrão');
  assert.equal(E.freightModal(D, [], null), null, 'sem embarque não há modal padrão');
});
test('modal: frete de modais diferentes nunca vira um número só', () => {
  const total = D.metric('freight', cur).total;
  const parts = E.freightModals(D, cur).map((o) => D.metric('freight', E.byModal(D, cur, o.value)).total || 0);
  assert.equal(parts.reduce((a, b) => a + b, 0), total, 'os modais particionam o recorte');
  for (const o of E.freightModals(D, cur)) {
    const only = E.byModal(D, cur, o.value);
    assert.equal(only.length, o.count);
    assert.ok(only.every((op) => E.modalOf(D, op) === o.value));
  }
});

// ------------------------------------------------- frete por mês (fechado) ---
test('frete por mês: só meses fechados; o mês em curso sai das barras e volta à parte', () => {
  const r = E.closedMonths(D, 'freight', D.operations, D.cutoff, D.cutoff);
  assert.equal(r.series.length, 6);
  assert.equal(r.series.at(-1).ym, '2026-08', 'setembro (corte em 13/09) não é barra');
  assert.ok(!r.series.some((m) => m.ym === D.cutoff.slice(0, 7)));
  assert.equal(r.partial.ym, '2026-09');
  assert.equal(r.partial.until, D.cutoff);
  assert.equal(r.partial.value, D.metric('freight', D.operations.filter((o) => o.readyPlan.slice(0, 7) === '2026-09')).total);
});
test('frete por mês: período que termina num mês fechado não tem parcial', () => {
  const r = E.closedMonths(D, 'freight', D.operations, '2026-08-31', D.cutoff);
  assert.equal(r.partial, null);
  assert.equal(r.series.at(-1).ym, '2026-08');
  assert.deepEqual(r.series, E.monthly(D, 'freight', D.operations, '2026-08-31'));
});
test('frete por mês: a regra de mês fechado acompanha o relógio da demonstração', () => {
  const S = D.shift('2026-12-31');   // último dia do mês: dezembro está fechado
  assert.equal(E.closedMonths(D, 'freight', S.operations, S.cutoff, S.cutoff).partial, null);
  const T = D.shift('2026-12-07');
  assert.equal(E.closedMonths(D, 'freight', T.operations, T.cutoff, T.cutoff).partial.ym, '2026-12');
});
test('frete por mês: recortado pelo modal, nunca mistura', () => {
  const all = E.closedMonths(D, 'freight', D.operations, D.cutoff, D.cutoff).series;
  const parts = E.freightModals(D, D.operations).map((o) => E.closedMonths(D, 'freight', E.byModal(D, D.operations, o.value), D.cutoff, D.cutoff).series);
  all.forEach((m, i) => assert.equal(parts.reduce((a, p) => a + (p[i].value || 0), 0), m.value || 0, m.ym));
});

// ----------------------------------------------------- trânsito por etapa ---
test('minigráfico do frete: o mês em curso sai das barras e volta à parte, como no gráfico', () => {
  const ops = E.byModal(D, cur, 'Marítimo FCL');
  const raw = E.subSeries(D, 'freight', ops, range90);
  assert.equal(raw.grain, 'month');
  const c = E.closeSeries(raw, D.cutoff);
  const lastRaw = raw.bars[raw.bars.length - 1];
  assert.equal(c.series.bars.length, raw.bars.length - 1, 'setembro (até 13/09) sai das barras');
  assert.ok(c.series.bars.every((b) => b.start.slice(0, 7) !== '2026-09'));
  assert.equal(c.partial.ym, '2026-09');
  assert.equal(c.partial.until, D.cutoff);
  assert.equal(c.partial.value, lastRaw.value, 'a nota traz o valor parcial da barra que saiu');
  assert.equal(c.partial.base, lastRaw.base);
});
test('minigráficos de Entrega final, Embarques e linhas do funil: o mês em curso sai e vira nota, como no frete', () => {
  assert.deepEqual(E.CLOSED_MONTH_KPIS, ['freight', 'final', 'count', 'ready', 'port']);
  for (const key of ['final', 'count', 'ready', 'port']) {
    const raw = E.subSeries(D, key, cur, range90);
    const lastRaw = raw.bars[raw.bars.length - 1];
    const c = E.closeKpiSeries(key, raw, D.cutoff);
    assert.equal(c.series.bars.length, raw.bars.length - 1, `${key}: setembro (até 13/09) sai das barras`);
    assert.ok(c.series.bars.every((b) => b.start.slice(0, 7) !== '2026-09'), key);
    assert.equal(c.partial.ym, '2026-09', key);
    assert.equal(c.partial.until, D.cutoff, key);
    assert.equal(c.partial.n, lastRaw.n, `${key}: a nota traz a contagem parcial`);
    assert.equal(c.partial.value, lastRaw.value, key);
  }
  const fin = E.closeKpiSeries('final', E.subSeries(D, 'final', cur, range90), D.cutoff).partial;
  assert.equal(typeof fin.good, 'number', 'entrega final: a nota diz quantas no prazo');
  for (const key of ['ready', 'port']) {
    const p = E.closeKpiSeries(key, E.subSeries(D, key, cur, range90), D.cutoff).partial;
    assert.equal(typeof p.good, 'number', `${key}: a nota do funil diz quantas no prazo`);
  }
  // Indicador fora da lista não fecha o mês.
  const raw = E.subSeries(D, 'docs', cur, range90);
  assert.deepEqual(E.closeKpiSeries('docs', raw, D.cutoff), { series: raw, partial: null });
});
test('minigráfico do frete: período que fecha num mês completo, e série semanal, ficam como estão', () => {
  const closed = E.subSeries(D, 'freight', cur, { start: '2026-06-01', end: '2026-08-31' });
  assert.deepEqual(E.closeSeries(closed, D.cutoff), { series: closed, partial: null });
  const weekly = E.subSeries(D, 'freight', cur, { start: '2026-08-20', end: D.cutoff });
  assert.equal(weekly.grain, 'week');
  assert.equal(E.closeSeries(weekly, D.cutoff).partial, null);
});
const shown = (t) => t.stages.map((s) => E.daysOne(s.avg));
function assertSums(t, label) {
  if (t.total == null) return;
  const tenths = shown(t).reduce((a, txt) => a + Math.round(num(txt) * 10), 0);
  assert.equal(tenths / 10, t.total, `${label}: etapas exibidas somam o total exibido`);
  assert.equal(E.daysOne(t.total), E.daysOne(tenths / 10), label);
}
test('trânsito: cinco etapas na ordem da cadeia, da PO à entrega final', () => {
  assert.deepEqual(E.TRANSIT_STAGES.map((s) => s.label), ['PO → carga pronta', 'Prontidão → coleta', 'Coleta → embarque', 'Embarque → chegada ao destino', 'Chegada → entrega final']);
});
test('trânsito: o que a tela mostra soma o total, em qualquer recorte', () => {
  assertSums(E.transitStages(D, cur), '90 dias');
  assertSums(E.transitStages(D, D.operations), 'base inteira');
  for (const f of E.FILTERS) {
    for (const o of E.options(D, D.operations, f.key)) {
      const ops = E.applyFilters(D.operations, { [f.key]: [o.value] });
      assertSums(E.transitStages(D, ops), `${f.key}=${o.value}`);
    }
  }
});
test('trânsito: média por etapa com a própria base, e o previsto vem das datas planejadas', () => {
  const t = E.transitStages(D, cur);
  const sea = t.stages.find((s) => s.id === 'sea');
  const done = cur.filter((o) => o.depart && o.arrive);
  assert.equal(sea.n, done.length);
  assert.equal(sea.avg, Math.round((done.reduce((a, o) => a + D.days(o.depart, o.arrive), 0) * 10) / done.length) / 10);
  assert.equal(sea.plan, Math.round((done.reduce((a, o) => a + o.transitPlan, 0) * 10) / done.length) / 10);
  const po = t.stages.find((s) => s.id === 'po');
  assert.ok(po.plan >= 20 && po.plan <= 45, 'previsto da PO = prazo de produção derivado em data.js');
});
test('trânsito: destaque na etapa que mais passa do previsto; sem desvio, sem destaque', () => {
  const t = E.transitStages(D, cur);
  const max = Math.max(...t.stages.map((s) => s.deviation ?? -Infinity));
  if (max > 0) assert.equal(t.worst.deviation, max); else assert.equal(t.worst, null);
  const onTime = cur.filter((o) => o.ready === o.readyPlan && o.collect && o.depart && o.arrive && o.final && o.arrive <= o.arrivePlan && o.final <= o.finalPlan && D.days(o.depart, o.arrive) <= o.transitPlan && D.days(o.arrive, o.final) <= 5);
  if (onTime.length) assert.equal(E.transitStages(D, onTime).worst, null);
});
test('trânsito: etapa sem registro deixa o total em branco, nunca zero', () => {
  const t = E.transitStages(D, cur.filter((o) => !o.final));
  assert.equal(t.stages.at(-1).avg, null);
  assert.equal(t.total, null);
});
test('trânsito: respeita os filtros (outro exportador, outra média)', () => {
  const a = E.transitStages(D, E.applyFilters(D.operations, { exp: ['lig'] })).stages[0];
  const b = E.transitStages(D, E.applyFilters(D.operations, { exp: ['nord'] })).stages[0];
  assert.notEqual(a.avg, b.avg);
});

// ---------------------------------------------------------------- destaques ---
// Embarques sintéticos: só os campos que o critério lê (rota, agente,
// exportador, entrega final e previsto, frete). Mesmo D da fixture.
let seq = 0;
const op = (route, agent, supplier, onTime, freight, extra = {}) => ({ id: `T-${seq++}`, route, agent, supplier, final: '2026-08-10', finalPlan: onTime ? '2026-08-10' : '2026-08-05', freight, items: [{ sku: 'EC-240' }], ...extra });
const many = (n, ...args) => Array.from({ length: n }, () => op(...args));
test('destaques: maior % de entrega final no prazo vence', () => {
  const ops = [op('ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', false, 3000),
    ...many(3, 'genova', 'beta', 'lig', true, 3000)];
  const h = Object.fromEntries(E.highlights(D, ops).map((x) => [x.dim, x.winner]));
  assert.equal(h.rota.id, 'genova');
  assert.equal(h.ag.id, 'beta');
  assert.equal(h.exp.id, 'lig');
  assert.equal(E.highlightText(h.rota), '100% das entregas no prazo · 3 embarques');
});
test('destaques: empate no percentual, vence quem tem MAIS ENTREGAS realizadas (não o frete)', () => {
  // Gênova: 3 de 3, frete barato. Ningbo: 5 de 5, frete caro. Ningbo vence.
  const ops = [...many(3, 'genova', 'beta', 'lig', true, 1000), ...many(5, 'ningbo', 'alpha', 'east', true, 9000)];
  const h = Object.fromEntries(E.highlights(D, ops).map((x) => [x.dim, x.winner]));
  assert.equal(h.rota.id, 'ningbo');
  assert.equal(h.ag.id, 'alpha');
  assert.equal(h.exp.id, 'east');
});
test('destaques: mesma fração com bases diferentes é empate (2 de 4 = 3 de 6), e a base maior decide', () => {
  const ops = [...many(2, 'ningbo', 'alpha', 'east', true, 1000), ...many(2, 'ningbo', 'alpha', 'east', false, 1000),
    ...many(3, 'genova', 'beta', 'lig', true, 4000), ...many(3, 'genova', 'beta', 'lig', false, 4000)];
  assert.equal(E.highlight(D, ops, 'rota').id, 'genova');
});
test('destaques: percentual maior vence mesmo com menos entregas', () => {
  const ops = [...many(3, 'genova', 'beta', 'lig', true, 1000), ...many(9, 'ningbo', 'alpha', 'east', true, 1000), op('ningbo', 'alpha', 'east', false, 1000)];
  assert.equal(E.highlight(D, ops, 'rota').id, 'genova', '3 de 3 vence 9 de 10');
});
test('destaques: amostra mínima de HIGHLIGHT_MIN_DELIVERIES entregas REALIZADAS, não embarques', () => {
  assert.equal(E.HIGHLIGHT_MIN_DELIVERIES, 3);
  // Gênova tem 5 embarques mas só 2 entregas: não concorre.
  const ops = [...many(2, 'genova', 'beta', 'lig', true, 1000), ...many(3, 'genova', 'beta', 'lig', true, 1000, { final: null }),
    ...many(2, 'ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', false, 3000)];
  assert.equal(E.highlight(D, ops, 'rota').id, 'ningbo', 'Gênova (2 entregas em 5 embarques) fica fora');
  assert.equal(E.highlight(D, ops.slice(0, 5), 'rota'), null, 'ninguém com 3 entregas: "Poucos embarques para destacar"');
});
test('destaques: seguem os filtros, inclusive o SKU (do item)', () => {
  const sku = E.applyFilters(D.operations, { sku: ['YP-115'] });
  for (const h of E.highlights(D, sku)) {
    if (!h.winner) continue;
    const field = { rota: 'route', ag: 'agent', exp: 'supplier' }[h.dim];
    assert.ok(sku.some((o) => o[field] === h.winner.id), `${h.dim} vem do recorte do SKU`);
  }
  assert.equal(E.highlights(D, sku).find((h) => h.dim === 'exp').winner.id, 'yang', 'o SKU YP-115 é só da Yangtze');
  const all = Object.fromEntries(E.highlights(D, D.operations).map((h) => [h.dim, h.winner && h.winner.id]));
  const ofSku = Object.fromEntries(E.highlights(D, E.applyFilters(D.operations, { sku: ['HP-410'] })).map((h) => [h.dim, h.winner && h.winner.id]));
  assert.notDeepEqual(ofSku, all, 'filtrar um SKU muda os destaques');
});
test('destaques: três cartões, sempre na mesma ordem', () => {
  assert.deepEqual(E.highlights(D, cur).map((h) => h.title), ['Melhor rota', 'Melhor agente de carga', 'Melhor exportador']);
});

test('destaques: melhor colocado abaixo de 50% no prazo não vira destaque ("Nenhum destaque no período")', () => {
  assert.equal(E.HIGHLIGHT_MIN_RATE, 50);
  // 1 de 3 (33%) é o melhor da rota, mas não é destaque.
  const low = [op('ningbo', 'alpha', 'east', true, 3000), ...many(2, 'ningbo', 'alpha', 'east', false, 3000)];
  assert.equal(E.highlight(D, low, 'rota'), null);
  const h = E.highlights(D, low).find((x) => x.dim === 'rota');
  assert.equal(h.winner, null);
  assert.equal(h.reason, 'baixo');
  assert.equal(E.HIGHLIGHT_NONE[h.reason], 'Nenhum destaque no período');
});
test('destaques: exatamente 50% ainda é destaque; a fronteira usa a fração exata', () => {
  const half = [...many(2, 'ningbo', 'alpha', 'east', true, 3000), ...many(2, 'ningbo', 'alpha', 'east', false, 3000)];
  assert.equal(E.highlight(D, half, 'rota').rate, 50);
  // 3 de 7 (42,9%) arredondaria para 43%: continua abaixo.
  const under = [...many(3, 'ningbo', 'alpha', 'east', true, 3000), ...many(4, 'ningbo', 'alpha', 'east', false, 3000)];
  assert.equal(E.highlight(D, under, 'rota'), null);
});
test('destaques: sem amostra o motivo é outro ("Poucos embarques para destacar")', () => {
  const few = many(2, 'ningbo', 'alpha', 'east', true, 3000);
  const h = E.highlights(D, few).find((x) => x.dim === 'rota');
  assert.equal(h.reason, 'amostra');
  assert.equal(E.HIGHLIGHT_NONE[h.reason], 'Poucos embarques para destacar');
});
// Que trecho da cadeia cada queda do funil cobre, nas etapas de "Trânsito total
// por etapa". "PO → carga pronta" fica fora: é a própria prontidão, o ponto de
// partida do funil.
const FUNNEL_SPAN = {
  'Prontidão→Chegada ao destino': ['pre', 'origin', 'sea'],
  'Chegada ao destino→Entrega final': ['last'],
};
test('fixture: "Onde o prazo se perde" e "Trânsito total por etapa" apontam o mesmo trecho', () => {
  const f = E.funnel(D, cur), t = E.transitStages(D, cur);
  assert.ok(f.drop, 'o funil tem uma queda');
  assert.ok(t.worst, 'o trânsito tem uma etapa acima do previsto');
  const span = FUNNEL_SPAN[`${f.drop.from}→${f.drop.to}`];
  assert.ok(span, `queda conhecida: ${f.drop.from} → ${f.drop.to}`);
  assert.ok(span.includes(t.worst.id), `funil: ${f.drop.from} → ${f.drop.to}; trânsito: ${t.worst.label}`);
  assert.equal(t.worst.id, 'sea', 'o prazo se perde no trânsito internacional');
  assert.ok(t.worst.deviation >= 1.5 && t.worst.deviation <= 3, `desvio do trânsito internacional ${t.worst.deviation}`);
  // Sem empate frágil: a maior variação fica à frente da segunda por pelo menos 0,2 dia.
  const others = t.stages.filter((x) => x.id !== t.worst.id && x.deviation != null).map((x) => x.deviation);
  assert.ok(t.worst.deviation - Math.max(...others) >= 0.2, `margem ${t.worst.deviation} × ${Math.max(...others)}`);
});
test('fixture: no recorte padrão, a demo fica realista', () => {
  const k = E.kpi(D, 'final', cur, []);
  assert.ok(k.value >= 70 && k.value <= 80, `entrega final no prazo ${k.value}%`);
  for (const h of E.highlights(D, cur)) assert.ok(h.winner && h.winner.rate > 80, `${h.title}: ${h.winner && h.winner.rate}%`);
});
test('fixture: o atraso extra do trânsito fica fora dos vencedores dos Destaques', () => {
  // Embarques do recorte cujo trânsito internacional passa mais de 5 dias do previsto.
  const rolled = cur.filter((o) => o.arrive && D.days(o.depart, o.arrive) - D.days(o.departPlan, o.arrivePlan) > 5);
  assert.ok(rolled.length >= 2, `há atraso concentrado: ${rolled.map((o) => o.id)}`);
  const field = { rota: 'route', ag: 'agent', exp: 'supplier' };
  for (const h of E.highlights(D, cur)) {
    const winner = h.winner.id;
    assert.ok(rolled.every((o) => o[field[h.dim]] !== winner), `${h.title} (${winner}) não carrega o atraso extra`);
  }
});
