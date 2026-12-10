import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildOfflineFixtures } from '../../../../lib/offline/fixtures.ts';
import {
  PANEL_ANALYSTS,
  buildPanelQuotations,
  countryFromOrigin,
  DEFAULT_MONTHLY_GOAL,
  defaultGoals,
} from './panel-fixtures.ts';
import {
  brtDay,
  businessHoursBetween,
  monthlyClosed,
  resolvePeriod,
} from './panel-metrics.ts';

const TODAY = '2026-12-10';

test('mesma data, mesmos dados (sorteio com semente fixa)', () => {
  assert.deepEqual(buildPanelQuotations(TODAY), buildPanelQuotations(TODAY));
});

test('o painel lê as cotações offline sem mudar a contagem delas', () => {
  const before = buildOfflineFixtures(TODAY).quotations;
  const rows = buildPanelQuotations(TODAY);
  const fromOffline = rows.filter((r) => r.client === 'Cliente Demo');
  assert.equal(fromOffline.length, before.length);
  assert.equal(
    fromOffline.filter((r) => r.state === 'FECHADA').length,
    before.filter((q) => q.state === 'FECHADA').length,
  );
  assert.equal(buildOfflineFixtures(TODAY).quotations.length, before.length);
});

test('referências e ids únicos', () => {
  const rows = buildPanelQuotations(TODAY);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.equal(new Set(rows.map((r) => r.reference)).size, rows.length);
});

test('linha do tempo coerente: pedido -> RFQ -> fechamento, nada no futuro', () => {
  for (const r of buildPanelQuotations(TODAY)) {
    assert.ok(brtDay(r.requestedAt) <= TODAY, r.reference);
    if (r.rfqSentAt) {
      assert.ok(new Date(r.rfqSentAt) >= new Date(r.requestedAt), r.reference);
      assert.ok(brtDay(r.rfqSentAt) <= TODAY, r.reference);
    }
    if (r.state === 'FECHADA') {
      assert.ok(r.closedAt && r.rfqSentAt, r.reference);
      assert.ok(new Date(r.closedAt!) >= new Date(r.rfqSentAt!), r.reference);
      assert.ok(brtDay(r.closedAt!) <= TODAY, r.reference);
      assert.ok(r.winnerAgent, r.reference);
      assert.ok(r.valueBrl && r.valueBrl > 0, r.reference);
    } else {
      assert.equal(r.closedAt, null, r.reference);
    }
    if (r.state === 'AGUARDANDO_DADOS')
      assert.equal(r.rfqSentAt, null, r.reference);
  }
});

test('RFQ derivada das cotações offline sai em até 5 horas úteis', () => {
  const demo = buildPanelQuotations(TODAY).filter(
    (r) => r.client === 'Cliente Demo',
  );
  for (const r of demo.filter((x) => x.rfqSentAt)) {
    const h = businessHoursBetween(r.requestedAt, r.rfqSentAt!);
    assert.ok(h >= 1 && h <= 5, `${r.reference}: ${h}h`);
  }
});

test('país de procedência derivado da origem', () => {
  assert.equal(countryFromOrigin('Hamburgo, Alemanha'), 'Alemanha');
  assert.equal(countryFromOrigin('Busan, Coreia do Sul'), 'Coreia do Sul');
  assert.equal(countryFromOrigin('Santos'), null);
  assert.equal(countryFromOrigin(null), null);
});

test('todo mês do ano até o corrente tem fechadas; meses futuros não', () => {
  const rows = buildPanelQuotations(TODAY);
  const bars = monthlyClosed(
    rows,
    resolvePeriod('ano', TODAY),
    defaultGoals(TODAY),
    TODAY,
  );
  for (const b of bars) {
    if (b.future) assert.equal(b.count, 0, b.key);
    else assert.ok(b.count > 0, b.key);
    assert.equal(b.goal, DEFAULT_MONTHLY_GOAL, b.key);
  }
});

test('os quatro modais e mais de dez agentes aparecem no ano', () => {
  const closed = buildPanelQuotations(TODAY).filter(
    (r) => r.state === 'FECHADA',
  );
  assert.equal(new Set(closed.map((r) => r.modal)).size, 4);
  assert.ok(new Set(closed.map((r) => r.winnerAgent)).size > 10);
});

test('toda cotação tem analista (3 ou 4 fictícios) e o cliente tem um analista só', () => {
  const rows = buildPanelQuotations(TODAY);
  const byClient = new Map<string, Set<string>>();
  for (const r of rows) {
    assert.ok(
      r.analyst && PANEL_ANALYSTS.includes(r.analyst as never),
      r.reference,
    );
    byClient.set(
      r.client,
      (byClient.get(r.client) ?? new Set()).add(r.analyst!),
    );
  }
  for (const [client, set] of byClient) assert.equal(set.size, 1, client);
  const used = new Set(rows.map((r) => r.analyst));
  assert.ok(used.size >= 3 && used.size <= 4);
});

test('origem: as do Cliente Demo vêm do portal; da carteira, parte do portal', () => {
  const rows = buildPanelQuotations(TODAY);
  const demo = rows.filter((r) => r.client === 'Cliente Demo');
  assert.ok(demo.every((r) => r.source === 'PORTAL'));
  const others = rows.filter((r) => r.client !== 'Cliente Demo');
  const portal = others.filter((r) => r.source === 'PORTAL').length;
  const share = portal / others.length;
  assert.ok(share > 0.15 && share < 0.5, `portal: ${share}`);
  assert.ok(
    rows
      .filter((r) => r.client === 'Agro Modelo')
      .every((r) => r.source === 'FREITAS'),
  );
});

const SNAPSHOT = { rows: 662, closed: 315 };

test('analista e origem não mudam os números de antes (o sorteio é o mesmo)', () => {
  const rows = buildPanelQuotations(TODAY);
  const closed = rows.filter((r) => r.state === 'FECHADA');
  // Retrato tirado antes de acrescentar analista e origem.
  assert.equal(rows.length, SNAPSHOT.rows);
  assert.equal(closed.length, SNAPSHOT.closed);
});
