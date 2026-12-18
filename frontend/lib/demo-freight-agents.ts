// Agentes de carga de demonstração da área da Freitas (analista).
//
// TUDO FICTÍCIO: o repositório é público. Uma lista só, lida pelo Painel da
// Cotação (`app/cotacao/painel/lib/panel-fixtures.ts`) e pelo Kanban em modo
// demonstração (`app/cotacao/kanban/lib/kanban-fixtures.ts`), para as duas
// telas concordarem sobre quem é homologado.
//
// Homologado = agente que a Freitas homologou (o fechamento que ela
// rentabiliza). Mistura de demonstração pedida em 18/12/2026: cerca de 1/3 dos
// agentes homologados — quatro de doze. São os de maior volume, como numa
// carteira real, então a fatia dos FECHAMENTOS com homologado fica acima de 1/3.
// Os três agentes do portal (Alpha Cargo, Gamma Logistics, Delta Freight) estão
// entre os homologados.
//
// PURO e sem o alias `@/`: roda sob `npm run test:unit`.

export interface DemoFreightAgent {
  id: string;
  name: string;
  homologated: boolean;
}

export const DEMO_FREIGHT_AGENTS: DemoFreightAgent[] = [
  { id: 'demo-agent-alpha', name: 'Alpha Cargo', homologated: true },
  { id: 'demo-agent-gamma', name: 'Gamma Logistics', homologated: true },
  { id: 'demo-agent-delta', name: 'Delta Freight', homologated: true },
  { id: 'demo-agent-beta', name: 'Beta Shipping', homologated: true },
  { id: 'demo-agent-epsilon', name: 'Epsilon Cargo', homologated: false },
  { id: 'demo-agent-zeta', name: 'Zeta Logistics', homologated: false },
  { id: 'demo-agent-eta', name: 'Eta Forwarding', homologated: false },
  { id: 'demo-agent-theta', name: 'Theta Freight', homologated: false },
  { id: 'demo-agent-iota', name: 'Iota Cargo', homologated: false },
  { id: 'demo-agent-kappa', name: 'Kappa Logistics', homologated: false },
  { id: 'demo-agent-lambda', name: 'Lambda Freight', homologated: false },
  { id: 'demo-agent-sigma', name: 'Sigma Cargo', homologated: false },
];

const BY_NAME = new Map(DEMO_FREIGHT_AGENTS.map((a) => [a.name, a]));

export function demoAgentByName(name: string): DemoFreightAgent | null {
  return BY_NAME.get(name) ?? null;
}

/** Agente fora da lista não é homologado: homologação é afirmação, não padrão. */
export function isHomologatedAgent(name: string): boolean {
  return BY_NAME.get(name)?.homologated === true;
}
