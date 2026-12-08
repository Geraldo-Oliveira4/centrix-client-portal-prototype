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
  const expected = [...new Set(D.routes.map((r) => `${r.mode} ${/LCL/.test(r.equipment) ? 'LCL' : 'FCL'}`))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  assert.deepEqual(E.freightModals(D, cur).map((o) => o.value), expected);
  assert.deepEqual(expected, ['Marítimo FCL', 'Marítimo LCL'], 'a fixture de hoje só tem marítimo');
});
test('modal: o padrão é o de mais embarques no recorte, calculado', () => {
  const opts = E.freightModals(D, cur);
  const top = [...opts].sort((a, b) => b.count - a.count)[0].value;
  assert.equal(E.freightModal(D, cur, null), top);
  const lclOnly = E.applyFilters(cur, { rota: ['hamburgo'] });
  assert.equal(E.freightModal(D, lclOnly, null), 'Marítimo LCL', 'com o recorte só em LCL, o padrão muda junto');
});
test('modal: a escolha da URL vale quando existe nos dados; lixo cai no padrão', () => {
  assert.equal(E.freightModal(D, cur, 'Marítimo LCL'), 'Marítimo LCL');
  assert.equal(E.freightModal(D, cur, 'Aéreo'), E.freightModal(D, cur, null));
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

// ----------------------------------------------------- trânsito por etapa ---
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
const op = (route, agent, supplier, onTime, freight, extra = {}) => ({ id: `T-${Math.random()}`, route, agent, supplier, final: '2026-08-10', finalPlan: onTime ? '2026-08-10' : '2026-08-05', freight, items: [{ sku: 'EC-240' }], ...extra });
test('destaques: maior % de entrega final no prazo vence', () => {
  const ops = [op('ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', false, 3000),
    op('genova', 'beta', 'lig', true, 3000), op('genova', 'beta', 'lig', true, 3000), op('genova', 'beta', 'lig', true, 3000)];
  const h = Object.fromEntries(E.highlights(D, ops).map((x) => [x.dim, x.winner]));
  assert.equal(h.rota.id, 'genova');
  assert.equal(h.ag.id, 'beta');
  assert.equal(h.exp.id, 'lig');
  assert.equal(E.highlightText(h.rota), '100% das entregas no prazo · 3 embarques');
});
test('destaques: empate no percentual, vence o menor frete médio', () => {
  const ops = [...[1, 2, 3].map(() => op('ningbo', 'alpha', 'east', true, 3200)), ...[1, 2, 3].map(() => op('genova', 'beta', 'lig', true, 2600))];
  const h = Object.fromEntries(E.highlights(D, ops).map((x) => [x.dim, x.winner]));
  assert.equal(h.rota.id, 'genova');
  assert.equal(h.ag.id, 'beta');
  assert.equal(h.exp.id, 'lig');
});
test('destaques: o frete só desempata; percentual maior vence mesmo com frete mais caro', () => {
  // 2 de 3 (67%) com frete 5x mais caro contra 3 de 5 (60%) com frete barato.
  const ops = [op('ningbo', 'alpha', 'east', true, 5000), op('ningbo', 'alpha', 'east', true, 5000), op('ningbo', 'alpha', 'east', false, 5000),
    op('genova', 'beta', 'lig', true, 1000), op('genova', 'beta', 'lig', true, 1000), op('genova', 'beta', 'lig', true, 1000), op('genova', 'beta', 'lig', false, 1000), op('genova', 'beta', 'lig', false, 1000)];
  assert.equal(E.highlight(D, ops, 'rota').id, 'ningbo');
});
test('destaques: mesma fração com bases diferentes é empate (2 de 4 = 3 de 6), e o frete decide', () => {
  const ops = [op('ningbo', 'alpha', 'east', true, 1000), op('ningbo', 'alpha', 'east', true, 1000), op('ningbo', 'alpha', 'east', false, 1000), op('ningbo', 'alpha', 'east', false, 1000),
    ...[true, true, true, false, false, false].map((ok) => op('genova', 'beta', 'lig', ok, 4000))];
  assert.equal(E.highlight(D, ops, 'rota').id, 'ningbo');
});
test('destaques: amostra mínima de HIGHLIGHT_MIN_SHIPMENTS embarques', () => {
  assert.equal(E.HIGHLIGHT_MIN_SHIPMENTS, 3);
  const ops = [op('genova', 'beta', 'lig', true, 1000), op('genova', 'beta', 'lig', true, 1000),
    op('ningbo', 'alpha', 'east', true, 3000), op('ningbo', 'alpha', 'east', false, 3000), op('ningbo', 'alpha', 'east', false, 3000)];
  assert.equal(E.highlight(D, ops, 'rota').id, 'ningbo', 'Gênova (100%, 2 embarques) não concorre');
  assert.equal(E.highlight(D, ops.slice(0, 2), 'rota'), null, 'ninguém com 3: "Poucos embarques para destacar"');
});
test('destaques: sem entrega final realizada não há percentual e não concorre', () => {
  const ops = [1, 2, 3].map(() => op('ningbo', 'alpha', 'east', true, 3000, { final: null }));
  assert.equal(E.highlight(D, ops, 'rota'), null);
});
test('destaques: seguem os filtros, inclusive o SKU (do item)', () => {
  const sku = E.applyFilters(D.operations, { sku: ['YP-115'] });
  for (const h of E.highlights(D, sku)) {
    if (!h.winner) continue;
    const field = { rota: 'route', ag: 'agent', exp: 'supplier' }[h.dim];
    assert.ok(sku.some((o) => o[field] === h.winner.id), `${h.dim} vem do recorte do SKU`);
  }
  const exp = E.highlights(D, sku).find((h) => h.dim === 'exp').winner;
  assert.equal(exp.id, 'yang', 'o SKU YP-115 é só da Yangtze');
  const all = Object.fromEntries(E.highlights(D, D.operations).map((h) => [h.dim, h.winner && h.winner.id]));
  const ofSku = Object.fromEntries(E.highlights(D, E.applyFilters(D.operations, { sku: ['HP-410'] })).map((h) => [h.dim, h.winner && h.winner.id]));
  assert.notDeepEqual(ofSku, all, 'filtrar um SKU muda os destaques');
});
test('destaques: três cartões, sempre na mesma ordem', () => {
  assert.deepEqual(E.highlights(D, cur).map((h) => h.title), ['Melhor rota', 'Melhor agente de carga', 'Melhor exportador']);
});
