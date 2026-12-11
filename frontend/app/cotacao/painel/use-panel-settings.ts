'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MonthlyGoals } from '@/types/quotation-panel';
import { DEFAULT_SLA_HOURS, parseGoals } from './lib/panel-metrics';

// Metas mensais e meta de SLA do painel. Na demonstração ficam no navegador
// (localStorage); na versão integrada, a meta é do gestor e mora no servidor.
const GOALS_KEY = 'centrix:cotacao-painel:metas:v1';
// v2: a meta passou de horas úteis (pedido -> RFQ) para horas corridas
// (RFQ -> cliente). Uma meta salva na régua antiga não vale na nova.
const SLA_KEY = 'centrix:cotacao-painel:sla-horas:v2';

function readSla(raw: string | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 72 ? n : DEFAULT_SLA_HOURS;
}

export function usePanelSettings() {
  const [savedGoals, setSavedGoals] = useState<MonthlyGoals>({});
  const [slaHours, setSlaHoursState] = useState(DEFAULT_SLA_HOURS);

  useEffect(() => {
    try {
      setSavedGoals(parseGoals(window.localStorage.getItem(GOALS_KEY)));
      setSlaHoursState(readSla(window.localStorage.getItem(SLA_KEY)));
    } catch {
      // navegador sem storage: segue com os padrões
    }
  }, []);

  const saveGoals = useCallback((goals: MonthlyGoals) => {
    setSavedGoals(goals);
    try {
      window.localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
    } catch {
      // idem
    }
  }, []);

  const resetGoals = useCallback(() => {
    setSavedGoals({});
    try {
      window.localStorage.removeItem(GOALS_KEY);
    } catch {
      // idem
    }
  }, []);

  const setSlaHours = useCallback((hours: number) => {
    setSlaHoursState(hours);
    try {
      window.localStorage.setItem(SLA_KEY, String(hours));
    } catch {
      // idem
    }
  }, []);

  return { savedGoals, saveGoals, resetGoals, slaHours, setSlaHours };
}
