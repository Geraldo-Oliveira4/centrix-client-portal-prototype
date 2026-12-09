import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  answeredProgress,
  askedQuestions,
  brDate,
  deadlinePhrase,
  pendingCountLabel,
  placeName,
  quotationSummaryLine,
  visibleQuestions,
} from './quotation-checkout.ts';

test('a linha do recibo junta modal, rota, incoterm e chegada', () => {
  assert.equal(
    quotationSummaryLine({
      modal: 'MARITIMO',
      tipo_embarque: 'LCL',
      porto_embarque: 'Shanghai, China (CNSHA)',
      porto_destino: ['Santos, Brazil (BRSSZ)'],
      incoterm: 'FOB',
      data_limite_necessidade: '2027-01-08',
    }),
    'Marítimo LCL · Shanghai → Santos · FOB · chegada até 08/01/2027',
  );
});

test('parte ausente some da linha, em vez de virar "não informado"', () => {
  assert.equal(quotationSummaryLine({ modal: 'AEREO', incoterm: 'exw' }), 'Aéreo · EXW');
  assert.equal(quotationSummaryLine({}), '');
});

test('o tipo de embarque só acompanha o marítimo', () => {
  assert.equal(quotationSummaryLine({ modal: 'AEREO', tipo_embarque: 'LCL' }), 'Aéreo');
});

test('destino com os agentes decidindo lê "a definir"', () => {
  assert.equal(
    quotationSummaryLine({
      porto_embarque: 'Shanghai, China (CNSHA)',
      porto_destino: [],
      agente_define_porto_destino: 'true',
    }),
    'Shanghai → destino a definir',
  );
});

test('nome do lugar e data', () => {
  assert.equal(placeName('Santos, Brazil (BRSSZ)'), 'Santos');
  assert.equal(placeName('GRU'), 'GRU');
  assert.equal(brDate('2027-01-08'), '08/01/2027');
  assert.equal(brDate('amanhã'), 'amanhã');
});

test('o prazo vira frase, na hora local escolhida', () => {
  assert.equal(deadlinePhrase('2026-12-11T18:00'), 'sex, 11/12 às 18h');
  assert.equal(deadlinePhrase('2026-12-13T09:30'), 'dom, 13/12 às 9h30');
  assert.equal(deadlinePhrase(''), null);
  assert.equal(deadlinePhrase('2026-02-30T10:00'), null);
});

test('a pergunta respondida some; a segurada fica no lugar', () => {
  const previous = ['porto_destino', 'carga_perigosa', 'client_reference'];
  assert.deepEqual(
    visibleQuestions(['porto_destino', 'carga_perigosa'], previous, new Set()),
    ['porto_destino', 'carga_perigosa'],
  );
  assert.deepEqual(
    visibleQuestions(['carga_perigosa', 'client_reference'], previous, new Set(['porto_destino'])),
    ['porto_destino', 'carga_perigosa', 'client_reference'],
  );
  assert.deepEqual(
    visibleQuestions(['porto_destino'], previous, new Set(['client_reference'])),
    ['porto_destino', 'client_reference'],
  );
});

test('pergunta nova entra na ordem do formulário', () => {
  assert.deepEqual(
    visibleQuestions(['carga_perigosa', 'un_number', 'stackability'], ['carga_perigosa', 'stackability'], new Set()),
    ['carga_perigosa', 'un_number', 'stackability'],
  );
});

test('o contador do rodapé', () => {
  assert.equal(pendingCountLabel(0), 'Tudo certo');
  assert.equal(pendingCountLabel(1), 'Falta 1');
  assert.equal(pendingCountLabel(4), 'Faltam 4');
});

test('o rodapé do ② anda: respondidas de perguntadas', () => {
  let asked: ReadonlySet<string> = new Set();
  asked = askedQuestions(asked, ['porto_destino', 'carga_perigosa', 'stackability', 'carga_tombavel', 'client_reference']);
  assert.equal(answeredProgress(asked.size, 5).label, '0 de 5 respondidas');

  // Duas respondidas: o total não encolhe.
  const same = askedQuestions(asked, ['porto_destino', 'carga_tombavel', 'client_reference']);
  assert.equal(same, asked);
  assert.equal(answeredProgress(same.size, 3).label, '2 de 5 respondidas');

  // "Perigosa: Sim" abre o número UN: o total cresce, o já respondido fica.
  asked = askedQuestions(asked, ['un_number']);
  assert.equal(answeredProgress(asked.size, 1).label, '5 de 6 respondidas');

  assert.deepEqual(answeredProgress(asked.size, 0), { label: 'Tudo certo', answered: 6, total: 6 });
  assert.equal(answeredProgress(1, 1).label, '0 de 1 respondida');
});
