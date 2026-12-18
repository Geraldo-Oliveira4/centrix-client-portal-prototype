import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDemoSession,
  DEMO_SESSION_MS,
  isDemoGatePath,
  isDemoSession,
  needsDemoDecision,
} from './demo-session.ts';

const REAL = {
  accessToken: 'a.b.c',
  refreshToken: 'r',
  accessTokenExpires: 0,
  user: { email: 'x', name: 'x', roles: ['admin'] },
};

test('sessão de demonstração: sem papel, sem token de verdade, marcada', () => {
  const s = buildDemoSession(1_000);
  assert.deepEqual(s.user.roles, []);
  assert.equal(s.accessToken.split('.').length, 1); // não é JWT
  assert.equal(s.accessTokenExpires, 1_000 + DEMO_SESSION_MS);
  assert.ok(s.user.email.endsWith('@exemplo.local'));
  assert.equal(isDemoSession(s), true);
});

test('sessão real não é confundida com a de demonstração', () => {
  assert.equal(isDemoSession(REAL), false);
  assert.equal(isDemoSession(null), false);
});

test('o portão vale só para /cotacao/painel e /cotacao/kanban', () => {
  assert.equal(isDemoGatePath('/cotacao/painel'), true);
  assert.equal(isDemoGatePath('/cotacao/painel/'), true);
  assert.equal(isDemoGatePath('/cotacao/kanban'), true);
  assert.equal(isDemoGatePath('/cotacao/kanban/'), true);
  assert.equal(isDemoGatePath('/cotacao/nova-cotacao'), false);
  assert.equal(isDemoGatePath('/cotacao/painel-x'), false);
  assert.equal(isDemoGatePath('/cotacao'), false);
  assert.equal(isDemoGatePath('/login'), false);
  assert.equal(isDemoGatePath(null), false);
});

test('sessão real guardada nunca é trocada pela de demonstração', () => {
  assert.equal(needsDemoDecision(REAL, 10_000_000), false);
});

test('sem sessão, ou com a de demonstração perto do fim, o modo decide', () => {
  const now = 1_000_000;
  assert.equal(needsDemoDecision(null, now), true);
  assert.equal(needsDemoDecision(buildDemoSession(now), now), false);
  assert.equal(
    needsDemoDecision(buildDemoSession(now), now + DEMO_SESSION_MS - 60_000),
    true,
  );
  assert.equal(
    needsDemoDecision(buildDemoSession(now), now + DEMO_SESSION_MS + 1),
    true,
  );
});
