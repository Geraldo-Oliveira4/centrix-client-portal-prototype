'use client';

import { useEffect, useState } from 'react';
import type { MonthBar, MonthlyGoals } from '@/types/quotation-panel';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@/components/ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  months: MonthBar[];
  goals: MonthlyGoals;
  defaults: MonthlyGoals;
  hasSaved: boolean;
  onSave: (changed: MonthlyGoals) => void;
  onReset: () => void;
}

// Um campo por mês do gráfico. Campo vazio = sem meta naquele mês (grava 0,
// que o cálculo trata como "não definida").
export function GoalsDialog({
  open,
  onOpenChange,
  months,
  goals,
  defaults,
  hasSaved,
  onSave,
  onReset,
}: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const m of months) {
      const g = goals[m.key];
      next[m.key] = typeof g === 'number' && g > 0 ? String(g) : '';
    }
    setDraft(next);
  }, [open, months, goals]);

  const save = () => {
    const changed: MonthlyGoals = {};
    for (const m of months) {
      const n = Number(draft[m.key]);
      changed[m.key] =
        draft[m.key]?.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    }
    onSave(changed);
    onOpenChange(false);
  };

  const yearLabel =
    months.length > 0 &&
    months[0].key.slice(0, 4) === months[months.length - 1].key.slice(0, 4)
      ? months[0].key.slice(0, 4)
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>
            Metas mensais{yearLabel ? ` de ${yearLabel}` : ''}
          </DialogTitle>
          <DialogDescription>
            Quantas cotações fechadas a equipe deve atingir em cada mês. Nesta
            demonstração as metas ficam salvas neste navegador; os valores
            iniciais ({Object.values(defaults)[0] ?? 0} por mês) são de exemplo.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {months.map((m) => (
            <div key={m.key} className="space-y-1">
              <Label htmlFor={`meta-${m.key}`} className="capitalize">
                {m.label}
              </Label>
              <Input
                id={`meta-${m.key}`}
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                placeholder="sem meta"
                value={draft[m.key] ?? ''}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, [m.key]: e.target.value }))
                }
              />
            </div>
          ))}
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            disabled={!hasSaved}
            onClick={() => {
              onReset();
              onOpenChange(false);
            }}
          >
            Restaurar metas de exemplo
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={save}>Salvar metas</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
