import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { addDays } from '../demo-clock.ts';

import {
  buildOfflineFixtures,
  buildPreviewData,
  OFFLINE_CLIENT,
} from './fixtures.ts';
import {
  createOfflineBackend,
  OFFLINE_UPLOAD_REFUSAL,
} from './offline-backend.ts';
import { frequentQuotations } from '../../app/portal/_shared/demo/frequent-quotations.ts';
import { isConcludedShipment } from '../../types/portal-shipment.ts';
import { buildShipmentIndicators } from '../../app/portal/embarques/lib/shipment-indicators.ts';

const TODAY = '2026-11-12';
const backend = () => createOfflineBackend(buildOfflineFixtures(TODAY));

test('usuário fictício: "Cliente Demo", nunca vazio', () => {
  const res = backend().handle('GET', '/portal/clients/me');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { client: OFFLINE_CLIENT });
  assert.equal(OFFLINE_CLIENT.name, 'Cliente Demo');
});

test('troca de fonte: as rotas de leitura do portal respondem no formato da API', () => {
  const b = backend();
  const quotations = b.handle('GET', '/portal/quotations').data as {
    buckets: Record<string, { id: string }[]>;
    bucket_order: string[];
    total: number;
  };
  assert.deepEqual(quotations.bucket_order, [
    'aguardando_dados',
    'buscando_propostas',
    'aguardando_aprovacao',
  ]);
  for (const bucket of quotations.bucket_order) {
    assert.ok(
      quotations.buckets[bucket].length > 0,
      `coluna ${bucket} tem cotação`,
    );
  }
  // 22: as cotações 21 (cenário aéreo da PO da 0016) e 22 (cotando, sem proposta), da Visão geral.
  // 31: + as nove FECHADA repetidas (0023..0031) das cotações frequentes da Nova Cotação.
  assert.equal(quotations.total, 31);

  const shipments = b.handle('GET', '/portal/shipments?x=1').data as {
    items: { id: string }[];
    total: number;
  };
  // 24: os 15 da prévia + os 9 concluídos das cotações repetidas (a carteira
  // em andamento continua com 15: `useMyShipments` separa os concluídos).
  assert.equal(shipments.total, 24);
  const detail = b.handle('GET', `/portal/shipments/${shipments.items[0].id}`)
    .data as { shipment: { containers: unknown[] } };
  assert.ok(Array.isArray(detail.shipment.containers));

  const pending = quotations.buckets.aguardando_aprovacao[0];
  for (const sub of [
    '',
    '/recommendation',
    '/history',
    '/attachments',
    '/agents',
  ]) {
    assert.equal(
      b.handle('GET', `/portal/quotations/${pending.id}${sub}`).status,
      200,
      sub || 'detalhe',
    );
  }
  const closed = quotations.buckets.finalizadas.find((q) =>
    q.id.startsWith('quote-'),
  )!;
  assert.equal(
    b.handle('GET', `/portal/quotations/${closed.id}/audit-preview`).status,
    200,
  );
  for (const path of [
    '/portal/agents',
    '/portal/preferences',
    '/portal/exporters',
    '/portal/home-layout-experiment',
  ]) {
    assert.equal(b.handle('GET', path).status, 200, path);
  }
  assert.equal(b.handle('GET', '/portal/quotations/nao-existe').status, 404);
});

test('a recomendação é a proposta mais barata e não carrega placar', () => {
  const b = backend();
  const rec = b.handle(
    'GET',
    '/portal/quotations/offline-quote-17/recommendation',
  ).data as {
    recommended_proposal_id: string;
    scores: {
      total_score: number | null;
      is_lowest_cost: boolean;
      proposal_id: string;
    }[];
  };
  const cheapest = rec.scores.find((s) => s.is_lowest_cost)!;
  assert.equal(rec.recommended_proposal_id, cheapest.proposal_id);
  assert.ok(rec.scores.every((s) => s.total_score === null));
});

test('datas relativas: a mesma fixture em dois "hojes" desloca tudo igual', () => {
  const a = buildOfflineFixtures('2026-11-12');
  const b = buildOfflineFixtures('2026-12-02');
  const dayDiff = (x: string, y: string) =>
    (Date.parse(y) - Date.parse(x)) / 86_400_000;
  assert.equal(
    dayDiff(
      a.shipments[0].tracking!.current_eta!,
      b.shipments[0].tracking!.current_eta!,
    ),
    20,
  );
  assert.equal(
    dayDiff(
      a.quotations[0].created_at.slice(0, 10),
      b.quotations[0].created_at.slice(0, 10),
    ),
    20,
  );
  // O ETA do primeiro embarque fica sempre 6 dias depois do hoje da demonstração.
  assert.equal(a.shipments[0].tracking!.current_eta, '2026-11-18');
});

test('a prévia visual continua servindo os mesmos 15 cenários de antes', () => {
  const { quotations, items } = buildPreviewData(TODAY);
  assert.equal(quotations.length, 15);
  assert.equal(items.length, 15);
  assert.ok(
    quotations.every((q) => q.state === 'FECHADA' && q.best_proposal === null),
  );
  assert.equal(items[2].tracking.data_status, null);
});

test('ações que gravam são SIMULADAS: respondem, avisam e mudam só a cópia desta aba', () => {
  const b = backend();
  const approve = b.handle(
    'POST',
    '/portal/quotations/offline-quote-16/proposals/offline-proposal:offline-quote-16:demo-agent-alpha/approve',
    '{}',
  );
  assert.equal(approve.status, 200);
  assert.match(approve.simulated!, /não chegou à Freitas/);
  const after = b.handle('GET', '/portal/quotations/offline-quote-16').data as {
    quotation: { state: string };
  };
  assert.equal(after.quotation.state, 'FECHADA');
  // Outra aba (outro backend) parte da fixture intacta.
  const fresh = backend().handle('GET', '/portal/quotations/offline-quote-16')
    .data as { quotation: { state: string } };
  assert.equal(fresh.quotation.state, 'ENVIADA_CLIENTE');

  const created = b.handle(
    'POST',
    '/portal/quotations',
    JSON.stringify({ product: 'Produto teste' }),
  );
  assert.equal(created.status, 201);
  assert.match(created.simulated!, /não foi enviada/);
  const createdId = (created.data as { quotation: { id: string } }).quotation
    .id;
  assert.equal(b.handle('GET', `/portal/quotations/${createdId}`).status, 200);

  const prefs = b.handle('PUT', '/portal/preferences', {
    paused_agent_ids: ['demo-agent-gamma'],
  });
  assert.ok(prefs.simulated);
  const agents = b.handle('GET', '/portal/agents').data as {
    active_count: number;
  };
  assert.equal(agents.active_count, 2);

  const dispatch = b.handle(
    'POST',
    '/portal/quotations/offline-quote-19/rfq/dispatch',
  );
  assert.match(dispatch.simulated!, /Nenhum agente recebeu/);
});

test('envio de arquivo e escrita desconhecida RECUSAM em vez de fingir sucesso', () => {
  const b = backend();
  const upload = b.handle(
    'POST',
    '/portal/quotations/offline-quote-19/documents/upload-url',
    {},
  );
  assert.equal(upload.status, 503);
  assert.equal(
    (upload.data as { message: string }).message,
    OFFLINE_UPLOAD_REFUSAL,
  );
  const other = b.handle('POST', '/portal/qualquer-coisa', {});
  assert.equal(other.status, 503);
  assert.match(
    (other.data as { message: string }).message,
    /^Prévia: nada foi enviado/,
  );
});

test('ponto único: só lib/portal-api.ts instala o adapter offline', () => {
  const root = join(import.meta.dirname, '..', '..');
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (
        name === 'node_modules' ||
        name.startsWith('.') ||
        name === 'public' ||
        name === 'vendor'
      )
        continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts')) {
        if (
          /from ['"][^'"]*offline-adapter['"]/.test(readFileSync(full, 'utf8'))
        )
          hits.push(relative(root, full));
      }
    }
  };
  for (const dir of ['app', 'hooks', 'lib', 'components'])
    walk(join(root, dir));
  assert.deepEqual(hits.sort(), ['lib/portal-api.ts']);
});

test('COT-2026-0016 tem datas FIXAS para a demonstração; as demais seguem relativas ao dia', () => {
  for (const today of ['2026-11-12', '2026-12-02']) {
    const { quotations } = buildOfflineFixtures(today);
    const q16 = quotations.find((q) => q.id === 'offline-quote-16')!;
    assert.equal(q16.data_prontidao, '2026-12-08');
    assert.equal(q16.data_limite_necessidade, '2027-01-05');
    const q17 = quotations.find((q) => q.id === 'offline-quote-17')!;
    assert.equal(q17.data_prontidao, addDays(today, 12));
    assert.equal(q17.data_limite_necessidade, null);
  }
});

test('COT-2026-0016: com necessidade de chegada, a recomendada é a única que chega a tempo (Gamma), sem placar', () => {
  const rec = backend().handle(
    'GET',
    '/portal/quotations/offline-quote-16/recommendation',
  ).data as {
    recommended_proposal_id: string;
    scores: {
      proposal_id: string;
      total_score: number | null;
      is_recommended: boolean;
      is_lowest_cost: boolean;
      is_lowest_transit: boolean;
    }[];
  };
  assert.match(rec.recommended_proposal_id, /demo-agent-gamma$/);
  const gamma = rec.scores.find((s) => s.is_recommended)!;
  assert.equal(gamma.proposal_id, rec.recommended_proposal_id);
  assert.equal(rec.scores.filter((s) => s.is_recommended).length, 1);
  // Os fatos não mudam com a recomendação: a Alpha segue a mais barata.
  assert.equal(gamma.is_lowest_cost, false);
  assert.equal(gamma.is_lowest_transit, true);
  assert.match(rec.scores.find((s) => s.is_lowest_cost)!.proposal_id, /demo-agent-alpha$/);
  assert.ok(rec.scores.every((s) => s.total_score === null));
});

test('COT-2026-0016 declara a carga (2 pallets, 850 kg); as demais cotações offline seguem sem totals', () => {
  const { quotations } = buildOfflineFixtures('2026-11-12');
  const q16 = quotations.find((q) => q.id === 'offline-quote-16')!;
  assert.deepEqual(q16.totals, { weight_kg: 850, volume_m3: null, qty: 2 });
  assert.deepEqual(
    q16.volumes!.map((v) => [v.quantity, v.embalagem, v.peso_bruto]),
    [[2, 'PALLET', 850]],
  );
  const q17 = quotations.find((q) => q.id === 'offline-quote-17')!;
  assert.equal(q17.totals, undefined);
  assert.deepEqual(q17.volumes, []);
});

test('cotações repetidas: três combinações FECHADA usadas 4, 3 e 2 vezes nos últimos 90 dias', () => {
  for (const today of ['2026-11-12', '2026-12-10']) {
    const { quotations } = buildOfflineFixtures(today);
    const cards = frequentQuotations(quotations);
    assert.deepEqual(
      cards.map((c) => [c.product, c.modal, c.count]),
      [
        ['Chapas de aço galvanizado', 'Marítimo', 4],
        ['Equipamentos eletrônicos', 'Aéreo', 3],
        ['Fios têxteis', 'Marítimo', 2],
      ],
    );
    const repeated = quotations.filter((q) =>
      cards.some((c) => c.product === q.product),
    );
    assert.equal(repeated.length, 9);
    const oldest = addDays(today, -90);
    for (const q of repeated) {
      assert.equal(q.state, 'FECHADA');
      assert.ok(q.created_at.slice(0, 10) >= oldest, q.reference);
      assert.ok(q.created_at.slice(0, 10) < today, q.reference);
      // Valor e peso não existem nelas: o cartão nunca teria de onde copiá-los.
      assert.equal(q.declared_value, null);
    }
    // Referências únicas em toda a fixture.
    const refs = quotations.map((q) => q.reference);
    assert.equal(new Set(refs).size, refs.length);
  }
});

test('embarques concluídos das cotações repetidas: vinculados, datas encadeadas e fora da carteira em andamento', () => {
  for (const today of ['2026-11-12', '2026-12-10']) {
    const { quotations, shipments } = buildOfflineFixtures(today);
    const concluded = shipments.filter(isConcludedShipment);
    const active = shipments.filter((s) => !isConcludedShipment(s));
    assert.equal(concluded.length, 9);
    // A carteira em andamento é exatamente a de antes.
    assert.deepEqual(
      active.map((s) => s.id),
      buildPreviewData(today).items.map((s) => s.id),
    );

    const repeated = quotations.filter((q) => /^COT-2026-00(2[3-9]|3[01])$/.test(q.reference));
    assert.equal(repeated.length, 9);
    for (const q of repeated) {
      const linked = shipments.filter((s) => s.quotation_id === q.id);
      assert.equal(linked.length, 1, q.reference);
      const s = linked[0];
      assert.ok(isConcludedShipment(s), q.reference);
      assert.equal(s.client_reference, q.client_reference);
      assert.equal(s.modal, q.modal);
      assert.equal(s.estado, 'embarcado');
      const t = s.tracking!;
      const day = (iso: string | null | undefined) => (iso ?? '').slice(0, 10);
      // cotação aberta < fechada = embarque aberto < chegada < liberação < entrega < hoje
      assert.ok(day(q.created_at) < day(q.closed_at), q.reference);
      assert.equal(s.created_at, q.closed_at);
      assert.ok(day(s.created_at) < day(t.current_eta), q.reference);
      assert.ok(day(t.current_eta) < day(t.last_milestone_at), q.reference);
      assert.ok(day(t.last_milestone_at) < day(s.concluded_at), q.reference);
      assert.ok(day(s.concluded_at) < today, q.reference);
      assert.equal(t.eta_is_actual, true);
      assert.equal(t.first_eta, t.current_eta);
      assert.equal(t.is_mock, true);
    }

    // Nenhum concluído pede atenção: nem atraso, nem previsão, nem exceção.
    const groups = buildShipmentIndicators(shipments, [], new Date(today + 'T12:00:00Z'));
    for (const s of concluded) {
      for (const key of ['delayed', 'upcoming', 'no_forecast', 'exception'] as const) {
        assert.ok(!groups[key].has(s.id), `${s.referencia} em ${key}`);
      }
    }
    const refs = shipments.map((s) => s.referencia);
    assert.equal(new Set(refs).size, refs.length);
  }
});
