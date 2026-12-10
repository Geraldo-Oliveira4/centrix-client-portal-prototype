'use client';

import { useEffect, useState } from 'react';
import { PlayCircle } from 'lucide-react';
import { Button } from '@/components/ui';
import { session } from '@/lib/session';
import { buildDemoSession, demoEntryHref } from '@/lib/demo-session';
import { ensureDataMode } from '@/lib/offline/offline-store';
import { useOfflineStatus } from '@/lib/offline/use-offline-status';

// "Entrar na demonstração": só existe com o modo offline ativo (o mesmo do
// portal: `?offline=1`, `NEXT_PUBLIC_OFFLINE_DEMO=1` ou backend indisponível no
// teste de saúde). Com o backend de pé, o login é o de sempre e este bloco não
// renderiza nada. A sessão criada é fictícia e sem papel (`lib/demo-session.ts`).
export function DemoEntry() {
  const status = useOfflineStatus();
  const [entering, setEntering] = useState(false);

  useEffect(() => {
    void ensureDataMode();
  }, []);

  if (status.status !== 'offline') return null;

  const enter = () => {
    setEntering(true);
    session.persistSession(buildDemoSession(Date.now()));
    // Navegação completa, não router.push: o AuthProvider só lê a sessão
    // guardada ao montar, e com push ele devolveria para cá.
    window.location.assign(demoEntryHref(window.location.search));
  };

  return (
    <div className="mb-6 rounded-lg border border-brand-orange/40 bg-brand-orange-50 p-4 dark:bg-transparent">
      <p className="text-sm font-medium text-foreground">Modo demonstração</p>
      <p className="mt-1 text-sm text-muted-foreground">
        O servidor não está disponível. Entre sem login para ver o Painel da
        Cotação com dados fictícios.
      </p>
      <Button className="mt-3 w-full" onClick={enter} disabled={entering}>
        <PlayCircle className="mr-2 h-4 w-4" />
        {entering ? 'Entrando…' : 'Entrar na demonstração'}
      </Button>
    </div>
  );
}
