'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  AuthProvider as BaseAuthProvider,
  LoaderComponent,
} from '@arboria-tech/arboria-ui';
import base_api from '@/lib/axios-config';
import { session } from '@/lib/session';
import {
  buildDemoSession,
  isDemoGatePath,
  needsDemoDecision,
} from '@/lib/demo-session';
import { ensureDataMode } from '@/lib/offline/offline-store';

// Portão do modo demonstração, só em /cotacao/painel e /cotacao/kanban: o link
// abre direto, sem passar pelo /login. Antes de montar o AuthProvider (que lê a
// sessão guardada UMA vez, ao montar, e manda para o /login se não houver),
// decide o modo pela regra do portal (`ensureDataMode`: `?offline=1`,
// `NEXT_PUBLIC_OFFLINE_DEMO=1` ou backend sem resposta). Offline: grava a sessão
// fictícia e sem papel (`lib/demo-session.ts`) e o provider já a encontra.
// Online: não grava nada e o login continua obrigatório. Outras rotas não
// passam pelo portão. Enquanto decide, um carregador — nunca o /login.
function DemoSessionGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const gated = isDemoGatePath(pathname);
  const [ready, setReady] = useState(!gated);

  useEffect(() => {
    if (ready) return;
    let alive = true;
    if (!needsDemoDecision(session.readSession(), Date.now())) {
      setReady(true);
      return;
    }
    void ensureDataMode().then((status) => {
      if (!alive) return;
      if (status.status === 'offline') {
        session.persistSession(buildDemoSession(Date.now()));
      }
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [ready]);

  if (!ready) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center">
        <LoaderComponent />
      </div>
    );
  }
  return <>{children}</>;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <DemoSessionGate>
    <BaseAuthProvider
      sessionManager={session}
      apiClient={base_api}
      postLoginRedirect="/home"
      publicRoutes={['/confirm-email', '/proposta', '/portal']}
    >
      {children}
    </BaseAuthProvider>
  </DemoSessionGate>
);
