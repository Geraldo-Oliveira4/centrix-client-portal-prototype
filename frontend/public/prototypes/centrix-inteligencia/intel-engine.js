'use strict';
// Motor da Inteligência personalizável (02/10/2026). PURO: recebe o `D` de
// data.js e devolve números; não lê DOM, URL nem storage. Roda no navegador
// (window.IntelEngine) e sob node --test (module.exports) — ver
// intel-engine.test.cjs.
//
// Três regras que valem para a tela inteira, nos dois modos:
//   1. FILTROS GLOBAIS: OU dentro de um filtro, E entre filtros. As opções saem
//      dos dados, nunca de lista fixa. SKU é do ITEM: o embarque entra se tiver o
//      SKU, mas frete e prazos continuam sendo do embarque inteiro.
//   2. UMA BASE DE COMPARAÇÃO: toda variação compara o período escolhido com o
//      período imediatamente anterior (`previousRange`): mês de calendário contra
//      o mês de calendário anterior; janela móvel contra a janela anterior de
//      MESMA duração. Nada de "julho contra junho" num card e "agosto contra
//      julho" no outro.
//   3. AMOSTRA PEQUENA: com menos de 3 embarques no recorte (ou na base de
//      comparação) a variação some e o valor ganha o selo "Amostra pequena".
//      Com zero, a tela mostra o vazio com "Limpar filtros".
(function (root) {
  const Insights = typeof module !== 'undefined' && module.exports ? require('./insights.js') : root.Insights;
  const Sources = typeof module !== 'undefined' && module.exports ? require('./intel-sources.js') : root.IntelSources;
  const MIN_SAMPLE = 3;
  const DAY = 86400000;
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const FILTERS = [
    { key: 'exp', label: 'Exportador', values: (o) => [o.supplier], name: (D, v) => D.companies.find((c) => c.id === v)?.name || v },
    { key: 'ag', label: 'Agente de carga', values: (o) => [o.agent], name: (D, v) => D.agents.find((a) => a.id === v)?.name || v },
    { key: 'rota', label: 'Rota', values: (o) => [o.route], name: (D, v) => { const r = D.routes.find((x) => x.id === v); return r ? `${D.locations[r.from].name} → ${D.locations[r.to].name}` : String(v).replace('>', ' → '); } },
    { key: 'inc', label: 'Incoterm', values: (o) => [o.incoterm], name: (D, v) => v },
    { key: 'pais', label: 'País de origem', values: (o) => [o.country], name: (D, v) => v },
    { key: 'sku', label: 'SKU', itemLevel: true, values: (o) => (o.items || []).map((i) => i.sku), name: (D, v) => (D.skus && D.skus[v] ? `${v} · ${D.skus[v].desc}` : v) },
  ];
  const BY_KEY = Object.fromEntries(FILTERS.map((f) => [f.key, f]));

  /** Filtros a partir dos parâmetros da URL (`exp=east,nord&sku=EC-240`). Chave ou valor vazio é ignorado. */
  function readFilters(params) {
    const get = (k) => (typeof params.get === 'function' ? params.get(k) : params[k]);
    const out = {};
    for (const f of FILTERS) out[f.key] = String(get(f.key) || '').split(',').map((v) => v.trim()).filter(Boolean);
    return out;
  }
  /** Escreve os filtros nos parâmetros (URLSearchParams), removendo os vazios. */
  function writeFilters(params, filters) {
    for (const f of FILTERS) {
      const v = (filters[f.key] || []).filter(Boolean);
      if (v.length) params.set(f.key, v.join(',')); else params.delete(f.key);
    }
    return params;
  }
  function activeCount(filters) {
    return FILTERS.reduce((n, f) => n + ((filters[f.key] || []).length ? 1 : 0), 0);
  }
  /** OU dentro do filtro, E entre filtros. Filtro sem valor não restringe. */
  function matches(o, filters) {
    return FILTERS.every((f) => {
      const wanted = filters[f.key] || [];
      return !wanted.length || f.values(o).some((v) => wanted.includes(v));
    });
  }
  function applyFilters(ops, filters) {
    return ops.filter((o) => matches(o, filters));
  }
  /** Opções de um filtro, derivadas dos dados (com contagem de embarques). */
  function options(D, ops, key) {
    const f = BY_KEY[key];
    const counts = new Map();
    for (const o of ops) for (const v of new Set(f.values(o))) counts.set(v, (counts.get(v) || 0) + 1);
    return [...counts.entries()]
      .map(([value, count]) => ({ value, count, label: f.name(D, value) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }

  /**
   * Opções de um filtro para o dropdown. A LISTA e a contagem saem da base INTEIRA
   * (todos os períodos), então uma opção nunca some quando o recorte muda. Ela só
   * fica DESABILITADA quando não sobra embarque nela dentro do período e dos
   * OUTROS filtros ativos — a não ser que já esteja marcada (precisa dar para
   * desmarcar).
   */
  function filterOptions(D, allOps, periodOps, filters, key) {
    const others = { ...filters, [key]: [] };
    const reachable = applyFilters(periodOps, others);
    const f = BY_KEY[key];
    const selected = filters[key] || [];
    return options(D, allOps, key).map((o) => {
      const available = reachable.filter((op) => f.values(op).includes(o.value)).length;
      return { ...o, available, selected: selected.includes(o.value), disabled: available === 0 && !selected.includes(o.value) };
    });
  }

  /**
   * "Selecionar todos" de um filtro: toda opção que ainda tem embarque no
   * recorte (período + OUTROS filtros). Desabilitada ("0 no recorte") não entra;
   * a já marcada fica, porque marcada nunca desabilita.
   */
  function selectAllValues(D, allOps, periodOps, filters, key) {
    return filterOptions(D, allOps, periodOps, filters, key).filter((o) => !o.disabled).map((o) => o.value);
  }
  /** "Limpar" de UM filtro: tira só esta chave, os outros filtros ficam. */
  function clearFilter(filters, key) {
    return { ...filters, [key]: [] };
  }

  /** "Rota Shanghai → Santos · FOB · Últimos 90 dias · 14 embarques". */
  function viewSummary(D, filters, periodLabel, n) {
    const parts = FILTERS.filter((f) => (filters[f.key] || []).length).map((f) => {
      const names = filters[f.key].map((v) => f.name(D, v));
      if (f.key === 'inc') return names.join(', ');
      return names.length === 1 ? `${f.label} ${names[0]}` : `${f.label}: ${names.join(', ')}`;
    });
    return [...parts, periodLabel, `${n} ${n === 1 ? 'embarque' : 'embarques'}`].join(' · ');
  }

  /**
   * "Levar para uma conversa": qual atalho o painel oferece. Revisão de
   * exportador existe (Relatórios); de rota ou agente ainda é Planejado.
   */
  function reportContext(filters) {
    const exp = filters.exp || [];
    const exporter = exp.length === 1 ? exp[0] : null;
    const plannedRouteAgent = (filters.ag || []).length > 0 || (filters.rota || []).length > 0;
    return { exporter, plannedRouteAgent, hint: !exporter && !plannedRouteAgent };
  }

  // ------------------------------------------------------------ período ---
  const toDay = (iso) => Math.floor(Date.parse(iso + 'T12:00:00Z') / DAY);
  const fromDay = (n) => new Date(n * DAY + 12 * 3600000).toISOString().slice(0, 10);
  const lastDayOf = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  /**
   * O período é um mês de calendário? (A1, 17/11/2026.) Começa no dia 1 e termina
   * no mesmo mês: `whole` quando vai até o último dia ("Mês passado"), parcial
   * quando para antes ("Este mês", até o corte). Fora disso, `null`.
   */
  function calendarMonth(range) {
    if (!range || !range.start || !range.end || range.start.slice(8, 10) !== '01' || range.start.slice(0, 7) !== range.end.slice(0, 7)) return null;
    const [y, m] = range.start.split('-').map(Number);
    return { y, m: m - 1, whole: Number(range.end.slice(8, 10)) === lastDayOf(y, m - 1) };
  }
  /**
   * O período de comparação. Mês de calendário compara com o MÊS ANTERIOR DE
   * CALENDÁRIO (A1): o mês inteiro, do dia 1 ao último dia, quando o período é um
   * mês fechado; do dia 1 ao mesmo dia, quando é o mês até o corte. Janela móvel
   * (últimos 30/90 dias, personalizado) compara com a janela imediatamente
   * anterior, de MESMO número de dias.
   */
  function previousRange(range) {
    const cal = calendarMonth(range);
    if (cal) {
      const py = cal.m === 0 ? cal.y - 1 : cal.y, pm = cal.m === 0 ? 11 : cal.m - 1, last = lastDayOf(py, pm);
      const endDay = cal.whole ? last : Math.min(Number(range.end.slice(8, 10)), last);
      const ym = `${py}-${String(pm + 1).padStart(2, '0')}`;
      return { start: `${ym}-01`, end: `${ym}-${String(endDay).padStart(2, '0')}`, days: endDay, calendar: cal.whole ? 'month' : 'month-to-date' };
    }
    const len = toDay(range.end) - toDay(range.start) + 1;
    const end = toDay(range.start) - 1;
    return { start: fromDay(end - len + 1), end: fromDay(end), days: len };
  }
  function inRange(ops, range) {
    return ops.filter((o) => o.readyPlan >= range.start && o.readyPlan <= range.end);
  }
  const fullDate = (d) => d.split('-').reverse().join('/');
  /** A legenda única de toda variação da tela. */
  function comparisonCaption(range) {
    const p = previousRange(range);
    if (p.calendar === 'month') return `Variações comparam com o mês anterior inteiro (${fullDate(p.start)} a ${fullDate(p.end)}, ${p.days} dias).`;
    if (p.calendar === 'month-to-date') return `Variações comparam com o mesmo trecho do mês anterior (${fullDate(p.start)} a ${fullDate(p.end)}, ${p.days} dias).`;
    return `Variações comparam com o período anterior de mesma duração (${fullDate(p.start)} a ${fullDate(p.end)}, ${p.days} dias).`;
  }

  /**
   * A faixa do período: "Mostrando: Últimos 90 dias (16/06/2026 a 13/09/2026) ·
   * comparado com 18/03/2026 a 15/06/2026 · 42 embarques". A base de comparação é
   * a MESMA de toda variação da tela (`previousRange`).
   */
  function periodStrip(range, label, n) {
    const p = previousRange(range);
    return `Mostrando: ${label} (${fullDate(range.start)} a ${fullDate(range.end)}) · comparado com ${fullDate(p.start)} a ${fullDate(p.end)} · ${n} ${n === 1 ? 'embarque' : 'embarques'}`;
  }

  // ------------------------------------------------------ como é calculado ---
  /** "Chegada ao destino": porto ou aeroporto de descarga (escopo do Centrix vai da cotação até ela). */
  const DESTINATION_HINT = 'Porto ou aeroporto de descarga';
  const KPI_FORMULA = {
    ready: 'Mercadoria pronta para embarque na origem dentro do prazo combinado: embarques com prontidão realizada até o compromisso original ÷ embarques com prontidão confirmada.',
    freight: null,
    count: 'Contagem dos embarques no recorte (período + filtros).',
  };
  /**
   * As linhas do "Como é calculado" de um KPI: fonte, fórmula, período e filtros
   * (D4: fonte e fórmula validadas saem do mapa único, intel-sources.js; fonte
   * não validada diz "Fonte a confirmar"). Métrica que depende da integração
   * ao sistema de gestão ganha a quinta linha, "Disponibilidade".
   */
  function kpiDefinition(D, key, filters) {
    const m = (D.metrics || {})[key];
    const source = Sources.sourceOf(key);   // D4: fonte só pelo mapa único (intel-sources.js)
    const formula = Sources.formulaOf(key) || KPI_FORMULA[key] || (m && m.definition) || 'A definir com dados';
    const active = FILTERS.filter((f) => (filters[f.key] || []).length);
    const filterLine = (active.length
      ? `Ativos: ${active.map((f) => `${f.label} (${filters[f.key].map((v) => f.name(D, v)).join(', ')})`).join('; ')}.`
      : 'Todos os filtros globais (exportador, agente, rota, incoterm, país, SKU).')
      + ' Com SKU, frete e prazos continuam sendo do embarque inteiro.';
    const notice = Sources.noticeOf(key);
    return [
      { label: 'Fonte', text: source },
      { label: 'Fórmula', text: formula },
      { label: 'Período', text: 'Compromisso de prontidão dentro do período selecionado; variação contra o período anterior: mês de calendário contra o mês anterior inteiro; janela móvel contra a janela anterior de mesma duração.' },
      { label: 'Filtros que se aplicam', text: filterLine },
    ].concat(notice ? [{ label: 'Disponibilidade', text: notice, notice: true }] : []);
  }

  // ------------------------------------------------------------ métricas ---
  const HIGHER = { ready: true, port: true, final: true, docs: true, freight: null, count: null };
  function valueOf(D, key, ops) {
    if (key === 'count') return ops.length;
    const a = D.metric(key, ops);
    return a.m.amount ? (a.eligible.length ? a.total : null) : a.rate;
  }
  function baseOf(D, key, ops) {
    return key === 'count' ? ops.length : D.metric(key, ops).eligible.length;
  }
  /**
   * Um KPI com a regra da amostra. `variation` é null quando qualquer lado tem
   * menos de MIN_SAMPLE (o selo diria mais sobre a amostra que sobre a operação).
   */
  function kpi(D, key, cur, prev) {
    const value = valueOf(D, key, cur);
    const n = cur.length;
    const small = n > 0 && n < MIN_SAMPLE;
    let variation = null;
    if (!small && value != null && baseOf(D, key, cur) >= MIN_SAMPLE && prev.length >= MIN_SAMPLE && baseOf(D, key, prev) >= MIN_SAMPLE) {
      const kind = key === 'freight' || key === 'count' ? 'pct' : 'pp';
      variation = Insights.variation(value, valueOf(D, key, prev), kind, HIGHER[key] ?? null, 'o período anterior');
      if (variation) variation.text = variation.text.replace(' de o período', ' do período').replace('igual a o período', 'igual ao período');
    }
    return { key, value, n, base: baseOf(D, key, cur), small, variation };
  }

  /** Série mensal de N meses terminando no mês de `endDate`, calculada dos dados. */
  function monthly(D, key, ops, endDate, months = 6) {
    const [y, m] = endDate.split('-').map(Number);
    const out = [];
    for (let k = months - 1; k >= 0; k--) {
      const d = new Date(Date.UTC(y, m - 1 - k, 1));
      const ym = d.toISOString().slice(0, 7);
      const group = ops.filter((o) => o.readyPlan.slice(0, 7) === ym);
      const base = baseOf(D, key, group);
      out.push({ ym, label: MONTHS[d.getUTCMonth()], n: group.length, base, value: base ? valueOf(D, key, group) : null });
    }
    return out;
  }

  /**
   * MINIGRÁFICO DO RECORTE (C1, 17/11/2026): uma barra por subperíodo DENTRO do
   * período escolhido, calculada pela MESMA métrica do número grande (as bases
   * das barras somam a base do período). Granularidade pelo tamanho do período:
   * mais de 45 dias, por mês (o primeiro e o último mês podem ser parciais); de
   * 8 a 45 dias, por semana (segunda a domingo); menos que isso, duas barras,
   * período anterior × período atual (A1: valores iguais, barras iguais).
   */
  const MONTHS_FULL = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const ddmm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  function bucketValue(D, key, group) {
    const base = baseOf(D, key, group);
    const a = key === 'count' ? null : D.metric(key, group);
    return { n: group.length, base, good: a && a.m.ok ? a.good : null, value: base ? valueOf(D, key, group) : null };
  }
  function subSeries(D, key, ops, range) {
    const len = toDay(range.end) - toDay(range.start) + 1;
    const buckets = [];
    if (len > 45) {
      let cur = range.start.slice(0, 7) + '-01';
      while (cur <= range.end) {
        const [y, m] = cur.split('-').map(Number);
        const last = `${cur.slice(0, 7)}-${String(lastDayOf(y, m - 1)).padStart(2, '0')}`;
        const start = cur < range.start ? range.start : cur, end = last > range.end ? range.end : last;
        const partial = start !== cur || end !== last;
        buckets.push({ start, end, label: MONTHS[m - 1], name: `${MONTHS_FULL[m - 1]} ${y}${partial ? ` (${ddmm(start)} a ${ddmm(end)})` : ''}`, partial });
        cur = fromDay(toDay(last) + 1);
      }
    } else if (len >= 8) {
      let start = range.start;
      while (start <= range.end) {
        const dow = (new Date(start + 'T12:00:00Z').getUTCDay() + 6) % 7; // 0 = segunda
        const sunday = fromDay(toDay(start) + 6 - dow), end = sunday > range.end ? range.end : sunday;
        buckets.push({ start, end, label: ddmm(start), name: start === end ? `Dia ${ddmm(start)}` : `Semana de ${ddmm(start)} a ${ddmm(end)}`, partial: dow !== 0 || end !== sunday });
        start = fromDay(toDay(end) + 1);
      }
    }
    if (buckets.length >= 2) {
      return { grain: len > 45 ? 'month' : 'week', legend: len > 45 ? 'por mês' : 'por semana', bars: buckets.map((b) => ({ ...b, ...bucketValue(D, key, inRange(ops, b)) })) };
    }
    const prev = previousRange(range);
    return {
      grain: 'compare', legend: 'período anterior × período atual',
      bars: [
        { ...prev, label: 'anterior', name: `Período anterior (${ddmm(prev.start)} a ${ddmm(prev.end)})`, ...bucketValue(D, key, inRange(ops, prev)) },
        { start: range.start, end: range.end, label: 'atual', name: `Período atual (${ddmm(range.start)} a ${ddmm(range.end)})`, ...bucketValue(D, key, inRange(ops, range)) },
      ],
    };
  }
  /** "Jul 2026: 12 de 18" (taxa), "Jul 2026: 9 embarques", "Jul 2026: US$ 12.400". */
  function barText(key, bar) {
    if (!bar.base) return `${bar.name}: sem registro`;
    if (key === 'count') return `${bar.name}: ${bar.value} ${bar.value === 1 ? 'embarque' : 'embarques'}`;
    if (key === 'freight') return `${bar.name}: ${usd(bar.value)} (${bar.base} com valor)`;
    return `${bar.name}: ${bar.good} de ${bar.base} (${bar.value}%)`;
  }

  // ------------------------------------------------------- leituras prontas ---
  const STAGE_KEYS = [['ready', 'Prontidão'], ['port', 'Chegada ao destino'], ['final', 'Entrega final']];
  /** "Onde o prazo se perde": as três taxas em sequência e a maior queda entre elas. */
  function funnel(D, ops) {
    const steps = STAGE_KEYS.map(([key, label]) => { const a = D.metric(key, ops); return { key, label, rate: a.rate, good: a.good, base: a.eligible.length }; });
    let drop = null;
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1].rate, b = steps[i].rate;
      if (a == null || b == null) continue;
      if (!drop || a - b > drop.points) drop = { from: steps[i - 1].label, to: steps[i].label, points: a - b };
    }
    return { steps, drop: drop && drop.points > 0 ? drop : null };
  }
  /** Atraso médio por etapa da cadeia (dias acima do planejado), entre embarques com as duas datas. */
  function stageDelays(D, ops) {
    const ready = ops.filter((o) => o.ready);
    const readyRow = { id: 'ready', label: 'Prontidão do exportador', base: ready.length, avg: ready.length ? Math.round((ready.reduce((n, o) => n + D.days(o.readyPlan, o.ready), 0) / ready.length) * 10) / 10 : null };
    return [readyRow].concat(D.stages.map((s) => {
      const done = ops.filter((o) => o[s.from] && o[s.to]);
      const extra = done.map((o) => D.days(o[s.from], o[s.to]) - s.plan(o));
      return { id: s.id, label: s.label, base: done.length, avg: done.length ? Math.round((extra.reduce((a, b) => a + b, 0) / done.length) * 10) / 10 : null };
    }));
  }
  /** Ranking por exportador, agente ou rota; só entra quem tem ao menos 1 embarque no recorte. */
  function ranking(D, ops, dim) {
    const field = { exp: 'supplier', ag: 'agent', rota: 'route' }[dim];
    const ids = [...new Set(ops.map((o) => o[field]))];
    return ids.map((id) => {
      const g = ops.filter((o) => o[field] === id);
      const f = D.metric('freight', g);
      return { id, name: BY_KEY[dim].name(D, id), n: g.length, ready: D.metric('ready', g), port: D.metric('port', g), final: D.metric('final', g), freightAvg: f.eligible.length ? Math.round(f.total / f.eligible.length) : null };
    }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'pt-BR'));
  }
  const usd = (n) => 'US$ ' + Math.round(n).toLocaleString('pt-BR');
  const pct = (v) => (v == null ? '—' : v + '%');
  /** Uma linha de insight por pergunta do modo Objetiva (métrica + variação + conclusão). */
  function questions(D, cur, prev) {
    const final = kpi(D, 'final', cur, prev), freight = kpi(D, 'freight', cur, prev);
    const routes = ranking(D, cur, 'rota').filter((r) => r.final.eligible.length >= 2 && r.final.rate != null).sort((a, b) => a.final.rate - b.final.rate);
    const agents = ranking(D, cur, 'ag').filter((r) => r.port.eligible.length >= MIN_SAMPLE).sort((a, b) => b.port.rate - a.port.rate);
    const exps = ranking(D, cur, 'exp').filter((r) => r.ready.eligible.length >= MIN_SAMPLE).sort((a, b) => b.ready.rate - a.ready.rate);
    const byRoute = ranking(D, cur, 'rota').filter((r) => r.freightAvg != null).sort((a, b) => b.freightAvg - a.freightAvg);
    const delays = stageDelays(D, cur).filter((s) => s.avg != null && s.base >= 1).sort((a, b) => b.avg - a.avg);
    const f = funnel(D, cur);
    const fa = D.metric('final', cur);
    return {
      prazo: { kpi: final, metric: pct(final.value), conclusion: final.value == null ? 'Ainda não há entrega final realizada neste recorte.' : `${fa.good} de ${fa.eligible.length} entregas chegaram no prazo final.${routes[0] && routes.length > 1 && routes[0].final.rate < final.value ? ` Onde pesa mais: ${routes[0].name} (${routes[0].final.good} de ${routes[0].final.eligible.length}).` : ''}` },
      frete: { kpi: freight, metric: freight.value == null ? '—' : usd(freight.value), conclusion: freight.value == null ? 'Sem frete contratado neste recorte.' : `Média de ${usd(freight.value / Math.max(1, D.metric('freight', cur).eligible.length))} por embarque.${byRoute.length > 1 ? ` Rota mais cara: ${byRoute[0].name} (${usd(byRoute[0].freightAvg)} em média).` : ''}` },
      parceiros: { kpi: null, metric: agents[0] ? agents[0].name : '—', conclusion: agents[0] ? `Chega ao destino no prazo em ${agents[0].port.rate}% (${agents[0].port.good} de ${agents[0].port.eligible.length}).${exps[0] ? ` Exportador mais pontual na prontidão: ${exps[0].name} (${exps[0].ready.rate}%).` : ''}` : `Nenhum agente com ${MIN_SAMPLE} ou mais chegadas neste recorte para comparar.` },
      perda: { kpi: null, metric: delays[0] && delays[0].avg > 0 ? delays[0].label : f.drop ? f.drop.to : '—', conclusion: delays[0] && delays[0].avg > 0 ? `Em média +${String(delays[0].avg).replace('.', ',')} dia(s) acima do planejado nesta etapa.${f.drop ? ` A maior queda de prazo é de ${f.drop.from} para ${f.drop.to} (−${f.drop.points} pontos).` : ''}` : 'Nenhuma etapa acima do planejado neste recorte.' },
    };
  }
  /**
   * "Compromissos do serviço" (somente leitura): o que foi combinado com o
   * agente contra o realizado, por embarque. Sem CTA, sem nota de agente.
   */
  function commitments(D, ops) {
    return ops.map((o) => {
      const controls = [];
      if (o.depart && o.arrive) controls.push({ name: 'Trânsito internacional', agreed: o.transitPlan, actual: D.days(o.depart, o.arrive), unit: 'dias', worse: 'higher' });
      if (o.freeTime) controls.push({ name: 'Free time concedido', agreed: o.freeTime.agreed, actual: o.freeTime.granted, unit: 'dias', worse: 'lower' });
      if (o.responseHours != null) controls.push({ name: 'Confirmação do booking', agreed: 48, actual: o.responseHours, unit: 'h', worse: 'higher' });
      const deviations = controls.filter((c) => (c.worse === 'higher' ? c.actual > c.agreed : c.actual < c.agreed));
      return { o, controls, deviations, status: !controls.length ? 'missing' : deviations.length ? 'deviation' : 'clean' };
    });
  }

  // ------------------------------------- ajustes da validação de 07/12/2026 ---
  /**
   * MODAL DO FRETE. O modal sai da ROTA do embarque (modo + equipamento da
   * fixture: "Marítimo FCL", "Marítimo LCL"), nunca de lista fixa: aparece no
   * seletor só o modal que existe nos dados. Frete de modais diferentes nunca
   * vira um número só, por isso o bloco recorta TUDO (valor, variação e
   * minigráfico) pelo modal escolhido. Não existe filtro global de modal: o
   * seletor é do bloco e roda DENTRO do recorte dos filtros globais.
   */
  function modalOf(D, o) {
    const r = D.routes.find((x) => x.id === o.route);
    if (!r) return null;
    const eq = /LCL/.test(r.equipment) ? 'LCL' : /FCL/.test(r.equipment) ? 'FCL' : '';
    return [r.mode, eq].filter(Boolean).join(' ');
  }
  /** Os modais da base inteira, com quantos embarques cada um tem em `ops`. */
  function freightModals(D, ops) {
    const all = [...new Set(D.operations.map((o) => modalOf(D, o)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return all.map((value) => ({ value, label: value, count: ops.filter((o) => modalOf(D, o) === value).length }));
  }
  /** O modal pedido (`requested`, da URL) quando existe nos dados; senão o de mais embarques no recorte. */
  function freightModal(D, ops, requested) {
    const opts = freightModals(D, ops);
    if (opts.some((o) => o.value === requested)) return requested;
    const withShips = opts.filter((o) => o.count).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
    return withShips.length ? withShips[0].value : null;
  }
  const byModal = (D, ops, modal) => ops.filter((o) => modalOf(D, o) === modal);

  /**
   * TRÂNSITO TOTAL POR ETAPA: o tempo médio, em dias, de cada etapa da PO à
   * entrega final, e o total = SOMA DAS MÉDIAS. Cada etapa tem a própria base
   * (embarques com as duas datas). As médias são arredondadas a UMA casa e o
   * total soma as médias JÁ ARREDONDADAS (em décimos inteiros, sem erro de ponto
   * flutuante): o que a tela mostra sempre fecha a conta.
   * Previsto × realizado: o previsto de cada etapa sai das datas planejadas que
   * a fixture já tem (readyPlan, collectPlan, departPlan, arrivePlan,
   * finalPlan). A data da PO (`poDate`) é derivada em data.js.
   */
  const TRANSIT_STAGES = [
    { id: 'po', label: 'PO → carga pronta', from: 'poDate', to: 'ready', planFrom: 'poDate', planTo: 'readyPlan' },
    { id: 'pre', label: 'Prontidão → coleta', from: 'ready', to: 'collect', planFrom: 'readyPlan', planTo: 'collectPlan' },
    { id: 'origin', label: 'Coleta → embarque', from: 'collect', to: 'depart', planFrom: 'collectPlan', planTo: 'departPlan' },
    { id: 'sea', label: 'Embarque → chegada ao destino', from: 'depart', to: 'arrive', planFrom: 'departPlan', planTo: 'arrivePlan' },
    { id: 'last', label: 'Chegada → entrega final', from: 'arrive', to: 'final', planFrom: 'arrivePlan', planTo: 'finalPlan' },
  ];
  function transitStages(D, ops) {
    const stages = TRANSIT_STAGES.map((st) => {
      const done = ops.filter((o) => o[st.from] && o[st.to]);
      const n = done.length;
      if (!n) return { id: st.id, label: st.label, n: 0, avg: null, plan: null, deviation: null, tenths: null };
      const tenths = Math.round((done.reduce((a, o) => a + D.days(o[st.from], o[st.to]), 0) * 10) / n);
      const planTenths = Math.round((done.reduce((a, o) => a + D.days(o[st.planFrom], o[st.planTo]), 0) * 10) / n);
      return { id: st.id, label: st.label, n, avg: tenths / 10, plan: planTenths / 10, deviation: (tenths - planTenths) / 10, tenths };
    });
    const complete = stages.every((s) => s.tenths != null);
    const total = complete ? stages.reduce((a, s) => a + s.tenths, 0) / 10 : null;
    // A etapa que mais passa do previsto (desempate: a primeira da cadeia). Sem
    // nenhuma acima do previsto, não há destaque.
    let worst = null;
    for (const s of stages) if (s.deviation != null && s.deviation > 0 && (!worst || s.deviation > worst.deviation)) worst = s;
    return { stages, total, complete, worst };
  }
  /** "28,6": uma casa decimal, vírgula. O MESMO formato para etapas e total. */
  const daysOne = (v) => (v == null ? '—' : v.toFixed(1).replace('.', ','));

  /**
   * DESTAQUES DO PERÍODO: melhor rota, agente de carga e exportador do recorte.
   * Critério: maior % de entrega final no prazo (comparado pela fração exata,
   * não pelo percentual arredondado); empate: MAIS ENTREGAS REALIZADAS (a base
   * maior sustenta melhor o mesmo percentual); depois o nome, para o resultado
   * nunca depender da ordem dos dados. Só concorre quem tem
   * HIGHLIGHT_MIN_DELIVERIES entregas finais realizadas no recorte (não
   * embarques: sem entrega não há percentual). Ninguém atinge o mínimo: `null`,
   * e o cartão diz "Poucos embarques para destacar". (Revisão do PR #39: antes
   * eram 3 embarques e o desempate era o menor frete médio.)
   */
  const HIGHLIGHT_MIN_DELIVERIES = 3;
  /* Regra de segurança: um "melhor" abaixo de 50% no prazo não é destaque, é o
     menos ruim. O cartão diz "Nenhum destaque no período" em vez de um nome. */
  const HIGHLIGHT_MIN_RATE = 50;
  const HIGHLIGHT_DIMS = [['rota', 'Melhor rota'], ['ag', 'Melhor agente de carga'], ['exp', 'Melhor exportador']];
  function bestOf(D, ops, dim) {
    const rows = ranking(D, ops, dim).filter((r) => r.final.eligible.length >= HIGHLIGHT_MIN_DELIVERIES);
    rows.sort((a, b) => (b.final.good * a.final.eligible.length - a.final.good * b.final.eligible.length)
      || b.final.eligible.length - a.final.eligible.length
      || a.name.localeCompare(b.name, 'pt-BR'));
    const w = rows[0];
    return w ? { id: w.id, name: w.name, n: w.n, rate: w.final.rate, good: w.final.good, base: w.final.eligible.length } : null;
  }
  /* O vencedor, ou null quando ninguém tem a amostra mínima OU quando o melhor
     fica abaixo de HIGHLIGHT_MIN_RATE (comparado pela fração exata). */
  function highlight(D, ops, dim) {
    const w = bestOf(D, ops, dim);
    return w && w.good * 100 >= HIGHLIGHT_MIN_RATE * w.base ? w : null;
  }
  /* `reason` diz por que não há vencedor: 'amostra' (ninguém com o mínimo de
     entregas) ou 'baixo' (o melhor ficou abaixo de 50% no prazo). */
  function highlights(D, ops) {
    return HIGHLIGHT_DIMS.map(([dim, title]) => {
      const best = bestOf(D, ops, dim), winner = highlight(D, ops, dim);
      return { dim, title, winner, reason: winner ? null : best ? 'baixo' : 'amostra' };
    });
  }
  const HIGHLIGHT_NONE = { amostra: 'Poucos embarques para destacar', baixo: 'Nenhum destaque no período' };
  /**
   * FRETE POR MÊS SÓ COM MÊS FECHADO (revisão do PR #39). Um mês ainda em curso
   * tem só parte dos embarques e, no gráfico, leria como queda que não existe.
   * A regra é a de mês fechado da tela (`calendarMonth`): o mês está fechado
   * quando o corte já passou do último dia dele. O mês do fim do período, se
   * ainda aberto, sai das barras e volta à parte, como `partial`, para a tela
   * dizer o valor até agora sem desenhá-lo como barra.
   */
  function closedMonths(D, key, ops, endDate, cutoff, months = 6) {
    const ym = endDate.slice(0, 7), [y, m] = ym.split('-').map(Number);
    const monthEnd = `${ym}-${String(lastDayOf(y, m - 1)).padStart(2, '0')}`;
    if (monthEnd <= cutoff) return { series: monthly(D, key, ops, endDate, months), partial: null };
    const prevEnd = fromDay(toDay(`${ym}-01`) - 1);
    const group = ops.filter((o) => o.readyPlan.slice(0, 7) === ym), base = baseOf(D, key, group);
    return {
      series: monthly(D, key, ops, prevEnd, months),
      partial: { ym, label: MONTHS_FULL[m - 1], until: endDate < cutoff ? endDate : cutoff, n: group.length, base, value: base ? valueOf(D, key, group) : null },
    };
  }

  /**
   * A mesma regra de mês fechado, para o minigráfico do card de frete (revisão
   * do PR #39). `subSeries` corta o período em meses; se a última barra é de um
   * mês ainda em curso (último dia depois do corte), ela sai e volta à parte,
   * no mesmo formato do `partial` de `closedMonths`. Série por semana ou dia
   * fica como está: a regra é de mês.
   */
  function closeSeries(series, cutoff) {
    const bars = series.bars || [], last = bars[bars.length - 1];
    if (series.grain !== 'month' || !last) return { series, partial: null };
    const ym = last.start.slice(0, 7), [y, m] = ym.split('-').map(Number);
    const monthEnd = `${ym}-${String(lastDayOf(y, m - 1)).padStart(2, '0')}`;
    if (monthEnd <= cutoff) return { series, partial: null };
    return {
      series: { ...series, bars: bars.slice(0, -1) },
      partial: { ym, label: MONTHS_FULL[m - 1], until: last.end < cutoff ? last.end : cutoff, n: last.n, base: last.base, good: last.good ?? null, value: last.value },
    };
  }

  /* Quais minigráficos fecham o mês (08/12/2026): o frete, a Entrega final no
     prazo, Embarques no recorte e as linhas pequenas do funil "Onde o prazo se
     perde" (Prontidão, Chegada ao destino). Em todos, a barra do mês em curso
     compararia um mês pela metade com meses inteiros e leria como queda. */
  const CLOSED_MONTH_KPIS = ['freight', 'final', 'count', 'ready', 'port'];
  const closeKpiSeries = (key, series, cutoff) => (CLOSED_MONTH_KPIS.includes(key) ? closeSeries(series, cutoff) : { series, partial: null });

  /** "92% das entregas no prazo · 14 embarques". */
  const highlightText = (w) => `${w.rate}% das entregas no prazo · ${w.n} ${w.n === 1 ? 'embarque' : 'embarques'}`;

  const api = { closedMonths, closeSeries, CLOSED_MONTH_KPIS, closeKpiSeries, modalOf, freightModals, freightModal, byModal, TRANSIT_STAGES, transitStages, daysOne, HIGHLIGHT_MIN_DELIVERIES, HIGHLIGHT_MIN_RATE, HIGHLIGHT_NONE, HIGHLIGHT_DIMS, highlight, highlights, highlightText, FILTERS, MIN_SAMPLE, calendarMonth, subSeries, barText, DESTINATION_HINT, readFilters, writeFilters, activeCount, matches, applyFilters, options, filterOptions, selectAllValues, clearFilter, periodStrip, kpiDefinition, viewSummary, reportContext, previousRange, inRange, comparisonCaption, kpi, monthly, funnel, stageDelays, ranking, questions, commitments, valueOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IntelEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
