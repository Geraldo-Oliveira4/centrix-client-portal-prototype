'use client';

// Passo ③ da Nova Cotação: agentes e prazo de resposta.
//
// Os agentes são os que o cliente já tem (pré-aprovados pela Freitas, `GET
// /portal/agents`); agente pausado em Meus Agentes não aparece aqui, pela
// mesma regra que o tira da montagem da RFQ. A divisão "Recomendados para
// esta rota" x "Outros agentes" e a linha de histórico saem de
// `agent-route-history.ts` (puro, ilustrativo, determinístico).
//
// NENHUM ERRO DE DADO AQUI. As pendências de dado foram resolvidas no passo
// ②; este passo não tem o que acusar. Sem agente marcado, a frase diz que a
// Freitas escolhe — é uma escolha legítima, não uma falta.

import { useState } from 'react';
import { Clock } from 'lucide-react';

import { Button, Checkbox, Input, Label } from '@/components/ui';
import { useMyAgents } from '@/hooks/use-portal-agents';
import { deadlinePhrase } from '@/app/portal/_shared/demo/quotation-checkout';
import {
  routeLabel,
  splitAgentsForRoute,
  type AgentOption,
  type RouteEnds,
} from '@/app/portal/_shared/demo/agent-route-history';
import type { PortalAgent } from '@/types/portal-agent';

export function AgentsStep({
  route,
  selected,
  onSelectedChange,
  deadline,
  onDeadlineChange,
  onContinue,
}: {
  route: RouteEnds;
  /** `null` until the step decides the default (the route's recommended). */
  selected: ReadonlySet<string> | null;
  onSelectedChange: (ids: ReadonlySet<string>) => void;
  deadline: string;
  onDeadlineChange: (value: string) => void;
  onContinue: (agents: PortalAgent[]) => void;
}) {
  const { agents, isLoading, isError } = useMyAgents();
  const active = agents.filter((agent) => agent.active);
  const { recommended, others } = splitAgentsForRoute(active, route);
  const ids =
    selected ?? new Set(recommended.map((option) => option.agent.id));
  const label = routeLabel(route);

  const toggle = (id: string, on: boolean) => {
    const next = new Set(ids);
    if (on) next.add(id);
    else next.delete(id);
    onSelectedChange(next);
  };

  const chosen = active.filter((agent) => ids.has(agent.id));
  const phrase = deadlinePhrase(deadline);
  // The date picker only opens on "alterar": the default (+2 days) is right for
  // most requests, and an open datetime field reads as one more thing to fill.
  const [editingDeadline, setEditingDeadline] = useState(!phrase);

  return (
    <div className="space-y-6">
      <section className="portal-card space-y-6 p-6" aria-labelledby="agentes-titulo">
        <div className="space-y-1">
          <h3 id="agentes-titulo" className="portal-h3 text-lg">
            Quem recebe a solicitação
          </h3>
          <p className="text-sm text-foreground/75">
            {label
              ? `Rota ${label}. Os recomendados já vêm marcados; marque ou desmarque à vontade.`
              : 'Sem origem e destino definidos não há histórico por rota; marque os agentes que quiser.'}{' '}
            A Freitas revisa a solicitação antes de acionar os agentes.
          </p>
        </div>

        {isLoading ? (
          <p className="portal-body text-foreground/75">Carregando seus agentes…</p>
        ) : isError && active.length === 0 ? (
          <p className="portal-body text-foreground/75">
            Não foi possível carregar seus agentes agora. Você pode seguir: a
            Freitas escolhe os agentes desta rota.
          </p>
        ) : (
          <>
            <AgentList
              title="Recomendados para esta rota"
              empty="Nenhum agente com histórico suficiente nesta rota."
              options={recommended}
              ids={ids}
              onToggle={toggle}
            />
            <AgentList
              title="Outros agentes"
              empty="Todos os seus agentes estão entre os recomendados."
              options={others}
              ids={ids}
              onToggle={toggle}
            />
            <p className="text-[13px] text-foreground/70">
              Histórico de demonstração: pedidos desta rota respondidos e tempo
              médio até a resposta.
            </p>
          </>
        )}

        <div className="border-t border-border pt-5">
          {editingDeadline || !phrase ? (
            <div className="flex flex-col gap-2 sm:max-w-xs">
              <Label htmlFor="prazo-propostas" className="flex items-center gap-2 text-base font-medium">
                <Clock aria-hidden="true" className="h-5 w-5 text-brand-indigo" />
                Receber propostas até
              </Label>
              <Input
                id="prazo-propostas"
                type="datetime-local"
                value={deadline}
                autoFocus={!!phrase}
                onChange={(event) => onDeadlineChange(event.target.value)}
              />
              {phrase && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => setEditingDeadline(false)}
                >
                  Pronto
                </Button>
              )}
            </div>
          ) : (
            <p className="flex flex-wrap items-center gap-x-2 text-base text-foreground">
              <Clock aria-hidden="true" className="h-5 w-5 text-brand-indigo" />
              Receber propostas até <strong className="font-semibold">{phrase}</strong>
              <span aria-hidden="true" className="text-portal-neutral">·</span>
              <button
                type="button"
                onClick={() => setEditingDeadline(true)}
                className="min-h-9 font-medium text-brand-indigo underline underline-offset-4"
                aria-label={`Alterar o prazo, hoje ${phrase}`}
              >
                alterar
              </button>
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p role="status" className="text-sm text-foreground/75">
          {chosen.length === 0
            ? 'Nenhum agente marcado: a Freitas escolhe os agentes desta rota.'
            : chosen.length === 1
              ? '1 agente marcado.'
              : `${chosen.length} agentes marcados.`}
          {!deadline && ' Informe até quando quer receber as propostas.'}
        </p>
        <Button type="button" disabled={!deadline} onClick={() => onContinue(chosen)}>
          Continuar
        </Button>
      </div>
    </div>
  );
}

function AgentList({
  title,
  empty,
  options,
  ids,
  onToggle,
}: {
  title: string;
  empty: string;
  options: AgentOption<PortalAgent>[];
  ids: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-foreground">{title}</legend>
      {options.length === 0 ? (
        <p className="text-sm text-foreground/70">{empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {options.map(({ agent, line }) => {
            const id = `agente-${agent.id}`;
            return (
              <li key={agent.id} className="flex items-start gap-3 px-4 py-3">
                <Checkbox
                  id={id}
                  className="mt-1"
                  checked={ids.has(agent.id)}
                  onCheckedChange={(value) => onToggle(agent.id, value === true)}
                  aria-describedby={`${id}-historico`}
                />
                <div className="min-w-0">
                  <Label htmlFor={id} className="portal-body cursor-pointer font-medium">
                    {agent.name}
                  </Label>
                  <p id={`${id}-historico`} className="text-[13px] text-foreground/70">
                    {line}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
