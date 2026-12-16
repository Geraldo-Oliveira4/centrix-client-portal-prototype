import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  INITIAL_STEP_STATE,
  REVIEW_BLOCKS,
  REVIEW_BLOCK_STEP,
  advance,
  canNavigateTo,
  editBlock,
  guardSubmit,
  isStepDone,
  navigateTo,
  type StepState,
} from './quotation-steps.ts';

const at = (current: StepState['current'], reviewReached = false): StepState => ({
  current,
  reviewReached,
});

test('documentos avança direto para dados', () => {
  const r = advance(INITIAL_STEP_STATE, 0);
  assert.equal(r.ok, true);
  assert.equal(r.state.current, 'dados');
});

test('dados não avança com pendência e fica onde está', () => {
  const r = advance(at('dados'), 3);
  assert.equal(r.ok, false);
  assert.equal(r.state.current, 'dados');
  if (!r.ok) assert.equal(r.reason, 'pendencias');
});

test('dados sem pendência vai para agentes; agentes vai para revisar', () => {
  const toAgents = advance(at('dados'), 0);
  assert.equal(toAgents.state.current, 'agentes');
  const toReview = advance(toAgents.state, 0);
  assert.equal(toReview.state.current, 'revisar');
  assert.equal(toReview.state.reviewReached, true);
});

test('a contagem de pendências só pesa no passo dados', () => {
  assert.equal(advance(at('agentes'), 5).state.current, 'revisar');
});

test('a barra só leva para trás', () => {
  const state = at('agentes');
  assert.equal(canNavigateTo(state, 'documentos'), true);
  assert.equal(canNavigateTo(state, 'dados'), true);
  assert.equal(canNavigateTo(state, 'agentes'), false);
  assert.equal(canNavigateTo(state, 'revisar'), false);
  assert.equal(navigateTo(state, 'revisar').current, 'agentes');
  assert.equal(navigateTo(state, 'dados').current, 'dados');
});

test('Editar de cada bloco abre o passo certo', () => {
  const review = at('revisar', true);
  for (const block of REVIEW_BLOCKS) {
    assert.equal(editBlock(review, block).current, REVIEW_BLOCK_STEP[block]);
  }
  assert.equal(editBlock(review, 'rota').current, 'dados');
  assert.equal(editBlock(review, 'carga').current, 'dados');
  assert.equal(editBlock(review, 'datas').current, 'dados');
  assert.equal(editBlock(review, 'particularidades').current, 'dados');
  assert.equal(editBlock(review, 'agentes').current, 'agentes');
  assert.equal(editBlock(review, 'agentes').current, 'agentes');
});

test('depois do Editar, Continuar volta ao checkout', () => {
  const review = at('revisar', true);
  const editingData = editBlock(review, 'carga');
  assert.equal(advance(editingData, 0).state.current, 'revisar');
  const editingAgents = editBlock(review, 'agentes');
  assert.equal(advance(editingAgents, 0).state.current, 'revisar');
});

test('depois do Editar, pendência nova ainda trava o passo dados', () => {
  const editing = editBlock(at('revisar', true), 'rota');
  const r = advance(editing, 1);
  assert.equal(r.ok, false);
  assert.equal(r.state.current, 'dados');
});

test('envio com pendência devolve ao passo dados em vez de errar no checkout', () => {
  const blocked = guardSubmit(at('revisar', true), 2);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.state.current, 'dados');
  assert.equal(guardSubmit(at('revisar', true), 0).ok, true);
});

test('passos percorridos aparecem como concluídos', () => {
  const state = at('agentes');
  assert.equal(isStepDone(state, 'documentos'), true);
  assert.equal(isStepDone(state, 'dados'), true);
  assert.equal(isStepDone(state, 'agentes'), false);
  assert.equal(isStepDone(state, 'revisar'), false);
  const editing = editBlock(at('revisar', true), 'rota');
  assert.equal(isStepDone(editing, 'revisar'), true);
  assert.equal(isStepDone(editing, 'dados'), false);
});
