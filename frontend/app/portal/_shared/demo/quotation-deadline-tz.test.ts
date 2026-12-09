// O prazo de resposta nos passos ③ e ④, com o navegador em America/Sao_Paulo.
//
// Arquivo próprio porque o fuso precisa estar fixado antes de qualquer `Date`:
// o Node relê `process.env.TZ` a cada conversão, mas outro teste no mesmo
// processo poderia depender do fuso da máquina.
process.env.TZ = 'America/Sao_Paulo';

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { deadlinePhrase } from './quotation-checkout.ts';
import { snapshotFromDraft } from './quotation-form-snapshot.ts';

// O valor do `datetime-local` do passo ③: 11/12/2026 às 18h, hora de Brasília.
const CHOSEN = '2026-12-11T18:00';

test('o fuso do teste é o de Brasília (UTC-3)', () => {
  assert.equal(new Date(CHOSEN).getTimezoneOffset(), 180);
});

test('③ e ④ mostram o mesmo prazo, sem converter a hora escolhida', () => {
  assert.equal(deadlinePhrase(CHOSEN), 'sex, 11/12 às 18h');
});

test('o mesmo instante em UTC (como o payload devolve) volta para 18h', () => {
  const payload = new Date(CHOSEN).toISOString();
  assert.equal(payload, '2026-12-11T21:00:00.000Z');
  assert.equal(deadlinePhrase(payload), 'sex, 11/12 às 18h');
  assert.equal(deadlinePhrase('2026-12-11T18:00:00-03:00'), 'sex, 11/12 às 18h');
});

test('o prazo do snapshot da revisão é UTC sem fuso: não serve para a frase', () => {
  // Era a origem do "às 21h" no ④: o snapshot normaliza o prazo para comparar
  // edições, e a hora que sobra ali é a de Greenwich.
  const snapshot = snapshotFromDraft(
    { values: { desired_deadline: CHOSEN }, equipments: [], volumes: [] } as never,
    null,
  );
  assert.equal(snapshot.desired_deadline, '2026-12-11T21:00');
  assert.notEqual(deadlinePhrase(snapshot.desired_deadline as string), deadlinePhrase(CHOSEN));
});

test('virada de dia: 23h30 em Brasília é 02h30 do dia seguinte em UTC', () => {
  const late = '2026-12-31T23:30';
  assert.equal(deadlinePhrase(late), 'qui, 31/12 às 23h30');
  assert.equal(deadlinePhrase(new Date(late).toISOString()), 'qui, 31/12 às 23h30');
});

test('prazo inválido não vira frase', () => {
  assert.equal(deadlinePhrase(null), null);
  assert.equal(deadlinePhrase('2026-12-11T25:00'), null);
  assert.equal(deadlinePhrase('11/12/2026 18:00'), null);
});
