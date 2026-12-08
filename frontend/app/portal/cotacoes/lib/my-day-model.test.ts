import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_QUOTATION_NOTICES,
  compareHref,
  groupMyDay,
  parseCompared,
  parseQuotationNotices,
  withCompared,
  resolveCotacoesTab,
} from './my-day-model.ts';

const params = (query: string) => new URLSearchParams(query);

test('aba: sem tab abre o Meu dia; links antigos continuam onde estavam', () => {
  assert.equal(resolveCotacoesTab(params('')), 'meu-dia');
  assert.equal(resolveCotacoesTab(params('tab=meu-dia')), 'meu-dia');
  assert.equal(resolveCotacoesTab(params('tab=funil')), 'funil');
  assert.equal(resolveCotacoesTab(params('tab=kanban')), 'funil');
  assert.equal(resolveCotacoesTab(params('destaque=abc')), 'funil', 'o cartão recém-enviado só existe no Kanban');
  assert.equal(resolveCotacoesTab(params('tab=aprovadas')), 'aprovadas');
  for (const old of ['historico', 'fechadas', 'negadas']) assert.equal(resolveCotacoesTab(params(`tab=${old}`)), 'historico');
  assert.equal(resolveCotacoesTab(params('tab=qualquer')), 'meu-dia');
});

type Q = {
  id: string;
  state: string;
  closed_at: string | null;
  updated_at: string;
  created_at: string;
};
const q = (id: string, state: string, extra: Partial<Q> = {}): Q => ({
  id,
  state,
  closed_at: null,
  updated_at: '2026-12-01T12:00:00Z',
  created_at: '2026-12-01T12:00:00Z',
  ...extra,
});

test('etapas: cada cotação cai em uma só; comparar x aprovar pelo comparativo já aberto', () => {
  const stages = groupMyDay<Q>({
    today: '2026-12-08',
    buckets: {
      aguardando_dados: [q('dados', 'AGUARDANDO_DADOS')],
      buscando_propostas: [q('cotando', 'COTANDO', { created_at: '2026-12-06T12:00:00Z' })],
      aguardando_aprovacao: [
        q('nova', 'ENVIADA_CLIENTE'),
        q('vista', 'ENVIADA_CLIENTE'),
        q('ja-aprovou', 'APROVADA_PELO_CLIENTE'),
      ],
    } as never,
    approved: [],
    compared: ['vista', 'ja-aprovou'],
  });
  const ids = Object.fromEntries(stages.map((s) => [s.id, s.rows.map((r) => r.id)]));
  assert.deepEqual(ids, {
    em_cotacao: ['dados', 'cotando'],
    comparar: ['nova'],
    aprovar: ['vista'],
    aprovadas: [],
  });
});

test('aprovadas: só os últimos 30 dias, mais recente primeiro, nada no futuro', () => {
  const [, , , approved] = groupMyDay<Q>({
    today: '2026-12-08',
    buckets: {},
    compared: [],
    approved: [
      q('dentro', 'FECHADA', { closed_at: '2026-11-19T12:00:00Z' }),
      q('limite', 'FECHADA', { closed_at: '2026-11-08T12:00:00Z' }),
      q('fora', 'FECHADA', { closed_at: '2026-11-07T12:00:00Z' }),
      q('hoje', 'APROVADA_PELO_CLIENTE', { updated_at: '2026-12-08T09:00:00Z' }),
      q('futuro', 'FECHADA', { closed_at: '2026-12-20T12:00:00Z' }),
    ],
  });
  assert.deepEqual(approved.rows.map((r) => r.id), ['hoje', 'dentro', 'limite']);
});

test('comparativo aberto: lista sem repetição, lixo descartado', () => {
  assert.deepEqual(parseCompared(null), []);
  assert.deepEqual(parseCompared('{lixo'), []);
  assert.deepEqual(parseCompared(JSON.stringify(['a', 3, 'a', 'b'])), ['a', 'b']);
  const list = ['a'];
  assert.equal(withCompared(list, 'a'), list, 'já marcado: mesma referência, nada a gravar');
  assert.deepEqual(withCompared(list, 'b'), ['a', 'b']);
});

test('comparar: abre o detalhe já na comparação e volta para o Meu dia', () => {
  assert.equal(compareHref('x1'), '/portal/cotacao/x1?retorno=%2Fportal%2Fcotacoes%3Ftab%3Dmeu-dia#comparar');
});

test('avisos de cotação: padrão ligado, valores desconhecidos descartados', () => {
  assert.deepEqual(parseQuotationNotices(null), DEFAULT_QUOTATION_NOTICES);
  assert.deepEqual(parseQuotationNotices('{lixo'), DEFAULT_QUOTATION_NOTICES);
  const p = parseQuotationNotices(JSON.stringify({ on: { vencendo: false, sms: true, aprovada: 'sim' }, minProposals: 7 }));
  assert.deepEqual(p, { on: { comparativo: true, vencendo: false, aprovada: true }, minProposals: 2 });
  assert.equal(parseQuotationNotices(JSON.stringify({ minProposals: 4 })).minProposals, 4);
});
