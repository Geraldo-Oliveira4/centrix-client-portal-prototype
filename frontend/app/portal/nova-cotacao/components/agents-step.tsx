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

import { Clock, Users } from 'lucide-react';

import { Button, Checkbox, Input, Label } from '@/components/ui';
import { useMyAgents } from '@/hooks/use-portal-agents';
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

  return (
    <div className="space-y-6">
      <section className="portal-card space-y-4 p-6" aria-labelledby="agentes-titulo">
        <div className="space-y-1">
          <h2 id="agentes-titulo" className="portal-h3 flex items-center gap-2">
            <Users className="h-6 w-6 text-brand-indigo" />
            Agentes que recebem a solicitação
          </h2>
          <p className="portal-small text-portal-neutral">
            {label
              ? `Rota ${label}. Os recomendados já vêm marcados; marque ou desmarque à vontade.`
              : 'Sem origem e destino definidos não há histórico por rota; marque os agentes que quiser.'}{' '}
            A Freitas revisa a solicitação antes de acionar os agentes.
          </p>
        </div>

        {isLoading ? (
          <p className="portal-body text-portal-neutral">Carregando seus agentes…</p>
        ) : isError && active.length === 0 ? (
          <p className="portal-body text-portal-neutral">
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
            <p className="portal-small text-portal-neutral">
              Histórico de demonstração: pedidos desta rota respondidos e tempo
              médio até a resposta.
            </p>
          </>
        )}
      </section>

      <section className="portal-card space-y-4 p-6" aria-labelledby="prazo-titulo">
        <h2 id="prazo-titulo" className="portal-h3 flex items-center gap-2">
          <Clock className="h-6 w-6 text-brand-indigo" />
          Prazo para receber as propostas
        </h2>
        <div className="flex max-w-xs flex-col gap-2">
          <Label htmlFor="prazo-propostas">Receber propostas até (data e hora)</Label>
          <Input
            id="prazo-propostas"
            type="datetime-local"
            value={deadline}
            onChange={(event) => onDeadlineChange(event.target.value)}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-4">
        <p role="status" className="portal-small text-portal-neutral">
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
      <legend className="portal-body font-medium text-foreground">{title}</legend>
      {options.length === 0 ? (
        <p className="portal-small text-portal-neutral">{empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {options.map(({ agent, line }) => {
            const id = `agente-${agent.id}`;
            return (
              <li key={agent.id} className="flex items-start gap-2 px-4 py-2">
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
                  <p id={`${id}-historico`} className="portal-small text-portal-neutral">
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
