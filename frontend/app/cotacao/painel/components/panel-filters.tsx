'use client';

import { useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import type {
  PanelFilterKey,
  PanelFilterOption,
  PanelFilters,
} from '@/types/quotation-panel';
import {
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  activeFilterCount,
  FILTER_DIMENSION_LABELS,
  filterChips,
} from '../lib/panel-metrics';

// Linha de filtros do painel. As regras (combinação, clique no ranking, limpar)
// estão em `lib/panel-metrics.ts`; aqui só o desenho. Acima de `sm` cada
// dimensão é um botão com popover; abaixo, um botão "Filtros" abre um painel
// de baixo para cima — nada de rolagem lateral no celular.

/** Dimensões com seletor. País só entra pelo clique no ranking. */
export const SELECT_KEYS: PanelFilterKey[] = [
  'clients',
  'modals',
  'agents',
  'analysts',
  'sources',
];

/**
 * Os seletores na ordem da linha. "Agente homologado" entra logo depois de
 * Agente, no MESMO desenho dos outros (18/12/2026; antes era um grupo de
 * rádios à parte, que quebrava para a linha de baixo), e só quando os dados
 * trazem a homologação.
 */
export function selectKeys(showHomologated: boolean): PanelFilterKey[] {
  return showHomologated
    ? SELECT_KEYS.flatMap((k): PanelFilterKey[] =>
        k === 'agents' ? ['agents', 'homologated'] : [k],
      )
    : SELECT_KEYS;
}

/** Explicação curta no rodapé do popover, quando a dimensão precisa. */
const HINTS: Partial<Record<PanelFilterKey, string>> = {
  homologated:
    'Fechada: o agente vencedor. Em andamento ou perdida: o agente da melhor proposta. Vale para todos os números da tela.',
};

/** Busca dentro do popover só quando a lista passa de ~8 itens. */
const SEARCH_FROM = 9;

const ALL_LABELS: Record<PanelFilterKey, string> = {
  clients: 'Todos os clientes',
  modals: 'Todos os modais',
  agents: 'Todos os agentes',
  homologated: 'Todos',
  analysts: 'Todos os analistas',
  sources: 'Portal e Freitas',
  countries: 'Todos os países',
};

interface Props {
  filters: PanelFilters;
  options: Record<PanelFilterKey, PanelFilterOption[]>;
  onToggle: (key: PanelFilterKey, value: string) => void;
  onClear: () => void;
  /** Fechadas no período com os filtros de agora (rótulo do botão do painel). */
  closedCount: number;
  /**
   * Mostrar "Agente homologado"? Só quando os dados carregados trazem a
   * homologação (`homologationKnown`); sem ela, Sim/Não zerariam a tela.
   */
  showHomologated: boolean;
}

function FilterPopover({
  dimension,
  options,
  selected,
  onToggle,
}: {
  dimension: PanelFilterKey;
  options: PanelFilterOption[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  const label = FILTER_DIMENSION_LABELS[dimension];
  const first = options.find((o) => o.value === selected[0])?.label;
  // "Agente homologado" é escolha única: marcador redondo, não caixa.
  const single = dimension === 'homologated';
  const hint = HINTS[dimension];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'h-9 max-w-[16rem] gap-1.5 font-normal',
            selected.length > 0 && 'border-brand-indigo/60 bg-brand-indigo-100',
          )}
          aria-label={
            selected.length > 0
              ? `${label}: ${selected.length} selecionado(s)`
              : `Filtrar por ${label.toLowerCase()}`
          }
        >
          <span className="text-muted-foreground">{label}</span>
          {selected.length > 0 ? (
            <span className="min-w-0 truncate font-medium text-brand-indigo">
              {selected.length === 1 ? first : `${selected.length}`}
            </span>
          ) : null}
          <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          {options.length >= SEARCH_FROM ? (
            <CommandInput placeholder={`Buscar ${label.toLowerCase()}…`} />
          ) : null}
          <CommandList className="max-h-72">
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => {
                const on = selected.includes(o.value);
                return (
                  <CommandItem
                    key={o.value}
                    value={o.label}
                    onSelect={() => onToggle(o.value)}
                    aria-selected={on}
                  >
                    <span
                      className={cn(
                        'mr-2 flex h-4 w-4 shrink-0 items-center justify-center border',
                        single ? 'rounded-full' : 'rounded-sm',
                        on
                          ? 'border-brand-indigo bg-brand-indigo text-white dark:bg-brand-indigo-100 dark:text-brand-indigo'
                          : 'border-muted-foreground/40',
                      )}
                      aria-hidden
                    >
                      {on ? <Check className="h-3 w-3" /> : null}
                    </span>
                    {o.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {hint ? (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Opções como botões de alternar, que quebram linha (painel do celular). */
function ToggleGroupField({
  dimension,
  options,
  selected,
  onToggle,
  hint,
}: {
  dimension: PanelFilterKey;
  options: PanelFilterOption[];
  selected: string[];
  onToggle: (value: string) => void;
  hint?: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-brand-indigo">
        {FILTER_DIMENSION_LABELS[dimension]}
        {selected.length > 0 ? (
          <span className="ml-1.5 font-normal text-muted-foreground">
            ({selected.length})
          </span>
        ) : (
          <span className="ml-1.5 font-normal text-muted-foreground">
            · {ALL_LABELS[dimension].toLowerCase()}
          </span>
        )}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(o.value)}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                on
                  ? 'border-brand-indigo bg-brand-indigo-100 font-medium text-brand-indigo'
                  : 'bg-card text-foreground hover:bg-muted',
              )}
            >
              {on ? <Check className="h-4 w-4" aria-hidden /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}

export function PanelFiltersBar({
  filters,
  options,
  onToggle,
  onClear,
  closedCount,
  showHomologated,
}: Props) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(filters);
  const keys = selectKeys(showHomologated);

  return (
    <>
      {/* Desktop e tablet: uma linha de seletores. */}
      <div
        role="group"
        aria-label="Filtros"
        className="hidden flex-wrap items-center gap-2 sm:flex"
      >
        {keys.map((key) => (
          <FilterPopover
            key={key}
            dimension={key}
            options={options[key]}
            selected={filters[key]}
            onToggle={(v) => onToggle(key, v)}
          />
        ))}
        {count > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 text-brand-indigo"
            onClick={onClear}
          >
            <X className="mr-1 h-4 w-4" aria-hidden />
            Limpar filtros
          </Button>
        ) : null}
      </div>

      {/* Celular: um botão abre o painel. */}
      <div className="sm:hidden">
        <Button
          variant="outline"
          className="h-10 w-full justify-center gap-2"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
        >
          <SlidersHorizontal className="h-5 w-5" aria-hidden />
          Filtros
          {count > 0 ? (
            <span className="rounded-full bg-brand-indigo px-2 text-xs font-semibold text-white dark:bg-brand-indigo-100 dark:text-brand-indigo">
              {count}
            </span>
          ) : null}
        </Button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className="flex max-h-[85dvh] flex-col gap-0 rounded-t-xl p-0"
          >
            <SheetHeader className="border-b px-5 py-4 text-left">
              <SheetTitle className="text-brand-indigo">Filtros</SheetTitle>
              <SheetDescription>
                Valem junto com o período, para toda a tela.
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {keys.map((key) => (
                <ToggleGroupField
                  key={key}
                  dimension={key}
                  options={options[key]}
                  selected={filters[key]}
                  onToggle={(v) => onToggle(key, v)}
                  hint={HINTS[key]}
                />
              ))}
              {filters.countries.length > 0 ? (
                <ToggleGroupField
                  dimension="countries"
                  options={options.countries.filter((o) =>
                    filters.countries.includes(o.value),
                  )}
                  selected={filters.countries}
                  onToggle={(v) => onToggle('countries', v)}
                />
              ) : null}
            </div>
            <div className="flex gap-2 border-t px-5 py-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={onClear}
                disabled={count === 0}
              >
                Limpar filtros
              </Button>
              <Button className="flex-1" onClick={() => setOpen(false)}>
                Ver {closedCount} {closedCount === 1 ? 'fechada' : 'fechadas'}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

/** Chips dos filtros ativos, com X para tirar cada um. */
export function ActiveFilterChips({
  filters,
  onRemove,
  onClear,
}: {
  filters: PanelFilters;
  onRemove: (key: PanelFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const chips = filterChips(filters);
  if (chips.length === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      aria-label="Filtros ativos"
      role="group"
    >
      {chips.map((chip) => (
        <span
          key={`${chip.key}:${chip.value}`}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand-indigo/30 bg-brand-indigo-100 py-0.5 pl-3 pr-1 text-sm text-brand-indigo"
        >
          <span className="min-w-0 break-words">{chip.label}</span>
          <button
            type="button"
            onClick={() => onRemove(chip.key, chip.value)}
            aria-label={`Tirar filtro ${chip.label}`}
            className="rounded-full p-1 hover:bg-brand-indigo/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      ))}
      {chips.length > 1 ? (
        <button
          type="button"
          onClick={onClear}
          className="text-sm font-medium text-brand-indigo underline-offset-2 hover:underline sm:hidden"
        >
          Limpar filtros
        </button>
      ) : null}
    </div>
  );
}
