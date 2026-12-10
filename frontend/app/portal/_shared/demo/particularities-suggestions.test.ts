import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ignoreSuggestion,
  ignoredFor,
  reconcileIgnored,
  reviewOfferLabel,
  splitSuggestionsByQuestion,
  suggestFromParticularities,
  suggestionValueLabel,
} from './particularities-suggestions.ts';

test('data com "receber" vira data de chegada exigida', () => {
  const [s] = suggestFromParticularities('Precisamos receber a carga até 08/01/2027.');
  assert.equal(s.field, 'data_limite_necessidade');
  assert.equal(s.value, '2027-01-08');
  assert.equal(s.question, 'Usar 08/01/2027 como data de chegada exigida?');
});

test('data com "chegada" também conta, e ano com dois dígitos vira 20xx', () => {
  const [s] = suggestFromParticularities('Chegada no destino até 5/2/27, sem falta');
  assert.equal(s.value, '2027-02-05');
});

test('data sem palavra de chegada na mesma frase não sugere', () => {
  assert.deepEqual(
    suggestFromParticularities('Pedido emitido em 02/12/2026. Receber no armazém 3.'),
    [],
  );
});

test('data impossível não sugere', () => {
  assert.deepEqual(suggestFromParticularities('Receber até 31/02/2027'), []);
});

test('"não é perigosa" sugere carga perigosa: Não', () => {
  const [s] = suggestFromParticularities('A carga não é perigosa');
  assert.equal(s.field, 'carga_perigosa');
  assert.equal(s.value, 'NAO');
  assert.equal(s.question, 'Marcar carga perigosa: Não?');
  assert.equal(suggestFromParticularities('nao e carga perigosa')[0]?.value, 'NAO');
});

test('dúvida sobre perigosa não sugere', () => {
  assert.deepEqual(suggestFromParticularities('Não sabemos se é perigosa'), []);
});

test('"seguro próprio" sugere não usar o seguro do agente de cargas', () => {
  const [s] = suggestFromParticularities('Temos seguro próprio.');
  assert.equal(s.field, 'insurance_required');
  assert.equal(s.value, 'false');
  assert.equal(
    s.question,
    'Você escreveu que tem seguro próprio. Responder “Não” ao seguro do agente de cargas?',
  );
  assert.equal(s.acceptLabel, 'Sim, responder Não');
});

test('texto sem nada a sugerir devolve lista vazia', () => {
  assert.deepEqual(
    suggestFromParticularities('Embalagem em pallets de madeira tratada, empilhar no máximo dois.'),
    [],
  );
  assert.deepEqual(suggestFromParticularities(''), []);
  assert.deepEqual(suggestFromParticularities(undefined), []);
});

test('as três juntas, na ordem dos campos', () => {
  const text =
    'Precisamos receber até 08/01/2027. A carga não é perigosa. Temos seguro próprio.';
  assert.deepEqual(
    suggestFromParticularities(text).map((s) => s.field),
    ['data_limite_necessidade', 'carga_perigosa', 'insurance_required'],
  );
});

test('campo já marcado com o mesmo valor não sugere de novo', () => {
  const text = 'Receber até 08/01/2027. Não é perigosa. Seguro próprio.';
  const left = suggestFromParticularities(text, {
    data_limite_necessidade: '2027-01-08',
    carga_perigosa: 'NAO',
  });
  assert.deepEqual(left.map((s) => s.field), ['insurance_required']);
});

test('campo marcado com OUTRO valor ainda sugere', () => {
  const [s] = suggestFromParticularities('Receber até 08/01/2027', {
    data_limite_necessidade: '2027-01-20',
  });
  assert.equal(s.value, '2027-01-08');
});

test('ignorada não volta', () => {
  const text = 'Não é perigosa. Temos seguro próprio.';
  const all = suggestFromParticularities(text);
  const left = suggestFromParticularities(text, {}, new Set([all[0].id]));
  assert.deepEqual(left.map((s) => s.field), ['insurance_required']);
});

test('o recibo do ④ oferece o valor de cada sugestão', () => {
  const all = suggestFromParticularities(
    'Precisamos receber até 08/01/2027. Não é perigosa. Temos seguro próprio.',
  );
  assert.deepEqual(all.map(reviewOfferLabel), [
    'usar 08/01/2027?',
    'usar “Não”?',
    'Responder “Não” (seguro próprio)?',
  ]);
});

test('ignorada no ② não volta no ④; editar Particularidades zera a lista', () => {
  const text = 'Precisamos receber até 08/01/2027. Temos seguro próprio.';
  const offered = suggestFromParticularities(text);
  const date = offered.find((s) => s.field === 'data_limite_necessidade')!;

  // ②: o cliente ignora a data.
  let state = ignoreSuggestion(null, text, date.id);

  // ④: o recibo calcula com a mesma lista e não oferece a data, só o seguro.
  const review = suggestFromParticularities(text, {}, ignoredFor(state, text));
  assert.deepEqual(review.map((s) => s.field), ['insurance_required']);

  // Espaço em volta não é edição.
  assert.equal(reconcileIgnored(state, `  ${text}\n`), state);

  // O cliente edita Particularidades: a lista zera e a data volta.
  const edited = `${text} Entrega em Jundiaí.`;
  state = reconcileIgnored(state, edited) as never;
  assert.equal(state, null);
  assert.deepEqual(
    suggestFromParticularities(edited, {}, ignoredFor(state, edited)).map((s) => s.field),
    ['data_limite_necessidade', 'insurance_required'],
  );

  // Zerada, não volta se ele desfizer a edição.
  assert.deepEqual(
    suggestFromParticularities(text, {}, ignoredFor(state, text)).map((s) => s.field),
    ['data_limite_necessidade', 'insurance_required'],
  );
});

test('ignorar sob texto novo recomeça a lista em vez de somar à antiga', () => {
  const first = ignoreSuggestion(null, 'Não é perigosa.', 'carga_perigosa:NAO');
  const next = ignoreSuggestion(first, 'Temos seguro próprio.', 'insurance_required:false');
  assert.deepEqual(next, { text: 'Temos seguro próprio.', ids: ['insurance_required:false'] });
  assert.deepEqual(ignoreSuggestion(next, 'Temos seguro próprio.', 'insurance_required:false'), next);
  assert.equal(ignoredFor(next, 'Outro texto.').size, 0);
});

test('sugestão do campo de uma pergunta pendente vai para a pergunta, não para o bloco', () => {
  const all = suggestFromParticularities(
    'Precisamos receber até 08/01/2027. Não é perigosa. Temos seguro próprio.',
  );
  const { inQuestion, inBlock } = splitSuggestionsByQuestion(
    all,
    new Set(['porto_destino', 'carga_perigosa', 'client_reference']),
  );
  assert.deepEqual(Array.from(inQuestion.keys()), ['carga_perigosa']);
  assert.equal(suggestionValueLabel(inQuestion.get('carga_perigosa')!), 'Não');
  assert.deepEqual(inBlock.map((s) => s.field), ['data_limite_necessidade', 'insurance_required']);

  // Respondida a pergunta, nada a dividir: tudo que sobrar fica no bloco.
  assert.equal(splitSuggestionsByQuestion(all, new Set()).inBlock.length, 3);
});
