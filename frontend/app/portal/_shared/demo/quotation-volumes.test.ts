import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  cargoDimensionUnit,
  cargoVolumeBrief,
  cargoVolumeTotals,
  completeVolumeSummaries,
  emptyVolumeLine,
  formatVolumeTotals,
  isBlankVolumeLine,
  isCompleteVolumeLine,
  lineCbm,
  roundCbm,
  setCargoDimensionUnit,
  shipmentVolumeTotals,
  volumeLineSummary,
  volumesForPayload,
  type VolumeLine,
} from './quotation-volumes.ts';

const pallets: VolumeLine = {
  quantity: 4,
  embalagem: 'PALLET',
  comprimento: 120,
  largura: 100,
  altura: 110,
  dimensao_unidade: 'CM',
  peso_bruto: 1520,
  peso_unidade: 'KG',
};

const boxesMm: VolumeLine = {
  quantity: 6,
  embalagem: 'CAIXA',
  comprimento: 600,
  largura: 400,
  altura: 500,
  dimensao_unidade: 'MM',
  peso_bruto: 180,
  peso_unidade: 'KG',
};

test('CBM em cm: quantidade × C × L × A, convertido para m³', () => {
  // 4 × 1,2 × 1,0 × 1,1 = 5,28 m³
  assert.equal(roundCbm(lineCbm(pallets)!), 5.28);
  assert.equal(
    roundCbm(
      lineCbm({
        ...pallets,
        quantity: 1,
        comprimento: 33,
        largura: 33,
        altura: 33,
      })!,
    ),
    0.036,
  );
});

test('CBM em mm: a mesma caixa dá o mesmo m³ nas duas unidades', () => {
  // 6 × 0,6 × 0,4 × 0,5 = 0,72 m³
  assert.equal(roundCbm(lineCbm(boxesMm)!), 0.72);
  const sameInCm: VolumeLine = {
    ...boxesMm,
    comprimento: 60,
    largura: 40,
    altura: 50,
    dimensao_unidade: 'CM',
  };
  assert.equal(roundCbm(lineCbm(sameInCm)!), roundCbm(lineCbm(boxesMm)!));
});

test('CBM fica nulo enquanto falta quantidade ou medida', () => {
  assert.equal(lineCbm({ ...pallets, altura: undefined }), null);
  assert.equal(lineCbm({ ...pallets, quantity: 0 }), null);
  assert.equal(lineCbm({ ...pallets, largura: -1 }), null);
});

test('linha completa = quantidade, tipo, medidas e peso', () => {
  assert.equal(isCompleteVolumeLine(pallets), true);
  assert.equal(
    isCompleteVolumeLine({ ...pallets, embalagem: undefined }),
    false,
  );
  assert.equal(
    isCompleteVolumeLine({ ...pallets, peso_bruto: undefined }),
    false,
  );
  assert.equal(
    isCompleteVolumeLine({ ...pallets, comprimento: undefined }),
    false,
  );
  assert.equal(isCompleteVolumeLine(emptyVolumeLine('CM')), false);
  assert.equal(isBlankVolumeLine(emptyVolumeLine('MM')), true);
  assert.equal(
    isBlankVolumeLine({ ...emptyVolumeLine('CM'), peso_bruto: 10 }),
    false,
  );
});

test('total da carga soma volumes, peso e CBM (cm e mm juntos)', () => {
  const totals = cargoVolumeTotals([pallets, boxesMm]);
  assert.deepEqual(totals, {
    volumes: 10,
    grossKg: 1700,
    cbm: 6,
    completeLines: 2,
  });
  assert.equal(formatVolumeTotals(totals), '10 volumes · 1.700 kg · 6,000 m³');
});

test('linha incompleta entra no total do que tem, mas não conta como completa', () => {
  const totals = cargoVolumeTotals([
    pallets,
    { quantity: 3, embalagem: 'FARDO', peso_bruto: 90 },
  ]);
  assert.deepEqual(totals, {
    volumes: 7,
    grossKg: 1610,
    cbm: 5.28,
    completeLines: 1,
  });
  assert.deepEqual(cargoVolumeTotals([]), {
    volumes: 0,
    grossKg: 0,
    cbm: 0,
    completeLines: 0,
  });
  assert.equal(formatVolumeTotals(cargoVolumeTotals([])), 'sem volumes');
});

test('total do embarque soma as linhas de todas as cargas', () => {
  const cargo1 = [pallets];
  const cargo2 = [boxesMm, { ...boxesMm, quantity: 1 }];
  const cargo3: VolumeLine[] = [];
  const shipment = shipmentVolumeTotals([cargo1, cargo2, cargo3]);
  // 5,28 + 0,72 + 0,12 = 6,12 m³ · 4 + 6 + 1 = 11 volumes · 1520 + 180 + 180 kg
  assert.deepEqual(shipment, {
    volumes: 11,
    grossKg: 1880,
    cbm: 6.12,
    completeLines: 3,
  });
  const perCargo = [cargo1, cargo2, cargo3].map(cargoVolumeTotals);
  assert.equal(
    perCargo.reduce((sum, t) => sum + t.volumes, 0),
    shipment.volumes,
  );
  assert.equal(
    roundCbm(perCargo.reduce((sum, t) => sum + t.cbm, 0)),
    shipment.cbm,
  );
});

test('o embarque soma valores exatos, não totais já arredondados', () => {
  // 10 × 10 × 4 cm = 0,0004 m³: some sozinho no arredondamento, mas três somam 0,001.
  const tiny: VolumeLine = {
    quantity: 1,
    comprimento: 10,
    largura: 10,
    altura: 4,
    dimensao_unidade: 'CM',
  };
  assert.equal(cargoVolumeTotals([tiny]).cbm, 0);
  assert.equal(shipmentVolumeTotals([[tiny], [tiny], [tiny]]).cbm, 0.001);
});

test('payload: sem linhas em branco, com o CBM desta conta em volume_m3', () => {
  const sent = volumesForPayload([pallets, emptyVolumeLine('CM'), boxesMm]);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].volume_m3, 5.28);
  assert.equal(sent[1].volume_m3, 0.72);
  // Uma linha sem medida não leva um m³ velho junto.
  assert.equal(
    volumesForPayload([{ ...pallets, altura: undefined, volume_m3: 9 }])[0]
      .volume_m3,
    undefined,
  );
});

test('unidade escolhida uma vez para a carga: troca em todas as linhas, sem converter', () => {
  const lines = [pallets, { ...pallets, quantity: 1 }];
  assert.equal(cargoDimensionUnit(lines), 'CM');
  const mm = setCargoDimensionUnit(lines, 'MM');
  assert.equal(cargoDimensionUnit(mm), 'MM');
  assert.ok(
    mm.every(
      (line) => line.dimensao_unidade === 'MM' && line.comprimento === 120,
    ),
  );
  assert.equal(cargoDimensionUnit([]), 'CM');
});

test('resumos: linha por extenso, só as completas no snapshot, e o texto do agente', () => {
  assert.equal(
    volumeLineSummary(pallets),
    '4 Pallet · 120 × 100 × 110 cm · 1.520 kg · 5,280 m³',
  );
  assert.equal(
    volumeLineSummary(boxesMm),
    '6 Caixa · 600 × 400 × 500 mm · 180 kg · 0,720 m³',
  );
  assert.deepEqual(
    completeVolumeSummaries([pallets, { ...boxesMm, embalagem: undefined }]),
    ['4 Pallet · 120 × 100 × 110 cm · 1.520 kg · 5,280 m³'],
  );
  assert.deepEqual(
    cargoVolumeBrief([
      { product: 'Válvulas fictícias', volumes: [pallets] },
      { product: '', volumes: [boxesMm] },
    ]),
    [
      'Carga 1: Válvulas fictícias · 4 volumes · 1.520 kg · 5,280 m³',
      'Carga 2: sem descrição · 6 volumes · 180 kg · 0,720 m³',
      'Total do embarque: 10 volumes · 1.700 kg · 6,000 m³',
    ],
  );
  // Uma carga só: sem linha de total do embarque.
  assert.equal(
    cargoVolumeBrief([{ product: 'A', volumes: [pallets] }]).length,
    1,
  );
});
