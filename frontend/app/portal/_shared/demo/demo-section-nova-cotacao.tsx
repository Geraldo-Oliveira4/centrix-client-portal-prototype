'use client';

// Seção INTERNA do painel: o histórico que alimenta "Começar de uma cotação
// frequente" (passo 1 da Nova Cotação). Só existe em build com
// NEXT_PUBLIC_PROTO_INTERNAL=1 (import dinâmico com condição inline em
// `demo-sections.tsx`).

import Link from 'next/link';

import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

import { NO_HISTORY_KEY, parseNoHistory } from './frequent-quotations';
import { setDemoValue, useDemoValue } from './use-demo-store';

export function NovaCotacaoSection() {
  const noHistory = useDemoValue(NO_HISTORY_KEY, parseNoHistory);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label
            htmlFor="demo-nova-cotacao-sem-historico"
            className="portal-body font-medium text-foreground"
          >
            Simular cliente sem histórico
          </Label>
          <p className="portal-small text-portal-neutral">
            Ligado, o passo 1 abre como para quem nunca cotou: sem “Começar de
            uma cotação frequente”. Desligado, os cartões saem das cotações
            anteriores deste cliente.
          </p>
        </div>
        <Switch
          id="demo-nova-cotacao-sem-historico"
          checked={noHistory}
          onCheckedChange={(checked) => setDemoValue(NO_HISTORY_KEY, checked)}
          aria-label="Simular cliente sem histórico"
        />
      </div>
      <p className="portal-small text-portal-neutral">
        Amostra CIF: no passo 1, envie um arquivo com “cif” no nome (ex.:
        invoice-cif-demo.pdf). A leitura vem em CIF e o passo 2 pede o seguro,
        com o aviso “No CIF, informe o seguro da carga.”
      </p>
      <p className="portal-small text-portal-neutral">
        Abrir:{' '}
        <Link
          className="text-brand-indigo underline underline-offset-2"
          href="/portal/nova-cotacao"
        >
          Nova Cotação
        </Link>
      </p>
    </div>
  );
}
