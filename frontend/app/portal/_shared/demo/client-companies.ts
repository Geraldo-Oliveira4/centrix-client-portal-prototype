// Empresas (CNPJs) do cliente — DEMONSTRAÇÃO. Puro.
//
// O portal não tem, em lugar nenhum, a empresa importadora de uma cotação: nem
// o payload (`PortalQuotation`), nem o cliente (`PortalClient`), nem o backend
// copiado do Centrix. O desenho "A3 · Resolver na home" (08/12/2026) pede duas
// coisas que dependem dela: o filtro "Todas as empresas" para o cliente com mais
// de um CNPJ, e a faixa "falta o CNPJ do importador". Este módulo é o lugar
// onde ela existe enquanto não vem do backend.
//
// TUDO AQUI É FICTÍCIO E SEM NÚMERO. Repositório público: nenhuma razão social
// real e nenhum CNPJ, nem inventado (um número inventado com dígito verificador
// válido pode ser o de alguém). A tela mostra o nome e a cidade da unidade.
//
// DE ONDE VEM A EMPRESA DE CADA COTAÇÃO, nesta ordem:
//   1. a que o cliente salvou na faixa da Visão geral (store `quotation-importer`);
//   2. cotação em AGUARDANDO_DADOS: nenhuma. É ela que a faixa pede;
//   3. as demais: pela paridade do número da cotação. Regra ILUSTRATIVA e
//      estável (a mesma cotação cai sempre na mesma unidade), para o filtro ter
//      o que filtrar. Na versão integrada, a empresa é um campo da cotação.

export interface ClientCompany {
  id: string;
  /** Como a unidade aparece no filtro e no campo da faixa. */
  label: string;
}

export const CLIENT_COMPANIES: readonly ClientCompany[] = [
  { id: 'matriz', label: 'Cliente Demo · Matriz (Joinville/SC)' },
  { id: 'filial', label: 'Cliente Demo · Filial (Itajaí/SC)' },
];

/** O filtro só aparece para quem tem mais de um CNPJ. */
export const hasManyCompanies = (companies: readonly ClientCompany[] = CLIENT_COMPANIES) =>
  companies.length > 1;

export const IMPORTER_STORE_NAME = 'quotation-importer';

export type ImporterOverrides = Record<string, string>;

export function parseImporterOverrides(raw: string | null): ImporterOverrides {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const known = new Set(CLIENT_COMPANIES.map((c) => c.id));
    return Object.fromEntries(
      Object.entries(v).filter(
        (e): e is [string, string] => typeof e[1] === 'string' && known.has(e[1]),
      ),
    );
  } catch {
    return {};
  }
}

interface CompanyRow {
  id: string;
  reference: string;
  state: string;
}

/** A empresa importadora da cotação; `null` quando ainda não foi informada. */
export function companyOf(q: CompanyRow, overrides: ImporterOverrides): string | null {
  if (overrides[q.id]) return overrides[q.id];
  if (q.state === 'AGUARDANDO_DADOS') return null;
  const n = Number((q.reference.match(/(\d+)\s*$/) ?? [])[1] ?? 0);
  return CLIENT_COMPANIES[n % CLIENT_COMPANIES.length].id;
}

export const companyLabel = (id: string | null) =>
  CLIENT_COMPANIES.find((c) => c.id === id)?.label ?? null;
