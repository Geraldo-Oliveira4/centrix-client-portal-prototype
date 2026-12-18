// Sessão de demonstração da área da Freitas (analista), para o modo offline.
//
// O protótipo publicado não tem backend de pé, e a área do analista exige
// sessão. Para o link do Painel da Cotação abrir direto, sem login, a sessão
// FICTÍCIA é criada em silêncio pelo portão de `app/context/auth/auth-context.tsx`
// — só em `/cotacao/painel` e `/cotacao/kanban` (`isDemoGatePath`; o Kanban
// entrou em 18/12/2026, com dados de demonstração próprios) e só com o modo offline ativo
// (`lib/offline/offline-store.ts`). Com o backend de pé, login normal.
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
/** Duração: um dia de apresentação. */
export const DEMO_SESSION_MS = 8 * 60 * 60 * 1000;
/**
 * Folga mínima de uma sessão de demonstração já guardada para ser reaproveitada.
 * Abaixo disto o `AuthProvider` tentaria renovar (5 min antes do fim) num
 * backend que não existe e mandaria para o /login; o portão troca por uma nova.
 */
export const DEMO_MIN_REMAINING_MS = 10 * 60 * 1000;
/** As rotas que abrem direto no modo demonstração: o Painel e o Kanban. */
export const DEMO_GATE_PATHS = ['/cotacao/painel', '/cotacao/kanban'];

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

/** `/cotacao/painel` ou `/cotacao/kanban` (com ou sem barra final). */
export function isDemoGatePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.replace(/\/+$/, '') || '/';
  return DEMO_GATE_PATHS.includes(clean);
}

/**
 * O portão precisa perguntar se o modo é offline? Não, quando já há uma
 * sessão REAL guardada (login de verdade manda) ou uma de demonstração com
 * folga. Nos outros casos (sem sessão, sessão de demonstração perto do fim)
 * a resposta depende do modo.
 */
export function needsDemoDecision(
  stored: UserSession | null | undefined,
  nowMs: number,
): boolean {
  if (!stored) return true;
  if (!isDemoSession(stored)) return false;
  return stored.accessTokenExpires - nowMs < DEMO_MIN_REMAINING_MS;
}
