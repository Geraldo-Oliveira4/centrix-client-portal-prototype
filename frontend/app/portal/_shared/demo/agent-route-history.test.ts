import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_RECOMMENDED,
  RECOMMEND_MIN_RATE,
  agentResponseHistory,
  placeName,
  responseLine,
  routeLabel,
  splitAgentsForRoute,
} from './agent-route-history.ts';
import { readQuotationDocuments } from './quotation-document-read.ts';

const ROUTE = {
  origin: 'Shanghai, China (CNSHA)',
  destination: 'Santos, Brazil (BRSSZ)',
};

const AGENTS = [
  { id: 'demo-agent-alpha', name: 'Alpha Logistics' },
  { id: 'demo-agent-beta', name: 'Beta Cargo' },
  { id: 'demo-agent-gamma', name: 'Gamma Freight' },
  { id: 'demo-agent-delta', name: 'Delta Freight' },
];

test('nome do lugar sem país e sem código', () => {
  assert.equal(placeName('Shanghai, China (CNSHA)'), 'Shanghai');
  assert.equal(placeName('Foz do Iguaçu'), 'Foz do Iguaçu');
  assert.equal(placeName(''), null);
  assert.equal(routeLabel(ROUTE), 'Shanghai → Santos');
});

test('a linha de resposta no formato pedido', () => {
  assert.equal(
    responseLine({ requested: 10, responded: 9, avgDays: 1.2 }),
    'respondeu 9 de 10 nesta rota · 1,2 dia em média',
  );
  assert.equal(
    responseLine({ requested: 6, responded: 5, avgDays: 2.5 }),
    'respondeu 5 de 6 nesta rota · 2,5 dias em média',
  );
  assert.equal(responseLine(null), 'sem histórico nesta rota');
});

test('sem rota definida, não há histórico nem recomendado', () => {
  assert.equal(agentResponseHistory('demo-agent-alpha', { origin: null, destination: 'Santos' }), null);
  const split = splitAgentsForRoute(AGENTS, { origin: '', destination: '' });
  assert.equal(split.recommended.length, 0);
  assert.equal(split.others.length, AGENTS.length);
  assert.ok(split.others.every((o) => o.line === 'sem histórico nesta rota'));
});

test('determinístico: mesma rota, mesmo histórico', () => {
  assert.deepEqual(
    agentResponseHistory('demo-agent-alpha', ROUTE),
    agentResponseHistory('demo-agent-alpha', ROUTE),
  );
});

test('recomendados respondem acima do mínimo e ninguém fica nas duas listas', () => {
  const { recommended, others } = splitAgentsForRoute(AGENTS, ROUTE);
  assert.ok(recommended.length <= MAX_RECOMMENDED);
  for (const o of recommended) {
    assert.ok(o.history);
    assert.ok(o.history!.responded / o.history!.requested >= RECOMMEND_MIN_RATE);
  }
  const ids = [...recommended, ...others].map((o) => o.agent.id).sort();
  assert.deepEqual(ids, AGENTS.map((a) => a.id).sort());
});

test('a leitura simulada é fixa e deixa pendências para o passo 2', () => {
  const read = readQuotationDocuments(['invoice.pdf']);
  assert.deepEqual(read, readQuotationDocuments(['invoice.pdf']));
  assert.ok(read.fields.includes('product'));
  assert.ok(!read.fields.includes('stackability'));
  assert.ok(!read.fields.includes('client_reference'));
  assert.deepEqual(readQuotationDocuments([]).fields, []);
});
