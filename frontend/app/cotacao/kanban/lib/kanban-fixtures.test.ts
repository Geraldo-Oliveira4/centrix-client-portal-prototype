import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { KanbanCard } from '../../../../types/quotation.ts';
import {
  buildDemoFreightAgents,
  buildKanbanFixtures,
} from './kanban-fixtures.ts';
import {
  closedWinner,
  hasHomologationData,
  indexAgents,
  isWithinClosingRange,
  matchesHomologado,
} from './closing-filters.ts';

const TODAY = '2026-12-18';

function allCards(): KanbanCard[] {
  return Object.values(buildKanbanFixtures(TODAY)).flatMap((c) => c.items);
}

test('kanban de demonstração: mesma data, mesmos dados; contagem bate com os itens', () => {
  assert.deepEqual(buildKanbanFixtures(TODAY), buildKanbanFixtures(TODAY));
  for (const col of Object.values(buildKanbanFixtures(TODAY)))
    assert.equal(col.count, col.items.length);
  assert.ok(allCards().length > 50);
});

test('toda FECHADA tem data de fechamento e agente vencedor cadastrado', () => {
  const agents = indexAgents(buildDemoFreightAgents());
  const closed = allCards().filter((c) => c.state === 'FECHADA');
  assert.ok(closed.length > 10);
  for (const c of closed) {
    assert.ok(c.closed_at, c.reference);
    const w = closedWinner(c, agents);
    assert.ok(w, c.reference);
    assert.equal(typeof w!.homologated, 'boolean');
  }
  // Só fechada tem vencedor.
  for (const c of allCards().filter((c) => c.state !== 'FECHADA'))
    assert.equal(c.winning_agent_id, null, c.reference);
});

test('agentes de demonstração: cerca de 1/3 homologados; as fechadas misturam os dois', () => {
  const list = buildDemoFreightAgents();
  const share = list.filter((a) => a.homologated).length / list.length;
  assert.ok(share >= 0.25 && share <= 0.4);
  const agents = indexAgents(list);
  const closed = allCards().filter((c) => c.state === 'FECHADA');
  const sim = closed.filter((c) => matchesHomologado(c, agents, 'SIM')).length;
  const nao = closed.filter((c) => matchesHomologado(c, agents, 'NAO')).length;
  assert.ok(sim > 0 && nao > 0);
  assert.equal(sim + nao, closed.length);
});

test('filtro homologado: Todos passa tudo; Sim/Não nunca casam cotação sem fechamento', () => {
  const agents = indexAgents(buildDemoFreightAgents());
  const open = { state: 'COTANDO' as const, winning_agent_id: null };
  assert.equal(matchesHomologado(open, agents, 'TODOS'), true);
  assert.equal(matchesHomologado(open, agents, 'SIM'), false);
  assert.equal(matchesHomologado(open, agents, 'NAO'), false);
  // Agente sem o campo: homologação desconhecida não casa com Sim nem com Não.
  const unknown = indexAgents([{ id: 'x', name: 'Agente X' }]);
  const closed = { state: 'FECHADA' as const, winning_agent_id: 'x' };
  assert.deepEqual(closedWinner(closed, unknown), {
    name: 'Agente X',
    homologated: null,
  });
  assert.equal(matchesHomologado(closed, unknown, 'SIM'), false);
  assert.equal(matchesHomologado(closed, unknown, 'NAO'), false);
});

test('data de fechamento: limites inclusivos; sem fechamento não casa com período ativo', () => {
  const iso = new Date('2026-12-10T15:00:00').toISOString();
  assert.equal(isWithinClosingRange(iso, '', ''), true);
  assert.equal(isWithinClosingRange(null, '', ''), true);
  assert.equal(isWithinClosingRange(null, '2026-12-01', ''), false);
  assert.equal(isWithinClosingRange(iso, '2026-12-10', '2026-12-10'), true);
  assert.equal(isWithinClosingRange(iso, '2026-12-11', ''), false);
  assert.equal(isWithinClosingRange(iso, '', '2026-12-09'), false);
});

test('filtro homologado só aparece quando algum agente carregado traz o campo', () => {
  // Modo demonstração: todos trazem.
  assert.equal(hasHomologationData(buildDemoFreightAgents()), true);
  // API de hoje: nenhum traz.
  assert.equal(hasHomologationData([{ id: 'a' }, { id: 'b' }] as never), false);
  assert.equal(hasHomologationData([]), false);
  assert.equal(hasHomologationData(undefined), false);
  // Basta um, inclusive um "false".
  assert.equal(
    hasHomologationData([{}, { homologated: false }] as never),
    true,
  );
});
