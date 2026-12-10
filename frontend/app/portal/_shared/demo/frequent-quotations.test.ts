import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_FIELDS,
  MAX_FREQUENT_QUOTATIONS,
  applyFrequentQuotation,
  frequentQuotations,
  usageLine,
  type PastQuotation,
} from './frequent-quotations.ts';

// Tudo fictício: rotas e mercadorias de exemplo, sem cliente real.
let seq = 0;
function quote(over: Partial<PastQuotation>): PastQuotation {
  seq += 1;
  return {
    id: `q${seq}`,
    reference: `COT-DEMO-${String(seq).padStart(4, '0')}`,
    state: 'FECHADA',
    created_at: '2026-10-01T12:00:00Z',
    modal: 'MARITIMO',
    porto_embarque: 'Shanghai, China (CNSHA)',
    porto_destino: ['Santos, Brazil (BRSSZ)'],
    product: 'Rolamentos industriais',
    incoterm: 'FOB',
    ...over,
  };
}

test('agrupa por rota + modal + mercadoria e conta a frequência', () => {
  const cards = frequentQuotations([
    quote({ created_at: '2026-09-01T12:00:00Z' }),
    quote({ created_at: '2026-11-04T12:00:00Z' }),
    // Mesmo grupo escrito diferente: caixa, acento e código do porto não separam.
    quote({
      porto_embarque: 'SHANGHAI, CHINA',
      product: 'rolamentos industriais',
      created_at: '2026-10-10T12:00:00Z',
    }),
    // Outro modal: outro grupo.
    quote({
      modal: 'AEREO',
      porto_embarque: null,
      aeroporto_embarque: 'Xangai (PVG)',
      porto_destino: null,
      aeroporto_destino: ['Campinas (Viracopos)'],
    }),
  ]);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].count, 3);
  assert.equal(cards[0].route, 'Shanghai, China → Santos, Brazil');
  assert.equal(cards[0].modal, 'Marítimo');
  assert.equal(cards[0].product, 'Rolamentos industriais');
  assert.equal(cards[0].usage, 'Usada 3 vezes, última em 04/11');
  assert.equal(cards[1].modal, 'Aéreo');
  assert.equal(cards[1].usage, 'Usada 1 vez, última em 01/10');
});

test('os valores do cartão vêm da cotação MAIS RECENTE do grupo', () => {
  const [card] = frequentQuotations([
    quote({ incoterm: 'EXW', created_at: '2026-08-01T12:00:00Z' }),
    quote({
      incoterm: 'FOB',
      insurance_required: true,
      exporter_name: 'Exportador Exemplo',
      created_at: '2026-11-01T12:00:00Z',
    }),
  ]);
  assert.equal(card.values.incoterm, 'FOB');
  assert.equal(card.values.insurance_required, 'true');
  assert.equal(card.exporterName, 'Exportador Exemplo');
});

test('empate em frequência: o mais recente primeiro; empate na data: a rota em ordem alfabética', () => {
  const cards = frequentQuotations([
    quote({
      product: 'Tintas',
      porto_embarque: 'Busan',
      created_at: '2026-09-01T12:00:00Z',
    }),
    quote({
      product: 'Válvulas',
      porto_embarque: 'Gênova',
      created_at: '2026-11-01T12:00:00Z',
    }),
    quote({
      product: 'Peças',
      porto_embarque: 'Hamburgo',
      created_at: '2026-09-01T12:00:00Z',
    }),
  ]);
  assert.deepEqual(
    cards.map((c) => c.product),
    ['Válvulas', 'Tintas', 'Peças'],
  );
  // A ordem de chegada da API não muda o resultado.
  const reversed = frequentQuotations([
    quote({
      product: 'Peças',
      porto_embarque: 'Hamburgo',
      created_at: '2026-09-01T12:00:00Z',
    }),
    quote({
      product: 'Tintas',
      porto_embarque: 'Busan',
      created_at: '2026-09-01T12:00:00Z',
    }),
    quote({
      product: 'Válvulas',
      porto_embarque: 'Gênova',
      created_at: '2026-11-01T12:00:00Z',
    }),
  ]);
  assert.deepEqual(
    reversed.map((c) => c.product),
    ['Válvulas', 'Tintas', 'Peças'],
  );
});

test('no máximo três cartões', () => {
  const history = ['A', 'B', 'C', 'D', 'E'].map((product) =>
    quote({ product }),
  );
  assert.equal(frequentQuotations(history).length, MAX_FREQUENT_QUOTATIONS);
  assert.equal(MAX_FREQUENT_QUOTATIONS, 3);
});

test('cliente sem histórico: nenhum cartão', () => {
  assert.deepEqual(frequentQuotations([]), []);
});

test('cotação cancelada ou sem rota, modal ou mercadoria não vira cartão', () => {
  assert.deepEqual(
    frequentQuotations([
      quote({ state: 'CANCELADO' }),
      quote({ product: null }),
      quote({ modal: null }),
      quote({ porto_destino: [] }),
      quote({ porto_embarque: null, origin: null }),
    ]),
    [],
  );
});

test('valor e peso nunca vêm do cartão', () => {
  for (const field of [
    'declared_value',
    'declared_value_currency',
    'cargo',
    'volumes',
    'equipments',
    'client_reference',
  ]) {
    assert.ok(!(CARD_FIELDS as readonly string[]).includes(field), field);
  }
  const [card] = frequentQuotations([
    { ...quote({}), declared_value: 48000, cargo: '850 kg' } as PastQuotation,
  ]);
  for (const key of Object.keys(card.values)) {
    assert.ok((CARD_FIELDS as readonly string[]).includes(key), key);
  }
});

test('o cartão preenche só campo vazio: nada digitado é sobrescrito', () => {
  const [card] = frequentQuotations([
    quote({ observations: 'Empilhar no máximo dois.' }),
  ]);
  const next = applyFrequentQuotation(
    {
      modal: '',
      incoterm: 'EXW',
      product: 'Digitado pelo cliente',
      porto_destino: [] as string[],
    },
    card,
  );
  assert.equal(next.modal, 'MARITIMO');
  assert.equal(next.incoterm, 'EXW');
  assert.equal(next.product, 'Digitado pelo cliente');
  assert.deepEqual(next.porto_destino, ['Santos, Brazil (BRSSZ)']);
  assert.equal(
    (next as Record<string, unknown>).observations,
    'Empilhar no máximo dois.',
  );
});

test('documento vence o cartão', () => {
  const [card] = frequentQuotations([
    quote({ incoterm: 'FOB', product: 'Rolamentos industriais' }),
  ]);
  // O que a leitura trouxe já está no formulário e também é passado como
  // `documents`: o cartão não escreve por cima.
  const documents = { incoterm: 'CIF', product: 'Válvulas industriais' };
  const next = applyFrequentQuotation(
    { ...documents, modal: '' },
    card,
    documents,
  );
  assert.equal(next.incoterm, 'CIF');
  assert.equal(next.product, 'Válvulas industriais');
  // O que a leitura não trouxe, o cartão completa.
  assert.equal(next.modal, 'MARITIMO');
  // Mesmo que o campo esteja vazio no formulário, campo lido pertence ao documento.
  const blankForm = applyFrequentQuotation({ incoterm: '' }, card, {
    incoterm: 'CIF',
  });
  assert.equal(blankForm.incoterm, '');
});

test('sem cartão, nada muda; a entrada não é mutada', () => {
  const current = { modal: '' };
  assert.deepEqual(applyFrequentQuotation(current, null), { modal: '' });
  const [card] = frequentQuotations([quote({})]);
  applyFrequentQuotation(current, card);
  assert.equal(current.modal, '');
});

test('frase de uso', () => {
  assert.equal(usageLine(1, '2026-01-08'), 'Usada 1 vez, última em 08/01');
  assert.equal(usageLine(4, '2026-12-31'), 'Usada 4 vezes, última em 31/12');
});
