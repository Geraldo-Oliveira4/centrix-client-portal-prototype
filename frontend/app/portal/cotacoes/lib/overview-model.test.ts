import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_QUOTATION_NOTICES,
  agentsAnswered,
  answeredRatio,
  approvedArrival,
  approvedProposal,
  compareHref,
  decisionSummary,
  groupOverview,
  groupScenarios,
  matchesCompany,
  matchesModal,
  matchesOverviewSearch,
  overviewTotal,
  parseQuotationNotices,
  pickOverviewStage,
  readyCount,
  readyToCompare,
  scenariosValidity,
  resolveCotacoesTab,
  shipmentStatus,
  validityBadge,
} from './overview-model.ts';
import {
  CLIENT_COMPANIES,
  companyOf,
  parseImporterOverrides,
} from '../../_shared/demo/client-companies.ts';

const params = (query: string) => new URLSearchParams(query);
const TODAY = '2026-12-08';

test('aba: sem tab abre a Visão geral; ?tab=meu-dia e os links antigos continuam funcionando', () => {
  assert.equal(resolveCotacoesTab(params('')), 'visao-geral');
  assert.equal(resolveCotacoesTab(params('tab=visao-geral')), 'visao-geral');
  assert.equal(resolveCotacoesTab(params('tab=meu-dia')), 'visao-geral', 'o nome até 08/12/2026');
  assert.equal(resolveCotacoesTab(params('tab=funil')), 'funil');
  assert.equal(resolveCotacoesTab(params('tab=kanban')), 'funil');
  assert.equal(resolveCotacoesTab(params('destaque=abc')), 'funil', 'o cartão recém-enviado só existe no Kanban');
  assert.equal(resolveCotacoesTab(params('tab=aprovadas')), 'aprovadas');
  for (const old of ['historico', 'fechadas', 'negadas']) assert.equal(resolveCotacoesTab(params(`tab=${old}`)), 'historico');
  assert.equal(resolveCotacoesTab(params('tab=qualquer')), 'visao-geral');
});

test('comparativo: abre o detalhe já no mapa e volta para a Visão geral', () => {
  assert.equal(compareHref('x1'), '/portal/cotacao/x1?retorno=%2Fportal%2Fcotacoes%3Ftab%3Dvisao-geral#comparar');
});

type Q = {
  id: string;
  state: string;
  reference: string;
  client_reference: string | null;
  closed_at: string | null;
  updated_at: string;
  created_at: string;
};
const q = (id: string, state: string, extra: Partial<Q> = {}): Q => ({
  id,
  state,
  reference: 'COT-2026-0001',
  client_reference: null,
  closed_at: null,
  updated_at: '2026-12-01T12:00:00Z',
  created_at: '2026-12-01T12:00:00Z',
  ...extra,
});

test('blocos: cada cotação cai em um só, com as colunas do Kanban', () => {
  const g = groupOverview<Q>({
    today: TODAY,
    buckets: {
      aguardando_dados: [q('dados', 'AGUARDANDO_DADOS')],
      buscando_propostas: [q('cotando', 'COTANDO')],
      aguardando_aprovacao: [
        q('antiga', 'ENVIADA_CLIENTE'),
        q('recente', 'ENVIADA_CLIENTE', { created_at: '2026-12-05T12:00:00Z' }),
        q('ja-aprovou', 'APROVADA_PELO_CLIENTE'),
      ],
    } as never,
    approved: [
      q('dentro', 'FECHADA', { closed_at: '2026-11-19T12:00:00Z' }),
      q('limite', 'FECHADA', { closed_at: '2026-11-08T12:00:00Z' }),
      q('fora', 'FECHADA', { closed_at: '2026-11-07T12:00:00Z' }),
      q('futuro', 'FECHADA', { closed_at: '2026-12-20T12:00:00Z' }),
    ],
  });
  const ids = (rows: Q[]) => rows.map((r) => r.id);
  assert.deepEqual(ids(g.missing), ['dados']);
  assert.deepEqual(ids(g.deciding), ['recente', 'antiga'], 'APROVADA_PELO_CLIENTE fica fora, como no Kanban');
  assert.deepEqual(ids(g.waiting), ['cotando']);
  assert.deepEqual(ids(g.approved), ['dentro', 'limite'], 'últimos 30 dias, nada no futuro');
});

test('cenários: cotações do mesmo pedido viram um grupo; sem pedido, cada uma sozinha', () => {
  const rows = [
    q('mar', 'ENVIADA_CLIENTE', { client_reference: 'PO-4596' }),
    q('outra', 'ENVIADA_CLIENTE', { client_reference: 'PO-4597' }),
    q('aereo', 'ENVIADA_CLIENTE', { client_reference: 'po 4596' }),
    q('sem-po-1', 'ENVIADA_CLIENTE'),
    q('sem-po-2', 'ENVIADA_CLIENTE'),
  ];
  const groups = groupScenarios(rows);
  assert.deepEqual(
    groups.map((g) => g.quotations.map((r) => r.id)),
    [['mar', 'aereo'], ['outra'], ['sem-po-1'], ['sem-po-2']],
    'PO comparada sem separador nem caixa; ordem do primeiro de cada grupo',
  );
});

// Propostas no formato do mapa: Alpha mais barata e mais lenta, Gamma mais cara e mais rápida.
const alpha = { id: 'alpha', agent_id: 'alpha', total_brl: 6490, transit_time: 29, validity: '2026-12-24' };
const gamma = { id: 'gamma', agent_id: 'gamma', total_brl: 7120, transit_time: 27, validity: '2026-12-26' };
const semPreco = { id: 'delta', agent_id: 'delta', total_brl: 0, transit_time: 33, validity: null };

test('recomendada × menor custo: sem necessidade, a da API; se ela é a mais barata, "também é o menor custo"', () => {
  const s = decisionSummary([alpha, gamma, semPreco], { today: TODAY, readyDate: '2026-12-08', apiRecommendedId: 'alpha' });
  assert.equal(s.recommended?.proposal.id, 'alpha');
  assert.equal(s.recommended?.arrival, '2027-01-06', 'carga pronta + 29 dias, a mesma chegada do mapa');
  assert.equal(s.sameAsCheapest, true);
  assert.equal(s.cheapest, null);
  assert.equal(s.validCount, 2, 'a sem preço não conta');
});

test('recomendada × menor custo: com necessidade, a que chega a tempo vence e a mais barata aparece ao lado', () => {
  // COT-2026-0016 da demonstração: necessidade 05/01; só a Gamma chega a tempo.
  const s = decisionSummary([alpha, gamma], { today: TODAY, readyDate: '2026-12-08', needBy: '2027-01-05', apiRecommendedId: 'alpha' });
  assert.equal(s.recommended?.proposal.id, 'gamma');
  assert.equal(s.recommended?.onTime, true);
  assert.equal(s.sameAsCheapest, false);
  assert.equal(s.cheapest?.proposal.id, 'alpha');
  assert.equal(s.cheapest?.arrival, '2027-01-06');
  assert.equal(s.cheapest?.onTime, false);
});

test('recomendada × menor custo: uma proposta válida só não é "menor custo" de ninguém', () => {
  const s = decisionSummary([alpha, semPreco], { today: TODAY, apiRecommendedId: 'alpha' });
  assert.equal(s.recommended?.proposal.id, 'alpha');
  assert.equal(s.sameAsCheapest, false);
  assert.equal(s.cheapest, null);
  assert.equal(s.validCount, 1);
});

test('recomendada × menor custo: sem recomendação válida, nada é inventado', () => {
  const s = decisionSummary([alpha, gamma], { today: TODAY, apiRecommendedId: null });
  assert.equal(s.recommended, null);
  assert.equal(s.cheapest, null);
  assert.equal(s.sameAsCheapest, false);
});

test('validade: destaque quando vence em até 1 dia', () => {
  assert.deepEqual(validityBadge('2026-12-09', TODAY), { label: 'Vence amanhã', urgent: true });
  assert.deepEqual(validityBadge('2026-12-08T23:00:00Z', TODAY), { label: 'Vence hoje', urgent: true });
  assert.deepEqual(validityBadge('2026-12-07', TODAY), { label: 'Vencida', urgent: true });
  assert.deepEqual(validityBadge('2026-12-24', TODAY), { label: 'Válida até 24/12', urgent: false });
  assert.equal(validityBadge(null, TODAY), null);
});

test('aguardam propostas: "N de M agentes responderam" e quando já dá para comparar', () => {
  assert.equal(agentsAnswered(2, 4), '2 de 4 agentes responderam');
  assert.equal(agentsAnswered(0, 4), '0 de 4 agentes responderam');
  assert.equal(agentsAnswered(5, 4), '5 de 5 agentes responderam', 'nunca menos convidados do que respostas');
  assert.equal(agentsAnswered(1, 0), '1 proposta recebida');
  assert.equal(readyToCompare(2, 2), true);
  assert.equal(readyToCompare(2, 3), false, 'o mesmo limite do aviso "Comparativo pronto"');
  assert.equal(readyToCompare(1, 1), false, 'comparar exige ao menos duas');
});

test('busca: pelo número da cotação ou do pedido, sem depender de separador', () => {
  const row = { reference: 'COT-2026-0016', client_reference: 'PO-4596' };
  for (const term of ['', 'COT-2026-0016', 'cot 2026 0016', '0016', '16', 'PO-4596', '4596', 'po4596'])
    assert.equal(matchesOverviewSearch(row, term), true, term);
  for (const term of ['17', '4597', 'PO-4597', 'Rolamentos'])
    assert.equal(matchesOverviewSearch(row, term), false, term);
  assert.equal(matchesOverviewSearch({ reference: 'COT-2026-0116', client_reference: null }, '16'), false, 'número curto não acha por trecho');
});

test('empresa: a salva vence; AGUARDANDO_DADOS ainda não tem; as demais, uma unidade estável', () => {
  assert.ok(CLIENT_COMPANIES.length > 1);
  const row = (id: string, ref: number, state = 'ENVIADA_CLIENTE') => ({ id, reference: `COT-2026-${String(ref).padStart(4, '0')}`, state });
  assert.equal(companyOf(row('a', 16), {}), companyOf(row('a', 16), {}), 'estável');
  assert.notEqual(companyOf(row('a', 16), {}), companyOf(row('b', 17), {}), 'as duas unidades aparecem');
  assert.equal(companyOf(row('c', 19, 'AGUARDANDO_DADOS'), {}), null);
  assert.equal(companyOf(row('c', 19, 'AGUARDANDO_DADOS'), { c: 'filial' }), 'filial');
  assert.deepEqual(parseImporterOverrides(JSON.stringify({ c: 'filial', d: 'inventada', e: 3 })), { c: 'filial' });
  assert.deepEqual(parseImporterOverrides('{lixo'), {});
  assert.equal(matchesCompany('matriz', ''), true, '"Todas as empresas"');
  assert.equal(matchesCompany(null, 'matriz'), false);
  assert.equal(matchesCompany('matriz', 'matriz'), true);
});

test('total do topo: segue o filtro de empresa, conta cada cotação uma vez', () => {
  const rows = [
    { id: 'a', company: 'matriz' },
    { id: 'b', company: 'filial' },
    { id: 'a', company: 'matriz' },
    { id: 'c', company: null },
  ];
  const of = (r: { company: string | null }) => r.company;
  assert.equal(overviewTotal(rows, 2, of, ''), 5, 'todas: 3 cotações distintas + 2 rascunhos');
  assert.equal(overviewTotal(rows, 2, of, 'matriz'), 1, 'rascunho e cotação sem empresa ficam fora');
  assert.equal(overviewTotal(rows, 2, of, 'filial'), 1);
  const all = overviewTotal(rows, 0, of, '');
  const perCompany = CLIENT_COMPANIES.reduce((n, c) => n + overviewTotal(rows, 0, of, c.id), 0);
  assert.equal(all - perCompany, 1, 'a diferença é só a cotação ainda sem empresa');
});

test('aprovadas: proposta aprovada e status do embarque', () => {
  const win = { id: 'w', is_winner: true };
  assert.equal(approvedProposal({ state: 'FECHADA', proposals: [{ id: 'x' }, win] }), win);
  assert.equal(approvedProposal({ state: 'COTANDO', proposals: [{ id: 'x' }, { id: 'y' }] }, 'y')?.id, 'y', 'a escolhida no overlay V2');
  assert.equal(approvedProposal({ state: 'FECHADA', proposals: [], best_proposal: { id: 'b' } })?.id, 'b');
  assert.equal(approvedProposal({ state: 'COTANDO', proposals: [] }), null);
  const closed = { data_prontidao: null, closed_at: '2026-11-21T10:00:00Z', updated_at: '2026-11-22T10:00:00Z' };
  assert.equal(approvedArrival(closed, { transit_time: 30 }, TODAY), '2026-12-21', 'sem prontidão: dia da aprovação + trânsito');
  assert.equal(approvedArrival({ ...closed, data_prontidao: '2026-12-01' }, { transit_time: 30 }, TODAY), '2026-12-31');
  assert.equal(approvedArrival(closed, null, TODAY), null);
  assert.equal(shipmentStatus('solicitado'), 'Booking solicitado');
  assert.equal(shipmentStatus('aguardando_prontidao'), 'Aguardando prontidão da carga');
  assert.equal(shipmentStatus('embarcado'), 'Em trânsito');
  assert.equal(shipmentStatus(null), 'Embarque a abrir');
});

test('avisos de cotação: padrão ligado, valores desconhecidos descartados', () => {
  assert.deepEqual(parseQuotationNotices(null), DEFAULT_QUOTATION_NOTICES);
  assert.deepEqual(parseQuotationNotices('{lixo'), DEFAULT_QUOTATION_NOTICES);
  const p = parseQuotationNotices(JSON.stringify({ on: { vencendo: false, sms: true, aprovada: 'sim' }, minProposals: 7 }));
  assert.deepEqual(p, { on: { comparativo: true, vencendo: false, aprovada: true }, minProposals: 2 });
  assert.equal(parseQuotationNotices(JSON.stringify({ minProposals: 4 })).minProposals, 4);
});

test('busca acha pelo produto e pelo exportador, sem caixa e sem acento', () => {
  const q = { reference: 'COT-2026-0016', client_reference: 'PO-4596', product: 'Válvulas de aço inox', exporter_name: 'Fornecedor Exemplo Ásia' };
  assert.ok(matchesOverviewSearch(q, 'valvula'));
  assert.ok(matchesOverviewSearch(q, 'ACO INOX'));
  assert.ok(matchesOverviewSearch(q, 'exemplo asia'));
  assert.ok(matchesOverviewSearch(q, '16'));
  assert.ok(!matchesOverviewSearch(q, 'parafuso'));
  // Número continua sendo só da cotação ou do pedido.
  assert.ok(!matchesOverviewSearch({ ...q, product: 'Peça 9999' }, '9999'));
});

test('filtro de modal: vazio é "Todos os modais"', () => {
  assert.ok(matchesModal('AEREO', ''));
  assert.ok(matchesModal('AEREO', 'AEREO'));
  assert.ok(!matchesModal('MARITIMO', 'AEREO'));
  assert.ok(!matchesModal(null, 'AEREO'));
});

test('barra de respostas: fração dos convidados, sem barra sem convidados', () => {
  assert.equal(answeredRatio(2, 4), 0.5);
  assert.equal(answeredRatio(0, 4), 0);
  assert.equal(answeredRatio(5, 3), 1);
  assert.equal(answeredRatio(3, 0), null);
});

test('cabeçalho dos cenários: a validade que vence primeiro, no plural', () => {
  assert.deepEqual(scenariosValidity(['2026-12-27', '2026-12-25'], TODAY), { label: 'Válidas até 25/12', urgent: false });
  assert.deepEqual(scenariosValidity(['2026-12-27', '2026-12-09'], TODAY), { label: 'Vence amanhã', urgent: true });
  assert.deepEqual(scenariosValidity(['2026-12-27', null], TODAY), { label: 'Válida até 27/12', urgent: false });
  assert.equal(scenariosValidity([null, undefined], TODAY), null);
});

test('chip padrão: Para aprovar; sem nada para aprovar, o primeiro com item', () => {
  const counts = (cotando: number, aprovar: number, aprovadas: number) => ({ cotando, aprovar, aprovadas });
  assert.equal(pickOverviewStage({ counts: counts(4, 6, 9) }), 'aprovar');
  assert.equal(pickOverviewStage({ counts: counts(4, 0, 9) }), 'cotando');
  assert.equal(pickOverviewStage({ counts: counts(0, 0, 9) }), 'aprovadas');
  assert.equal(pickOverviewStage({ counts: counts(0, 0, 0) }), 'aprovar');
});

test('chip guardado vale se tiver item; o clicado nesta visita vale sempre', () => {
  const counts = { cotando: 4, aprovar: 6, aprovadas: 0 };
  assert.equal(pickOverviewStage({ counts, stored: 'cotando' }), 'cotando');
  assert.equal(pickOverviewStage({ counts, stored: 'aprovadas' }), 'aprovar');
  assert.equal(pickOverviewStage({ counts, stored: 'lixo' }), 'aprovar');
  assert.equal(pickOverviewStage({ counts, stored: 'cotando', clicked: 'aprovadas' }), 'aprovadas');
});

test('prontas para comparar: o mesmo limite do aviso', () => {
  const q = (...prices: number[]) => ({ proposals: prices.map((total_brl) => ({ total_brl })) });
  assert.equal(readyCount([q(100, 200), q(100), q(100, 0), q(1, 2, 3)], 2), 2);
  assert.equal(readyCount([q(100, 200), q(1, 2, 3)], 3), 1);
});
