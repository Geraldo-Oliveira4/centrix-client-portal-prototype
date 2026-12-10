// Sessão de demonstração da área da Freitas (analista), para o modo offline.
//
// O protótipo publicado não tem backend de pé, e a área do analista exige
// sessão: sem login real ninguém abria o Painel da Cotação. Esta sessão é
// FICTÍCIA e só nasce pelo botão "Entrar na demonstração" do /login, que só
// aparece com o modo offline ativo (`lib/offline/offline-store.ts`).
//
// O que ela não dá, de propósito:
//   - nenhum papel (`roles: []`): Administração (usuários, logs) continua
//     fechada, e o middleware não acha papel nenhum no token;
//   - nenhum token de verdade: `accessToken` não é JWT e não abre nada no
//     backend — as telas que dependem dele continuam dependendo.
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`.

import type { UserSession } from '../types/auth.ts';

/** Marca da sessão de demonstração (no lugar do refresh token). */
export const DEMO_REFRESH_TOKEN = 'demo-offline';
export const DEMO_ACCESS_TOKEN = 'demo-offline-sem-acesso';
/** Duração: um dia de apresentação. Depois o provider tenta renovar e cai no /login. */
export const DEMO_SESSION_MS = 8 * 60 * 60 * 1000;
/** Para onde o botão leva. */
export const DEMO_ENTRY_PATH = '/cotacao/painel';

export function buildDemoSession(nowMs: number): UserSession {
  return {
    accessToken: DEMO_ACCESS_TOKEN,
    refreshToken: DEMO_REFRESH_TOKEN,
    accessTokenExpires: nowMs + DEMO_SESSION_MS,
    user: {
      email: 'demonstracao@exemplo.local',
      name: 'Demonstração',
      roles: [],
    },
  };
}

export function isDemoSession(
  session: UserSession | null | undefined,
): boolean {
  return session?.refreshToken === DEMO_REFRESH_TOKEN;
}

/**
 * Destino do botão, levando o `?hoje=` da página de login (relógio da
 * demonstração). Qualquer outro parâmetro é descartado.
 */
export function demoEntryHref(search: string | null | undefined): string {
  let hoje: string | null = null;
  try {
    hoje = new URLSearchParams(search ?? '').get('hoje');
  } catch {
    hoje = null;
  }
  return hoje && /^\d{4}-\d{2}-\d{2}$/.test(hoje)
    ? `${DEMO_ENTRY_PATH}?hoje=${hoje}`
    : DEMO_ENTRY_PATH;
}
