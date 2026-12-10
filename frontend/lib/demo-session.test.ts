import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDemoSession,
  DEMO_ENTRY_PATH,
  DEMO_SESSION_MS,
  demoEntryHref,
  isDemoSession,
} from './demo-session.ts';

test('sessão de demonstração: sem papel, sem token de verdade, marcada', () => {
  const s = buildDemoSession(1_000);
  assert.deepEqual(s.user.roles, []);
  assert.equal(s.accessToken.split('.').length, 1); // não é JWT
  assert.equal(s.accessTokenExpires, 1_000 + DEMO_SESSION_MS);
  assert.ok(s.user.email.endsWith('@exemplo.local'));
  assert.equal(isDemoSession(s), true);
});

test('sessão real não é confundida com a de demonstração', () => {
  assert.equal(
    isDemoSession({
      accessToken: 'a.b.c',
      refreshToken: 'r',
      accessTokenExpires: 0,
      user: { email: 'x', name: 'x', roles: ['admin'] },
    }),
    false,
  );
  assert.equal(isDemoSession(null), false);
});

test('destino do botão leva só o ?hoje= válido', () => {
  assert.equal(demoEntryHref(''), DEMO_ENTRY_PATH);
  assert.equal(
    demoEntryHref('?hoje=2026-12-10&x=1'),
    `${DEMO_ENTRY_PATH}?hoje=2026-12-10`,
  );
  assert.equal(demoEntryHref('?hoje=amanha'), DEMO_ENTRY_PATH);
  assert.equal(demoEntryHref(null), DEMO_ENTRY_PATH);
});
