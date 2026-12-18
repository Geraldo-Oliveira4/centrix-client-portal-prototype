# Centrix Frontend — AI Context

Next.js 14 frontend for Centrix, a logistics and import management platform built by Arboria Software for Freitas COMEX.

## Maintenance instructions for AI

This file is the primary source of truth for any AI working on this codebase. Keep it accurate and lean:

- **Update this file** whenever a new architectural decision is made, a new domain is added, a convention changes, or a significant task is completed.
- **Remove or replace** outdated information immediately — stale context is worse than no context.
- **Do not let this file grow unbounded.** Prefer updating existing sections over appending new ones. If a section becomes irrelevant, delete it.
- **Keep examples short.** One representative example beats three redundant ones.
- **New page/domain?** Add a row to the routing table, note any new types and hooks introduced.

## Stack

- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript (strict)
- **Styling:** Tailwind CSS + shadcn/ui (Radix UI primitives)
- **Data fetching:** SWR 2 + Axios (via `base_api` — see below)
- **Forms:** react-hook-form + zod
- **Tables:** @tanstack/react-table v8
- **Auth:** AWS Cognito — JWT stored in localStorage + cookie
- **Notifications:** react-toastify
- **Animation:** framer-motion (use sparingly)
- **Charts:** recharts
- **Internal lib:** `@arboria-tech/arboria-ui` (installed from GitHub Packages registry)

## Directory structure

```
frontend/
├── app/                     # Next.js App Router pages
│   ├── api/
│   │   └── axios-config.js  # base_api instance (single source of truth for HTTP)
│   ├── context/             # React context providers
│   ├── (admin-routes)/      # Route group: admin-only pages (users, logs)
│   ├── cotacao/             # Quotation module pages
│   │   ├── clientes/        # Client management
│   │   ├── agentes/         # Freight agent (agentes de carga) management
│   │   ├── empresas-exterior/ # Exporter management (ARB-2443)
│   │   ├── nova-cotacao/    # New quotation creation (T14)
│   │   └── [id]/            # Quotation detail analyst workspace (T18)
│   ├── proposta-cliente/    # Public client portal — shareable proposal view (ARB-2051)
│   │   └── [token]/         # Token-gated public page (no auth, 30-day TTL)
│   │       ├── page.tsx            # Full detail page: header, completeness, tabs
│   │       ├── components/
│   │       │   ├── rfq-modal.tsx        # RFQ form modal (T15)
│   │       │   ├── agent-selector.tsx   # Multi-checkbox agent selector (T15)
│   │       │   ├── proposals-section.tsx # Proposals list with audit flags
│   │       │   ├── attachments-section.tsx # Files + original email viewer
│   │       │   └── history-section.tsx  # Quotation log timeline
│   │       └── lib/
│   │           └── rfq-validation.ts    # Field label map + dispatch block helpers
│   ├── home/
│   ├── inbox/
│   ├── login/
│   ├── register/
│   └── reset-password/
├── components/
│   ├── ui/                  # shadcn/ui generated components (do not edit manually)
│   ├── data-table.tsx       # Base table component (@tanstack/react-table)
│   ├── data-table-extended.tsx
│   └── side-navbar.tsx      # App navigation (centrix-specific routes)
├── hooks/                   # SWR data hooks — one file per domain
├── types/                   # TypeScript interfaces and type aliases
├── lib/
│   ├── utils.ts             # cn() — kept local (trivial, avoids full bundle import)
│   ├── session-key.ts       # SESSION_KEY constant — no deps, safe for Edge Runtime
│   ├── session.ts           # createSessionManager('@centrix:session') wrapper
│   └── axios-config.ts      # createApiClient(baseURL, session) wrapper
├── utils/                   # Other utility helpers
├── styles/                  # Global CSS
├── public/
├── assets/
└── middleware.ts            # Edge middleware for role-based route protection
```

## Routing and middleware

### Painel gerencial da Cotação — 10/12/2026

`/cotacao/painel` (item "Painel" na sidebar do analista) é o painel que o Orsi pediu no lugar da planilha e do BI antigo — lado da Freitas, **não** é a Inteligência do portal. Filtro de período (este mês, últimos 3 meses = mês corrente + 2 anteriores inteiros, ano, personalizado), 4 cartões, fechadas por mês com meta, rankings (agente vencedor top 10, modal, país de procedência) e a lista das fechadas.

- **Regras numa função pura**: `app/cotacao/painel/lib/panel-metrics.ts` (testada no `test:unit`). Dia = dia de Brasília; divisão por zero = `null`/"—"; linha sem o campo sai do ranking (`missing`), nunca vira balde no topo.
- **Assertividade sobre RFQ enviada (D036, 14/12/2026)** — substitui a base de 11/12: **assertividade** = cotações FECHADAS no período ÷ cotações com **RFQ ENVIADA** aos agentes no período (`AssertivenessResult.rfqSent`). Cada lado conta pela própria data (fechamento; envio da RFQ) e as fechadas **não** são filtradas pelas RFQs do período, então a taxa **pode passar de 100%** em período curto: não limite; o cartão mostra o valor real e a nota "Pode passar de 100% em períodos curtos…". O painel **não** mede tempo entre envio (ao cliente ou da RFQ) e fechamento em horas — não reintroduza. Dados recalibrados para a regra (`OUTCOME` em `panel-fixtures.ts`: mês inteiro perto de 70–90%, semana curta passando um pouco de 100%, com teste).
- **Definições confirmadas pelo Orsi (11/12/2026)**: ~~assertividade = fechadas ÷ enviadas ao cliente~~ (trocada pela D036 acima), o cartão tem seletor "Só homologados" (padrão: numerador só com agente homologado, o que a Freitas rentabiliza) / "Todos", mesmo denominador. **SLA de envio** = envio da RFQ aos agentes → envio da cotação ao cliente, coorte pela data da RFQ, meta padrão **24h corridas** (chave `sla-horas:v2`; a v1 era em horas úteis e não vale mais); o cartão mostra média corrida e útil (seg–sex 8h–18h BRT, sem feriados) e % na meta corrida. Bloco **Motivos de não fechamento**: ranking das cotações enviadas ao cliente que terminaram DECLINADA/CANCELADO, pela data do desfecho (`lostInPeriod`), sem motivo fica em `missing`. A lista e o resumo mostram a data de envio ao cliente e marcam agente não homologado. Meta do período = soma das metas dos meses tocados, cada mês inteiro.
- **Dados**: `lib/panel-fixtures.ts` lê as cotações offline (`buildOfflineFixtures`, sem alterá-las) e acrescenta uma carteira gerada de clientes fictícios só do painel (semente fixa, 14 meses). Data da RFQ e país das cotações offline são DERIVADOS na projeção; envio ao cliente, homologação (lista única `lib/demo-freight-agents.ts`, ver abaixo) e motivo de não fechamento (`PANEL_LOSS_REASONS`, seis fictícios; nas offline, o `decline_reason` traduzido) são derivados por hash, sem consumir o sorteio, e não mudam nenhuma outra tela. Metas e meta de SLA ficam no `localStorage` (`centrix:cotacao-painel:*`). Sem endpoint.
- **Acesso sem backend** (`lib/demo-session.ts`, puro e testado; portão `DemoSessionGate` em `app/context/auth/auth-context.tsx`): o link de `/cotacao/painel` abre DIRETO, sem /login. Só nessa rota, e antes de montar o `AuthProvider` (que lê a sessão uma vez, ao montar), o portão decide o modo pela regra do portal (`ensureDataMode`: `?offline=1`, `NEXT_PUBLIC_OFFLINE_DEMO=1` ou teste de saúde falhando). Offline: grava em silêncio uma sessão fictícia SEM papel e sem JWT (8h) e o provider já a encontra. Online: nada muda, login obrigatório. Sessão real guardada nunca é trocada. As outras telas da Cotação não passam pelo portão. O botão "Entrar na demonstração" do /login (PR #50) saiu em 10/12/2026.
- **Filtros (10/12/2026)**: Cliente, Modal, Agente, Analista e Origem (Portal do cliente / Freitas), seleção múltipla, com chips e "Limpar filtros"; País só entra pelo clique numa barra de ranking (clicar em agente, modal ou país vira o filtro "só este" da dimensão; clicar de novo tira). Regras em `panel-metrics.ts` (`applyFilters`, `applyRankingClick`, `filterChips`, `isPanelEmpty`): E entre dimensões, OU dentro; linha sem o campo não casa. Duas consequências deliberadas: com qualquer filtro a **meta sai** (cartão "—" e sem marca no gráfico — a meta é da operação inteira) e com filtro de **agente** a assertividade é "—" (agente vencedor só existe na fechada, a taxa daria 100%). Filtro que zera tudo troca a tela por um estado vazio. Abaixo de `sm` os seletores viram um botão "Filtros" que abre um `Sheet` de baixo. Analista e origem são DERIVADOS nas fixtures sem consumir o sorteio (os números de antes não mudam, há teste): analista pela carteira do cliente (4 fictícios), origem pelo hash da referência contra a adesão do cliente ao portal; as cotações do Cliente Demo são todas do portal. Filtros não persistem.
- **Homologados e data de fechamento (18/12/2026, pedido do Orsi e do Matheus).** Filtro "Agente homologado" (Sim / Não, escolha única, dimensão `homologated` de `PanelFilters`: entra nos chips e no "Limpar filtros"). **Desde a segunda rodada de 18/12/2026 ele vale para a tela inteira**: olha o **agente principal** (`PanelQuotation.leadAgent` / `leadAgentHomologated` — o vencedor na fechada; nas outras com RFQ, o da melhor proposta; sem RFQ, `null` e não casa), então recorta RFQ, SLA, perdas e assertividade junto com as fechadas. A assertividade com ele usa a visão "Todos" e esconde o seletor (`effectiveAssertivenessScope`: "Só homologados" daria o mesmo número ou 0%); o "% fechado com homologados" mostra o valor do recorte com a nota "Recorte: …". Só o filtro de **agente** continua tirando a assertividade e as perdas. É um seletor igual aos outros, logo depois de Agente (`selectKeys`), com a regra no rodapé do popover; não volte ao grupo de rádios separado. Seletor "Fechadas contam pela Data de abertura / Data de fechamento" (`ClosedDateBasis`, padrão **fechamento**, que já era a base de antes — os números padrão não mudaram): vale para fechadas, gráfico mensal, rankings, lista e o numerador da assertividade; RFQ, SLA e perdas seguem a própria data. Cartão **"% fechado com homologados"** = fechadas com vencedor homologado ÷ fechadas no período, com "N de M" (`homologatedShare`). Selo "Homologado" no ranking de agentes. **A homologação mora em `lib/demo-freight-agents.ts`**, lida pelo Painel e pelo Kanban: 4 de 12 agentes (~1/3), os de maior volume, então ~70–80% dos FECHAMENTOS são com homologado e a visão "Só homologados" da assertividade caiu (antes só seis agentes pequenos eram não homologados).
- **Kanban em modo demonstração (18/12/2026).** `/cotacao/kanban` entrou no portão (`DEMO_GATE_PATHS`): offline, abre com `lib/kanban-fixtures.ts` (a carteira do Painel nos últimos 60 dias + os agentes de demonstração), sem chamar a API, sem detalhe nem transição; com login real nada muda. Filtros novos: "Agente homologado" e "Fechamento" (período por `closed_at`, mesmo `DateRangeFilter`; regras puras e testadas em `lib/closing-filters.ts` — cotação não fechada não casa com nenhum dos dois ativo, homologação desconhecida também não). O card Fechada mostra "Agente: X" e o selo "Homologado". `FreightAgent.homologated` é opcional: o backend do Centrix ainda não tem o campo, e **o filtro "Agente homologado" só aparece quando algum dado carregado o traz** (`hasHomologationData` no Kanban, `homologationKnown` no Painel) — sem ele, Sim/Não esvaziariam a tela. No modo demonstração o campo existe e o filtro aparece; escondido, um valor antigo não recorta nada. Sem o dado, o "% fechado com homologados" e a assertividade "Só homologados" mostram "—" com `HOMOLOGATION_MISSING_NOTE` (nunca 0%); "Todos" segue normal. "Limpar filtros" novo, só com filtro ativo (ordenação e cancelados ficam).
- **Detalhe em sanfona, sem diálogo e sem link para `/cotacao/{id}`** (18/12/2026; o link depende do backend do analista): clicar numa linha da lista abre `QuotationDetail` logo abaixo dela (uma por vez), com os dados e as quatro datas numa **linha do tempo horizontal** (`quotationTimeline`, pura e testada: horas úteis até a RFQ e SLA em horas corridas contra a meta, as mesmas contas dos cartões). Clicar numa coluna do gráfico mensal (ou "Detalhar mês") abre `MonthDetail` embaixo do gráfico: as fechadas daquele mês com os filtros de agora (`closedInMonth`, mesma regra da coluna), cada uma abrindo o mesmo detalhe.
- **Meta no gráfico mensal** (18/12/2026): uma linha tracejada contínua em laranja ligando as metas dos meses, com "Meta N" escrito no fim, à direita; cada coluna leva o número em cima. Substituiu a marca curta por coluna. Abaixo de ~560px o eixo mostra a inicial do mês.

### Auditoria — 13/09/2026

`/portal/auditoria` embeds the approved price/performance and four-step intake experience in `public/prototypes/centrix-auditoria`. Freight includes versioned rubrics and illustrative PTAX validation; performance has 23 controls. Context assistance uses an explicit demo parser, selective review and source history, not LLM/OCR. Quotes, shipments and history are demo catalogs with independent links; files are metadata only. Session state is isolated; no business API, real upload, email or credit. Host/child hashes synchronize, including deep links. Tests: `scripts/audit-checks/*.cjs`. Release scope: `app/portal/auditoria/PUBLICACAO.md`.

**Entrada não linear (01/10/2026).** As quatro etapas da entrada são clicáveis em qualquer ordem (`#auditoria/entrada/<dim>/etapa-N`, opcional; as rotas antigas seguem iguais). `entry-steps.js` (puro, `scripts/audit-checks/entry-steps-checks.cjs` no `test:unit`) decide o estado de cada etapa — não iniciada, em andamento, pendente de documento, concluída, com divergência — e o que falta nela; a validação só roda ao registrar (`E.create`). Um rascunho por registro localizado (`intake.drafts`, sessionStorage como o resto do módulo), com `resumeStep` para trocar de vínculo sem perder a etapa. "Rever documento" (etapa 4 e detalhe) guarda `returnTo` e a faixa "Voltar" devolve à etapa/rolagem ou ao detalhe de origem. Fonte de dados e cálculo da conciliação não mudaram.

### Radar Beta — 13/09/2026

`/portal/radar` is an independent menu module embedding `public/prototypes/centrix-radar`, with host/child hash synchronization and isolated CSS. Default `#radar/mercado` shows preferred-route cards, then `#radar/mercado/:id` opens price details. Adding a route lasts for the session only and does not change commercial preferences. Riscos, Parceiros and Abastecimento remain Beta. Contracting opportunities are evaluated within Mercado, not a separate tab. All prices, sources and needs are fictional; no API, alert engine, quotation mutation or Intelligence integration was added. Existing Intelligence screens remain unchanged. Release scope and checks: `app/portal/radar/PUBLICACAO.md`.
### Configurações — 13/09/2026

The /portal/preferencias root embeds the approved browser-only Configurações demonstration from public/prototypes/centrix-configuracoes, following the existing Auditoria pattern. Its CSS, fixtures, imports and storage are isolated; no API calls or AI execution. Profile and notifications previously served at the root remain unchanged in perfil-conectado.tsx and are accessible at /portal/preferencias/conectadas. Existing exporters and agent/blocking routes remain intact and are linked below the demo. The sidebar changes only this section's label. Full analytical profiles are a separate unpublished preview; release links use the same-ID local coverage entry. See app/portal/preferencias/PUBLICACAO.md for scope, QA and integration limits.


### Quotation detail preview — 13/09/2026

**Superseded 07/10/2026 (Raio X → linha + gaveta):** the standalone "Raio X do agente de cargas" block and its "Consultar agente" selector are gone from both `/portal/cotacao/[id]` and `/portal/cotacoes/previa`. Each offer row shows `agentHistoryLine` (`cotacao/lib/agent-history-line.ts`, pure, tested) and "Ver histórico" opens `AgentHistoryDrawer` (`cotacao/components/agent-history-drawer.tsx`) with the same three facts and the evidence. Same sources as before: `illustrativeAgentHistory` on the real detail, the offer's own fields on the preview. The sentence below is historical.

The comparison ends with an agent profile (Raio X): punctuality, confirmed billing discrepancies and route experience from existing offer aggregates. Its agent selector only changes the inspected profile; selecting a proposal restores automatic following. Market comparison sits below each complete offer's price; its reference, sample and scope appear in the expanded cost details. Historical evidence is illustrative and aggregate-only, with no individual source records connected.

`/portal/cotacoes/previa` is a native React review route with 14 illustrative quotation states. The ?variacoes=1 guide groups states by journey stage; GUIA-DEV.md provides direct links and a review script. The main Kanban remains unchanged and Minhas cotações links to its existing route. Its model, styling and local browser persistence are isolated in `app/portal/cotacoes/previa/`; the review route calls no business mutations. `/portal/cotacao/[id]` now shares the approved styles and preserves each quotation ID, backend recommendation and existing action components/endpoints. The Kanban is unchanged. The current DTO lacks ETA/departure/free time and structured pending-field requests; those stay explicit rather than inferred. Detail market/profile aggregates remain illustrative (see GUIA-DEV.md). It reuses the portal layout/fonts and demonstrates preparation, responses, comparison, choice review and outcomes. See its README for ports, scenarios, rules and integration limits. `npm run test:quotation-preview` tests the decision rules. The shipment fixture server accepts optional `PREVIEW_API_PORT` / `PREVIEW_ORIGIN` with original defaults preserved.

Route protection is handled at the edge in `middleware.ts`. It reads the session cookie, decodes the Cognito JWT, and checks `cognito:groups` for role membership.

| Route | Required role |
|-------|--------------|
| `/users`, `/pre-registered-users` | `admin` or `manager` |
| `/logs` | `admin` only |
| Everything else | authenticated (client-side guard via session context) |

Route groups use Next.js conventions — `(admin-routes)/` is a layout group with no URL impact.

## Auth and session

Session is stored as JSON in two places so both client components and the middleware can access it:

- `localStorage` key: `@centrix:session`
- Cookie: `@centrix:session` (SameSite=Lax; Secure; max-age=3600)

Session shape (`UserSession` in `types/auth.ts`):

```typescript
{
  accessToken: string;
  refreshToken: string;
  accessTokenExpires: number;
  user: { email: string; name: string; roles: string[] };
}
```

`base_api` reads the access token from localStorage on every request via interceptor. On 401, it attempts a token refresh against `POST /refresh-token`, queues concurrent requests, and replays them on success. On refresh failure it clears the session and redirects to `/login`.

**Never bypass `base_api` for authenticated requests.** Use raw `axios` only for unauthenticated calls (e.g. S3 presigned URL uploads).

## Data fetching conventions

All server data goes through SWR hooks backed by `base_api`. Hooks live in `hooks/` — one file per domain.

**Standard read hook:**

```typescript
const fetcher = async (url: string) => {
  const res = await base_api.get<{ items: T[]; total: number }>(url);
  return res.data.items;
};

export const useThings = () => {
  const { data, error, mutate } = useSWR<T[]>('/things', fetcher);
  return { things: data, isLoading: !error && !data, isError: !!error, mutate };
};
```

**Mutation pattern** (create / update / delete):

```typescript
const createThing = async (payload: CreateThingPayload): Promise<Thing | null> => {
  try {
    const res = await base_api.post<{ thing: Thing }>('/things', payload);
    globalMutate('/things');
    toast.success('Criado com sucesso!');
    return res.data.thing;
  } catch {
    toast.error('Erro ao criar.');
    return null;
  }
};
```

**Key rules:**
- Always call `globalMutate(key)` after mutations to revalidate the list.
- Never `throw` from mutation functions — catch, toast, return `null` or `false`.
- Polling: pass `{ refreshInterval: ms }` to SWR options; prefer `revalidateOnFocus: false` for stable detail views.
- S3 uploads: import `uploadFileToS3` from `lib/upload-file.ts` — never redefine it locally. It bypasses `base_api` (raw `axios.put`, no `Authorization` header, since presigned URLs reject one). Pass `{ silent: true }` as the 4th arg for callers that build their own error UI from the axios error instead of the default toast.

## Type system

Types live in `types/` — one file per domain. Shared / cross-domain types go in the most relevant file with re-exports where needed.

| File | Contents |
|------|----------|
| `types/quotation.ts` | `Quotation`, `QuotationState`, `QuotationModal`, `RFQ`, `ValidationBlock`, `RFQValidationResult`, `CreateRFQPayload`, `QuotationProposal`, `AuditFlag`, `AuditCategory`, `Severity`, `QuotationLog`, `TransitTimeReference`, `QuotationFilters`, `ExtractedField`, `QuotationKanban`, `COMPLETENESS_FIELDS` |
| `types/client.ts` | `QuotationClient`, `ClientDna`, `ClientTier`, `Modal`, `InsuranceResponsibility`, `LogisticsType`, `PriceOrPerformance`, create/update payloads |
| `types/freight-agent.ts` | `FreightAgent`, `FreightAgentContact`, create/update payloads |
| `types/exporter.ts` | `Exporter`, `ExporterCargoProfile`, create/update payloads (ARB-2443) |
| `types/portal.ts` | `PortalQuotation`, `PortalProposal`, `PortalDeclineReason`, `PORTAL_DECLINE_REASONS`, `PORTAL_DECLINE_REASON_LABELS`, portal response payloads |
| `types/auth.ts` | `UserSession` |
| `types/log.ts` | `LogEntry`, `LogFilters`, `LogActionType`, `LogStatus` |
| `types/shipment.ts` | GE module: `EmbarqueEstado`, `ShipmentModal`, `TipoDespacho`, `ShipmentDatas`, `ShipmentKanbanItem`, `ShipmentKanbanColumn`, `ShipmentKanban`, `ShipmentDetail`, `EmbarqueDocumento`, `EmbarqueDocumentosResponse`, `UploadDocumentoPayload`, `TipoArquivo`, create/update payloads. Reuses `QuotationModal`/`TipoEmbarque` from `types/quotation.ts` |
| `types/quotation-panel.ts` | Painel gerencial da Cotação: `PanelQuotation` (projeção achatada), `PanelModal` + `PANEL_MODAL_LABELS`, período, metas, resultados de ranking/SLA/assertividade |

**Rules:**
- Co-locate payload types (create/update) with their entity type in the same file.
- Use `interface` for object shapes, `type` for unions and aliases.
- Never define types inline in component files — always import from `types/`.

## Hook inventory

| Hook | File | Key |
|------|------|-----|
| `useClients()` | `hooks/use-clients.ts` | `/clients` — CRUD + `updateDna(clientId, serviceType, payload)`, `bulkUpdateDna` (`PATCH /clients/dna/bulk`, ARB-2445: applies one partial DNA change to many selected clients per operation; UI in `clientes/components/bulk-dna-modal.tsx` with per-field opt-in toggle + Import/Export/Ambos scope). DNA is split per `ServiceType` — `client-modal.tsx` edits one operation at a time via a tab; `nova-cotacao` prefills from the DNA matching the quotation's `service_type`, never overwriting filled fields. |
| `useClientDNA(clientId)` | `hooks/use-clients.ts` | `/clients/{id}/dna` — returns `dnas: ClientDna[]` (one per `ServiceType`) |
| `useFreightAgents()` | `hooks/use-freight-agents.ts` | `/freight-agents` |
| `useExporters()` | `hooks/use-exporters.ts` | `/exporters` (ARB-2443) |
| `useQuotations(filters?)` | `hooks/use-quotations.ts` | `/quotations[?params]` |
| `useQuotation(id)` | `hooks/use-quotations.ts` | `/quotations/{id}` |
| `useQuotationKanban()` | `hooks/use-quotations.ts` | `/quotations/kanban` |
| `useQuotationLogs(quotationId)` | `hooks/use-quotations.ts` | `/quotations/{id}/history` |
| `useQuotationAudit(quotationId)` | `hooks/use-quotations.ts` | `/quotations/{id}/audit` |
| `useRFQ(quotationId)` | `hooks/use-rfq.ts` | `/quotations/{id}/rfq` — returns `{ rfq, hardBlocks, softWarnings }` |
| `useProposals(quotationId)` | `hooks/use-proposals.ts` | `/quotations/{id}/proposals` |
| `useProposal(quotationId, proposalId, poll?)` | `hooks/use-proposals.ts` | `/quotations/{id}/proposals/{proposal_id}` |
| `useProposalVersions(quotationId, proposalId)` | `hooks/use-proposals.ts` | `/quotations/{id}/proposals/{proposal_id}/versions` |
| `useRecommendation(quotationId)` | `hooks/use-proposals.ts` | `/quotations/{id}/recommendation` |
| `useClientLinks(quotationId)` | `hooks/use-client-links.ts` | `/quotations/{id}/client-links` |
| `usePortalContacts(clientId)` | `hooks/use-portal-contacts.ts` | `/clients/{id}/portal-contacts` — e-mails authorised to self-register for the client portal (ARB-2501), decoupled from `ClientDna.contact_email`. `addPortalContact()`, `deletePortalContact()` |
| `useShipmentInstruction(quotationId)` | `hooks/use-shipment-instruction.ts` | `/quotations/{id}/si` |
| `useLogs(filters)` | `hooks/use-logs.ts` | `/logs` |
| `useUsers()` | `hooks/use-users.ts` | `/get-users` |
| `useAutosave(options)` | `hooks/use-autosave.ts` | — debounced autosave for quotation field values; returns `{ autoSaveStatus, markAsSaved }` |
| `useServerSync(value, apply, options?)` | `hooks/use-server-sync.ts` | — guards a "seed local state from async server data" effect against clobbering in-progress local edits. `options.skip` gates each sync pass; `options.once` (default `true`) limits it to a single seed per `options.resetKey` epoch. Use this instead of a hand-rolled `useRef` + `useEffect` whenever local editable state is initialized from an SWR/polling value. |
| `useSearchInput(initial?, delay?)` | `hooks/use-search-input.ts` | — standard kanban search pattern; returns `{ inputValue, setInputValue, debouncedValue }`. Base hook for all kanban search inputs; `useDebouncedFilter` builds on it. |
| `useKanban<T>(baseUrl, params?)` | `hooks/use-kanban.ts` | generic `{baseUrl}/kanban` fetcher + key builder + SWR options (poll 30 s, `keepPreviousData`); backs both kanban hooks below |
| `useShipmentKanban({ search?, modal?, cargaUrgente? })` | `hooks/use-shipments.ts` | `/shipments/kanban` — GE kanban; all filters server-side, polls every 30 s |
| `useShipment(id)` | `hooks/use-shipments.ts` | `/shipments/{id}` — GE workspace detail |
| `useShipmentDocumentos(processId)` | `hooks/use-shipments.ts` | `/shipments/{id}/documentos` — list + curated Inova file types. `uploadShipmentDocumento()` does a 2-phase upload (presigned S3 PUT via `uploadFileToS3`, then `/confirm`). `deleteShipmentDocumento()` — DB-only delete |
| `useMyAgents()` | `hooks/use-portal-agents.ts` | `/portal/agents` — agentes pré-aprovados do cliente + contadores. Payload sem score de agente (o backend não o devolve) |
| `useMyPreferences()` | `hooks/use-portal-agents.ts` | `/portal/preferences` — perfil de operação + agentes pausados. `updateMyPreferences()` é PATCH (só as chaves enviadas gravam); `setAgentActive()` recebe a lista de pausados atual porque o backend grava a lista inteira, não um delta, e revalida **as duas** chaves SWR |

`hooks/use-quotations.ts` holds only quotation-level CRUD, kanban, logs, audit, notes, documents, and transitions. Proposal-, RFQ-, client-link-, and shipment-instruction-specific mutations (`createProposal`, `selectWinner`, `dispatchRFQ`, `generateClientLink`, `createShipmentInstruction`, etc.) live in their respective domain files above — do not add new domain logic back into `use-quotations.ts`.

When adding a new hook, add it to this table.

## Autosave

Quotation form pages (`nova-cotacao` and `[id]`) use `useAutosave` for silent background saving with a 2-second debounce after field changes. Key invariants:

- `updateQuotation` accepts `silent?: boolean` (default `false`) — pass `true` for autosave calls to suppress toasts.
- `buildQuotationUpdatePayload(values)` in `utils/quotation-fields.ts` is the single source of truth for converting `QuotationFieldValues` to a PUT payload. Do not duplicate this logic in page files.
- `markAsSaved(values)` must be called whenever fresh server data is loaded into `fieldValues` (prevents re-saving what was just received).
- `<AutoSaveIndicator status={autoSaveStatus} />` in `components/auto-save-indicator.tsx` renders the status: nothing (idle), "Salvando..." (saving), "Salvo" (saved, 3 s), or "Erro ao salvar automaticamente" (error, 5 s).

## Syncing local state from server data

Any component that seeds editable local state (`useState`) from an SWR-backed or otherwise async value must use `useServerSync` (`hooks/use-server-sync.ts`) instead of a hand-rolled `useRef` guard. Without it, a background revalidation (polling, tab refocus, an unrelated mutation calling the same SWR key's `mutate()`) silently overwrites whatever the user is mid-editing — perceived by the user as "the screen refreshed and wiped my input." Four independent ad-hoc `useRef` versions of this existed before `useServerSync` was extracted (quotation autosave sync in `[id]/page.tsx`, RFQ modal seed in `rfq-modal.tsx`, portal RFQ agent-selection seed in `rfq-dispatch-card.tsx`, GE booking form seed in `dados-frete-section.tsx`) — do not add a fifth. `dados-frete-section.tsx` still uses its own `initializedRef` and is a good candidate to migrate next time it's touched.

Note this is distinct from react-hook-form's own `reset(values, { keepDirtyValues: true })` — when the form is RHF-backed (e.g. `proposal-form.tsx`), prefer that built-in option over `useServerSync`.

## @arboria-tech/arboria-ui integration

Components that exist in `@arboria-tech/arboria-ui` are imported directly from the lib — no local copies, no re-export wrappers. When something needs to change in a lib component, **improve the lib first** (`packages/arboria-ui/src/`), rebuild (`npm run build`), and the consuming import picks it up automatically.

**Import directly from the lib — no local copies:**

| Export | Notes |
|---|---|
| `ErrorComponent` | — |
| `LoaderComponent` | `color?`, `size?` props |
| `PageTitle` | — |
| `DatePicker` | `placeholder?` prop |
| `EmptyState` | Empty list/table states |
| `LoadingState` | Inline loading with optional spinner |
| `SectionHeader` | Label above a group of fields |
| `FormSection` | fieldset + legend wrapper |
| `FormGrid` | Responsive 2 or 3-col grid for forms |
| `CardSection` | Numbered card with header + content |
| `FileListItem` | File row with icon, name, meta and actions |
| `LineItemsTable` + `LineItemsTableRow` | Grid-based table for line items |
| `TextInput`, `TextAreaInput`, `SelectInput`, `MoneyInput`, `DateInput` | RHF-integrated form inputs |
| `useAuth`, `AuthProvider` | Auth via `app/context/auth/auth-context.tsx` wrapper |
| `Roles`, `useAuthorization`, `ProtectedComponent` | Importar direto da lib |

**Kept local (intentional):**

- `lib/utils.ts` (`cn`) — trivial, avoids pulling full bundle for a one-liner
- `lib/session-key.ts` — SESSION_KEY constant without deps (Edge Runtime safe)
- `lib/session.ts` — thin wrapper: `createSessionManager('@centrix:session')`
- `lib/axios-config.ts` — thin wrapper: `createApiClient(NEXT_PUBLIC_API, session)`
- `app/context/auth/auth-context.tsx` — configures `AuthProvider` with centrix-specific `postLoginRedirect` and `publicRoutes`

**Tailwind content scanning:** `tailwind.config.ts` includes `./node_modules/@arboria-tech/arboria-ui/dist/*.{js,mjs}` so class names in lib components are included in the CSS output.

## Component conventions

- **UI primitives** — always use components from `components/ui/` (shadcn/ui). Do not hand-roll buttons, inputs, dialogs, etc.
- **Shared components** live in `components/`. Page-specific components live alongside the page file in `app/`.

**Shared domain-agnostic components in `components/`:**

| Component | File | Purpose |
|-----------|------|---------|
| `KanbanColumnShell` | `components/kanban-column-shell.tsx` | Layout-only kanban column: header with label + badge, ScrollArea, empty state. Used by `cotacao/kanban` and `embarques/kanban`. Any new kanban domain (PO, etc.) must use this instead of copying the shell. Props: `label`, `headerColor`, `headerBg`, `darkHeaderBg`, `count`, `emptyLabel`, `children`. |
- **`cn()`** from `lib/utils.ts` — use for all conditional className merging. Never concatenate class strings manually.
- **Loading states** — use `<LoaderComponent />` for full-page loads; inline skeletons for partial content.
- **Error states** — use `<ErrorComponent />` for fetch errors; toast for mutation errors.
- **No inline styles** — Tailwind classes only. Exception: dynamic values that Tailwind cannot handle (e.g. calculated pixel widths).

## Select vs Combobox — when to use each

**Rule: use `<Combobox>` whenever an option list has more than ~8 items or when the user is unlikely to know the exact value upfront.** Use `<Select>` only for short, well-known lists (e.g. Sim/Não, KG/LB, modal, service type).

`<Combobox>` lives in `components/ui/combobox.tsx` and is exported from the barrel. It wraps `Command` + `Popover` and renders a search input inside the dropdown.

**API:**

```tsx
<Combobox
  value={field.value}
  onValueChange={field.onChange}
  options={Object.entries(MY_LABELS).map(([value, label]) => ({ value, label }))}
  placeholder="Selecionar..."
  searchPlaceholder="Buscar..."
  disabled={disabled}
/>
```

`CommandItem` matching is done against `option.label` (not value), so the search text is always human-readable.

**Current usages:** `tipo_container` (18 options) in `equipment-dialog.tsx`; `embalagem` (59 options) in `volume-dialog.tsx`.

## Modal pattern (create / read / edit)

Every entity that supports CRUD must expose a **single modal component** with three internal modes. Do not create separate components for creation and detail viewing.

**Modes:**

| Mode | Triggered by | Behaviour |
|------|-------------|-----------|
| `create` | "Cadastrar" button (no `clientId`/`agentId` passed) | Blank form; on submit closes modal |
| `read` | Clicking a table row (entity id passed) | Formatted read-only view; header has an "Editar" button that switches to `edit` mode |
| `edit` | "Editar" button inside `read` mode | Pre-filled form; on save → back to `read`; on cancel → back to `read` |

**Implementation rules:**

- The parent page holds a single `modalOpen: boolean` and `selectedEntityId: string | null`. No separate drawer/sheet state.
- Pass `entityId` (or `undefined`) and `open`/`onOpenChange` to the modal. The modal derives its initial mode from whether an id was provided.
- All form logic lives once inside the modal — `create` and `edit` share the same form fields, schema, and submit handler (branch on mode).
- Use `size="lg"` on `<Dialog>` (maps to `dialog-content-lg` in `globals.css` — `max-width: min(960px, 90vw)`). Never use a narrower size for entity modals that display substantial data.
- Do not use `<Sheet>` (drawer) for entity details. Modals are the single pattern.

**Reference implementations:** `app/cotacao/clientes/components/client-modal.tsx`, `app/cotacao/agentes/components/agent-modal.tsx`

## Dialog sizing

Three CSS utility classes are defined in `styles/globals.css`:

| Class | Max-width |
|-------|-----------|
| `dialog-content-sm` | 400px |
| `dialog-content-md` | 600px |
| `dialog-content-lg` | `min(960px, 90vw)` |

Use `size="lg"` on `<DialogContent>` for entity modals (clients, agents, quotations, etc.). Use `sm`/`md` only for confirmation dialogs or simple single-field prompts.

## Page layout width

Pages should **not** artificially constrain their width. Do not apply `max-w-*` to top-level page containers — let the layout fill the available space. The sidebar + main layout already provides appropriate padding.

## Client Portal design system (`/portal` only)

The portal screens follow a small explicit system so the pages stop hand-rolling
sizes and every card stops carrying the same visual weight. Defined once in
`styles/globals.css` (type + surfaces) and `tailwind.config.ts` (colours).

**Type scale** — `.portal-h1` (28/600), `.portal-h2` (20/600), `.portal-h3`
(16/600), `.portal-body` (14/400), `.portal-small` (12/400), all line-height 1.5.
As tres primeiras sao **New Black**; corpo e small ficam na fonte do body.
Emphasis inside cards uses `font-medium`, not bold: at 14px bold flattens the
hierarchy. Use `<PagePortalHeader>` / `<SectionHeading>` from
`app/portal/_shared/page-header.tsx` rather than a bare `<h1>`/`<h2>`.

**Surfaces** — two levels, and only two:
- `.portal-card` — primary: the content the screen exists for (proposals table,
  current shipment status, shipment list). White, bordered, faint shadow.
- `.portal-card-muted` — supporting detail (dados da cotação, containers,
  observação). No shadow, tinted background, recedes on the canvas.

Page background is `bg-portal-canvas`, applied in `app/portal/layout.tsx` —
Cinza Névoa `#F4F5FA` no claro e Navy Profundo no escuro (é um token, não um hex
cravado; ver a seção de dark mode abaixo). **Não** troque por `bg-background`:
no claro aquilo é branco puro, e é a diferença entre canvas e card que dá
profundidade à tela.

**Colour — two systems that must never be merged.**

Migrated to the **Freitas Centrix Brand System v1.0** on 04/09/2026 (root
`tokens.json` + `DESIGN.md`, which are the source of truth). Scope of that
migration: `/portal` and `/proposta-cliente` only. The analyst screens
(`cotacao/`, `inbox/`, the non-portal `home/` and `embarques/`) were NOT touched
file-by-file and are migrating on a separate branch — they inherit the new token
VALUES from the two shared files below, which is intended, but their call sites
still spell the old roles.

*System 1 — identity.* Defined once as CSS variables in `styles/globals.css`
(`--navy`, `--indigo`, `--orange`, plus the shadcn roles) and spelled as Tailwind
tokens in `tailwind.config.ts` (`brand-navy`, `brand-indigo-*`, `brand-orange-*`,
`brand-mist`). The HSL triples carry decimals on purpose — they are the exact
conversion of the hex and rounding them moves the rendered colour off-brand.

| Colour | Hex | Where |
|---|---|---|
| Navy Profundo | `#1A1C31` | dark surfaces (Home banner, card header bars, map markers) AND body ink (`--foreground`) |
| Índigo | `#2C2E65` | the brand colour: headings (`.portal-h1/h2/h3`), links, active nav, icons, chart marks, `preview` seal |
| Laranja | `#F59C27` | CTA surface (`--primary`), focus ring (`--ring`), accents. A **ceiling** of ~10%, not a target |

Three rules that outrank convenience:

1. **The old `--primary` split in two.** It used to be one magenta doing both
   the action surface and the ink. Now the SURFACE is orange and the INK is
   índigo. `text-primary` is banned in `/portal`: orange on white is 2.2:1. Ink
   is `text-brand-indigo`; an orange *highlight* on white is
   `brand-orange-800` `#7A4407` (7.9:1).
2. **Text on orange is always Navy Profundo** (`--primary-foreground`, 7.7:1),
   never white (2.1:1).
3. **`--accent` is índigo-100, not orange.** `bg-accent` is every shadcn
   hover/focus surface in the app; orange there would blow the 10% ceiling on
   the first screen and shout louder than the real CTA.

The retired magenta `#CE0F69` survives ONLY as `--pink` / `brand-pink` /
`brand-gold`, for the analyst screens still on the old palette. Nothing under
`/portal` or `/proposta-cliente` may reference them.

*System 2 — status semáforo (`/portal` only).* STATE, never actions, and
**deliberately not aligned to the brand guide**:

| Token | Hex | Meaning |
|---|---|---|
| `portal-success` | `#1E9E63` | done / approved |
| `portal-warning` | `#C98A00` | waiting / attention — dot and badge FILL |
| `portal-warning-ink` | `#8A5E00` | the same state, as TEXT |
| `portal-danger` | `#D64545` | critical / divergent |
| `portal-info` | `#4C6FD1` | in progress, nothing required from the client |
| `portal-neutral` | `#686A9A` | secondary metadata |

**`success` e `info` dividem por FONTE, não por simpatia:** `portal-success` é
DESFECHO — o que já aconteceu (Vencedora, Menor preço, etapa concluída) — e
`portal-info` é o que o SISTEMA SUGERE (Recomendada, Mais rápido). O critério
está escrito em `cotacao/[id]/components/proposals-table.tsx` e vale para todo
selo "Recomendada" do portal: o do card do Funil (`cotacoes/components/quotation-card.tsx`)
era verde e foi corrigido em 08/09/2026 — em verde, o card dizia que a cotação
tinha desfecho bom antes de ela ter desfecho nenhum. Recomendação nunca é verde.

`portal-warning` is `#C98A00`, **not** the brand orange `#F59C27`. The old
`#FF9500` had to move: it sat **one degree of hue** from the new brand orange,
so "atenção" and "CTA" had become the same colour to the eye. The rule did not
change — the semáforo must stay unmistakable — the distance did. Do not "fix"
the semantic palette towards the brand palette.

**Warning has two tones, and this is not a drift.** `#C98A00` on white is 2.95:1
and fails AA for copy, so every place where warning is TEXT or an icon uses
`portal-warning-ink` `#8A5E00` (5.4:1); the dot and the badge fill keep
`#C98A00`. The split lives in `TONE_TEXT` vs `TONE_DOT` (`_shared/tone.ts`) and
`SEMAFORO_ACCENT_CLASS` vs `SEMAFORO_BADGE_CLASS` (`types/portal-shipment.ts`),
and is mirrored in hex by `TONE_INK_HEX` vs `TONE_HEX` in `shipment-map.tsx`.
**The rule inverts on dark surfaces**: on the navy Home banner the ink is the
one that fails (1.9:1) and the fill reads at 5.7:1, which is why
`home/page.tsx` uses `text-portal-warning` there and is the single exception.

State→colour maps live next to their type (`ESTADO_BADGE_CLASS` /
`ESTADO_ACCENT_CLASS` in `types/portal-shipment.ts`) so the badge, the summary
tile and the progress steps cannot drift apart.

### Dark mode (04/09/2026)

O portal tem tema escuro, ligado pelo sol/lua no `portal-header.tsx`. A regra
que sustenta a implementação inteira: **nenhuma das ~1.100 chamadas de classe
mudou** — quem virou foram os TOKENS. Se você precisar escrever um `dark:` num
componente, pare e pergunte se o token não deveria virar sozinho.

**Mecanismo.** `.dark` no `<html>` (next-themes, `attribute="class"`), com
`.fc-dark` como ALIAS no mesmo bloco de overrides — é o nome que o Brand System
usa para contêiner escuro, e serve para um bloco escuro dentro de tela clara.
`enableSystem` é `false`: o guia descartou `prefers-color-scheme`, o tema é
escolha explícita.

**Dois escopos de persistência, um provider.** `components/scoped-theme-provider.tsx`
troca a `storageKey` por rota — `portal:theme` sob `/portal`, `theme` no resto —
para cliente e analista não compartilharem preferência, pelo mesmo motivo que
`lib/portal-session.ts` mantém as sessões separadas. **Provider aninhado não
funciona**: o `ThemeProvider` do next-themes 0.4.6 vira `<>{children}</>` quando
já existe um acima, descartando as props em silêncio. A troca precisa do `key`
do React (a `storageKey` só é lida no inicializador do `useState`), e o custo é
uma remontagem ao cruzar a fronteira /portal ↔ analista. Está tudo no cabeçalho
do arquivo.

**Onde moram os valores:** `styles/globals.css`, blocos `:root` e
`.dark, .fc-dark`. O `tailwind.config.ts` só aponta para eles com
`hsl(var(--x) / <alpha-value>)` — o `<alpha-value>` é o que preserva os `/8`,
`/10`, `/25`, `/30` das chamadas existentes. **Não devolva hex literal** a
nenhum destes; foi o que impedia o portal de ter tema escuro:

| Token | Claro | Escuro | Por quê |
|---|---|---|---|
| `--indigo` (títulos, `text-brand-indigo`, `border-brand-indigo-800`) | `#2C2E65` | `#C1C3F3` (indigo-300) | o índigo de luz dá **1.20:1** sobre a superfície escura — 47 títulos e 33 tintas sumiam |
| `--portal-success` | `#1E9E63` | `#21B06E` | 4.35 → 5.31 |
| `--portal-warning` | `#C98A00` | `#C98A00` | já passa (5.06); o que muda é a placa (abaixo) |
| `--portal-warning-ink` | `#8A5E00` | = `--portal-warning` | ele existe porque o fill reprova sobre BRANCO; no escuro quem reprova é o ink (2.62), então os dois colapsam |
| `--portal-danger` | `#D64545` | `#E37E7E` | 3.41 → 5.35 |
| `--portal-info` | `#4C6FD1` | `#829ADF` | 3.20 → 5.43 |
| `--portal-neutral` | `#686A9A` | `#A4A6D5` (indigo-400) | o token mais usado do portal (284 chamadas): 2.92 → 6.39 |
| `--brand-indigo-surface` (`bg-brand-indigo-100`) | `#EAECFC` | `#282A4E` | teto DERIVADO: é a placa mais clara em que as seis tintas do farol ainda cruzam 4.5:1 |
| `--portal-canvas` | `#F4F5FA` | `#1A1C31` | — |
| `--border` / `--input` | `#DDE0EE` | `#3D3F56` | era `#2C2E65`, 1.20:1 contra a superfície — borda invisível |

Contraste medido sobre as DUAS superfícies escuras (`#1A1C31` canvas e
`#23253F` card) e sobre a própria placa `/10`, que é a restrição ligante: o uso
dominante é `bg-portal-X/10 text-portal-X`, onde a tinta compete com a placa, não
com a superfície nua.

**A única exceção à regra "só tokens":** `bg-portal-warning/10` ganha um override
de OPACIDADE no escuro (`/10` → `/8`), porque o alpha é assado na classe pelo
Tailwind e a correção de "atenção" é de alpha, não de cor (4.42 → 4.55). Uma
regra centralizada em `globals.css`, não 18 `dark:` nas chamadas.

**`brand-indigo` DEFAULT/800 é TINTA e BORDA, nunca superfície.** No escuro ele
sobe para indigo-300; usá-lo como `bg-` com texto branco em cima dá 1.70:1 (foi
o que aconteceu com a pílula ativa da sidebar). Os quatro usos como superfície no
portal ou são marcas decorativas — barra de dados, fio do header —, que ficam
melhores claras, ou levam `dark:` explícito.

**Superfície flipa por token, não por `dark:`.** `bg-white` cravado não existe
mais no portal: é `bg-card` (mesmo branco no claro, `#23253F` no escuro).
`.portal-card` e `.portal-card-muted` já eram assim.

**O que muda de DESENHO, não só de valor:**
- **Banner navy da Home** vira `bg-card` com fio inferior branco a 28%. No
  escuro o canvas já É Navy Profundo, e navy sobre navy não é faixa nenhuma; o
  papel (faixa distinta no topo) sobrevive, e a identidade passa a ser a tela
  inteira — a proporção 75/15/10 do guia num layout escuro.
- **`BrandMark variant="auto"`** (dois `<img>`, um escondido por `dark:`) para a
  sidebar do portal, cujo fundo acompanha o tema. A escolha do lockup é pelo
  FUNDO, e com o `principal` fixo a palavra "freitas" ficava navy sobre navy.
- **Login** (`portal-auth-shell`) fica navy inteiro de propósito: quem divide os
  painéis é o halo laranja do `.bg-brand-gradient`, não o degrau claro/escuro. O
  cartão ganha `dark:border dark:border-border` — o projeto não aplica o
  `* { border-color: hsl(var(--border)) }` do shadcn, então `border` sozinho
  herda o cinza do preflight.
- **Mapa (Leaflet)**: os tiles do OSM levam `invert(.92) hue-rotate(180deg)`, e o
  filtro pega SÓ `.leaflet-tile` — subi-lo para `.leaflet-container` inverteria o
  semáforo e verde leria vermelho. Popup, controles e atribuição são tematizados
  à parte em `globals.css`. **Não troque de provedor de tiles**: seria uma
  segunda dependência de rede, e isso é decisão de produto.
- **Gráficos (recharts)** e o DOM do Leaflet consomem as MESMAS variáveis via
  `hsl(var(--x))` — a var cascateia para dentro do SVG e do container do
  Leaflet, e repinta sozinha na troca de tema. `MAP_NAVY` continua hex de
  propósito: é disco com anel branco, e virar a var o faria sumir dentro do anel.

**Fora do escopo desta fase, e ainda claro-only:** `/proposta-cliente` (13 placas
`bg-brand-navy` + `text-white` que precisam de redesenho, não de troca de token)
e a sidebar do analista, cujo `BrandMark` ainda é `principal` fixo.

**Typography** — **Source Sans 3** in `/portal` (`app/portal/portal-font.ts`,
applied by `app/portal/layout.tsx`) and in `/proposta-cliente`
(`app/proposta-cliente/layout.tsx`). The root `app/layout.tsx` stays on
**Montserrat** because it also serves the analyst screens; the swap is scoped
rather than global on purpose, so migrating the portal did not restyle screens
nobody asked about. When the analyst side migrates, the font moves to the root
and the two scoped loaders collapse into one.

**New Black nos titulos, desde 04/09/2026** — a pendencia de marca que esta
secao registrava foi fechada. Os dois pesos que o guia usa vivem em
`public/fonts/` (`NewBlackTypeface-Medium.woff2` = 500,
`NewBlackTypeface-SemiBold.woff2` = 600), sao declarados por `@font-face` no
TOPO de `styles/globals.css` (antes de qualquer CSS de componente, porque
`.portal-h1/h2/h3` dependem da familia ja estar declarada) e aplicados nas tres
classes de titulo com peso 600.

Tres coisas a nao afrouxar:

- **A pilha de fallback passa pela VARIAVEL, nao pelo nome literal**:
  `'New Black', var(--font-source-sans), 'Source Sans 3', sans-serif`. O
  `next/font` gera um family name com hash (`__Source_Sans_3_dee724`), entao um
  `'Source Sans 3'` literal so casaria com a fonte instalada na maquina do
  visitante — o fallback estaria quebrado sem ninguem notar.
- **`font-display: swap`**: titulo em Source Sans por 200ms e melhor que titulo
  invisivel.
- **So o SemiBold e pre-carregado** (`<link rel="preload">` em
  `app/layout.tsx`), porque e o unico peso da primeira dobra. O `crossOrigin` do
  preload e obrigatorio mesmo em mesma origem — sem ele o preload nao casa com o
  fetch CORS da fonte e o arquivo desce duas vezes. O peso 500 fica para o
  carregamento normal e hoje nao tem consumidor: **nao existe classe de
  h4/subtitulo** no portal.

### Logotipo: `components/brand-mark.tsx`

**Desde 30/09/2026 a marca é só "Centrix"** (feedback de marketing, Semanal de
25/09): nunca "Freitas Centrix". Como não há arte só Centrix, o `BrandMark` é
PROVISÓRIO — símbolo laranja oficial + a palavra "centrix" em New Black
(`.brand-wordmark` em `globals.css`); os iframes usam `assets/centrix.svg`, cópia
de `public/logos/centrix-lockup.svg`. Os SVGs `freitas-centrix-*` seguem
intocados. "Freitas" continua onde fala da despachante ("A Freitas está
revisando", "cliente Freitas Comex"). O texto abaixo descreve os lockups
oficiais e vale de novo quando a arte nova chegar.

Desde 04/09/2026 o logotipo oficial (Brand System v1.0) e VETOR, servido de
`public/logos/`, e passa todo pelo `BrandMark`. Nenhum arquivo raster de marca e
mais referenciado pelo portal nem pela proposta do cliente.

**A escolha e pelo FUNDO, nao pelo contexto:**

| Variante | Arquivo | Onde |
|---|---|---|
| `principal` | `freitas-centrix-vertical-principal.svg` | fundo claro: sidebar do portal, sidebar do analista, estados vazios do `StatusMessage` |
| `negativo` | `freitas-centrix-vertical-negativo.svg` | fundo escuro: header navy de `/proposta-cliente/[token]` |
| `simbolo` | `freitas-centrix-simbolo-laranja.svg` | caixas pequenas: sidebar do analista recolhida, favicon |

Quatro coisas que precisam continuar valendo:

- **Os lockups tem clear-space embutido no viewBox** — a arte ocupa
  1486,2 x 648,1 de um quadro de 2179,77 x 1642,83, sobrando ~30% de altura e
  ~16% de largura. A compensacao e CSS (a prop `width` vale a largura da ARTE, e
  margens negativas descontam o padding do quadro), nunca recorte do SVG. Sem
  ela, o logotipo aparece minusculo boiando no meio da caixa e desalinhado do
  texto ao lado. Os arquivos em `public/logos/` seguem intocados.
- **`<img>` puro, nunca `next/image`**: o otimizador do Next recusa SVG sem
  `dangerouslyAllowSVG` no `next.config.js`, e vetor nao ganha nada sendo
  reamostrado para avif/webp. Vale para `BrandMark` e para o `StatusMessage`.
- **O `simbolo` e escolhido por TAMANHO, nao por fundo** (o laranja tem
  contraste nos dois). Ele existe para caixas onde o lockup viraria uma palavra
  ilegivel de poucos pixels. Nao o use onde o lockup cabe: sozinho ele nao diz o
  nome.
- **O logotipo ja diz "freitas centrix"** — por isso o texto redundante ao lado
  dele saiu nos tres lugares onde existia ("Freitas Comex" na sidebar do portal,
  "Centrix" na do analista, "freitas" no header navy da proposta). O que sobra
  ao lado da marca e so o que ela NAO carrega: o nome do produto, ou a
  referencia da proposta.

**Ainda em raster, de proposito, e fora do escopo desta migracao:**
`components/brand-logo.tsx` (`/freitas-logo.png`, usado por `/login`,
`/register` e `/confirm-email`), o rodape de `/proposta-cliente/[token]` e o
header de `/proposta/[token]`. Os dois ultimos tem defeitos proprios anotados no
relatorio da migracao; nenhum deles e tela do portal.

**Shared components on a portal surface** — do not fork them. `RecommendationView`
takes `variant="portal"`; the analyst and public-proposal surfaces keep the
default. Follow that pattern for any other shared component that has to sit on a
portal screen.

Desde 27/08/2026 o `variant="portal"` troca também o CORPO, não só a casca —
e a divergência é o ponto, não deriva. Ver a seção "Recomendação no portal"
adiante antes de mexer.

**PO do cliente (`client_reference`) — identificador de rastreio adicional.**
O número que o cliente digita na cotação ("PO-12345") acompanha a jornada
inteira e é pesquisável nas duas telas: Funil, Histórico e detalhe da cotação, e
Meus Embarques (lista e detalhe), onde chega **por join** com a cotação de
origem (nunca copiado — ver o CLAUDE.md da raiz). Três invariantes:

- **Não substitui o ID interno.** COT-XXXX / EMB-XXXX seguem sendo a identidade
  do registro, a chave de rota e o texto de maior peso no card. O selo
  `ClientReferenceTag` (`app/portal/_shared/client-reference-tag.tsx`) é
  deliberadamente mais discreto e leva o prefixo "PO" para nunca ser lido como
  referência interna.
- **Sem PO, não renderiza nada.** O campo é opcional na cotação e simplesmente
  não existe num embarque aberto fora do portal; um "PO —" leria como campo
  faltando em vez de campo que não se aplica.
- **Uma normalização só.** `matchesClientReference` (mesmo arquivo) tira caixa e
  separadores, então "PO 2026/1183" acha "PO-2026-1183" — e as duas buscas
  (`applyPortalFilters` das cotações e o filtro da Lista de embarques) usam essa
  função, não uma comparação própria.

**Filtros rápidos de Meus Embarques** (chips) — predicados sobre o dado que a
listagem já traz: Urgentes (`carga_urgente`), Embarcados (`estado`), Com atraso
(`delayRiskFromTracking`, a mesma função do badge) e Com exceção
(`isExceptionState`). O chip é "**Embarcados**", não "Em trânsito": `embarcado` é
o estado real do GE e significa PARTIDA, enquanto "Em trânsito" é o milestone
`OCEAN_TRANSIT` do ShipsGo — um chip com aquele nome selecionaria embarques cuja
própria timeline diz que o trânsito é desconhecido.

Desde 14/08/2026 a **Lista e o Mapa** compartilham os dois lados disso:
`lib/shipment-filters.ts` (predicados + contagem, unit-testado) e
`components/shipment-filter-chips.tsx` (o desenho). Nasceram dentro do
`shipment-list-tab.tsx`; copiá-los para o Mapa criaria a segunda implementação da
mesma pergunta, e "Com atraso" tem de dar o mesmo número nas duas abas. Duas
diferenças deliberadas entre as telas, e as duas estão comentadas no código:

- **Chip zerado**: a Lista esconde (o conjunto dela varia com busca e filtros, e
  um chip permanentemente zerado lê como funcionalidade quebrada); o Mapa mantém
  (são três chips fixos, "Com exceção 0" É a resposta, e é o único caminho até o
  estado vazio amigável).
- **Quais chips**: o Mapa não tem "Embarcados". O critério lá é "isto precisa de
  atenção?", e `embarcado` é o estado da maioria da carteira — o chip removeria
  pouca coisa, contra um pedido que era exatamente sobre remover poluição.

**`PortalSearchInput`** (`app/portal/_shared/portal-search-input.tsx`) is the
portal's only search affordance: a lupa que expande num input. Minhas Cotações
(Funil e Histórico) e Meus Embarques > Lista renderizam **o mesmo componente** —
havia duas implementações idênticas e elas divergiram. `open`/`onOpenChange` são
opcionais: sem eles o componente controla o próprio estado; com eles a página
dirige (é como o atalho "Verificar embarque" do header abre a busca de
embarques via `?tab=lista&busca=1`). Não inline uma terceira cópia.

**`ShipmentRoute`** (`app/portal/embarques/components/shipment-route.tsx`) is an
illustrative origin→destination track: the vehicle position is a fixed
percentage per `estado`, NOT a location — there is no GPS/AIS/carrier feed in
this repo. Its "não é rastreamento por GPS" caption is load-bearing; keep it if
you touch the component. Endpoints are labelled generically because the shipment
payload carries no route (origin lives on the quotation).

Duas regras de espaçamento no componente, ambas contra o mesmo sintoma ("branco
do lado da barra"), e ambas medidas antes/depois com Playwright:

- O badge do veículo é **centrado na linha**, não empilhado acima: acima ele
  forçava 28px de padding cujo único ocupante era o próprio badge estacionado
  numa ponta.
- A linha de legenda (estágio à esquerda · ressalva à direita) tem
  **`max-w-3xl` e `portal-body`**. Com `justify-between` sem limite de largura
  ela ancorava os dois textos nas bordas do card: 475px de vão a 1440px, e
  crescendo — a 1920px o card interno tem 1552px. Com o teto, o vão fica em 43px
  de 1280px para cima e a linha quebra em duas (as duas alinhadas à esquerda)
  abaixo disso. **Não devolva a linha para full-width nem para `portal-small`**:
  o vão volta proporcional à largura da tela.

O detalhe do embarque mostra um link discreto "Ver exemplo com dado de tracking
preenchido →" quando ESTE embarque não tem rastreamento. O alvo é **descoberto
na lista pelo próprio dado** (`data_status === 'COMPLETE'` + um milestone
reportado), nunca por uma lista de EMB-XXXX chumbada: quando um embarque real
ganhar rastreamento ele vira alvo válido sozinho, e se o top-up de demonstração
sair o link some em vez de apontar para uma referência inexistente.

**Carrier tracking (ShipsGo) — structure only, no integration.** The backend
ships a `tracking` block on every shipment payload (backend migration 091) whose
four fields are ALL NULL today. Three rules hold this together; keep them if you
touch Meus Embarques:

- **One rule, one place.** The delay risk is a pure function,
  `computeDelayRisk` / `delayRiskFromTracking` in
  `app/portal/embarques/lib/delay-risk.ts`: `delta = ETA atual (ou chegada real,
  se `IsActual`) − primeiro ETA`, semáforo por **dia absoluto** (≤0 no prazo ·
  1–3 atenção · >3 atraso — percentual distorceria rota curta × rota longa).
  Unit-tested in `delay-risk.test.ts` (`npm run test:unit`, Node test runner with
  native TS stripping; `*.test.ts` is excluded from tsconfig). Components render
  what the function returns — never re-implement the threshold in JSX. A novo
  arquivo de teste precisa ser acrescentado ao script `test:unit` do
  `package.json`: ele lista os arquivos um a um, não faz glob.
  `inteligencia/lib/shipment-dimensions.ts` **consome** esta função para agregar
  desvio por rota e on-time por armador — é o caminho certo para qualquer
  agregação de atraso, em vez de recalcular o delta.
- **The number IS shown** next to the colour, unlike the AI score: this is
  arithmetic over two carrier-published dates, reproducible by the client, not a
  model estimate.
- **Demo data wears the seal.** `tracking.is_mock` (backend migration 092) marks
  a shipment whose tracking was fabricated by
  `backend/scripts/topup_tracking_demo.py` so the prototype can show all three
  visual paths. Every surface that renders a tracking value must check it and
  SAY SO — today the list card and the "Acompanhamento" section do it with
  `ProvenanceBadge preview`, e o `ArrivalIndicator` do topo do detalhe faz em
  texto corrido (18/08/2026 — ver a seção do indicador-chave abaixo). O que não
  pode acontecer é uma superfície imprimir valor de tracking sem nenhuma das
  duas, nem marcar um valor cujo `is_mock` é false.
- **Downstream steps move only from `tracking.last_milestone`** (ShipsGo:
  `OCEAN_TRANSIT` | `ARRIVAL` | `DISCHARGE` | `AVAILABLE`). The rule lives in
  `lib/timeline-steps.ts` (`buildTimelineSteps`, unit-tested) — steps before the
  milestone are done, the milestone is the current stage, and nothing past it is
  claimed. `ShipmentTimeline` is presentational over that helper; do not put
  step logic back in the component. Desde 14/08/2026 quem CHAMA `buildTimelineSteps`
  é a página de detalhe (`embarques/[id]/page.tsx`), não o componente: os passos
  alimentam três consumidores (timeline, insights por etapa e a seção
  Documentos) e uma segunda montagem divergiria da primeira. Os rótulos vêm de
  `lib/real-steps.ts`, que existe só porque `timeline-steps.ts` roda no runner
  do Node e não pode importar valor pelo alias `@/`.
- **Passo downstream não alcançado mostra PREVISÃO, não "Pendente integração"**
  (`lib/step-forecast.ts`, puro e unit-testado). Quatro regras, e a primeira é a
  que sustenta as outras:
  - **A previsão é DERIVAÇÃO do ETA que a mesma tela já mostra**, nunca um
    segundo número inventado: Chegada **é** o `current_eta` (mesma string que o
    `ShipmentEtaBadge` imprime), Descarregado é +2 dias e Liberado é +5. Foi
    assim que o card "Rastreamento marítimo" morreu — ETA próprio contradizendo
    o ETA do topo da tela. Uma pergunta, uma resposta.
  - **"Em trânsito" é a única que o ETA não dá sozinho** (é a PARTIDA). Subtrair
    uma perna de trânsito da chegada cairia no passado para carga que ainda nem
    ficou pronta, então ela é derivada para frente a partir de hoje pelo que
    falta da jornada operacional (`DEPARTURE_LEAD_DAYS`, decrescente por
    `estado`), com teto na metade do caminho até a chegada. Estado de exceção não
    tem lead (a linha está congelada e não se sabe o estágio anterior): cai no
    ponto médio. A partida fica **sempre** antes da chegada, inclusive com ETA
    vencido — há teste para isso.
  - **Previsão é só TEXTO.** Nada aqui muda `status`: o círculo do passo futuro
    continua vazio e "Etapa atual" continua onde a regra do milestone a colocou.
    Vale igual para `occurredAt` (a data REALIZADA, 18/08/2026): datar uma etapa
    não a promove nem a conclui.
  - **Sem ETA, sem previsão**: o passo volta para `ProvenanceBadge pending`. É o
    estado de um banco recém-semeado (sem top-up), o mesmo que `O15` trava no
    e2e. `INCOMPLETE` não entra nisso — aqueles passos são `blocked` e mantêm
    "Sem atualização da companhia".
- **`tracking.last_milestone_at` dates that milestone** (backend migration 093)
  and is the ONLY source for "liberado em". It is null whenever the carrier
  named a stage without dating it — never backfill it from `current_eta`, which
  is the arrival at POD and therefore earlier than every milestone after it.
- **Three data states, three visuals.** `null` → `ProvenanceBadge pending`
  ("Pendente integração" — we have not integrated); `'INCOMPLETE'` →
  `IncompleteDataBadge` (`app/portal/_shared/incomplete-data-badge.tsx`: dashed
  neutral ⚪ "Sem dado suficiente" — integrated, the carrier stayed quiet);
  `'COMPLETE'` → the real value. The INCOMPLETE state must NEVER borrow
  `portal-success`/`warning`/`danger`: those three are the shipment's health
  semáforo, and this badge is about data quality, not cargo. Copy is centralised
  as `INCOMPLETE_DATA_COPY`. Surfaces already wired for it: list card (ETA +
  risk), timeline (downstream steps go "travados"), world map (dashed neutral
  marker at the arc apex + a legend entry that appears only when some shipment
  is INCOMPLETE).

> **A aba Alertas foi REMOVIDA em 02/10/2026** (seção "Foco — feedback do Orsi" no fim deste arquivo). O texto abaixo vale para a FONTE (`lib/shipment-alerts.ts`), que hoje alimenta o feed Atualizações do Panorama.

**Aba Alertas — cinco tipos, e dois deles não são como os outros.** O feed é
ilustrativo (`lib/shipment-alerts.ts`, selo `preview` no topo da aba), montado
sobre os embarques que o cliente já tem. Três tipos são informativos
(`confirmado`, `eta`, `excecao`); `demurrage` é o único com custo financeiro
direto, e por isso é o único que:

- é **sempre** `danger`, nunca o `ESTADO_SEMAFORO` do embarque — a saúde da carga
  é verde (ela chegou bem) enquanto a exposição do cliente é vermelha;
- **fura a ordem cronológica** enquanto não lido (`sortAlertsForFeed` em
  `lib/alert-priority.ts`, pura e unit-testada). Depois de lido volta para o
  lugar cronológico: a exceção existe para o cliente VER uma vez, não para fixar
  no topo. Adicionar um segundo tipo prioritário é uma afirmação forte — de que
  o cliente perde dinheiro lendo o feed em ordem;
- nasce de `tracking.last_milestone === 'AVAILABLE'`, não de `estado`: os
  estados do GE param em `embarcado` (partida), então só o rastreamento sabe que
  a carga está parada no terminal de destino.

O que ele **não** diz: prazo, contagem regressiva, "vence em X dias". Free time
é cláusula comercial que mora no Inova e não vem no feed da companhia — sem essa
integração o alerta afirma a liberação (com a data, quando existe) e para aí.
Como o alerta deriva de `tracking`, ele carrega `isMock` e desenha o selo
`preview` quando o embarque é dado de demonstração, igual a todo o resto.

O toggle do tipo nasce **ligado** como os outros, mas a chave de preferências é
versionada (`portal:shipment-alerts:types:v3`, em
`_shared/alert-type-preferences.ts`) porque uma lista salva antes deste tipo
existir o deixaria desligado sem o cliente saber. Bump de novo se um tipo futuro
não puder herdar opt-out antigo. Esse módulo é a **única** implementação da
preferência: a aba Alertas e Minhas Preferências > Notificações editam a mesma
coisa e o consomem juntas — não releia o localStorage numa terceira tela.

**O quinto tipo (`preco`) é o único que não fala de um embarque** — ele fala de
uma ROTA, e é o que transforma o Radar de Preços de painel passivo em aviso
(pedido do Victor Orsi: "notificar clientes sobre flutuações nas rotas
preferidas"). Vive em `lib/price-alerts.ts`, puro e unit-testado, e as regras
que o sustentam:

- **Só os dois extremos viram alerta** (`oportunidade` e `alta`). `atencao` é,
  por definição, "oscilação dentro do normal" — notificar isso é avisar que nada
  mudou, e três avisos desses ensinam o cliente a desligar o toggle antes do
  primeiro que importava.
- **Uma rota de cada extremo**, a mais distante da média (`MAX_PER_PRICE_TYPE`).
  O feed é cutucada, não catálogo: seis entradas de preço afogariam os alertas
  de embarque, que são os que têm carga andando.
- **As rotas são as MESMAS que a tela do Radar mostra**, `limit` incluído. A
  notificação termina em "Ver no Radar de Preços"; avisar sobre uma rota que a
  grade não exibe entregaria o cliente numa tela onde ele não acha o que foi
  avisado. Consequência prática, e ela é correta: uma oportunidade numa rota de
  uma carga só fica fora dos dois lugares, pelo mesmo critério.
- **Título e texto vêm do MESMO `route.alert`** que o card do Radar imprime.
  Escrever uma segunda frase criaria duas explicações para o mesmo número — o
  erro que já custou o KPI de Economia.
- **Não é prioritário** (`PRIORITY_ALERT_TYPES` continua só com `demurrage`): o
  cliente não perde dinheiro por ler o aviso de mercado uma hora depois.
- **Sem `shipmentId`**, porque não há embarque; é o que faz o filtro do Mapa
  deixá-lo de fora quando um chip está ligado, em vez de o pendurar numa carga
  qualquer. E **sem selo de proveniência**, seguindo a filosofia vigente para as
  partes novas — a mesma escolha da tela do Radar.
- **A data é a única do feed que não sai de um embarque.** É a hora da leitura,
  e é honesta pelo mesmo motivo que as outras: a janela do Radar é móvel e
  termina hoje. Entra por parâmetro (`observedAt`), fixada no mount da tela, e
  **não** entra no id — se entrasse, cada visita ressuscitaria a notificação
  como não lida.

**Toda notificação agora tem destino** (`alert.link`): as de embarque levam ao
embarque, a de preço leva ao Radar. Foi o que motivou trocar
`referencia`/`shipmentId` por `subject`/`link` no `ShipmentAlert` — nem todo
alerta é DE um embarque, e um campo chamado `referencia` obrigaria o alerta de
preço a mentir o nome do próprio assunto. O link mora numa faixa abaixo do corpo
do item porque `<a>` dentro de `<button>` é HTML inválido; clicar no corpo
continua marcando como lida.

**(Histórico — hoje as abas são Panorama · Embarques · [Em análise] · [Visão por PO].) Ordem das abas: [Lista][Alertas][Mapa]**, com Lista como padrão. É prioridade
de uso: Lista é a tela do dia a dia e Alertas é o que exige ação. O deep link
`?tab=lista&busca=1` do header continua valendo; `TABS` em `embarques/page.tsx`
é quem define ordem e padrão.

### Aba Mapa — geografia real (Leaflet + OpenStreetMap)

Redesenhada em 12/08/2026. O SVG estilizado (`shipment-world-map.tsx`, removido)
não funcionava nem como visualização rica nem como visão agregada. No lugar,
`shipment-map-view.tsx` monta **resumo | mapa | eventos**:

- **Esquerda** (`map-summary-panel.tsx`): números grandes na cor do semáforo.
  Deliberadamente NÃO é o desenho do `SemaforoCounter` da Lista — lá a pergunta
  é "quantos nesta lista que estou filtrando", aqui é "como está a operação". A
  fonte é a mesma (`countBySemaforo`), então os dois nunca discordam.
- **Centro** (`shipment-map.tsx`): Leaflet. Precisa de `window`, então entra por
  `dynamic(..., { ssr: false })` — `shipment-map-view.tsx` é o único lugar que
  sabe disso.
- **Direita** (`map-events-feed.tsx`): os MESMOS alertas da aba Alertas, com as
  mesmas preferências de tipo e o mesmo estado de lido. Sem switches e sem
  "marcar como lida": esses controles são da aba Alertas, e duplicá-los criaria
  dois lugares editando o mesmo estado. O selo `preview` acompanha o dado.

Regras que sustentam a tela:

- **Duas réguas de "situação" convivem, e o vocabulário as separa (18/08/2026).**
  O chip "Com atraso" e o card "Visão do todo" ficam a centímetros um do outro e
  diziam 5 e 1 usando a mesma palavra — leitura imediata de quem valida a tela:
  "um dos dois está errado". Nenhum está:
  - o **chip** mede o deslize da COMPANHIA (`delayRiskFromTracking`: ETA atual −
    primeiro ETA, a mesma função do badge de cada card). Contínua, existe só onde
    há rastreamento, e um embarque em curso normal pode estar atrasado nela;
  - o **card** mede o ESTADO do embarque no GE (`ESTADO_SEMAFORO`), categórico,
    existe para todo embarque e hoje só acende laranja em `postergado`.

  Foram **mantidas as duas contagens** — unificar apagaria ou o embarque adiado
  que a companhia ainda não reportou, ou o que a Freitas não reprogramou e mesmo
  assim chega cinco dias tarde. O que mudou foi o NOME: `SEMAFORO_LABELS`
  (`types/portal-shipment.ts`, fonte única para o contador da Lista, o filtro
  "Situação", a legenda do Mapa e o "Visão do todo") passou de "Atenção / atraso"
  para **"Reprogramado"**. Só o chip fala em atraso. `shipment-semaforo.test.ts`
  falha se um rótulo do semáforo voltar a falar em atraso, se as duas réguas
  passarem a contar igual, ou se um estado laranja novo tornar "Reprogramado"
  mentira.
- **A regra "sem filtro/busca/card solto" foi PARCIALMENTE levantada em
  14/08/2026.** Victor Orsi: o mapa "é mais visual do que funcional", mostra os
  treze embarques de uma vez e não deixa isolar o que precisa de atenção. Entrou
  a fileira de chips (Todos / Urgentes / Com atraso / Com exceção — os mesmos
  predicados e o mesmo componente da Lista, ver a seção de filtros rápidos).
  Busca e card solto continuam fora, e as duas colunas laterais continuam sendo
  leitura. O que o filtro faz e não faz:
  - recorta o **mapa** e os **eventos**; o que não bate **some**, não fica
    esmaecido — esmaecer não remove poluição visual, só a repinta;
  - **não** recorta o "Visão do todo", que é a saúde da carteira inteira. Mudá-lo
    com o filtro faria o cliente achar que embarques sumiram da contagem.
  - Estado vazio no lugar do mapa ("Nenhum embarque com exceção no momento —
    ótimo sinal.") com atalho de volta para Todos.
  - Não persiste: o `TabsContent` do Radix desmonta a aba inativa, então trocar
    de aba já devolve "Todos". Não acrescente localStorage a isto — o filtro é
    uma pergunta do momento, não uma preferência.
- **O mapa se enquadra no que está plotado** (`FitToPlotted` em
  `shipment-map.tsx`), e reenquadra quando o filtro muda. Foi o que tornou o
  filtro útil: com a vista fixa em `center=[15,0] zoom=2`, filtrar para dois
  embarques deixava as duas origens FORA do quadro. Pelo mesmo motivo o
  `minZoom` é **1**, não 2 — a coluna do mapa tem ~574px a 1440, e 360° só cabem
  ali a partir do zoom 1; com o piso em 2 o enquadramento de um par distante
  (Los Angeles + Shenzhen) era clampado e centrava num Atlântico vazio.
- Abaixo de `xl` as colunas empilham (resumo → mapa → eventos), que é o padrão do
  portal — abas dentro de aba seria navegação que nenhuma outra tela usa.
- **Uma tabela de portos só** (`lib/port-coordinates.ts`): coordenadas públicas
  reais, dado estático, nada de ShipsGo. `lib/shipment-origins.ts` virou **alias**
  dela, porque a Lista e o detalhe nomeiam a origem do card pelos mesmos hubs —
  duas tabelas divergiriam no primeiro porto acrescentado a uma delas. Unit-tested
  (`port-coordinates.test.ts`), inclusive um teste que falha se o seed ganhar uma
  origem sem coordenada.
- **A posição é do PORTO, nunca do navio.** Não há AIS nem `mapPoint` do ShipsGo:
  um embarque em trânsito aparece parado no porto de origem. Quem diz isso é a
  nota do rodapé, uma vez, para todos os pontos — **nenhum marcador carrega selo
  próprio de "real" vs "aproximado"** (decisão de 12/08/2026). Origem real vem da
  cotação quando existe; sem cotação vinculada (a maioria dos processos), cai num
  hub determinístico pela referência, com a mesma aparência.
- **Porto desconhecido não some do mapa**: cai no hub ilustrativo. Quando a
  coordenada for acrescentada à tabela, o mesmo embarque passa a cair no lugar
  certo sozinho.
- **Cluster via `leaflet.markercluster` direto**, anexado por `useMap()` e não por
  um wrapper React (os wrappers estão presos a majors antigos de react-leaflet).
  `react-leaflet` fica na linha **4.x** — a 5.x exige React 19 e o projeto está no
  18. O marcador de destino (Santos) fica **fora** do cluster, e por isso precisa
  sair no cleanup do efeito junto com o grupo: sem isso, cada re-render empilhava
  outro Santos no mesmo ponto.
- **Cores em hex, não em classe Tailwind**, dentro de `shipment-map.tsx`: aquele
  DOM é do Leaflet (divIcon, polyline SVG, popup) e nossas utilities não chegam
  lá. Mantenha em sincronia com os tokens do semáforo pelo nome.
- **Offline é estado de primeira classe**: sem os tiles, as rotas e os marcadores
  continuam e uma nota explica que só o mapa base caiu. A atribuição do
  OpenStreetMap é obrigatória pela licença — a nota é posicionada para não
  cobri-la.

There is **no illustrative tracking panel**. An earlier "Rastreamento marítimo"
card on the detail screen showed a fabricated voyage / MBL / carrier / POL / POD
/ ETD / ETA grid (hashed from the reference) under a `preview` seal; it was
removed because its made-up ETA ("26 de ago") contradicted the "Pendente
integração" the same screen gives at the top — one screen, one answer per
question. The only real value it held, the vessel named in the Freitas note,
survives as `parseVesselFromObservacao` (`lib/vessel.ts`) and renders as "Navio"
inside "Dados do embarque" with a `real` badge, and only when the note names
one. Do not reintroduce the panel: those fields belong to the `tracking` block
when the feed exists.

`ShipmentTimeline` shows the real states then the four ShipsGo milestones (Em
trânsito, Chegada, Descarregado, Liberado = Ocean Transit, Arrival at POD,
Discharge, Available for Pickup); Gate-in and Vessel Loading are not repeated
because they already are the real `coletado` / `embarcado`. Its
`customsClearance` prop ("✓ Desembaraçado", a TAG on Chegada, not a step) comes
from a future Camada 2 (Inova / Portal Único) and is never passed today — with
no data it renders **nothing**, deliberately not even a `pending` badge, because
clearance data is not guaranteed for every process and a permanent grey badge
would read as a process gap.

### Indicador-chave do detalhe: data final + dias restantes (18/08/2026)

Planning da Sprint 13. Vinicius: "eu colocaria a data final como
indicador-chave... e quantos dias faltam em destaque lá em cima", e "prefiro dar
mais ênfase em poucos indicadores que ela precisa bater o olho e saber". A dor é
do comprador do cliente, que não sabe quando a carga chega e cobra o time
errado.

O que **saiu** do topo: o bloco "Chegada estimada (ETA) / Risco de atraso /
Previsão da companhia" — dois chips de 12px do mesmo peso, cada um com a própria
legenda, para responder a uma pergunta só (Orsi: "tira todo aquele chegada
estimada e coisas do gênero"). O que **entrou**: `ArrivalIndicator`
(`embarques/components/arrival-indicator.tsx`) sobre `lib/arrival-countdown.ts`,
puro e unit-testado.

- **A âncora é `tracking.current_eta`** (com `first_eta` de reserva) — a MESMA
  string que o `ShipmentEtaBadge` imprimia e a MESMA que `step-forecast.ts` usa
  como Chegada para derivar Descarregado (+2) e Liberado (+5). Não há segunda
  fonte de data de chegada nesta tela e não pode haver: foi ETA próprio
  contradizendo o ETA do topo que matou o card "Rastreamento marítimo".
- **O atraso não foi apagado, foi fundido.** O delta em dias é a única
  aritmética real da tela e o `step-insights` continua citando o número por
  extenso nas etapas ("O atraso de 7 dias já confirmado na chegada..."), então
  removê-lo do topo deixaria aquelas frases apontando para um número que a tela
  não afirma mais. Ele vive em duas formas: `arrivalTone` (o semáforo do atraso
  pinta o chip da contagem, e sem as duas previsões a cor é NEUTRA, nunca
  semáforo) e `arrivalNote` ("Postergada 7 dias sobre a primeira previsão da
  companhia."). **Não recalcule atraso aqui** — este módulo só redige o que
  `computeDelayRisk` devolveu.
- **Sem ETA não há contagem**: `unknown` é um resultado da função, não uma
  decisão do componente (mesma disciplina de `pending`/`incomplete` em
  `computeDelayRisk`), e a tela imprime "Sem previsão da companhia" ocupando a
  linha inteira, sem chip e sem "—" gigante ao lado.
- **`IsActual` sobre data futura não vira "Chegada confirmada".** É fonte se
  contradizendo (aparece no dado ilustrativo do `topup_tracking_full.py`), e
  entre o flag e o calendário a tela acredita no calendário: "Chegada confirmada
  — faltam 9 dias" é a única das duas leituras que não pode ser verdade.
- **Sem `ProvenanceBadge`** — decisão da mesma reunião, escopada a este
  componente, que era um dos últimos pontos do portal na convenção antiga (selo
  + moldura tracejada em volta do valor). A honestidade sobre `tracking.is_mock`
  **continua**, em texto corrido ("Rastreamento de demonstração — não vem da
  companhia marítima"), e a seção Acompanhamento logo abaixo segue selada. A
  coluna `tracking_is_mock` e a regra do selo nas demais superfícies **não
  mudaram**; aposentar o componente segue sendo decisão separada.

**Três indicadores no topo, no máximo** (princípio, não regra mecânica): a data
de chegada aqui, o badge de estado no header da página e a faixa de Ação
Necessária da timeline. Rota e Modal continuam no card porque são identidade do
embarque, não estado a interpretar.

### Acompanhamento: eixo HORIZONTAL em três níveis (14/08/2026)

Revisão semanal com Victor Orsi e Vinicius: a timeline vertical mostrava as nove
etapas com o mesmo peso e não respondia "onde meu embarque está agora". O
conteúdo não mudou (os textos descritivos de cada etapa continuam todos lá); a
apresentação passou a ter hierarquia, e são três níveis, nesta ordem:

1. **Ação necessária** — o que depende do CLIENTE, em faixa destacada
   (`portal-warning`), nunca dentro de accordion. É a única coisa da tela que
   ele pode mudar.
2. **Etapa atual dominante + próxima etapa secundária, EMPILHADAS** (uma sobre
   a outra, largura inteira), com risco e justificativa por extenso.
3. **O eixo horizontal** com as nove etapas, que rola no eixo x e **abre
   centrado na etapa atual** (`scrollLeft` do trilho, nunca da página). Os véus
   de esmaecimento nas pontas só aparecem quando existe conteúdo escondido
   daquele lado — véu fixo apagava a primeira letra de "Solicitado" num eixo que
   nem rolou.

**Dois ajustes de VOLUME na revisão de 18/08/2026** (planning da Sprint 13, com
a tela rodando). Nenhum dos dois tira conteúdo do cálculo, só da renderização:

- **Nível 2 empilhado por uma rodada, e revertido.** A troca para pilha foi
  feita para resolver um scroll horizontal de página que, medido depois em 15
  larguras de 320 a 1920px, **não existia**: o único overflow encontrado era do
  header do portal a 320px, sem relação com estes cards. Empilhados, os dois
  blocos somavam quase uma dobra de altura antes de a régua aparecer — o
  problema oposto ao que a mudança tentava resolver. Estão **lado a lado de
  novo** (`lg:grid-cols-3`, atual 2/3 + próxima 1/3), e o texto da próxima
  voltou para `portal-small`: o `portal-body` tinha sido consequência da largura
  inteira, não decisão de conteúdo. Lado a lado MINIMALISTA — mesmo conteúdo,
  menos volume. Abaixo de `lg` as colunas empilham sozinhas, que é o grid
  fazendo o certo, não uma exceção.
- **Risco só na etapa atual e na próxima, no eixo** (`showsRisk` no map do
  eixo). Orsi: "não precisa talvez apontar todos os riscos, talvez só da próxima
  etapa" — nove semáforos com nove justificativas era informação demais, e com a
  cascata do atraso confirmado (17/08) viravam sete chips vermelhos seguidos
  dizendo variações da mesma frase. `buildStepInsights` continua devolvendo risco
  para toda etapa não concluída (é o que os dois cards do nível 2 consomem) e os
  testes de `step-insights.test.ts` continuam valendo palavra por palavra: o que
  mudou é o componente, não a regra. Num embarque em exceção não há "atual" nem
  "próxima" e o eixo fica sem semáforo nenhum — quem responde por ele é a faixa
  vermelha da exceção.

#### O eixo virou RÉGUA (terceira rodada, mesmo planning)

Tirar os semáforos não bastou: o que carregava o eixo era o TEXTO — nove
parágrafos descritivos sob nove nomes de etapa, repetindo o que o card de
destaque logo acima já dizia por extenso. Cada card do eixo agora diz quatro
coisas, todas de uma linha:

    círculo de status · nome da etapa · data · marcas

- **Nada de descrição no eixo.** Ela continua inteira nos dois cards de destaque,
  que estão fora do escopo desta rodada e não mudaram. Não é perda de informação,
  é fim de duplicação.
- **As "marcas" são compactas e nunca só cor**: ponto de risco (sem a palavra),
  triângulo de reprogramação, badge de trecho travado e chip de ação. Todas
  carregam o texto por extenso em `title` + `aria-label` — cor sozinha não é
  informação para quem não a distingue. O badge/justificativa por extenso e a
  frase de reprogramação continuam nos cards de destaque.
- **Larguras são medidas, não escolhidas no olho**: `STEP_WIDTH` 112px e
  `STEP_WIDTH_CURRENT` 136px, constantes de JS (não classes Tailwind) porque o
  componente precisa SOMÁ-LAS para escolher o modo da régua — duas cópias do
  mesmo número divergiriam no primeiro ajuste. A 1440px o trilho tem 1070px
  úteis e 8 × 112 + 136 = 1032 põe as **nove etapas na tela sem rolagem**, com
  ~38px de folga (com 116/140 dava 1068 em 1070, e qualquer quebra de rótulo
  diferente devolvia a barra). Medido: **9/9 sem rolagem a 1440px e 1920px; 7/9
  a 1280px; 5/9 a 1024px; 1–2/9 a 390px**, sempre rolando o trilho e nunca a
  página.
- **Dois modos, escolhidos por MEDIÇÃO** (`fills`, com `ResizeObserver` no
  trilho — não por breakpoint, porque a barra lateral do portal colapsa e um
  `lg:` fixo erraria em metade dos casos na mesma tela):
  - **cabe** (`railWidth >= naturalWidth`): os degraus crescem (`flex: 1 0 base`)
    e a régua ocupa **100% do card**, primeiro círculo colado na borda esquerda e
    último na direita. O último degrau é **espelhado** — mesma largura de sempre,
    mas círculo à direita da célula (`items-end`), rótulo alinhado por ele e o
    traço conector vindo ANTES do círculo (colorido pela etapa ANTERIOR, que é
    quem desenharia aquele trecho no modo normal). Espelhar em vez de encolher a
    célula ao diâmetro do círculo é o que evita a colisão: com a célula estreita,
    o rótulo transbordava para a esquerda e "Previsto: 17 de set." caía em cima
    de "Previsto: 14 de set." da etapa anterior.
  - **não cabe**: largura fixa (`flex: 0 0 base`) + rolagem do trilho, exatamente
    o comportamento validado antes. `min-w-max` no `ol` vale **só** neste modo —
    no outro ele mediria o eixo pelo max-content dos rótulos em vez da largura do
    trilho.
  - `railWidth` nasce 0, então o primeiro render é sempre o modo com rolagem: na
    dúvida, o que não deforma nada.
- **Rótulo quebra em duas linhas, nunca trunca.** "Aguardando prontidão" e "Em
  análise de booking" não cabem numa linha a 112px, e reticências no NOME da
  etapa tirariam a única coisa que o card ainda diz.

#### Datas por etapa: só as duas que existem

`TimelineStep.occurredAt`, ao lado do `forecastAt` que já havia. **Não existe
tabela de transição de embarque** — `centrix_shipment_embarques` guarda só o
`estado` atual e nenhuma linha é escrita quando ele muda; `processos.datas` é
JSONB `null` em todo processo provisionado pelo portal. Isso já estava afirmado
no docstring de `shared/portal_shipment_helpers.py` e foi reconferido no banco em
18/08/2026. Logo, "concluído em 24 de jul." **não é derivável** para Aguardando
prontidão, Coletado, Em análise de booking nem Embarcado, e inventar o timestamp
seria pior do que não datar.

Existem exatamente dois fatos datados, e por isso exatamente duas etapas podem
receber `occurredAt`:

| Etapa | Fonte | Observação |
|---|---|---|
| `solicitado` | `processo.created_at` | O mesmo "Aberto em 13 de ago." do cabeçalho da página, mostrado onde responde "quando esta etapa aconteceu". Não é segunda fonte. |
| a etapa do milestone | `tracking.last_milestone_at` (migração 093) | Data o ÚLTIMO marco reportado. Os marcos anteriores ficam `done` e **sem data**: herdar para trás inventaria três datas a partir de uma. |

`occurredAt` só é preenchido em etapa `done`/`current` (o que não aconteceu não
tem quando), e em exceção — linha congelada, ninguém é `done`/`current` — não há
data nenhuma. Data realizada e prevista **nunca coexistem** na mesma etapa; há
teste para isso. No eixo o formato é o que separa as duas: realizada sai crua
("13 de ago."), prevista sai prefixada ("Previsto: 20 de ago.").

**Risco por etapa** (`lib/step-insights.ts`, puro e unit-testado) — semáforo de
3 cores + uma frase curta explicando o porquê. Duas regras:

- **Onde existe aritmética, ela ganha.** Os quatro passos pós-embarque herdam o
  resultado de `computeDelayRisk` (o MESMO do badge do topo, do card da Lista e
  das agregações de Inteligência), com o mesmo número de dias no texto. "Risco
  baixo" embaixo de um badge "Atraso, +7 dias" na mesma tela é a contradição que
  matou o card "Rastreamento marítimo".
- **Atraso confirmado CASCATEIA: força alto em toda etapa operacional restante**,
  sem gradação pelo peso próprio da etapa (17/08/2026, Vinicius/Geraldo). A
  versão anterior agravava uma casa, e o eixo saía "Em análise de booking" alto,
  "Embarcado" moderado (perfil próprio baixo) e "Em trânsito"/"Chegada" alto de
  novo — o vale do meio lia como alívio que não existe. O percentual histórico da
  etapa continua na frase (é o motivo específico dela) e o fator dominante fecha:
  "…10% perderam a janela de atracação. O atraso de 7 dias já confirmado na
  chegada é o fator dominante desta etapa." A cascata só age em `delayed`: em
  `attention` e no cenário no prazo cada etapa mantém o próprio nível. **Exceção
  (`postergado` / `booking_divergente`) continua agravando UMA casa** — mecanismo
  separado, porque ali não há medição nenhuma, só perda de visibilidade.
- **O que é ilustrativo é o percentual histórico da ROTA**, não uma medição
  deste embarque — determinístico pela referência, nível base por etapa. É
  estruturado como um modelo devolveria (`level` + `label` + `rationale`) para a
  versão integrada trocar a fonte sem tocar na tela.

**Gatilho de ação** — dois tipos, e nenhum é decorativo: `documento` leva à
seção Documentos (onde o envio acontece — um segundo lugar de envio seria um
lugar a mais para os dois estados discordarem) e `aprovacao` abre o
`ShipmentActionModal`. O portal continua **sem escrever no embarque** (nenhuma
rota de escrita do GE foi copiada para cá), mas desde 17/08/2026 o modal
**confirma** em vez de encerrar com "Nada foi enviado":

- O sucesso é **estado local**, que morre no refresh: `onConfirm` do prompt move
  `submittedDocumentIds` / `bookingApproved` na página, e quem projeta isso na
  tela é `applyLocalDocumentActions` (documentos) e o flag `bookingApproved` de
  `buildStepInsights` (faixa de ação). O builder de documentos segue descrevendo
  só o que o backend sabe — a projeção é camada por cima, e sai inteira quando a
  Aprovação Documental existir.
- **A faixa de ação não some: vira recibo** (`StepAction.status === 'concluida'`
  — verde, sem botão; no eixo, chip "Ação concluída"). Continuar pedindo o que já
  foi feito quebra a demo; apagar a faixa tira a única prova de que o clique
  chegou a algum lugar.
- **O documento anda UM degrau** — `pendente` -> `em_analise`, nunca direto para
  `aprovado`: quem valida é a Freitas, e pular a validação apagaria a etapa que
  dá nome ao módulo futuro. Aprovar o booking fecha o "Booking confirmado"
  (`em_analise` -> `aprovado`), porque é o mesmo ato.
- **A ETAPA NÃO AVANÇA.** Os passos saem de `buildTimelineSteps` sobre o `estado`
  do backend, que também alimenta o badge do topo, o card da Lista, o Mapa e a
  própria seção Documentos: fingir a transição só aqui faria o detalhe discordar
  de quatro superfícies. E a transição real não é do cliente — ele aprova, quem
  move `analise_booking -> embarcado` é o analista fechando com o armador.
- O selo `preview` + "Confirmação simulada nesta demonstração" no rodapé do
  sucesso é o que impede a tela de afirmar um efeito que o backend não teve.
  `request-agent-modal` (Meus Agentes) e `dispute-draft-modal` (Auditoria)
  seguem no contrato antigo de propósito: lá o clique pediria algo a um
  destinatário que não existe, aqui ele responde a uma pergunta da própria tela.

**Mudança de data** ("Postergado 5 dias — motivo: navio lotado") — o
deslocamento em dias é REAL (delta das duas previsões da companhia, via
`delayRisk.deltaDays`); só o motivo é ilustrativo, porque o embarque não guarda
histórico de transição. Sem as duas previsões não há número, e a linha afirma só
o motivo. Num embarque `postergado` o aviso fica na **Chegada**, não na primeira
etapa não concluída — aquela é "Solicitado", que já aconteceu.

### Documentos do embarque (`lib/shipment-documents.ts` + seção própria)

Seção primária e ABERTA (`.portal-card`, âncora `#documentos`), nunca accordion:
documento é a segunda pergunta que o cliente traz para esta tela, e arquivo que
só existe atrás de um clique de expansão é arquivo que ninguém encontra. A lista
é ilustrativa — não há tabela de documento de embarque exposta ao portal — mas o
shape é o que a **Aprovação Documental** vai devolver, e é isso que não pode
afrouxar: `type` é código estável (não o rótulo em português), `status` tem os
três estados que uma aprovação precisa distinguir (`pendente` / `em_analise` /
`aprovado`) e `source` diz de quem é a obrigação, que é o que decide se a linha
mostra botão de envio ou de download.

- **Que documentos existem sai dos PASSOS da timeline**, não de uma segunda
  tabela de etapas: o builder recebe a saída de `buildTimelineSteps`. Duas
  listas de etapas divergiriam no primeiro estado acrescentado a uma delas.
- **O pendente do cliente é o mesmo registro que o gatilho de ação da timeline
  cobra** (`pendingClientDocuments` alimenta `buildStepInsights`). A etapa nunca
  pede um arquivo que a lista mostra como entregue.
- **Nenhuma data de upload é futura** (clampada em `now`) e documento pendente
  não tem arquivo, data nem tamanho — os três são `null`, não zeros.
- Visualizar/baixar são mockados (toast): não há arquivo por trás. Upload abre o
  mesmo `ShipmentActionModal` dos gatilhos, **sem seletor de arquivo**: o clique
  já vale como envio, porque um `<input type="file">` real devolveria um `File`
  que não tem para onde ir e o cliente escolheria um arquivo do disco dele para
  ver na tela um nome de arquivo gerado.
- `applyLocalDocumentActions` aplica o efeito do modal por cima da lista
  (ver "Gatilho de ação" acima). Ela reordena com o MESMO comparador do builder,
  para um documento que muda de status andar na lista como andaria se o backend
  já soubesse dele.

**Spacing** — 8px grid: `gap-1` (4) / `gap-2` (8, default) / `gap-4` (16, between
sections) / `p-6` (24, card padding) / `space-y-8` (32, between page blocks).
Do not introduce `p-3`, `gap-3`, `space-y-5` or other off-grid steps in `/portal`.

**Icons** — outline (lucide-react, a única lib de ícone do projeto), sempre
acompanhados de um rótulo. Duas regras, e a primeira não mora no call site:

- **Traço 1,75, por CSS, uma regra só.** O guia pede 1,75 e o lucide desenha
  com 2. `html:has(.fc-brand-scope) svg.lucide { stroke-width: 1.75 }`
  (`styles/globals.css`, fim do arquivo) resolve os 203 ícones de `/portal` e
  `/proposta-cliente` de uma vez — atributo de apresentação perde para CSS, e a
  0.378 do lucide não expõe provider de contexto. **Não escreva
  `strokeWidth={1.75}` num componente**: seria a 204ª cópia de um número que já
  tem dono. A âncora é o `html` porque Dialog e Popover são Radix Portal e
  renderizam fora da árvore do layout; o escopo é a classe `.fc-brand-scope`,
  nos layouts do portal e da proposta, e as telas do analista continuam em 2.
- **Tamanho por CONTEXTO, não um valor único**: 16px (`h-4 w-4`) inline em texto
  ou badge · 20px (`h-5 w-5`) dentro de botão · 24px (`h-6 w-6`) como ícone de
  identidade de card, banner/callout ou cabeçalho de seção. `h-4 w-4` era o
  tamanho genérico de tudo e por isso botão e card ficavam um degrau abaixo do
  guia; ao acrescentar um ícone, escolha pelo lugar dele, e **nunca faça
  find-replace de uma classe de tamanho** — a mesma classe é correta num
  contexto e errada no vizinho.

Fora da régua, de propósito, e por isso intocados: ilustração de estado vazio
(`h-16 w-16`, `h-6 w-6` centralizado), ícone de título de página ao lado de um
`.portal-h1`, o glifo do nó da timeline (tamanho atado ao diâmetro do círculo) e
`ModalIcon`, cujo tamanho vem do call site.

**A quinta exceção é a que mais se parece com a régua, e por isso precisa estar
escrita: afordância compacta embutida em elemento denso fica em 16px, mesmo
sendo `<Button>`.** São controles que moram DENTRO de uma linha de tabela, de um
chip ou de um popover de filtro — o `Download` da célula de anexo e o
`ChevronUp/ChevronDown` do "Ver mais" em `proposals-client-table.tsx`, os quatro
de `documents-section.tsx`, o `X` de "Limpar filtros" em `portal-filters.tsx`, o
`X` de remover exportador em `portal-exporter-select.tsx` (caixa `h-6 w-6`, a
mais apertada do portal) e o `X` de fechar busca em `portal-search-input.tsx`,
que mora dentro do próprio input.
A régua dos 20px é para **botão de ação autônomo**, aquele que o cliente
atravessa a tela para clicar; esses aqui são adorno de uma linha que já existe,
e o próprio call site diz isso — `size="sm"` com caixa `h-7`/`h-8` e rótulo em
`text-xs`/`text-[10px]`. Um ícone de 20px numa caixa de 28px encosta nas duas
bordas e dá ao controle mais peso do que a linha que ele serve. **Ao acrescentar
um botão-ícone, a pergunta não é "é `<Button>`?" e sim "ele é a ação da tela ou
um detalhe de uma linha?".**

> Class names composed in `types/` are only picked up because
> `./types/**/*.{ts,tsx}` is in the Tailwind `content` globs. Keep it there.

## Modo offline — o protótipo nunca depende do backend (12/11/2026)

**Regra:** uma demonstração não pode depender do backend (FastAPI + Postgres),
que dorme ou é pausado. Offline é um modo **explícito e rotulado**, nunca um
erro mascarado. Infra e diagnóstico: `docs/INFRA.md` na raiz.

- **Um ponto só troca a fonte:** `lib/portal-api.ts` instala o adapter de
  `lib/offline/offline-adapter.ts` quando o modo está ativo. Hooks e telas não
  sabem que estão offline. Não importe o adapter em outro lugar (há teste que
  trava isso) e não leia fixture direto numa tela.
- **Quando liga** (`lib/offline/offline-mode.ts`, puro e testado): `?offline=1`
  > escolha da sessão > `NEXT_PUBLIC_OFFLINE_DEMO=1` (zero chamada ao backend) >
  teste de saúde antes da primeira chamada. **"Servidor no ar" não é "dados
  disponíveis"**: o teste consulta `/portal/clients/me`, que lê o banco — nunca
  `/health` nem `/docs`, que respondiam 200 com o banco fora. Qualquer chamada
  que falhe por rede, timeout de 4 s (`REQUEST_TIMEOUT_MS`) ou **5xx** liga o modo
  e é repetida nas fixtures; 4xx de API de pé continua erro. `=0`/`?offline=0`
  desliga o modo.
- **Sem "Aguarde o servidor inicializar".** As telas do portal usam
  `PortalLoadError` (`_shared/portal-load-error.tsx`) no lugar do
  `ErrorComponent` da lib: aviso curto + "Tentar de novo" + "Usar dados de
  exemplo". Não volte a importar `ErrorComponent` em `/portal`.
- **Instalação testável:** `lib/offline/install-fallback.ts` liga o modo a uma
  instância do axios; `install-fallback.test.ts` o exercita contra um servidor
  HTTP real devolvendo 500, pendurando e fechado.
- **Fixtures** (`lib/offline/fixtures.ts`): os 15 cenários da prévia de
  embarques (a mesma fonte de `scripts/preview-shipments-api.mjs`) + cotações do
  Funil, agentes, exportadores e layout da Home. Tudo fictício, datas relativas
  a `lib/demo-clock.ts` (`?hoje=`). Rota nova no portal = rota nova em
  `offline-backend.ts`, senão ela responde 404 offline.
- **Escrita é simulada, nunca fingida:** `offline-backend.ts` aplica o efeito
  numa cópia em memória da aba e devolve `simulated`; o adapter avisa "Prévia:
  nada foi enviado". Toast de sucesso de ação que grava passa por
  `notifySuccess` (`lib/offline/notify.ts`), que fica calado offline. Envio de
  arquivo recusa. Mutação nova: use `notifySuccess`, não `toast.success`.
- **Nada de "dado real" sobre fixture:** offline, `ProvenanceBadge real` vira
  "Dado de exemplo" e a linha de indicadores da Central diz "DADOS DE EXEMPLO"
  (`useOfflineStatus`, `lib/offline/use-offline-status.ts`). Rótulo novo que
  afirme dado real precisa do mesmo cuidado.
- **A faixa** (`_shared/offline-banner.tsx`) é `sticky` no topo do `<main>`,
  fundo opaco, com "Tentar de novo"; no celular só a frase principal. Ela não
  disputa espaço com as barras presas ao rodapé nem com o "Ajuda".

## Relógio da demonstração em todas as telas (12/11/2026)

Nenhum "hoje" congelado. Regra da Inteligência (data-base + deslocamento +
`?hoje=AAAA-MM-DD`) aplicada também em: `cotacoes/previa` e `embarques/previa`
(`lib/demo-clock.ts`: `requestDemoToday` na página, `shiftFixture` /
`shiftDateText`), Central de trabalho (`DEMO_CLOCK` em `centrix-visao-geral/data.js`),
Auditoria e Radar (`public/prototypes/_shared/demo-clock.js`). Os hosts repassam
`?hoje=` ao iframe (`hojeParam`). Auditoria e Radar andam em **semanas inteiras**
(regra de dia útil da PTAX e séries semanais); a Radar desloca na SAÍDA (um
`MutationObserver` em `centrix-radar/clock.js`), porque a ordenação "recentes"
compara o dia do mês como texto. Os testes injetam o relógio; sem ele, ficam na
data-base. Fixture nova com data: escreva contra a data-base da tela, nunca com
"hoje" literal.

## Protótipo V2 — flags, Cotação V2 e Embarque via PO — 24/09/2026

Três frentes construídas juntas, todas do **lado do cliente** e todas atrás de
feature flags. A Freitas não ganhou tela nenhuma: ela é simulada no painel de
demonstração. Nada do Centrix interno foi construído.

Tudo vive em `app/portal/_shared/demo/`, com quatro documentos próprios:

| Documento | Para quê |
|---|---|
| `README.md` | a camada de demonstração e as flags: como abrir o painel, como acrescentar um módulo e uma seção |
| `README-cotacao-v2.md` | as seis etapas da revisão da cotação (HITL) |
| `README-embarque-po.md` | a jornada do embarque a partir do PO |
| `ROTEIRO-DEMO.md` | como apresentar, onda a onda e jornada a jornada |
| `HANDOFF-BACKEND.md` | o que a versão integrada precisa ter de verdade |
| `PUBLICACAO.md` | o que sobe, como conferir e como reverter |

**Leia o README da pasta antes de mexer.** Abaixo fica só o que outra tela
precisa saber.

### O mapa de `_shared/demo/`

| Arquivo | O que é |
|---|---|
| `demo-store.ts` | núcleo do store local (**puro**), prefixo `centrix-proto-v2:`, `resetPrefix()` |
| `use-demo-store.ts` | `useSyncExternalStore` sobre o núcleo, seguro para SSR |
| `feature-flags.ts` · `use-feature-flags.ts` | módulos, presets de onda, mapa rota → módulo |
| `freitas-simulation.ts` · `use-freitas-simulation.ts` | `autoRespond` e `delaySeconds` |
| `module-not-released.tsx` | a tela de módulo fechado, montada pelo `portal/layout.tsx` |
| `use-demo-panel.ts` · `demo-panel.tsx` · `demo-sections.tsx` | o painel e **o registro de seções** |
| `home-card-modules.ts` | quais cards da Home somem com o módulo desligado |
| `quotation-review.ts` · `-notices.ts` · `-v2-scenarios.ts` | a Cotação V2 (**puros**) |
| `quotation-demo-proposals.ts` · `quotation-approval.ts` | propostas ilustrativas e a aprovação simulada |
| `use-quotation-review.ts` · `quotation-v2-labels.tsx` · `what-happens-next.tsx` | hooks, selos e o painel dos quatro passos |
| `shipment-po-review.ts` · `-read.ts` · `-merge.ts` · `-scenarios.ts` · `-notices.ts` | o Embarque via PO (**puros**) |
| `use-shipment-po-review.ts` · `shipment-po-labels.tsx` · `shipment-po-review-tab.tsx` | hooks, selos e a aba "Em análise" |
| `new-shipment-dialog.tsx` · `link-quotation-card.tsx` · `po-review-view.ts` | modal de escolha, vínculo de cotação e os toggles A/B |
| `po-overview.ts` · `po-overview-tab.tsx` | a "Visão por PO" (RQ-12, só protótipo) |
| `use-v2-auto-advance.ts` · `portal-v2-auto-advance.tsx` | a autorresposta das DUAS jornadas, montada no layout |
| `portal-notifications-bell.tsx` | o sino do cabeçalho, servindo os dois domínios |
| `demo-section-cotacao-v2.tsx` · `demo-section-embarque-po.tsx` | as duas seções do painel |

Os arquivos marcados **puros** rodam sob `node --test` (`npm run test:unit`) e
por isso não usam o alias `@/` — imports relativos com extensão `.ts`, mesma
regra de `embarques/lib/delay-risk.ts`.

### Feature flags

Sete módulos: `cotacao`, `cotacaoV2`, `embarques`, `embarqueViaPo`,
`inteligencia`, `radar`, `auditoria`. **Sempre ligados, sem chave:** Início,
Central de trabalho e Configurações — Início é para onde o `ModuleNotReleased`
devolve o cliente, e uma onda capaz de escondê-los faria um portal sem saída.

- **O padrão é TUDO ligado**, e módulo ausente do objeto gravado nasce no padrão.
  É o que faz o protótipo publicado continuar se comportando como hoje e o que
  impede que um módulo novo esconda uma tela num navegador já usado.
- **Duas pontas escondem um módulo:** o filtro de `NAV_ITEMS` em
  `components/portal-sidebar.tsx` (o drawer mobile renderiza o MESMO
  `SidebarContent`) e o guard de `app/portal/layout.tsx`, que troca só o MIOLO —
  sidebar e header continuam, porque módulo fechado é porta fechada dentro do
  portal, não sessão perdida.
- **Link para módulo fechado some, não fica apagado.** Já aplicado em "Verificar
  embarque", nos atalhos da Home, no CTA do vazio de Meus Embarques, na fila do
  card "Sua ação mais urgente" e nos links de rodapé de `savings-card` e
  `price-trend-card`.
- **Card da Home que É um módulo desligado some** (`home-card-modules.ts`); card
  que só LINKA para ele fica, e some o link. A Home distingue os dois vazios:
  "você desligou tudo" (tem solução em Personalizar) e "os seus cards não estão
  liberados" (não tem).
- **Prefixo mais específico ganha** no mapa rota → módulo — é o que faz
  `/portal/embarques/novo` cair em `embarqueViaPo`. Rota que nenhum prefixo
  reclama fica **liberada**, nunca bloqueada.
- **Os iframes não são filtrados por dentro.** Central de trabalho,
  Configurações, Auditoria, Radar e Inteligência embutem protótipos em
  `public/prototypes/`; a flag decide se a rota hospedeira abre.
- **Não é controle de acesso.** As flags moram no `localStorage` deste
  navegador; no produto integrado elas são por cliente, ficam no servidor, e
  esconder na tela não basta.

**Painel:** oculto por padrão, aparece com `?demo=1` ou `Ctrl+Shift+D` (`?demo=0`
esconde), guardado em `sessionStorage`. Quem acrescenta controle escreve uma
seção e **acrescenta** uma entrada a `DEMO_SECTIONS` — o painel não muda.

### Cotação V2 (HITL)

Seis etapas mais `approved`, como **estado no cartão, nunca coluna** (RQ-4): as
três colunas do Funil não mudaram. `entry_review` e `exit_review` dividem o selo
"Em revisão" e se distinguem pela FRASE — qual das duas está rodando é o que o
cliente precisa saber, e é o que uma segunda cor não diria.

| Etapa | Coluna | Selo |
|---|---|---|
| `draft` | Preencher detalhes | Rascunho |
| `entry_review` | Aguardando agentes | Em revisão |
| `returned` | Preencher detalhes | Devolvida + motivo + "Corrigir e reenviar" |
| `awaiting_quotes` | Aguardando agentes | Aguardando propostas |
| `exit_review` | Aguardando agentes | Em revisão · "A comparação ainda não está liberada" |
| `released` | Escolha sua proposta | Nova + "Comparar e escolher" |
| `approved` | **nenhuma** — sai do Funil para a aba "Aprovadas" | Aprovada |

- **O contador "aguardando sua ação" conta só `draft`, `returned` e `released`**
  (RQ-6). As etapas que a Freitas segura ficam de fora: cobrar do cliente uma
  ação que a tela não oferece é pior que não contar.
- **O overlay manda no ROTEAMENTO do detalhe e na decisão.**
  `usesPreparationDetail` e `canDecide` olham o `state` do payload, que na V2 não
  acompanha a jornada — sem isso o cliente recebia a notificação de "propostas
  liberadas" e caía no formulário de preparo, ou via a comparação com todos os
  radios desabilitados.
- **O filtro de "só as propostas liberadas" é DESENHO, não garantia.** Na versão
  integrada a regra tem de estar na camada de dados e na API.
- **Propostas ilustrativas** (`quotation-demo-proposals.ts`) entram **só** quando
  o payload não tem nenhuma E existe overlay V2 — proposta real ganha sempre.
  Uma cotação aberta pelo portal nasce em `TRIAGEM_IA` sem proposta e nunca
  ganha uma, e sem elas a jornada travava na revisão de saída.
- **Aprovar uma proposta ilustrativa é SIMULADO** (`quotation-approval.ts`): a
  cotação vai para `approved` e um embarque ativo é criado no overlay, com rota,
  agente e mercadoria vindos da COTAÇÃO e da PROPOSTA. **Aprovar uma proposta
  real continua passando por `approveProposal` na API**, inalterado.
- **`ManualForm`** (compartilhado com a tela do analista) ganhou `submitLabel`,
  opcional e com o texto de sempre como padrão. `PreparationSteps` ganhou `done`
  e `subtext`, ambos opcionais. A tela do analista não mudou.
- **O sino do cabeçalho é novo** e serve os quatro tipos de aviso das duas
  jornadas, sem link e sem e-mail.
- **Prazo das revisões: 1 hora** (Orsi, 29/09/2026), numa regra só
  (`review-sla.ts`) que formata `REVIEW_SLA_LABEL` e `PO_REVIEW_SLA_LABEL`.
  Horário corrido é premissa, não decisão.
- **Ajustes do Orsi de 29/09/2026** (detalhe em `README-cotacao-v2.md`): edição
  em revisão de entrada = nova rodada (`resubmitEdited`), chip "Reenviada" com o
  diff no histórico, cancelamento com justificativa obrigatória, "Aprovada pelo
  cliente", hardblocks condicionais (`quotation-hardblocks.ts`) na entrada E na
  saída, e o fechamento direto com o agente preferido da rota.
- **`ManualForm` ganhou `hardblocks`** (opcional; só a V2 passa): resumo
  "faltam N itens", motivo por campo, campos condicionais com transição
  (`field-blocks.tsx`), carga perigosa como Sim/Não explícito e submit travado.
  Sem a prop, a tela do analista não muda.

### Nova Cotação em quatro passos — checkout (09/12/2026)

Com `cotacaoV2` ligada, `/portal/nova-cotacao` é um fluxo em passos
(`nova-cotacao/components/stepped-quotation.tsx`): ① Documentos → ② Dados da
carga → ③ Agentes e prazo → ④ Revisar e enviar. Com a flag desligada a tela
única de antes não mudou. O fechamento direto não entrou.

- **Regras de navegação em `_shared/demo/quotation-steps.ts`** (puro, testado):
  a barra só leva para trás; "dados" não avança com hardblock; depois de chegar
  ao ④, "Continuar" num passo anterior volta ao ④ (é o que faz o "Editar" ser
  ida e volta); o envio com pendência devolve ao ② (`guardSubmit`) — o ④ nunca
  mostra erro de dado.
- **Uma lista de obrigatórios só**: o ② usa `evaluateHardblocks` +
  `hardblocksWithCargos`, a mesma função de antes. O módulo de passos recebe só
  a contagem.
- **O ② é o `ManualForm` em modo `draft`** (que já existia): "Continuar" devolve
  o snapshot sem criar nada; "Salvar rascunho" grava em
  `centrix-proto-v2:nova-cotacao:rascunho` e o ① oferece "Continuar de onde
  parei". O formulário fica montado (escondido) no ③ e ④ para não perder
  volumes, cargas extras e anexos.
- **A cotação só é criada no ④**, por `buildManualQuotationPayload` +
  `uploadManualAttachments`, extraídos do submit do `ManualForm`: um builder,
  dois chamadores. Não monte payload de cotação em outro lugar.
- **Props novas do `ManualForm`, todas opcionais** (o analista não passa
  nenhuma): `hideDesiredDeadline` (o prazo vai para o ③), `documentValues`
  (ícone "lido do documento" ao lado do rótulo, com o texto no hover, enquanto
  o valor for o lido), `observationSuggestions` (rótulo vira "Particularidades",
  com "Usar"/"Ignorar" e "Usar todas" quando há mais de uma), `blockedCopy` e
  `questionsFirst` (abaixo).
- **Refino de 09/12/2026 — cada passo mostra uma coisa só.** Coluna única de
  ~760px (`quote-flow` em `page.tsx`, que também sobe o texto de apoio para
  13px — ver `globals.css`); título sem subtítulo; "fechar direto" só no ①
  (`directClose`); "O que acontece depois de enviar" só no ④, embaixo do botão.
- **Sugestões de Particularidades no topo do ②**, logo abaixo das perguntas
  pendentes ("Encontramos no seu texto", com "Usar", "Ignorar" e "Usar todas"
  quando há mais de uma). Com `questionsFirst` elas saem de baixo do campo: o
  formulário completo abre fechado, e ali o cliente não as via.
- **O ② começa pelo que falta** (`questionsFirst` + `pending-questions.tsx`):
  os hardblocks viram perguntas de um clique no topo (Sim/Não segmentado, porto
  com busca, PO em texto); respondida, a pergunta sai com animação curta. A de
  texto fica enquanto tem foco (`visibleQuestions`, testado) — senão sumiria na
  primeira letra. O formulário completo fica em "Conferir o que a IA leu (N
  campos)", fechado com leitura e aberto sem ela; ali a pendência é SÓ a borda
  âmbar (`.pending-borders`), sem texto embaixo do campo nem caixa de chips. O
  rodapé de progresso + "Continuar" é `fixed` e não `sticky`: o `<main>` do portal
  é `overflow-auto`, mas quem rola é a janela, e `sticky` nunca prende ali. Ele
  se registra em `useBottomActionBar` para a Ajuda subir.
- **Polish de 09/12/2026** (relatório em `docs/nova-cotacao-polish-impeccable.md`):
  rodapé com progresso que anda ("2 de 5 respondidas", `askedQuestions` /
  `answeredProgress`, testados) e fio que enche; pergunta respondida fica ~0,65 s
  com "ok" antes de sair; foco na primeira pendente ao entrar no ② (texto não
  recebe foco no toque); Enter na última resposta de texto avança; entrada de
  180 ms entre passos, nenhuma com movimento reduzido. **Sugestão de um campo que
  é pergunta pendente mora DENTRO da pergunta** (`splitSuggestionsByQuestion`),
  nunca também no bloco. **Escala única dos passos em `.quote-flow`**
  (13/14/16/18/20, `globals.css`): tamanho novo entra lá, não como `text-[Npx]`.
  Laranja só em "Continuar" e "Enviar solicitação"; "Usar todas" é secundário.
- **Sim/Não em botões segmentados** (`segmented-choice.tsx`) só com
  `clientFacing`: o analista continua com o select. Linhas de dois campos viram
  uma coluna no celular (`pairGrid`), pela mesma razão do Incoterm cortado.
- **③ e ④**: agentes e prazo num card, prazo como frase com "alterar"; o ④ é
  um recibo com a linha `quotationSummaryLine` no topo e seções com "Editar".
- **O prazo é UMA frase nos dois passos** (`deadlinePhrase`, testada com o fuso
  America/Sao_Paulo em `quotation-deadline-tz.test.ts`), e os dois passam o
  MESMO valor: o do `datetime-local`. O ④ recebe `deadline` como prop e **não**
  lê `snapshot.desired_deadline` — o snapshot normaliza o prazo para UTC sem o
  `Z` (para o diff de edições), e foi assim que o ④ mostrou "às 21h" para o
  "às 18h" do ③ (09/12/2026).
- **Sugestão no campo vazio do ④**: todo campo do recibo em "não informado" que
  tenha sugestão de Particularidades a oferece ("usar 08/01/2027?", "usar
  “Não”?"; rótulo em `reviewOfferLabel`). Aplicar remonta o
  formulário a partir do snapshot, para ② e ④ não divergirem. **O que o
  cliente ignorou no ② não volta no ④**: a lista mora no fluxo (prop
  `ignoredSuggestions` do `ManualForm`, opcional; sem ela o formulário guarda a
  própria), presa ao texto de Particularidades em que foi ignorada
  (`ignoreSuggestion` / `ignoredFor` / `reconcileIgnored`, testados). Editar
  Particularidades recalcula as sugestões e zera a lista, sem voltar no desfazer. "Editar" incrementa `openSignal`, que
  abre o formulário completo antes do scroll até o campo.
- **Leitura de documentos é simulada** (`quotation-document-read.ts`): nome de
  arquivo → campos fixos e fictícios, deixando pendências e três frases em
  Particularidades de propósito.
- **Sugestões de Particularidades** (`particularities-suggestions.ts`, puro,
  testado) são HIPÓTESE para testar com o cliente: palavras-chave, conservadoras,
  nunca preenchem sozinhas.
- **Seguro do agente de cargas** (Orsi, 10/12/2026): no portal a pergunta é
  "Deseja utilizar seguro do agente de cargas?" (`CLIENT_INSURANCE_QUESTION`,
  só com `clientFacing`) e o recibo diz "Seguro do agente de cargas: Sim/Não".
  O campo continua `insurance_required` no payload; o analista mantém "Seguro
  Obrigatório".
- **Começar de uma cotação frequente** (Vinicius, 10/12/2026): no ①, acima do
  upload, até três cartões das cotações anteriores do cliente, agrupadas por
  rota + modal + mercadoria e ordenadas por frequência
  (`_shared/demo/frequent-quotations.ts`, puro e testado). Escolher marca o
  cartão e não avança; o cartão só completa campo vazio do ② (o documento
  vence e o que o cliente digitou fica), nunca valor nem peso (`CARD_FIELDS`
  é lista de permissão). O exportador entra se o nome bater com um cadastrado.
  Sem histórico o bloco não aparece; o painel de demonstração (seção interna
  "Nova Cotação") simula esse cliente. Uso único lê "Última em DD/MM"; mais de
  um, "Usada N vezes, última em DD/MM". As fixtures offline têm três
  combinações FECHADA repetidas 4, 3 e 2 vezes (COT-2026-0023..0031,
  `REPEATED_QUOTATIONS`), travadas em `offline-backend.test.ts`. Cada uma tem
  um embarque JÁ CONCLUÍDO (EMB-2026-0016..0024), ver "Embarque concluído".
- **Embarque concluído** (10/12/2026): o GE não tem estado de entrega, então o
  concluído é `embarcado` + `concluded_at` (opcional em `PortalShipment`; só as
  fixtures offline preenchem). `useMyShipments().shipments` é a carteira EM
  ANDAMENTO e já vem sem eles: alertas, indicadores, mapa, Início, Central e
  Inteligência nem os recebem. `concludedShipments` alimenta só o subtítulo e a
  seção recolhida "Concluídos" de Meus Embarques; `allShipments` serve só para
  VÍNCULO cotação -> embarque (Aprovadas, Visão geral de Cotações). Link do
  detalhe por `shipmentDetailHref`, que abre o cenário `concluido` da prévia.
  A versão integrada precisa de um estado terminal real no GE.
- **Sugestão do seguro** ("Temos seguro próprio"): "Você escreveu que tem
  seguro próprio. Responder “Não” ao seguro do agente de cargas?", com "Sim,
  responder Não" (`acceptLabel`, opcional; as outras sugestões seguem com
  "Usar") e "Ignorar". No ④: "Responder “Não” (seguro próprio)?".
- **Volumes por carga e checklist completo (16/12/2026).** Cada "Carga N" do ②
  tem o bloco "Volumes" (`cargo-volumes-editor.tsx`): linhas com quantidade,
  tipo (7 do catálogo), C × L × A na unidade da carga (cm ou mm, uma vez por
  carga), peso bruto da linha e CBM calculado; total da carga embaixo e total
  do embarque em "Do embarque inteiro". **A conta é uma só**
  (`_shared/demo/quotation-volumes.ts`, puro e testado): o formulário, o
  recibo, o snapshot (`volumes` = linhas COMPLETAS por extenso, `cargo` usa os
  mesmos `lineKg`/`lineCbm`) e o payload (`volume_m3` = CBM, linhas em branco
  fora, só com `portalVolumes`: o diálogo do analista grava peso taxado nesse
  campo no aéreo). Com várias cargas, as observações levam "Volumes por carga"
  e o total do embarque, que é o que o agente lê. Hardblocks novos em
  `quotation-hardblocks.ts`: `volumes` (item de CARGA, ao menos uma linha
  completa em LCL, aéreo, rodoviário e break bulk; no FCL o bloco aparece mas é
  OPCIONAL, porque ali o formulário pede equipamento) e `insurance_required`
  (só CIF, "No CIF, informe o seguro da carga."). **A regra de volumes vale só
  para cotação NOVA**: a marca `volumes_obrigatorios` (`VOLUME_RULE_FIELD`,
  fora de `SNAPSHOT_FIELDS`, preservada por `normalizeSnapshot`) é gravada pela
  Nova Cotação (`requireVolumes`) e herdada pela correção (`withVolumeRule`).
  Cotação enviada antes, ou sem snapshot, não tem a marca e não é barrada por
  volumes nem na revisão da Freitas. A leitura simulada traz duas linhas do
  packing list com a marca "lido do documento"; um arquivo com "cif" no nome é
  a amostra CIF (pergunta do seguro com o aviso, seção interna "Nova Cotação"
  do painel explica). O ④ mostra TODOS os
  campos por grupo (Rota · Carga por carga com tabela · Datas e seguro ·
  Agentes e prazo · Particularidades, `REVIEW_BLOCKS`), "não informado" em
  cinza; no FCL a tabela de volumes aparece junto dos equipamentos; abaixo de `sm` a tabela vira lista. A grade do editor segue a largura
  do bloco por container query (`.volume-editor` em `globals.css`).
- **Agentes do ③**: os ativos de `GET /portal/agents`, divididos por
  `agent-route-history.ts` (ilustrativo, mesma semente `seededInt` da
  Inteligência, chaveada por agente + rota). A escolha vai no snapshot da
  revisão como `agentes_preferidos`; a revisão da Freitas ainda não a mostra.

### Novo embarque a partir do PO

Quatro etapas: `draft` (não aparece na carteira), `awaiting_review`, `returned`,
`active`.

- **`EmbarqueEstado` NÃO ganhou valor novo.** Um embarque em revisão é
  `solicitado` mais um campo **opcional `review_status`** que só as telas da V2
  leem. Acrescentar ao union respingaria em todo mapa indexado por ele
  (`ESTADO_BADGE_CLASS`, `ESTADO_SEMAFORO`, `SHIPMENT_STEPS`, timeline, mapa).
- **A origem não é fabricada.** `routePartsOf` cai no `illustrativeHub`, que
  inventa um porto a partir da referência — para um embarque aberto por PO isso
  seria inventar o dado que a revisão existe para estabelecer. `poRouteLabel`
  devolve **"A definir"** para todo embarque com overlay e sem cotação, inclusive
  depois de ativo. O cenário `sem-cotacao` da prévia segue a mesma regra.
- **O guard rail dos "5 primeiros" (RQ-3) NÃO foi modelado.** A Open Question 2
  não diz se a contagem é por cliente ou no total. Todo embarque via PO passa
  pela revisão.
- **A escolha entre selo (Tela 7) e aba (Tela 8) é um seletor no painel**, padrão
  selo — a Open Question 10 está em aberto.
- **As referências começam em `EMB-2026-0101`**, fora da faixa do seed
  (0001..0013), e `nextPoReference` também lê as que a API devolveu.
- **O PO da fixture é `PO-2026-1183`**, um dos que o seed grava — é o que faz o
  diálogo de PO duplicado disparar sozinho numa demonstração.
- **A "Visão por PO" (RQ-12) é só protótipo**, para validar aderência. Ela agrupa
  pela chave normalizada do PO (a mesma do dedup) e a régua só posiciona as
  chegadas que já existem.

**O botão da Central de trabalho** mora no `index.html` do iframe
(`public/prototypes/centrix-visao-geral/`), **escondido** e com `data-host-href`;
quem o revela e trata o clique é o host (`visao-geral/page.tsx`), que conhece a
flag e o router. É o único iframe tocado por esta frente.

**A autorresposta das duas jornadas roda no mesmo hook**
(`use-v2-auto-advance.ts`, montado no layout): funciona com o painel fechado,
conta a partir do instante em que a etapa começou (sobrevive a reload) e **nunca
devolve sozinha**.

**Nenhum overlay toca `centrix-preparation-v1:`** — aquele store é do fluxo
atual, que continua funcionando com as flags desligadas.

Testes puros em `npm run test:unit`: `demo-store`, `feature-flags`,
`freitas-simulation`, `home-card-modules`, `quotation-review`, `review-sla`,
`quotation-hardblocks`, `quotation-form-snapshot`, `direct-close`,
`quotation-review-notices`, `quotation-v2-scenarios`, `quotation-demo-proposals`,
`quotation-approval`, `shipment-po-review`, `shipment-po-read`,
`shipment-po-merge`, `shipment-po-scenarios` e `po-overview`.


## MUDANÇA DE PROPÓSITO — 12/08/2026

O protótipo virou **referência visual** para quem vai construir a versão
integrada, e deixou de ser uma réplica que anuncia ao usuário final o que é real
e o que é mock. Onde a tela dizia "Pendente integração", ela agora mostra dado
ilustrativo rico. O contexto completo, com a tabela de telas afetadas e a lista
do que NÃO afrouxou, está no `CLAUDE.md` da raiz — leia antes de tratar qualquer
mock desta seção como regressão.

O que isso muda nas convenções descritas abaixo:

- **`pending` recuou, `preview` avançou.** "Rotas com maiores desvios",
  "Armadores mais usados", "Economia e Benchmark" e o card "Quando a auditoria
  dispara" trocaram `pending` por `preview`: o dado passou a existir, ilustrativo.
  `pending` continua válido e em uso — é o fallback quando NEM ilustrativo existe
  (ex.: On-time rate num banco sem nenhum top-up de tracking).
- **Legenda de selo só lista o que aparece.** A legenda de proveniência do
  Performance esconde a entrada `pending` quando nenhum indicador da tela está
  nesse estado — mesma regra da legenda do Mapa.
- **`ProvenanceBadge` continua como está**, nos mesmos ~8 lugares. Aposentá-lo é
  decisão separada e ainda não tomada.
- **Economia tem fonte única**: `inteligencia/lib/illustrative-kpis.ts`
  (`computeIllustrativeSavings` + `computeOnTimeRate`), consumida por Performance
  E Executivo. O número foi removido das duas telas em 05/08/2026 justamente
  porque elas discordavam; ele só voltou porque agora é calculado uma vez. **Não
  recalcule savings numa terceira tela — importe daqui.**
- **Rota e armador aceitam fallback ilustrativo** (`shipment-dimensions.ts`): a
  cotação tem prioridade, e sem ela o embarque cai no mesmo hub de
  `port-coordinates.ts` que o Mapa e a Lista usam. A regra antiga — embarque sem
  cotação fica FORA do ranking — foi levantada nesta data, e os dois testes
  unitários que a travavam foram reescritos, não apagados. O que continua
  proibido: balde genérico ("Não informado", "Outras") no topo de um ranking.
- **Filtro de Origem da Lista é busca**, não lista fixa, e o menu Filtros virou
  `Popover` (era `DropdownMenu`): o typeahead do DropdownMenu do Radix captura as
  teclas e um `<input>` dentro dele não recebe o que o usuário digita.
- **Banner da Auditoria** diz "Referência visual", não mais "Conceitual —
  aguarda conclusão do módulo de Tracking": a tela passou a mostrar o fluxo
  inteiro funcionando, e o texto antigo a contradizia. O selo `preview` do
  cabeçalho e o prefixo `EXEMPLO-` das referências continuam — são eles que
  dizem, por linha, o que é ilustrativo.

## Client Portal modules — Inteligência & Auditoria

Two `/portal` modules that surface product answers under one **honesty
discipline**: nothing real wears the preview badge, nothing fabricated is shown
without it. The shared badge is `ProvenanceBadge`
(`app/portal/_shared/provenance-badge.tsx`) — three variants: `real` (green "Dado
real"), `preview` (pink dashed "Pré-visualização" — a fabricated number, same seal
as the per-quotation Auditoria section) and `pending` (grey "Pendente integração"
— NOT fabricated, just has no data source yet: ETA feed, exception engine,
invoice/BL). Reuse it on any new portal surface that mixes real and illustrative
data; do not invent a second badge style. The distinction matters: `preview` = a
made-up value; `pending` = a real value that will arrive when an integration
lands.

Both modules are **read-only** and add **no backend endpoint** — they compose
existing `GET` routes. Their sidebar entries live in
`app/portal/components/portal-sidebar.tsx` (`Sparkles` → Inteligência,
`Scale` → Auditoria). Minhas Preferências (`Settings`) mora lá também, mas
**não** é read-only: é a área de conta, e as telas dentro dela são as únicas do
portal que escrevem no backend (ver a seção delas adiante).

**Desde 30/09/2026 a sidebar tem DOIS GRUPOS** (feedback de marketing: "todos
os módulos parecem iguais"): **Operação** (Início, Central de trabalho, Minhas
Cotações, Meus Embarques — tinta `foreground`) e **Performance** (Inteligência,
Radar, Auditoria — tinta `portal-neutral`, peso menor), com Configurações fixa no
rodapé. Desde 01/10/2026 (Prompt 5) a sidebar desktop é `fixed` em `100dvh` com
um espaçador da mesma largura no fluxo: o `overflow-auto` do layout quebrava o
`sticky` e deixava um vão cinza abaixo do menu ao rolar. O nav rola por dentro. Grupo sem módulo liberado
some com o rótulo. O parágrafo abaixo é o histórico da versão plana.

**A sidebar tinha SETE itens** (03/09/2026): Início, Visão Geral, Minhas Cotações,
Meus Embarques, Inteligência, Auditoria, Minhas Preferências. Fora a Home e a
Visão Geral, é uma
lista de telas OPERACIONAIS: Meus Exportadores e Meus Agentes eram itens de
primeiro nível e desceram para dentro de Minhas Preferências — são
cadastro/configuração, e no nível de cima se misturavam com o uso do dia a dia.
Antes de acrescentar um item aqui, pergunte se ele é uma tela de trabalho ou de
configuração; o segundo caso é uma aba de Preferências.

Uma nota sobre o `preview` que vale para todo o portal: ele marca **número
fabricado**. A única exceção documentada é o bloco "Perfil de operação" de
Minhas Preferências, onde o selo marca um bloco funcional cujo efeito a jusante
ainda não existe — e a exceção só se sustenta porque o texto do bloco explica
isso. Não abra uma segunda.

### Inteligência (`/portal/inteligencia/`)

**v4 — hierarquia e submódulos (revisão de 13/11/2026).** O que vale hoje para
a Inteligência embutida (`public/prototypes/centrix-inteligencia`, iframe em
`components/intelligence-preview.tsx`); o texto mais abaixo é histórico das
telas React antigas.

- **Cinco submódulos no menu lateral**, não abas: Visão geral, Exportadores,
  Agentes de carga, Rotas e Simulador (Prévia). Cada um aponta para o hash que a
  aba tinha (`#executivo`, `#executivo?aba=<id>`; `&sel=<id>` abre a ficha). O
  submódulo ativo é derivado da URL por `inteligencia/lib/intel-submodules.ts`
  (puro, testado). O host espelha o hash do iframe com `replaceState`, que não
  dispara `hashchange`: por isso ele emite `centrix:intel-hash` e a sidebar
  escuta os dois. Embutido (`?embed=1`) o iframe esconde a faixa de abas; aberto
  direto, ela continua.
- **Não existe aba, tela nem métrica de Preço.** Prazo é a Performance geral;
  custo é assunto da Auditoria. Também não há perfis nem modos de leitura
  (Completa/Objetiva saíram da tela).
- **Visão geral em quatro níveis, ordem FIXA**: (1) Entrega final no prazo +
  funil "Onde o prazo se perde" num card só; (2) Frete contratado e Embarques no
  recorte; (3) Evolução, recolhível; (4) os cinco trechos. Os antigos cartões
  "Prontidão no prazo" e "Chegada ao destino no prazo" moram nas linhas do funil.
- **Personalização no modelo da Home** (`intel-personalize.js`, puro, testado):
  temas Prazo/Custo/Volume e cards com liga/desliga, formato
  `{ themes, enabled_cards }`, em `localStorage`
  (`centrix:inteligencia:personalizacao`). Só liga e desliga; nunca reordena.
- **"Filtros e ajustes"** é o único lugar de período, dos seis filtros e do
  Personalizar; tudo é rascunho até "Aplicar". A lógica de filtro e período não
  mudou (`intel-engine.js`).
- **Introdução de primeira entrada** em três passos
  (`centrix:inteligencia:onboarding-visto`; `?onboarding=1` força; espera as
  boas-vindas do portal fecharem). O passo 2 grava a mesma personalização.
- **"Ver detalhe"**: UM por bloco, no canto inferior direito, de UM mapa por
  bloco (`IntelPersonalize.BLOCKS` + `DETAIL_LINKS`); destinos a validar.
- **Ficha lateral** (~410px, `&sel=`): três indicadores + só o que não está na
  linha da tabela; o resto fica em "Mais detalhes". Em Agentes, "Compromissos
  do serviço" fica recolhido abaixo da lista.
- **Simulador**: ver "Simulador v2" abaixo (o selo de três estados e a frase
  por linha saíram em 17/11/2026).

**Subabas v2 (16/11/2026): Agentes de carga, Exportadores e Rotas.**

- **Base primeiro, percentual depois.** Em toda taxa, "a de b" é o texto
  principal e o percentual vem menor. A ordenação é pelo percentual e desempata
  pela base maior (`IntelTabs.RATE_KEYS`).
- **Fato do recorte** no lugar dos três cartões de resumo
  (`IntelTabs.recortFact`): o intervalo de uma taxa, com a base de cada ponta,
  só entre quem tem BASE DA MÉTRICA de 3 ou mais. Descreve, nunca julga. A
  concentração continua numa linha discreta (`concentrationLine`).
- **Rota × agente tem uma conta só**: `IntelTabs.pairGroups` agrupa para as
  fichas ("Trânsito por rota", "Agentes da rota", "Quem atende este exportador")
  E para o Simulador. As fichas seguem o período e os filtros da tela; o
  Simulador usa o histórico próprio, então os números só coincidem no mesmo
  recorte. Os cruzamentos saem dos embarques da fixture; nenhum dado foi criado.
- **Exportadores** separa "Depende do exportador" de "Resultado da operação"
  (`IntelTabs.COLUMN_GROUPS`).
- **Fichas que se conversam**: link de ficha é hash comum (`aba`, `sel` e `de`,
  a origem). O Voltar do navegador volta para a ficha anterior; `de` some ao
  fechar e ao trocar de submódulo.
- **Coluna líder** (`IntelTabs.LEAD_COLUMNS`) ganha peso, nunca cor de bom ou
  ruim.
- **Cores só por token.** `style.css` não tem hexadecimal fora dos dois blocos
  de token (claro em `:root`, escuro em `html.theme-dark:root`). Não há verde
  nem vermelho como juízo; variação é tinta neutra com seta e sinal; o acento
  fica para insight. No escuro esta tela NÃO usa a inversão de
  `_shared/theme-sync.css` (as outras quatro continuam usando): troca os valores
  dos tokens pelos do portal. Cor nova entra como token, nos dois blocos.
  Auditoria de partida em `docs/auditoria-visual-inteligencia.md`.
- Totais por agente, rota e exportador estão travados em
  `intel-subabas.test.cjs` (reconciliação).

**Ajustes gerais (17/11/2026), revisão com o Vitor e o Vinicius.** Simulador fora.

- **Comparativo**: mês de calendário compara com o mês anterior INTEIRO (mês até
  o corte, com o mesmo trecho do mês anterior); janela móvel, com a janela
  anterior de mesma duração (`IntelEngine.previousRange`/`calendarMonth`).
- **Minigráfico** sob os números é BARRA do próprio recorte
  (`IntelEngine.subSeries`): por mês (> 45 dias), por semana (8 a 45), ou
  anterior × atual. As bases das barras somam a base do período. Critério de
  tipo de gráfico comentado em `intel-page.js` (ESCOLHA DO GRÁFICO).
- **Dobras** (`intel-folds.js`, puro): uma chave por seção; Evolução e
  Performance em acordeão na Visão geral.
- **Card/tema desligado fica esmaecido**, clicável, com "Desativado"
  (`IntelPersonalize.cardStates`/`activate`); nunca só opacidade.
- **Fonte e fórmula num mapa só** (`intel-sources.js`): só a Entrega final tem
  fonte afirmada (sistema de gestão) e o aviso de cliente integrado; o resto é
  "Fonte a confirmar". Nada de nome de sistema, tabela ou coluna ali.
- **Vocabulário**: "Agente(s) de carga"; `intel-vocab.test.cjs` falha se
  "cargas" voltar (o Simulador fica fora da varredura).
- **Acento como sinal gráfico** é `--accent-mark` (≥ 3:1 nos dois temas,
  `intel-contrast.test.cjs`); `--accent` só como superfície com texto.
- **Iframe**: a altura acompanha a janela (`IntelligencePreview`), e o iframe se
  põe inteiro na tela quando abre painel, ficha ou introdução (`revealFrame`).
- Roteiro de navegador nos três motores: `node scripts/intel-browser-check.cjs`.

**Ajustes da validação de 07/12/2026 (Visão geral).** Lógica em
`intel-engine.js`, testada em `intel-overview-0712.test.cjs`.

- **Frete por modal**: o card "Frete contratado" tem seletor de modal, e valor,
  variação, base e minigráfico são SÓ do modal escolhido (`freightModal`,
  `byModal`). O modal sai da rota (modo + equipamento), nunca de lista fixa: a
  fixture tem Marítimo FCL, Marítimo LCL e Aéreo (rotas fictícias `jfk` e
  `hamair` → Viracopos, agentes já existentes). Padrão = o de mais embarques no
  recorte; a escolha fica em `fmodal` na URL e vale para o card E para o gráfico
  "Frete por mês" (os dois seletores escrevem o mesmo parâmetro): frete de modais
  diferentes nunca vira o mesmo número. Não há filtro global de modal.
- **Mês corrente fora do gráfico de frete** (`closedMonths`): só entram meses
  fechados (último dia ≤ corte). O mês em curso sai da série e vira nota
  "[Mês] ainda está em curso (até dd/mm)", com o valor parcial — mês incompleto
  não pode parecer queda. O minigráfico do card Frete contratado segue a mesma
  regra (`closeSeries` sobre a série mensal de `subSeries`; por semana, nada
  muda), com a mesma nota (`partialFreightNote`).
- **Trânsito total por etapa** (card `transito_etapas`, tema Prazo): cinco
  médias, da PO à entrega final, com uma casa decimal, e o total é a soma das
  médias JÁ ARREDONDADAS (em décimos inteiros): a tela sempre fecha a conta. A
  data da PO (`poDate`) é derivada em `data.js` (prontidão prevista − prazo de
  produção fictício por exportador). A etapa que mais passa do previsto ganha o
  destaque do funil (`insight-line accent`).
- **Destaques do período** (card `destaques`, tema Prazo): melhor rota, agente e
  exportador por % de entrega final no prazo (fração exata), empate por MAIS
  ENTREGAS REALIZADAS. Só concorre quem tem `HIGHLIGHT_MIN_DELIVERIES` = 3
  entregas realizadas no recorte (entregas, não embarques: embarque sem entrega
  não tem percentual). Regra de segurança: melhor colocado abaixo de
  `HIGHLIGHT_MIN_RATE` = 50% no prazo (fração exata) não é destaque, e o cartão
  diz "Nenhum destaque no período" (`reason: 'baixo'`); sem amostra continua
  "Poucos embarques para destacar" (`reason: 'amostra'`). O critério aparece
  escrito no bloco. Entra em "Preparar relatório" (`reportContents`).
- **Dado de demonstração do trânsito**: "Onde o prazo se perde" e "Trânsito
  total por etapa" apontam o MESMO trecho da cadeia: o trânsito internacional.
  No recorte de 90 dias, a maior queda do funil é Prontidão → Chegada ao destino
  (−20 pts) e a maior variação do trânsito é "Embarque → chegada ao destino"
  (+2,0 dias); Entrega final no prazo fica em 79% e os três Destaques em 100%
  (Hamburgo → Itajaí, Gamma Freight, Nordwerk Industrial). A Gamma segue sem
  atraso de trânsito a partir de junho/2026.
  - O +2,0 vem da **carga rolada** (`rolled` em `data.js`): quem JÁ atrasava no
    trânsito marítimo com prontidão prevista em junho ou julho perde mais 12
    dias, fora de Hamburgo → Itajaí (hoje: DEMO-037, 040 e 042). Somar só a quem
    já estava atrasado é o que preserva Entrega final e Destaques; atrasar uma
    rota inteira derrubava a Entrega final a 63%. Agosto fica de fora porque o
    atraso empurrava a chegada para depois do corte, o embarque saía da conta e
    a Entrega final subia a 83%, com outro vencedor de exportador.
  - Até 08/12/2026 um lote de três embarques para Santos ficava 11 dias a mais no
    porto (`santosJam`) só para "Chegada → entrega final" virar a maior variação;
    os dois blocos passavam a apontar trechos diferentes, e o lote foi retirado.
    Um congestionamento amplo (todas as rotas, jun–ago) também já foi tentado:
    derrubava os Destaques a 0–50%.
  - Travado em `intel-overview-0712.test.cjs`: mesmo trecho nos dois blocos,
    trânsito internacional entre +1,5 e +3 dias com margem de 0,2 dia sobre a
    segunda etapa, Entrega final entre 70% e 80%, Destaques > 80%, e nenhum
    embarque com o atraso extra pertence a um vencedor dos Destaques.
- **Mês em curso fora dos minigráficos** de Frete contratado, Entrega final no
  prazo, Embarques no recorte e das linhas pequenas do funil "Onde o prazo se
  perde" (`CLOSED_MONTH_KPIS` / `closeKpiSeries` em `intel-engine.js`): a barra
  do mês aberto sai e vira a nota "… ainda está em curso (até dd/mm): … até
  agora", a mesma do gráfico Frete por mês. No funil é UMA nota para as três
  linhas (`funnelPartialNote`), com o "até agora" de cada etapa.
- **Card novo nasce ligado** mesmo para quem já salvou uma escolha:
  `intel-personalize.js` grava os cards conhecidos em
  `centrix:inteligencia:cards-conhecidos`, ao lado do formato da Home, que segue
  `{ themes, enabled_cards }`. Ao criar um card, não é preciso migrar nada.
- **Entrega final** compara com a data em que o cliente precisava da carga
  (informada na cotação; sem ela, a data prevista da cotação fechada). O texto
  vive em `IntelSources.FORMULAS.final` e é conferido palavra por palavra.

**Simulador v2 (17/11/2026).** A pergunta é "preciso da carga até [data]; até
quando embarcar, em que rota e com qual agente de carga?".

- **Tarefa numa linha** (`IntelSim.readTask`): `smodo` (chegar/embarcar), `srota`,
  `smodal` (obrigatório, sem padrão escondido), `chegada` ou `sembarque`;
  "Ajustes" com `sfonte`, `scarga`, `janela`. Sem parâmetro, um exemplo
  fictício; `sinicio=vazio` é o "Limpar". Tudo aditivo: links antigos valem.
- **Resultado empírico** (`IntelSim.plan`): cobertura = trânsitos que couberam
  na margem ÷ base (inclusiva), sempre contagem real a de b com o percentual
  secundário; a escala "de 10" e o selo de faixa saíram (F3, travado em
  `intel-vocab.test.cjs`). Sem "cabe", sem cor, sem recomendação. Data passada ou antes do menor trânsito:
  o fato, e para.
- **Chegada ao destino × Entrega final**: a perna nacional (chegada → entrega)
  só entra com base ≥ 3 da MESMA fonte; aí a data-alvo desconta o P90 dela.
  Sem base, "Considera a chegada ao porto…". Nunca porto = fábrica.
- **Fontes**: "Referência agregada da Freitas" (padrão; fictícia em
  `sim-reference.js`, SEPARADA de `data.js`, com aviso de integração) e "Meus
  embarques". Agente em foco com < 3 cai para a rota ("Poucos embarques deste
  agente; mostrando a rota."); rota sem base: "Sem histórico suficiente".
- **Tabela por agente de carga** no padrão das subabas, cobertura como coluna
  líder, prometido × histórico opcional (`sprom=alpha:40`), link para a ficha
  com `de=sim` (Voltar volta ao Simulador).
- **Cotação**: "Solicitar cotação com esta rota e data" leva à Nova Cotação
  (`inteligencia/lib/simulator-quotation.ts` lê; `IntelSim.quotationLink`
  escreve), sem agente pré-selecionado.
- **Consistência**: `simulate` (o par rota × agente) é o que o teste de
  igualdade com as fichas confere; "Meus embarques" usa a mesma mediana e o
  mesmo N. "Folga" saiu do módulo (Margem até a data-alvo / Variação do
  trânsito), travado em `intel-vocab.test.cjs`. Testes: `intel-sim-v2.test.cjs`.
- **Enxuto (E1 a E6, 17/11/2026)**: antes da tabela só o **cartão de resposta**
  (uma frase, a linha de ancoragem quando há perna nacional, três números —
  Embarcar até / Chegar ao porto até / Cobertura a de b —, "Histórico, não
  garantia · Como é calculado", o aviso de integração e o botão de cotação).
  Todo o texto explicativo mora no acordeão **"Como é calculado e limites"**
  (fechado; `como=1` abre). Tabela com 5 colunas; "Comparar com a proposta"
  (`comparar=1`, ou `sprom` sem `comparar`) traz as duas de promessa. Um selo
  só, "Exemplo fictício", no cabeçalho. O exemplo abre com o limite P90 no
  futuro (o menor N; a cobertura de hoje fica ≥ 90% por aritmética). O roteiro
  `intel-browser-check.cjs` confere ≤ 4 blocos de texto antes da tabela e que
  nenhuma frase da versão anterior (`SIM_BASELINE`) sumiu da página. Texto
  novo de explicação vai para o acordeão, não para o cartão.
- **Acordeão sem repetição (L1)**: no máximo cinco seções, nesta ordem — De
  onde vem o histórico · O que é medido · O resultado por extenso · Fórmula ·
  Limites. Cada fato uma vez: registro, período e modal só em Limites; "O
  resultado por extenso" só com `IntelSim.resultText().extra` (o que o cartão
  não diz); o aviso de integração ali é frase, o bloco destacado é do cartão.
  Repetição removida entra em `SIM_MOVED` com o fragmento que a substitui.


Quatro abas (`layout.tsx`): `performance/`, `agentes/`, `executivo/` e
`radar/`. A raiz `/portal/inteligencia` é só um `redirect()` para `performance`
— a antiga aba "Visão geral" **foi fundida** no Performance, porque "estou indo
bem ou não?" só se responde cruzando cotação e embarque na mesma tela. **Não
recrie uma aba de visão geral**: essa é a única que já foi removida por
redundância, e é a que sempre tenta voltar.

`radar/` (Radar de Preços) entra por último de propósito: as três primeiras
olham para TRÁS (como fomos), e ela olha para FRENTE (quando cotar).

`performance/page.tsx` tem três níveis de peso, e só três:

1. **Par dominante**: "Taxa de aprovação" (real) + "On-time rate" (badge
   `pending` — sem ETA/histórico de embarque, nunca um número fabricado).
2. **Apoio** (`StatNumber size="compact"`): Cotações (30 dias), Tempo médio de
   resposta, Embarques (30 dias), Embarques em andamento.
3. **Visualizações** (`performance/components/`): `agent-wins-block`,
   `status-donut-block`, `weekly-volume-chart`.
4. **Dimensões do embarque e o que falta** (fecham a tela): `route-deviations-block`,
   `carrier-usage-block`, `savings-benchmark-block`.

Duas regras que mantêm a tela coerente depois da fusão: as duas métricas de
volume usam a **mesma janela de 30 dias** (senão "volume" significa duas coisas
na mesma tela), e o **total histórico de cotações aparece uma única vez**, no
centro do donut — por isso o nível 2 mostra "Cotações (30 dias)", não o total.

#### Dimensões do embarque: rota e armador (`lib/shipment-dimensions.ts`)

`computeRouteDeviations` e `computeCarrierUsage` são puras e unit-testadas
(`shipment-dimensions.test.ts`). Três coisas que precisam continuar valendo:

- **O join é com a COTAÇÃO, e é obrigatório.** O payload do embarque não carrega
  rota nem armador: a rota real mora em `quotation.origin`/`porto_destino` e o
  armador em `best_proposal.carrier`. O elo é `shipment.quotation_id`. **Não**
  use a origem de `embarques/lib/shipment-origins.ts` para agregar — aquilo é um
  hash da referência, ilustrativo por design, e viraria um ranking de rotas
  inventadas com cara de medição.
- **`porto_destino` é LISTA.** A cotação pode nomear vários portos candidatos; só
  nomeamos o destino quando há exatamente um. Com dois, a rota agrega em
  "Brasil" — pegar o primeiro inventaria um destino.
- **Sem dado, a linha sai da conta; nunca vira zero.** Embarque sem rastreamento
  não entra na média de desvio, e `onTimePct` é `null` (renderizado "—"), não 0%.
  "0% no prazo" é uma acusação ao armador, não uma lacuna. Por isso os dois
  blocos mostram quantos embarques foram MEDIDOS ao lado do número.

**Armador ≠ Agente.** Armador/cia (Maersk, ONE) opera o navio ou o avião e vem de
`Proposal.carrier`; agente de frete intermedia e cota, tem tela própria ("Meus
Agentes") e ranking próprio (`lib/agent-helpers.ts`). Um agente cota vários
armadores e vice-versa — são duas perguntas distintas ("com quem contrato" ×
"em que navio a carga vai"). Não unifique os dois rankings nem renomeie um pelo
outro; há teste cobrindo justamente o join acidental por `best_proposal.agent`.

Os dois blocos levam `pending` por **volume**, não por cálculo: hoje só os
embarques do top-up de demonstração têm rastreamento, então a média sai de uma ou
duas observações. Quando o ShipsGo popular os embarques reais, viram `real` sem
mudar o cálculo.

`shipment-dimensions.ts` é o primeiro lib testável que importa um **valor** de
outro módulo (`delayRiskFromTracking`), e por isso o import traz a extensão
`.ts` — o runner nativo do Node não resolve caminho relativo sem extensão, e
`allowImportingTsExtensions` está ligado no `tsconfig.json` para isso. Os outros
libs testáveis importam só tipos (apagados na compilação) e não precisam disso.
A alternativa seria reimplementar o limiar de atraso aqui, o que a regra "uma
regra, um lugar" proíbe.

`agentes/page.tsx` é um **ranking ilustrativo** (painel inteiro na moldura
tracejada + badge `preview`), montado por `lib/agent-helpers.ts` sobre
`useMyQuotations` — sem endpoint novo. Chamava-se "Fornecedores" e foi renomeado
(05/08/2026): numa importação, **fornecedor é o exportador** — quem fabrica e
embarca a carga —, e usar a mesma palavra para o agente de frete embaralha dois
papéis que o cliente vê separados no portal (Meus Exportadores × Meus Agentes).
Não reintroduza "fornecedor" para agente de frete. **Real:** nome do agente, quantas
cotações ele fechou com a melhor proposta e as rotas correspondentes (o payload
da listagem só expõe a `best_proposal`, então a leitura é "melhor oferta", não
"todos os agentes que responderam"). **Ilustrativo:** Preço e Prazo são
relativos à média do **próprio cliente** (não é benchmark de mercado) e
Confiabilidade é rótulo qualitativo Alta/Média/Baixa. A nota de metodologia no
topo do arquivo é load-bearing: a versão real espera a correção do score de
agentes (contador cumulativo → taxa de erro em janela móvel). **Nunca** exiba
score numérico de agente aqui — mesma regra do `ScoreBadge` da cotação.

As 6 perguntas do canvas foram **distribuídas** para onde respondem em contexto
(ver tabela abaixo); os blocos continuam em
`app/portal/inteligencia/components/` e são **importados** pelas telas de destino
(cross-import, como `evidence-block` já importava `estado-badge`).

Tudo deriva de `computePerformanceMetrics(data)` (`lib/performance-helpers.ts`) +
`volumeTrend`/`weeklyVolume` (`lib/volume-helpers.ts`) sobre `useMyQuotations` e
`useMyShipments` — **sem endpoint novo**. Métricas **reais**: volume de cotações
e de embarques (por `created_at`), taxa de aprovação (aprovadas /
aprovadas+reprovadas), tempo médio de resposta (`created_at` →
`best_proposal.received_at`), embarques em andamento, cotações vencidas por
agente (vencedor de cada FECHADA), cotações por status.
`computePerformanceMetrics` **não produz mais nenhum número fabricado**: todo
campo que ele devolve é real.

#### Economia / Savings — nenhuma tela do módulo mostra número (05/08/2026)

O módulo tinha um `estimatedSavingsBRL` = `Σ(fechadas.total_brl) × 0,08` servindo
duas telas. Ele **foi removido do helper**, junto com os dois consumidores:

- **Performance** — "Economia estimada" (`preview`) virou "Economia e Benchmark"
  (`savings-benchmark-block.tsx`, `pending`), que **não calcula nada**, nem função
  pura: savings vs. a primeira proposta exigiria a série completa de propostas (o
  payload expõe só a `best_proposal`), e benchmark e operações semelhantes
  dependem do Data Lake.
- **Executivo** — o KPI "Economia estimada" (`preview`, com valor) virou
  "Economia" (`pending`, sem valor), no mesmo formato do "On-time rate" ao lado.

O motivo de fechar os dois: Performance e Executivo respondiam **a mesma
pergunta com respostas contraditórias na mesma sessão** — uma dizia "não temos
como saber", a outra dava um valor em reais. É o erro já corrigido no card
"Rastreamento marítimo" dos embarques: uma pergunta, uma resposta.

**Não reintroduza o campo no helper nem o número em nenhuma das duas telas** —
um valor fabricado disponível em `computePerformanceMetrics` volta para a tela na
primeira pessoa que procurar "savings". O fator +8% continua vivo, de propósito,
**só** em `components/market-block.tsx`, que declara o próprio `BENCHMARK_FACTOR`,
vive no detalhe da cotação (outra tela, outra pergunta) e emoldura o resultado
como ilustrativo.

O selo "Rascunho · Em validação" do Executivo permanece: Economia/Savings entra
como pauta da cocriação com o Victor Orsi junto com o resto daquele dashboard.

Cada bloco continua auto-fetchando via SWR (deduped por key), embrulhado em
`IntelBlock` (`components/intel-block.tsx`: `.portal-card` para `real`, moldura
tracejada para `preview`, + `ProvenanceBadge` + footnote). Helpers puros em
`lib/intel-helpers.ts` e `lib/performance-helpers.ts`. Mantenha os blocos
presentacionais; lógica nos helpers.

Distribuição dos blocos (o `provenance` de cada um **não muda** com o local):

| Bloco (arquivo) | Onde vive agora | Badge | Real vs Mockado |
|---|---|---|---|
| Decisão (`decision-block.tsx`) | **Coberta** pelo painel "Recomendação" (`recommendation-panel.tsx`) no detalhe da cotação — o bloco não é mais renderizado (arquivo mantido) | `real` | **Real:** recomendação por IA (score determinístico, exibido sem número) |
| Confiabilidade (`reliability-block.tsx` -> `ReliabilityBody`) | Metade de cima do card composto `agent-trust-block.tsx`, no detalhe da cotação | **sem selo** (28/08/2026) | **Real:** nomes dos agentes. **Mock:** scores (`seededInt`), que desde 27/08/2026 só ordenam a lista e escolhem o rótulo — nem número nem barra vão para a tela |
| Mercado (`market-block.tsx`) | Detalhe da cotação, painel ao lado das propostas | **sem selo** (28/08/2026) | **Real:** seu preço médio. **Mock:** benchmark do setor (`avg × 1.08`) e a tendência da rota, que vem inteira do Radar de Preços (ver abaixo) |
| Evidência (`evidence-block.tsx` -> `useEvidence` + `EvidenceBody`) | Metade de baixo do MESMO card ("O que já vimos com esse agente") | **sem selo** (28/08/2026) | **Real:** cards de embarques do histórico **e a frase de conclusão** (`lib/evidence-summary.ts`, sobre `estado`). **Mock:** critério de semelhança (agente + modal, sem rota/produto) |
| Risco (`risk-block.tsx`) | Detalhe da cotação, junto da seção Auditoria (só FECHADA) | `preview` | **Real:** sinais de campos reais + refs. **Mock:** a "análise de risco" consolidada |
| Prazo (`deadline-block.tsx`) | **Removido** de `/portal/embarques` (o "Prazo 87%" não tinha lastro; o resumo da aba Mapa mostra contagem real, não percentual inventado). Arquivo mantido, sem uso — candidato a remoção | `preview` | **Real:** contagem de embarques. **Mock:** % no prazo (constante 87%) |

Ao mexer num bloco, mantenha o `provenance` coerente com o **headline**: se o
número em destaque é fabricado, o bloco é `preview` (mesmo que use nomes/valores
reais em volta) e a footnote deve dizer o que é real e o que é ilustrativo.

#### Recomendação no portal: dado, não carimbo (27/08/2026)

Feedback do Vinicius sobre a tela de escolha de proposta — "mais limpo e menos
gritante", hierarquia errada, Evidência e Detalhes incompreensíveis. A parte da
Recomendação não era só peso visual: a caixa verde com "Pontuação geral: X/100"
e as seis barras ponderadas reproduziam o padrão discutido no discovery original
da Cotação (**ZO4**), sinalizado pelo Victor Orsi como risco reputacional alto —
se a Freitas carimba uma recomendação forte e a escolha dá errado, o cliente
responsabiliza a Freitas. A decisão registrada na época foi introduzir
recomendação de forma **gradual**, nunca com placar explícito cedo demais. A tela
tinha pulado direto para a versão mais forte.

**O CÁLCULO NÃO MUDOU.** `recommendation_service` (copiado do Centrix) segue
intacto, o endpoint segue o mesmo, o analista segue vendo a ferramenta inteira.
Mudou só a exibição, e só no `variant="portal"`:

- **Sem `total_score` e sem `ScoreBar`.** As seis barras e o 0-100 são a
  ferramenta de decisão do analista (Camada 2); no cliente elas viram veredito.
  O portal guarda o RANKING (a ordem da lista) e joga fora o aparato.
- **`recommendation_text` do backend não é renderizado no portal.** Aquela string
  traz a pontuação embutida e a frase-carimbo ("Esta rota oferece o melhor
  custo-benefício"). O portal redige a própria frase a partir do
  `recommended_proposal_id`, e ela termina em "A escolha é sua".
- **A frase diz "entre as propostas recebidas", NUNCA "com base no histórico
  desta rota"** — apesar de a linguagem de histórico ter sido a sugerida no
  feedback. Não existe histórico de rota por trás disto: `_compute_scores`
  normaliza custo/prazo/free time/validade ENTRE AS PROPOSTAS DESTA COTAÇÃO e lê
  rota/frequência dos campos da própria proposta. Invocar histórico trocaria um
  carimbo por uma fonte inventada — e o bloco "Evidência", na mesma tela, é o que
  de fato lê histórico. Suavizar o carimbo, sim; realocá-lo para uma fonte que
  não existe, não.
- **Selo discreto, sem estrela**: "Melhor equilíbrio", em `portal-info`, na
  linha do agente. Não é caixa, não é troféu.
  **Substituído em 26/11/2026 só em `/portal/cotacao/[id]`** pelo selo
  "Recomendada pela IA" da coluna recomendada — ver "Mapa comparativo vertical"
  abaixo.
- **O que ficou**: inelegibilidade e validade em risco. São fatos sobre a oferta
  que o cliente está prestes a escolher, não aparato de pontuação.
- O título do card no portal é **"Recomendação"** (sem "por IA"); no analista
  continua "Recomendação por IA".

Na mesma rodada, e pelo mesmo motivo (a régua que imitava o placar):

- **Confiabilidade perdeu a barra de progresso** — texto factual no lugar. A
  barra tinha altura, pista e preenchimento idênticos aos do `ScoreBar` logo
  acima; tirar o número de um e manter a régua do outro devolveria a sensação de
  placar sem sequer ter um número para justificá-la. Mercado não tinha barra e
  não mudou.
- **Evidência ganhou conclusão** (`inteligencia/lib/evidence-summary.ts`, puro e
  unit-testado). A lista crua de embarques não dizia o que significava para a
  decisão. A conclusão sai SÓ de `estado` — pontualidade ficaria em cima de
  `tracking_*`, hoje NULL ou `is_mock`, e o bloco perderia o selo "Dado real"
  que ostenta com razão. Como não há tabela de transição de embarque, a frase
  fala em ocorrência "em aberto", no presente, e a janela analisada é a janela
  exibida (`EVIDENCE_WINDOW`), para o cliente conferir a conta na lista logo
  abaixo. Recorte em cascata agente+modal -> modal -> qualquer, e o rodapé
  declara qual foi usado.
- **A seção "Detalhes" foi RECOLHIDA e depois REMOVIDA** (segunda rodada, mesma
  data). Frete, Total, Transit time e Validade já estão na tabela de propostas,
  lado a lado com as concorrentes, que é onde a comparação acontece — recolhida
  a seção ainda custava um clique e uma linha para não entregar nada novo.
  Foram-se com ela `cost-breakdown-section.tsx`, `proposal-details-card.tsx` e
  `additional-costs-card.tsx`. **Não reintroduza.** Sobre o último: `AdditionalCostsCard`
  era a única parte que a tabela não mostrava, mas `Proposal.additional_costs` é
  JSONB que nenhum seed e nenhum handler deste repositório escreve — era código
  morto na prática. Quando a extração de PDF passar a preencher a coluna, o
  lugar dele é uma linha da tabela comparativa, não um card no rodapé.

#### Segunda rodada da mesma tela: fato de volta, sem placar (27/08/2026)

Feedback do Vinicius depois de ver a primeira correção rodando: **"minimalista"
não é "vazio"**. Sem o placar E sem nenhum número, a Recomendação virou opinião
sem lastro. As quatro mudanças:

- **A frase carrega a maior diferença REAL contra a segunda colocada**
  (`app/portal/cotacao/lib/recommendation-gap.ts`, puro e unit-testado):
  "AGENTE ALPHA custa R$ 600,00 a menos que AGENTE BETA, a segunda colocada".
  Não é o placar voltando — é uma subtração que o cliente refaz com os olhos
  sobre duas células da tabela logo acima. Três regras no cabeçalho do módulo, e
  a do meio é a que não pode afrouxar: **uma dimensão só entra na frase quando é
  vantagem**. Na COT-2026-0001 a recomendada é mais barata e 4 dias MAIS LENTA;
  a frase fala do preço e cala sobre o prazo, que continua visível na tabela.
  Sem vantagem mensurável (proposta única, ou recomendada que vence por rota e
  perde em preço e prazo) a função devolve `null` e a tela cai na frase
  qualitativa — genérico é melhor que número torcido.
- **Confiabilidade e Evidência viraram UM card** (`agent-trust-block.tsx`): as
  duas respondem "posso confiar nesse agente?" em níveis de certeza diferentes,
  e separadas nenhuma explicava por que existia — a primeira era rótulo sem
  prova, a segunda prova sem pergunta. `reliability-block.tsx` e
  `evidence-block.tsx` passaram a exportar CORPO (`ReliabilityBody`,
  `useEvidence` + `EvidenceBody`) em vez de card próprio.
- **A proveniência não se misturava dentro do card composto** — cada
  `IntelSubBlock` (novo, em `intel-block.tsx`) carregava o seu, porque um selo
  único no topo teria de mentir sobre uma das metades. **Superado em 28/08/2026**
  (seção seguinte): os dois cards deixaram de marcar proveniência. O que continua
  valendo é a regra de composição — se os selos voltarem, eles voltam POR METADE,
  nunca um só no topo. `IntelBlock` e `IntelSubBlock` mantêm `provenance`
  opcional; não use a versão sem selo para escapar de declarar a proveniência de
  um bloco simples FORA da Comparação de Propostas.
- **O par lado a lado estica na mesma altura** (o grid perdeu o `items-start`) e
  o Mercado **centra o próprio conteúdo** (`justify-center`). Igualar altura sem
  distribuir o conteúdo produzia ~300px de vazio abaixo do texto do Mercado, que
  lê como card truncado, não como par equilibrado. Medido: 711px nos dois a
  1440px; a 390px empilham e o `justify-center` não tem efeito, porque não há
  altura sobrando.

**A ordem da página é narrativa, não arbitrária**: Recomendação (qual escolher)
-> Confiabilidade com Evidência dentro (posso confiar) -> Mercado (o preço está
competitivo) -> Dados da cotação (o dado bruto para conferir). Está comentada em
`cotacao/[id]/page.tsx`; mexer nela quebra a leitura, não só o layout.

#### Mapa comparativo vertical: a recomendação mora na coluna (26/11/2026)

Pedido do Victor Orsi para a demonstração comercial. **Escopo: só
`/portal/cotacao/[id]`.** `cotacoes/previa/quotation-preview.tsx` e
`/portal/cotacoes/comparativo` não mudaram, e a prévia segue com a tabela de um
agente por linha e o bloco de recomendação separado.

- **A tabela "Compare e escolha sua proposta" virou mapa**: uma COLUNA por
  proposta (`cotacao/[id]/components/proposals-vertical-map.tsx`, espelhando
  `comparativo/components/map-tab.tsx`), com os atributos em linhas nesta ordem:
  preço all-in · frete · transit time · chegada prevista · free time · validade ·
  armador · agente. `<table>` no desktop (até 4 colunas sem rolagem a 1440px; daí
  em diante rola o contêiner, nunca a página) e cartões empilhados abaixo de
  680px, na mesma ordem. São dois desenhos do mesmo dado trocados por CSS.
- **O bloco separado "Recomendação Centrix" (`<section className={s.recommendation}>`)
  saiu desta página.** A recomendação vive DENTRO da coluna recomendada, que vai
  primeiro e leva borda `portal-info` (nunca verde — verde é desfecho): selo
  **"Recomendada pela IA"** + uma frase de fato + "Entender a recomendação"
  recolhido, com o mesmo `RecommendationPanel` e a nota "A indicação não confirma
  atendimento à sua data necessária". **Não reintroduza o bloco**: a recomendação
  apareceria duas vezes. Isso **substitui, só nesta rota**, o selo "Melhor
  equilíbrio" e o título sem "por IA" da seção de 27/08/2026. O que NÃO mudou:
  **score numérico e barras continuam fora do cliente**, e o
  `recommendation_text` do backend continua sem ser renderizado.
- **Toda afirmação sai de `cotacao/lib/comparison-map-model.ts`** (puro, sem
  `@/`, testado no `test:unit`). O componente só desenha. As regras, que são as
  de `recommendation-gap.ts` aplicadas contra TODAS as rivais válidas:
  - só compete quem não tem `proposalIssue`; proposta inválida não leva selo,
    não serve de rival, fica desabilitada com o motivo visível e vai para o fim;
  - "chega N dias antes" só entra se a recomendada chegar antes da rival válida
    MAIS RÁPIDA; mais lenta ou empatada, a frase cala sobre o prazo;
  - o custo entra nos dois sentidos: "R$ X acima da mais barata" ou "menor custo
    entre as propostas";
  - selos "Menor custo" / "Menor prazo" ficam na própria célula, empate marca
    todas, e com uma única proposta válida ninguém leva selo (não há contra quem);
  - recomendação que aponta para proposta inválida não destaca coluna nenhuma, e
    uma linha discreta acima do mapa diz que ainda não há indicação válida.
- **O que é ILUSTRATIVO no mapa**, e precisa virar dado real na versão integrada:
  o **histórico do agente** na frase e na linha "N de M no prazo"
  (`illustrativeAgentHistory`, a mesma fonte da gaveta; abaixo de `SMALL_SAMPLE`
  a frase diz "ainda sem histórico suficiente deste agente nesta rota") e o
  **free time** quando o payload não traz `free_time_dias`
  (`seededInt(agent_id + ':freetime', 7, 21)`, com a marca "ilustrativo" na
  célula). `free_time_dias` ainda não existe em `PortalProposal`; quando vier, o
  modelo já o prefere e a marca some sozinha. **Chegada prevista é conta** (hoje +
  transit time), não data do agente — a nota do rodapé do painel diz isso; não a
  apague.
- **A frase cita histórico do AGENTE, e isso não contradiz a regra de 27/08** de
  nunca dizer "com base no histórico desta rota": aquela regra proíbe atribuir o
  RANKING a um histórico que o cálculo não lê. Aqui a frase não explica o
  ranking; ela justapõe três fatos conferíveis nas linhas do próprio mapa.
- **Escolha e aprovação não mudaram.** "Escolher esta proposta" chama o mesmo
  `select(p)` (com `aria-pressed`), a barra inferior reflete a escolha e segue
  sendo a única porta para o `ApproveDialog`; os dois caminhos de aprovação (real
  e `approveIllustrative`) estão intactos.
- **"Condições" saiu da grade e foi para "Ver detalhes"**: tipo de rota e
  pagamento entraram em `ProposalDetails`, no lugar do "Free time: confirmar com
  o agente" que o mapa agora responde.

#### Ajustes do mapa para a demonstração comercial (27/11/2026)

Quatro ajustes em cima do mapa vertical, todos em `/portal/cotacao/[id]` e nas
fixtures offline. Onde este bloco contradiz o anterior, **vale este**.

- **Chegada prevista = carga pronta + transit time** (`arrivalDate`, em
  `comparison-map-model.ts`), a partir de `q.data_prontidao`. Sem carga pronta,
  ou com data inválida, cai para hoje + transit time, que era a regra anterior.
- **"Chega a tempo" / "Chega após a sua necessidade" é FATO na célula**
  (`onTime(arrival, need)` -> `true`/`false`/`null`, contra
  `q.data_limite_necessidade`): ícone + texto, contorno sem preenchimento, e o
  aviso em `portal-warning-ink`, nunca vermelho. Chegar NO dia conta como a
  tempo; sem necessidade informada não há marca. A necessidade aparece também
  uma vez acima do mapa. **`onTime` não entra na ordem das colunas, na
  recomendação nem na frase** — a recomendada pode chegar depois da necessidade
  e a tela mostra as duas coisas. Por isso a nota "A indicação não confirma
  atendimento à sua data necessária" continua no "Entender a recomendação".
- **A COT-2026-0016 (`offline-quote-16`) tem datas FIXAS** em
  `lib/offline/fixtures.ts` (`readyOn: 2026-12-08`, `needBy: 2027-01-05`), para o
  roteiro contar sempre a mesma história: Gamma (27 dias) chega 04/01, a tempo;
  Alpha (29 dias, a recomendada) chega 06/01, um dia depois. É a ÚNICA cotação
  offline com data fixa; as demais seguem relativas ao dia. A validade das
  propostas continua relativa, então depois da data da demo o cenário envelhece
  (a necessidade fica no passado) e precisa ser reancorado.
- **Os rótulos "ilustrativo" saíram da tela, SÓ para a demonstração comercial.**
  Os valores continuam ilustrativos — free time sem `free_time_dias`, referência
  de mercado do "Contexto de mercado", histórico do agente — apenas sem a marca.
  Uma chave só: `SHOW_ILLUSTRATIVE_MARKS = false` em `comparison-map-model.ts`;
  reverter é trocar para `true`. **Não é mudança da regra geral de proveniência
  do portal** (`ProvenanceBadge`, `tracking_is_mock` e o resto seguem como
  estavam), e na versão integrada o que hoje é ilustrativo precisa virar dado
  real ou voltar a ser marcado.
- **"Ver variações do protótipo" só aparece com `?dev=1`** na URL do detalhe.
- **A nota abaixo do mapa tem UMA linha**: "Chegada prevista = carga pronta +
  transit time; confirme saída e free time com o agente." (diz "hoje" no lugar
  de "carga pronta" quando a cotação não tem `data_prontidao`). Ela substitui a
  nota longa do bloco anterior e é o que sustenta a chegada como conta, não data
  do agente: encurtar pode, apagar não.
- **"Pular" das boas-vindas nunca navega** (desde 08/12/2026; até então só o
  detalhe da cotação era exceção e as outras telas iam para a Home). O modal
  (`_shared/welcome-wizard.tsx`) abre sobre qualquer rota do portal; pular grava
  o onboarding, fecha e deixa o cliente na página em que estava
  (`skipDestination` em `_shared/onboarding.ts` devolve `null` para toda rota,
  testado). Concluir continua levando ao destino escolhido. Esc segue igual ao
  "Pular".

#### A recomendação desta tela prioriza a necessidade de chegada (27/11/2026)

Decisão de produto da demonstração comercial, em `/portal/cotacao/[id]`. Onde
este bloco contradiz os dois anteriores, **vale este** — em particular, o
"`onTime` não entra na recomendação" do bloco de ajustes está **superado**.

- **A necessidade de chegada do cliente vem ANTES do custo.**
  `pickRecommendation` (em `cotacao/lib/comparison-map-model.ts`, pura e
  testada) decide a recomendada da tela:
  a) sem `data_limite_necessidade`: a recomendada da API, se válida (como antes);
  b) com necessidade: entre as propostas VÁLIDAS que chegam a tempo (carga pronta
     + transit time <= necessidade), a de menor custo; desempate por menor
     transit time e depois pela ordem recebida. **Aqui a API deixa de mandar**;
  c) com necessidade e nenhuma chegando a tempo: volta para a recomendada da API.
- **DIVERGÊNCIA CONSCIENTE DO BACKEND.** O `recommendation_service` (copiado do
  Centrix) não conhece a necessidade do cliente e **não foi alterado**; o
  endpoint real continua devolvendo o ranking dele. A regra vive só nesta tela.
  **Se ela virar produto, precisa ser alinhada no backend** e
  `pickRecommendation` some — enquanto isso, qualquer outra superfície que leia
  a recomendação da API (analista, proposta pública, a prévia) pode indicar
  outra proposta para a mesma cotação.
- **A frase segue a mesma lógica** (`recommendationReason`). Recomendada que
  chega a tempo: "Única que chega a tempo para 05/01; custa R$ 630 a mais que a
  mais barata." (com mais de uma a tempo: "Chega a tempo para DD/MM e custa R$ X
  a mais que a mais barata." ou "...e é a mais barata entre as que chegam a
  tempo."). Essa frase **substitui a cláusula de histórico**, que continua na
  linha "Agente" e na gaveta. Sem necessidade, a frase antiga (custo, prazo,
  histórico). No caso (c) ela **não fala de prazo**: "chega N dias antes" ao lado
  de "Chega após a sua necessidade" leria como vantagem o que é atraso.
- **Os selos "Menor custo" / "Menor prazo" não dependem da recomendada.** Na
  COT-2026-0016 a Gamma é a recomendada e a primeira coluna, e o "Menor custo"
  fica com a Alpha.
- **Coluna e "Entender a recomendação" não podem se contradizer.** O painel
  (`RecommendationPanel`) lê a recomendação da API. Dois cuidados:
  - no modo offline, `lib/offline/offline-backend.ts` chama a MESMA
    `pickRecommendation`, então a recomendação da COT-2026-0016 passa a ser a
    Gamma também ali. Cotação offline sem necessidade continua recomendando a
    mais barata. `is_recommended` das propostas ilustrativas
    (`quotation-demo-proposals.ts`) não mudou: ele só vale quando não há
    recomendação da API;
  - com backend real, se a API apontar outra proposta, o mapa **oculta o
    painel** em vez de mostrar duas indicações; ficam a frase "A indicação
    considera primeiro a sua necessidade de chegada…" e a nota sobre a data.
- **A linha "Sua necessidade de chegada: …" acima do mapa saiu**: a necessidade
  já está no cartão do topo. As marcas "Chega a tempo" / "Chega após a sua
  necessidade" continuam nas células.
- **Histórico fixo da Gamma**: `DEMO_HISTORY_OVERRIDES` em
  `cotacao/lib/detail-model.ts` dá a `demo-agent-gamma` "10 de 11 no prazo nesta
  rota", sem divergências (a amostra sorteada era 7 de 11 com 2 divergências, e
  contradizia a indicação na mesma coluna). Continua ilustrativo; só deixou de
  ser sorteado. Vale para a linha e para a gaveta. Os demais agentes seguem por
  semente.

#### Textos finais do mapa e da solicitação (27/11/2026)

- **`RecommendationView` ganhou a prop `considersNeed`, lida SÓ no
  `variant="portal-inline"`** (o painel do "Entender a recomendação" de
  `/portal/cotacao/[id]`). Com ela, o texto cita a necessidade de chegada junto
  dos demais critérios ("melhor equilíbrio entre necessidade de chegada, custo,
  prazo e condições" e "Critérios: necessidade de chegada, preço, …"). O mapa
  passa `true` apenas quando a recomendada saiu do caso (b) da
  `pickRecommendation` (chega a tempo); sem data necessária, ou com nenhuma
  proposta a tempo, o texto é o de antes — **não cite um critério que não
  pesou**. O `variant="portal"` e o analista não leem a prop e não mudaram.
- **A nota do recolhido é "Confirme a data com o agente."**, no lugar de "A
  indicação não confirma atendimento à sua data necessária." (que os blocos
  anteriores mandam manter — superado). A frase da coluna agora afirma "chega a
  tempo", e a nota antiga a contradizia.
- **"Dados da solicitação" mostra o rótulo do modal** (`MODAL_LABELS`:
  "Marítimo"), não o enum cru `MARITIMO` que `quotation-footer-card.tsx`
  imprimia. Não havia erro de grafia em `types/quotation.ts`.
- **Carga por extenso**: `palletCargoSummary` (`cotacao/lib/detail-model.ts`,
  pura e testada) devolve "2 pallets, 850 kg" quando TODOS os volumes da cotação
  são pallets; fora disso devolve `null` e a tela usa o `formatTotals` de sempre
  ("850 kg / 2 vol."). O formatador compartilhado não foi tocado. A
  COT-2026-0016 offline ganhou `totals` e um volume `PALLET` (campo `cargo` do
  spec, em `lib/offline/fixtures.ts`); as demais cotações offline seguem sem
  `totals`.

#### Comparação de Propostas parou de marcar real x ilustrativo (28/08/2026)

Decisão de produto: clientes reais já estão vendo o protótipo, e nos dois cards
da Comparação de Propostas (Confiabilidade e Mercado) a distinção visível
estranha mais do que ajuda. Alinha os dois ao padrão que o Mapa segue desde o
Prompt 15.

- **Uma chave só**: `inteligencia/lib/proposal-provenance.ts`
  (`SHOW_PROPOSAL_PROVENANCE = false`). `agent-trust-block.tsx` e
  `market-block.tsx` passam `provenance={flag ? ... : undefined}`, e `IntelBlock`
  /`IntelSubBlock` já sabiam omitir selo e moldura tracejada quando a prop falta.
  **Não apague o `ProvenanceBadge` nem os call sites** — reverter é trocar o
  `false` por `true`.
- **Saiu junto o que era só moldura**: a borda tracejada dos dois cards, a do
  mini-card "Benchmark do setor" (agora `portal-card-muted`, igual ao "Esta
  cotação") e a do bloco "Tendência da rota" (borda de linha cheia). Manter a
  moldura sem o selo seria a mesma distinção, só que sem legenda.
- **Os textos que existiam SÓ para declarar proveniência foram removidos como
  texto, não escondidos pelo flag.** `reliabilityFootnote` deixou de existir (sem
  a ressalva não sobrava conteúdo); o rodapé da Evidência foi reescrito e ficou
  com o que é factual — qual recorte da amostra foi usado e o que "ocorrência em
  aberto" quer dizer (`Postergado` e `Booking divergente`), que é o que liga a
  frase de conclusão aos badges da lista; o rodapé do Mercado guardou só "A
  tendência da rota é a mesma do Radar de Preços, calculada uma vez", que é
  transparência FUNCIONAL (o bloco termina em "Ver no Radar de Preços" e o
  cliente precisa saber que reencontra o mesmo número), não declaração de
  autenticidade.
- **ESCOPO: esses dois cards.** `ProvenanceBadge` segue vivo e em uso na
  Auditoria, no Mapa e no resto do portal, e `tracking_is_mock` (Meus Embarques)
  **não** foi tocado — aquele contrato é outro e continua obrigatório.
- **Tipografia subiu um degrau** no conteúdo dos dois (o mesmo ajuste do Prompt
  14, `portal-small` -> `portal-body`; as conclusões e os valores em destaque
  foram para `portal-h3`), porque sem os selos e sem os rótulos sobrava altura na
  altura igualada do grid. `AgentTrustBlock` ganhou `justify-center` como reforço
  para o caso em que ELE é o card mais baixo (cliente sem histórico, uma proposta
  só) — o Mercado já tinha. Medido a 1440px: 568/568px na COT-2026-0001 e
  539/539px no caso de rota fora do Radar, sem overflow horizontal.

#### Radar de Preços (`inteligencia/radar/` + `lib/price-radar.ts`)

Responde "cotar agora ou esperar?". Proposta do Victor Orsi (14/08/2026): frete
das rotas que o cliente mais usa, com alerta de flutuação, para ele cotar no
momento certo. O Vinicius pediu para modelar com dado simulado e validar o VALOR
com dois ou três clientes antes de puxar o Lake — a tela é essa validação, e por
isso é convincente de propósito.

**REAL:** quais rotas aparecem e com que frequência. **SIMULADO:** todo número em
dinheiro. **Sem selo de proveniência**, seguindo a filosofia vigente (dado
ilustrativo rico). Quem sustenta a honestidade é a nota de metodologia do rodapé,
que declara a janela e o critério de cada número — apague-a e a tela passa a
afirmar um feed de mercado que não existe. Os limiares citados no texto vêm das
constantes do lib, nunca digitados na página.

- **As rotas são as MESMAS do resto do portal**: `computePriceRadar` agrupa por
  `routePartsOf` (exportada de `shipment-dimensions.ts` justamente para isto), a
  mesma resolução que "Rotas com maiores desvios" e o Mapa usam. Uma segunda
  geografia faria a mesma carga ser "Shanghai → Santos" numa aba e outra coisa na
  outra. Quando `routePartsOf` cai no genérico "Brasil" (a cotação não nomeia um
  porto único), o radar adota o **mesmo** `DESTINATION_PORT` (Santos) que o Mapa
  já adota — frete é cotado porto a porto, e "Hamburgo → Brasil" não tem preço de
  lane.
- **Preço é da LANE, não do embarque**: derivá-lo do embarque faria a mesma rota
  mostrar preços diferentes conforme quantas cargas o cliente moveu nela. E a
  **média histórica é a âncora**; o preço atual sai dela pela variação, nunca o
  contrário — os três números são impressos lado a lado e o cliente refaz a conta
  de cabeça.
- **`MARKET_REGIMES` (frouxo / estável / pressionado)** gera os números. É a peça
  que mais se parece com o que o Lake devolveria: uma lane está em algum estado, e
  os números caem dentro dele. Sortear variação e tendência de forma independente
  produziria combinações inexistentes no mercado (preço 20% abaixo da média
  subindo 25% em duas semanas), e é também o que garante que a tela mostre as três
  cores sem ninguém chumbar "este card é verde".
- **`classifyPriceAlert` não conhece o regime** — recebe só números. O regime gera
  a entrada, a classificação é a regra de negócio, e quando o Lake existir sai o
  gerador e fica a regra. Precedência: ALTA vence tudo (patamar OU subida forte);
  OPORTUNIDADE exige abaixo da média **E** estável, porque um preço barato subindo
  12% está com a janela fechando e mandaria o cliente cotar tarde — o radar é
  sobre o momento, não só sobre o nível.
- **`unit` e `currency` viajam com o preço**: marítimo cota por contêiner e aéreo
  por quilo, e colapsar os dois num "preço" faria a comparação entre modais
  mentir.
- **CTA "Cotar agora"** monta a query em `quotationPrefillParams` e cai em
  `/portal/nova-cotacao`, que a lê e passa `initialValues` ao `ManualForm`
  (prop nova, opcional; a tela do analista não passa nada e segue idêntica). Só
  três campos — modal e os dois portos —, porque são os que a rota realmente
  conhece: chutar mercadoria ou prazo faria o cliente enviar uma cotação que não
  conferiu. A tela de destino mostra uma faixa dizendo de onde veio o
  preenchimento; sem ela, campos já preenchidos leem como resíduo de rascunho e o
  cliente apaga o que estava certo.
- **`QUOTATION_PORT_OPTION` é mapa explícito**, não busca por prefixo: a tabela de
  coordenadas fala português ("Gênova", "Nova York") e a do formulário fala
  UN/LOCODE em inglês ("Genova, Italy (ITGOA)"). O unit test confere cada valor
  contra `PORTS_*_OPTIONS` de verdade, então uma entrada errada quebra o teste em
  vez de abrir a cotação com o campo vazio — falha silenciosa é a pior espécie.
- **O bloco "Mercado" do detalhe da cotação mostra a tendência da rota
  (28/08/2026)**, e não recalcula nada para isso. Ele existia para preencher o
  vazio que sobrava ao lado da Confiabilidade (medido: 711px nos dois cards a
  1440px, com ~300px de branco no Mercado), e a regra que o mantém honesto é a
  de sempre — reusar, não reproduzir:
  - **`lib/quotation-radar-route.ts`** (puro, unit-testado) só TRADUZ: pega a
    rota como a cotação a nomeia (`quotationRouteParts`, extraída de
    `shipment-dimensions.ts` para as duas leituras compartilharem `originOf` /
    `destinationOf`), aplica a MESMA normalização do Radar
    (`normalizeRadarRoute`, que é o "Brasil" -> porto de chegada) e procura a
    chave na lista que `computePriceRadar` devolveu. Uma segunda construção de
    chave falharia em silêncio justamente no caso mais comum, o da cotação sem
    porto de destino nomeado.
  - **Cotação sem origem devolve `null`, sem hub ilustrativo.** Aquele fallback
    é do EMBARQUE (hash da referência) e uma cotação não tem embarque.
  - **A busca é contra a lista que a tela do Radar EXIBE**, `limit` incluído —
    mesma disciplina do alerta de preço da aba Alertas: o bloco termina em "Ver
    no Radar de Preços", e afirmar tendência de uma rota que a grade de lá não
    mostra entregaria o cliente numa tela sem o que ele acabou de ler.
  - **Rota fora do Radar não esconde o bloco**, e desde 28/08/2026 também não
    para na explicação: ele cai para **as cotações que o cliente já FECHOU
    naquela mesma rota** (`lib/route-quotation-history.ts`, puro e
    unit-testado). O preço que o próprio cliente pagou é a única referência
    honesta que este repositório tem para uma rota que o Radar ignora, e é dado
    real — referência, valor (`best_proposal.total_brl`, o mesmo campo do card
    "Esta cotação" e da Economia) e data de fechamento. Quatro regras:
    - **A rota casa pela MESMA chave normalizada** (`quotationRadarRoute`, sobre
      `quotationRouteParts` + `normalizeRadarRoute`) usada para procurar no
      Radar. Uma segunda forma de comparar rota erraria calada no caso mais
      comum — o destino não nomeado que vira "Brasil" e depois porto de chegada
      — e o bloco diria "sem histórico" para um cliente que tem cinco.
    - **Sem histórico na rota, a frase de ausência fica como estava.** A função
      devolve `null`, não lista vazia: não há o que preencher, e forçar conteúdo
      ali seria inventar referência de preço onde o cliente não tem nenhuma.
    - **Não há tendência, média nem comparação** sobre essas linhas. Duas
      cotações do próprio cliente em meses diferentes não são série de preço de
      mercado; virar seta de tendência seria fabricar a leitura que o Radar
      existe para dar. Por isso o título do bloco muda para "Seu histórico nesta
      rota" neste ramo — "Tendência da rota" com fechamentos embaixo prometeria
      o que as linhas não entregam.
    - **O desenho é o da lista da Evidência** (mesma promessa de leitura, do
      outro lado da tela), com o VALOR à direita no lugar do badge de estado:
      todas as linhas são FECHADA por construção e um badge idêntico em todas
      seria ruído. Corte em `ROUTE_HISTORY_WINDOW = 3`, declarado na frase
      quando existe ("Abaixo, as 3 mais recentes"), nunca em silêncio.
    - **O seed não exercita este ramo sozinho**: só há duas cotações FECHADA
      (COT-2026-0001 e 0004), em rotas diferentes uma da outra e ambas dentro do
      Radar. Quem cobre a lacuna é
      `backend/scripts/topup_route_history_demo.py`, que cria duas FECHADAS em
      Izmir → Santos (a rota da COT-2026-0009, fora do Radar). Depois de rodá-lo,
      a lista aparece na COT-2026-0009 (plural, duas linhas) e nas próprias
      novas, que se enxergam uma à outra (singular).
  - **O desenho é o mesmo**: `components/price-trend.tsx` (`PriceAlertBadge`,
    `PriceTrendLine`, `PRICE_ALERT_CLASS`) saiu de dentro de `radar/page.tsx` e
    agora serve as duas telas. Duas paletas para a mesma classificação fariam
    "Alta significativa" mudar de cor conforme a tela.
  - O grid do par Confiabilidade × Mercado **não mudou** (segue sem
    `items-start`, com `h-full` no Mercado): medido depois, 732px nos dois a
    1280px e 654px a 1920px, sem overflow horizontal de 390 a 1920.
- **O CTA deixa rastro de origem (18/08/2026).** O Radar existe para validar uma
  proposta de produto com dois ou três clientes; validar exige contar "quantas
  cotações saíram daqui?", e até então o clique não deixava marca nenhuma. Agora
  a query leva `origem=radar_precos` (`RADAR_ORIGIN`/`ORIGIN_PARAM`), a Nova
  Cotação a lê com `radarOriginFields` — a outra ponta, pura e testada contra a
  query que o CTA escreve, porque um nome de parâmetro divergindo faria o rastro
  sumir em silêncio — e manda `portal_origin` + `portal_origin_route` no POST.
  Três decisões que não podem afrouxar:
  - **`portal_origin`, não `origin`**: `origin` já é campo de cotação (o local de
    coleta);
  - **a origem é lida SEPARADA do pré-preenchimento**: porto que o formulário não
    conhece deixa o campo em branco, mas o clique continua tendo vindo do Radar e
    continua contando;
  - **é dimensão A MAIS que a tag "portal"**, nunca no lugar dela. O backend
    grava num log próprio (`backend/app/quotation_origin.py`) e o card do Kanban
    do analista acende um ícone de radar AO LADO da tag "Portal"
    (`created_from_radar` em `KanbanCard`) — trocar uma marca pela outra tiraria
    a cotação de todo filtro de portal que a Grazi e a Duda já usam.

### Home (`/portal/home/`) — a landing do portal

Desenho validado com Victor Orsi e Vinicius (Claude Design). Landing pós-login;
`/portal` é um `redirect()` para cá. Revisada em 03/09/2026 para bater com o
mockup aprovado — as três mudanças abaixo são de FIDELIDADE, não de opinião.

**1. O bloco navy é BANNER INFORMATIVO PURO** (`components/home-banner.tsx`):
saudação, frase dominante e os chips do farol à direita. **Sem nenhuma função de
navegação** — não há link ali, nem discreto.

**A NAVEGAÇÃO VIVE SÓ NA SIDEBAR**, e a Home não é exceção de rota: ela renderiza
`PortalSidebar` como qualquer outra tela, e o hamburguer mobile continua onde
sempre esteve. Duas tentativas foram feitas e revertidas em 03/09/2026 — uma
fileira de abas dentro do navy, e a sidebar escondida nesta rota. As duas
criavam dois lugares para ir ao mesmo lugar, o que dá ao cliente duas respostas
para "onde eu clico?". **Não reintroduza navegação neste bloco.**

> **20/10/2026 (revisão do Vitor):** os cinco chips de indicador do banner viraram
> links para a lista de Embarques já recortada (`shipmentIndicatorHref`). Isso
> NÃO é a navegação de volta: o chip leva só à resposta do próprio número. Abas,
> atalhos de módulo e links genéricos continuam proibidos aqui. Ver a seção
> "Ajustes do Vitor" no fim deste arquivo.

**2. A Home mostra UMA ação, não a fila.** `components/urgent-action-card.tsx`,
fundo rosa claro (`bg-primary/5`, a única superfície assim no portal) e botão
primário. A tela tinha a fila inteira e isso derrotava o propósito dela — 18
linhas empilhadas não respondem "o que depende de mim?", adiam a resposta. A fila
continua completa, na Visão Geral, e a linha abaixo do card conta quantas ficaram
("Mais N ações aguardam você — organizadas por módulo na Visão Geral").

- **O "mais urgente" é `collectHomeActions[0]`, e ele É o de prazo mais
  próximo** — aritmética da fila, não sorte de ordenação: só ações de `proposta`
  carregam prazo (a validade da proposta vencedora; nada em `step-insights` data
  um gatilho de embarque) e `proposta` é a categoria de menor peso em
  `KIND_WEIGHT`. Toda ação com prazo precede toda ação sem prazo, e entre elas a
  ordem é por `daysLeft` crescente. Reordenar por prazo daria a mesma lista e
  criaria uma segunda definição de urgência para divergir da primeira; há teste
  travando a propriedade.
- **"Atalhos"** (`components/home-shortcuts.tsx`) são TRÊS pills NEUTRAS — Nova
  cotação, Meus embarques, Cotações aprovadas —, não botões rosa: são navegação,
  e um segundo rosa disputaria o clique com o card acima. Havia um quarto,
  "Documentos", renderizado inerte porque não existe rota de documentos no portal
  (eles vivem dentro do detalhe de cada embarque, sem endpoint agregado). **Ele
  saiu**: afordância desabilitada ainda é promessa, e o portal não expõe caminho
  para tela que não existe. Quando a rota existir, o pill volta — com `href`.

**3. O card "Economia Gerada" saiu.** A Home responde "o que precisa de mim
hoje"; economia é pergunta de Inteligência, que já tem duas telas para ela.
`SavingsCard` e `illustrative-kpis` continuam no repositório e em uso lá — o que
saiu foi o consumo nesta tela.

**Atualização 02/10/2026: o farol SAIU do banner.** No lugar dele, os cinco indicadores da fonte única (`embarques/lib/shipment-indicators.ts`), só leitura; `_shared/semaforo-chips.tsx` foi apagado. O parágrafo abaixo é histórico.

**O farol mudou de LUGAR, não de conta.** As três contagens continuam saindo de
`countBySemaforo` + `SEMAFORO_LABELS` (a mesma fonte do "Visão do todo" da aba
Mapa); o que mudou é que elas são chips no canto superior direito do bloco navy,
via `_shared/semaforo-chips.tsx`. `StatusBeaconCard` e `ActionList` foram
REMOVIDOS, não esvaziados.

**SEM ENDPOINT NOVO E SEM CÁLCULO NOVO.** Tudo sai de `/portal/quotations` e
`/portal/shipments`, as duas chaves SWR que o resto do portal já usa
(deduplicadas, não é fetch a mais):

| Bloco | Fonte reusada | Onde a mesma fonte já aparece |
|---|---|---|
| Farol (chips no navy) | `countBySemaforo` + `SEMAFORO_LABELS` (`types/portal-shipment.ts`) | "Visão do todo" da aba Mapa, e o farol da Visão Geral |
| Sua ação mais urgente | `collectHomeActions` (`home/lib/home-actions.ts`), que RODA a pipeline do detalhe do embarque | faixa de Ação Necessária da timeline, e a coluna 1 da Visão Geral |

A Home é ponto de COMPOSIÇÃO, como `embarques/[id]/page.tsx`: uma leitura de
relógio por render (`now`), compartilhada pela saudação do cabeçalho e pelos
prazos das ações — duas chamadas a `new Date()` cairiam em dias diferentes na
virada da meia-noite e "Expira hoje" discordaria do prazo que a fila ordenou.

#### Banner navy (`home/components/home-banner.tsx`)

- **Navy `#2C2D65` (`brand-navy`) emoldura, nunca convida a clicar** — e aqui
  isso é literal, porque não há o que clicar. Rosa (`primary`) continua sendo a
  única cor de ação da Home, e aparece uma vez só: no CTA do card "Sua ação mais
  urgente".
- **É full-bleed** (margens negativas cancelando o `p-6 md:p-8` de
  `portal/layout.tsx`) porque é uma FAIXA no topo da área de conteúdo, não um
  card sobre o canvas. Recuado, viraria mais um cartão entre outros e perderia o
  papel de cabeçalho da tela.
- **O banner não conta nada**: `counts` chega pronto.
- **`_shared/semaforo-chips.tsx` é um desenho só** para as duas telas de entrada
  (`variant="navy"` na Home, `light` na Visão Geral). As bolinhas não mudam de
  cor com o fundo: são semáforo, e semáforo não negocia com o plano de fundo.

#### `lib/home-actions.ts` — a fila do que depende do cliente

Puro e unit-testado (`home-actions.test.ts`, 17 checagens). **Não descobre nada:**
roda `buildTimelineSteps` -> `buildShipmentDocuments` -> `pendingClientDocuments`
-> `buildStepInsights`, na mesma ordem da tela de detalhe, e coleta os gatilhos
com `status === 'pendente'`. Uma segunda regra de "o que está pendente"
divergiria da faixa de Ação Necessária na primeira mudança de qualquer uma das
duas, e a Home pediria um documento que o embarque mostra como entregue.

- **Duas fontes, não uma.** O embarque dá `documento` e `booking`; a COTAÇÃO dá
  `proposta` e `dados`, via `PORTAL_CLIENT_ACTION_BUCKETS` — os mesmos dois
  baldes do "X aguardando sua ação" do Funil. O "prazo pra confirmar" do desenho
  só pode vir daí: **nada em `step-insights` data um gatilho**, o embarque não
  tem prazo a cobrar do cliente.
- **`buscando_propostas` NÃO entra na fila** (há teste). Lá a bola está com o
  agente; ele é o rodapé, complemento das ações, não uma sexta linha.
- **`applyLocalDocumentActions` não entra**: aquilo projeta o que o cliente
  clicou na sessão da tela de detalhe, e a Home descreve o que o backend sabe.
- **O prazo viaja como DATA CRUA (`deadline`) + dias (`daysLeft`)**: quem redige
  é o `daysUntil` de `lib/portal-formatters`, o mesmo do card do Funil, para
  "Expira hoje" ser a mesma frase nos dois lugares; `daysLeft` existe só para a
  ordenação ser determinística sem depender do relógio de quem formata.
- **Ordem**: categoria (proposta -> booking -> documento -> dados, por quanto
  cada uma trava se ficar parada), depois prazo mais curto, depois id — o
  desempate por id é só estabilidade entre renders, não significa nada.
- **O corte é declarado.** `HOME_ACTION_LIMIT = 5`, e o retorno traz `total`; a
  tela imprime "Mostrando 5 de 13 pendências" com atalho. Truncar em silêncio
  leria como "é só isso".
- **`REAL_STEPS` entra por argumento** (o módulo roda no runner do Node, que não
  resolve o alias `@/`) — mesmo contrato de `buildTimelineSteps`.
- **Jargão explicado inline**: "booking — a reserva de espaço no navio". `title`
  e `ctaLabel` vêm de `StepAction` sem reescrita; a DESCRIÇÃO de uma linha é da
  Home, porque os textos de `step-insights` são de uma faixa com o embarque em
  volta e estão travados palavra por palavra em `step-insights.test.ts`.

### Central de trabalho (`/portal/visao-geral/`) — Meu dia e Operação

Nome aprovado por Vinicius em 13/09; URL preservada. A página incorpora a demonstração em `public/prototypes/centrix-visao-geral` com o layout/menu original.
**Desde 02/10/2026 (Foco, fim deste arquivo): Meu dia = frase + "Fazer agora" + "Aguardando retorno" recolhido; Operação = faixa escura única + "Onde intervir" (máx. 4) + feed Atualizações + fila recolhida. O texto a seguir é histórico.** Meu dia reúne ações, retornos com compromisso/último contato explícitos e mudanças relevantes; atualizações informativas/já vistas ficam recolhidas. Operação abre com panorama visual da carteira por frente, intervenções, agenda de compromissos/previsões e distribuição de trabalho. `operation.js` deriva o panorama dos mesmos registros e pendências de `work.js`; a fila fica recolhida e abre filtrada pelos indicadores. Minha carteira recorta pelo responsável do registro e mostra dependências dos retornos; múltiplos responsáveis mostram distribuição por pessoa. Registros/lotes não são pedidos únicos; falta de pendência não confirma normalidade; marcos realizados não entram como previsões futuras. `lib/work-queue.test.cjs` e `lib/operation-panorama.test.cjs` verificam contagem, agenda, recortes e limites de estado.
Solicitar atualização prepara rascunho local revisável. Salvar não envia, não registra contato e não encerra espera. Campos sem fonte permanecem não informados; ausência de prazo nunca significa atraso. Leitura e revisão de impacto têm efeitos distintos; revisão vale para a previsão específica, e nova data reabre a revisão. Nenhum endpoint/Inova/ShipsGo integrado nesta demo.
A implementação anterior de `lib/control-tower.ts` e seus testes continuam disponíveis, mas não alimentam esta página demonstrativa. Demais módulos preservados.


### Minhas Cotações — Funil, Histórico, Aprovadas e Reprovadas (`/portal/cotacoes/`)

**Desde 08/12/2026 a Home de Cotação abre em "Visão geral"** (desenho "A3 ·
Resolver na home"; foi "Meu dia" no PR #41) e as abas são, nesta ordem:
**Visão geral** (padrão, slug `visao-geral`) · **Kanban** (o Funil de sempre;
slug `funil`) · Aprovadas · Histórico. A aba sai de `resolveCotacoesTab`
(`lib/overview-model.ts`, puro e testado): sem `tab` abre a Visão geral, e
`?tab=meu-dia` também (link antigo); `?tab=funil` e `?destaque=<id>` abrem o
Kanban; `fechadas`/`negadas` seguem no Histórico. **O "Meu dia" da Central de
trabalho (`/portal/visao-geral`) é outra tela e não mudou.**

**Visual fiel ao A3 desde 09/12/2026** (o PR #43 tinha a lógica, não o
desenho). Duas colunas a partir de `xl` (principal + 380px com "Avisos de
cotação"; abaixo de `xl`, uma coluna com os avisos no fim); uma caixa por seção,
itens como LINHAS separadas por `portal-divider` (nada de card dentro de card,
exceto os cenários, que ficam numa faixa como no desenho); linha em três colunas
(identidade | recomendada e preço 19px | validade e ação). Cabeçalho da PÁGINA
(todas as abas): título, "N cotações no total.", "Atualizar" (contorno) e
"Solicitar nova cotação" (o único laranja cheio); as ações das linhas são
`BTN_SOFT` (contorno laranja, placa clara). **Fontes do portal** (Source Sans
no texto, New Black nos títulos via `.qh-title`): o desenho usa Inter e Space
Grotesk, mas a fonte não pode mudar quando o cliente troca de aba. Abaixo de
480px a busca diz "Buscar cotação ou pedido". Apoio em cinza `portal-ink-2` (token novo:
`portal-neutral` é lilás). O filtro de empresa mora na página porque o total o
segue. Busca acha também produto e exportador; "Filtros" = modal
(`matchesModal`). Barra de "agentes responderam" = `answeredRatio` (sem
convidados, sem barra); validade no cabeçalho dos cenários =
`scenariosValidity`. Nada disso mudou quais cotações aparecem em cada seção.
**Chips de etapa** (abaixo da busca, `role="tablist"`): Em cotação · Para
aprovar · Aprovadas · 30 dias escolhem QUAL seção a coluna principal mostra, uma
por vez. Faixa do CNPJ e Avisos ficam sempre. Números = tamanho das seções, já
filtradas por empresa, busca e modal; "N prontas para comparar" = `readyCount`
(o limite do aviso). Chip ativo: `pickOverviewStage` (testado): clicado nesta
visita > guardado no navegador, SE a seção tiver item > "Para aprovar" com item
> primeiro com item > "Para aprovar". Guardado em
`OVERVIEW_STAGE_STORAGE_KEY`, com try/catch. No celular a fileira rola dentro
dela mesma.

Regras em `lib/overview-model.ts`; o componente (`components/overview-tab.tsx`)
só desenha. Tudo sobre os baldes JÁ realocados pela V2 (`relocateBucketsV2`, o
mesmo do Kanban), por isso os números batem com as colunas:

- **Topo**: "N cotações no total" (`overviewTotal`: ids distintos + rascunhos
  locais; segue o filtro de empresa como os blocos, e aí rascunho local, sem
  empresa, não conta; a busca não recorta o total),
  "Atualizar" (revalida cotações e embarques), a busca (`matchesOverviewSearch`:
  número da cotação ou do PO, sem separador; termo só com dígitos curto compara
  o número inteiro; texto acha também produto e exportador) e o filtro de
  empresa, só para cliente com mais de um CNPJ.
- **Empresa / CNPJ é DEMONSTRAÇÃO** (`_shared/demo/client-companies.ts`): o
  payload não tem empresa importadora em lugar nenhum. Duas unidades fictícias do
  "Cliente Demo", **sem número de CNPJ** (repo público). A empresa de cada
  cotação é a salva na faixa (store `quotation-importer`), nenhuma em
  AGUARDANDO_DADOS, e as demais por paridade do número (ilustrativo e estável).
  O Funil não tinha filtro de empresa para reaproveitar.
- **Faixa "falta o CNPJ do importador"**: uma por cotação em `aguardando_dados`
  sem empresa. "Salvar" grava só no store local, a cotação NÃO muda de coluna, e
  a própria faixa diz que é simulado. Fica na tela como confirmação ("CNPJ
  salvo · Pedido … segue para os agentes" + "Ver pedido completo") até sair.
- **"N aguardam a sua aprovação"** (`aguardando_aprovacao` sem
  `APROVADA_PELO_CLIENTE`). Cotações com o MESMO PO viram um cartão "N cenários"
  (`groupScenarios`, PO normalizado); máx. 3 cartões + "Ver as N cotações".
  Recomendada e menor custo saem de `decisionSummary`, que só LÊ
  `pickRecommendation` + `buildComparisonMap`: nenhuma regra de preço aqui. As
  propostas são as do detalhe (`useMyQuotation`, as ilustrativas da V2 e só as
  liberadas). "Aprovar esta" -> Confirmar/Cancelar -> "Aprovada", pelas MESMAS
  portas do detalhe (`approveProposal` ou a aprovação ilustrativa). Aprovar um
  cenário NÃO fecha o outro: ele continua aberto no backend e no Kanban.
  Validade "Vence hoje/amanhã" destacada (`validityBadge`).
- **"N aguardam propostas"** (`buscando_propostas`): "R de C agentes
  responderam" (C = agentes do RFQ; sem lista, os agentes ativos do cliente) e
  "Pronta para comparar" com propostas válidas >= o limite do aviso "Comparativo
  pronto" (mínimo 2). "Configurar avisos" rola até o bloco Avisos de cotação.
- **"N aprovadas nos últimos 30 dias"**: preço da aprovada, chegada na fábrica
  (`approvedArrival` = `arrivalDate` do mapa, base prontidão ou dia da
  aprovação) e status do embarque (`shipmentStatus`, sobre `estado`).
- **Sem bloco de rotas nem de histórico de fretes** (o desenho tinha; fora do
  escopo). **Avisos de cotação** iguais ao #41 (`quotation-notices`, só neste
  navegador, "Mais preferências").
- Fixtures offline da demonstração (08/12/2026): exportador, modal e contêiner
  em 16/17/18, a COT-2026-0017 com validade de 1 dia, a 0018 com propostas, a
  **0021** (cenário aéreo do PO da 0016) e a **0022** (cotando, sem proposta).
  `offline-backend.test.ts` conta 22.

Quatro abas, nesta ordem (até 08/12/2026; ver acima). **Funil** = cotação em andamento; **Histórico** =
cotação fechada, só leitura. Nenhuma coluna de cotação fechada no kanban, nenhum
número repetido entre topo e colunas.

**Aprovadas** (FECHADA) e **Reprovadas** (DECLINADA + CANCELADO) são **recortes** do
Histórico, não telas novas: renderizam o MESMO `HistoryTab`, com a prop
`outcomes` fixando o escopo. Três regras:

- O Histórico continua mostrando as três situações juntas — as abas focadas são
  atalho, não substituição. Não remova a aba nem o seletor "Situação" dela.
- Numa aba com `outcomes`, o seletor "Situação" **some**. Dois controles capazes
  de discordar deixariam a aba "Aprovadas" mostrar uma cotação cancelada.
- Nada é duplicado: a expansão "Conferência de dados", o `useAuditPreviews` e o
  modal de documentos são os mesmos, então uma mudança de layout de linha cai
  nas três abas de uma vez.
- Os rótulos mudaram em 26/08/2026 ("Fechadas" -> **Aprovadas**, "Negadas" ->
  **Reprovadas**), alinhando com "cotação aprovada" da timeline do embarque. Foi
  troca de COPY: os slugs de deep link (`?tab=fechadas`, `?tab=negadas`), os
  estados (`FECHADA`/`DECLINADA`/`CANCELADO`), filtros e contagens continuam
  iguais. O Kanban do analista (`app/cotacao/`, `app/inbox/`) **não** acompanha:
  lá "Fechada"/"Declinada" seguem sendo o vocabulário da camada interna.
- Na mesma data o vocabulário foi unificado em TODA a Camada 3, não só nas abas:
  o verbo virou **"Reprovar"** (botao, dialogo e toast de
  `cotacao/[id]/components/decline-dialog.tsx`), o estado virou **"Cotação
  reprovada"** (banner, timeline e cabecalho da tabela de propostas) e a
  Inteligência trocou "Recusadas" por "Reprovadas" (donut do Performance e os
  captions de taxa de aprovação das duas telas). A regra para copy nova: o
  cliente vê **aprovar/reprovar**, nunca "recusar" nem "negar". Nomes de código
  (`DECLINADA`, `decline_reason`, `PORTAL_DECLINE_REASONS`, `decline-dialog`)
  continuam em inglês e não acompanham — são contrato com o backend copiado do
  Centrix.

- **Funil** (`components/funnel-tab.tsx`): um único número dominante —
  "X cotações aguardando sua ação" = soma de `PORTAL_CLIENT_ACTION_BUCKETS`
  (`aguardando_aprovacao` + `aguardando_dados`, definido em `types/portal.ts`) —
  com "de N ativas no funil · M já resolvidas no Histórico" em texto secundário.
  As contagens por etapa já estão nas colunas; **não** reintroduza tiles de KPI
  nem cards de atalho por bucket (havia cinco tiles + dois cards dizendo o mesmo
  que o kanban).
  A linha secundária dizia "N no total · N ativas" até 26/08/2026 e os três
  números não declaravam a própria relação. Eles nunca foram três recortes
  independentes: `needsAction` é **subconjunto** de `activeCount` (2 das 3
  colunas), e `data.total` — que é `len(quotations)` no handler, TUDO, sem
  exclusão nenhuma — é `activeCount` **+** o Histórico. O texto passou a nomear
  as duas relações e o total saiu da tela por ser derivável; a composição de cada
  número está documentada no comentário de bloco do próprio `funnel-tab.tsx`,
  que é onde alguém vai procurar. Se um número novo entrar nessa linha, ele
  precisa dizer de que conjunto sai.
  A coluna "Preencher detalhes" (`aguardando_dados`) só renderiza quando tem
  cotação: coluna vazia lê como pendência permanente. O seed do protótipo
  popula as **três** colunas de propósito (`scripts/seed_prototype.py`, q7-q9,
  com asserção no e2e) — sem isso a demo mostrava só duas e a etapa sumia.
- **Histórico** (`components/history-tab.tsx` + `history-item.tsx`): lista, nunca
  kanban — nada aqui se move nem pode ser aprovado/reprovado. Filtra por situação
  e por período de fechamento, ordena por data de fechamento desc.
- **Toolbar** (`components/portal-filters.tsx`): busca só como ícone de lupa
  (`PortalSearchInput`) + `Filtros` num popover compacto (`PortalFiltersMenu`).
  `applyPortalFilters` continua sendo a única implementação do filtro — a busca
  por referência/produto entra nela como `query`.
- **Largura das colunas** (`components/kanban-column.tsx`): elástica
  (`flex-1`, base 0), entre `min-w-80` e `max-w-[34rem]`. O piso é legibilidade
  do card e é ele que devolve a rolagem horizontal do TRILHO (nunca da página)
  em tela estreita; o teto existe porque o card tem linhas em `justify-between`
  que viram vão interno se a coluna esticar sem limite. Medido: **3 × 363px
  preenchendo os 1120px do container a 1440px** e **3 × 523px preenchendo os
  1600px a 1920px** (sem sobra à direita nas duas), e trilho rolando a 1280px com
  as colunas no piso de 320px. Não volte para largura fixa (`w-80`): era ela que
  deixava o vão à direita em tela larga.
- **Labels do kanban** (`PORTAL_BUCKET_LABELS`): "Preencher detalhes",
  "Aguardando agentes", "Escolha sua proposta" — sempre na perspectiva do
  cliente. É o único lugar onde se renomeia etapa; não escreva label solto na
  coluna.
- **Data de fechamento**: `resolveClosedAt(q)` (`lib/portal-state.ts`) —
  `closed_at` (FECHADA) → `declined_at` (DECLINADA) → `updated_at` →
  `created_at`. CANCELADO não grava nenhum dos dois no state machine, daí o
  fallback. Os dois campos foram adicionados ao serializer do portal
  (`shared/portal_helpers.py` no backend).

### Conferência de dados da cotação (aba Histórico) e `/portal/auditoria`

O comparativo **valor cotado × valor de fechamento** com badge de divergência é
conferência da própria cotação, **não** o produto de Auditoria de Frete/Fatura.
Por isso ele mora dentro do item de cotação fechada no Histórico (expansão
"Conferência de dados: sem divergência / divergência encontrada"), junto do envio
de documentação (`components/audit-document-modal.tsx`) e do status da jornada
(`lib/audit-journey.ts`). `AuditResult` vive em `app/portal/_shared/` porque é
compartilhado com `AuditPreviewSection` no detalhe da cotação.

Usa `useAuditPreviews(ids)` (`hooks/use-portal-audit-preview.ts`), fan-out do
**mesmo** endpoint por cotação `GET /portal/quotations/{id}/audit-preview` sobre
cada FECHADA — um GET por id, cada um com `try/catch` para um 409 isolado
(fechada sem proposta vencedora) virar `null` naquele item ("conferência
indisponível") em vez de derrubar o lote. Chave SWR
`['portal-audit-previews', ...ids]` sobre **todas** as fechadas, não as
filtradas, para filtrar não refazer fetch. **Sem endpoint novo:** os números
batem exatamente com o detalhe de cada cotação.

Honestidade: só `quoted_value_brl` é real (proposta aprovada); `valor estimado`,
`diferença` e `divergência` são os campos `mock_*` fabricados deterministicamente
no backend (`app/audit_preview.py`), então a expansão inteira fica na moldura
tracejada com o selo `preview`.

### Auditoria (`/portal/auditoria/`) — três camadas, tela inteira conceitual

Planejado (cotação) × realizado (NF final), depois que o embarque chega. **Não**
traga para cá o comparativo cotado × fechamento da cotação — é outro produto (ver
seção acima).

| Camada | Onde | O que é |
|---|---|---|
| 1 — Conciliação determinística | `components/conciliation-list.tsx` (resumo) → `conciliation-table.tsx` (detalhe) + `lib/conciliation.ts` | Lista compacta por embarque (referência · rota · badge de desfecho · "Ver detalhe") que abre a tabela Item · Planejado · Realizado · Diferença · Bate/Diverge |
| 2 — Árvore de decisão | `evaluateLine` em `lib/conciliation.ts` | `if/else` sobre `DIVERGENCE_THRESHOLD_PCT` (5%, espelha `app/audit_preview.py`) → "Sugerimos contestar" quando a diferença é **para cima**. **Não é IA** |
| 3 — Rascunho de contestação | `components/dispute-draft-modal.tsx` + `lib/dispute-draft.ts` | Para/Assunto/corpo por **template determinístico** (interpolação de string). Editar · Anexar · Enviar |

A tela inteira é conceitual (banner de topo + badge `preview`) por **limitação de
schema**, não por escopo — e é isso que a mantém honesta:

- **Gatilho inexistente**: `EmbarqueState`
  (`shared/database/models/shipment/enums.py`) termina em `embarcado`
  (=partida). Não há estado de chegada confirmada nem data de chegada
  (`Processo.datas` fica NULL), então o card "Quando a auditoria dispara" mostra
  **0 embarques elegíveis** com badge `pending`. Não apelide `embarcado` de
  chegada.
- **Realizado inexistente**: não há model de NF/fatura/invoice no schema.

Por isso os embarques da tabela são **exemplos fictícios** (`CONCILIATION_EXAMPLES`,
prefixo `EXEMPLO-`), nunca a referência de um embarque real do cliente com
números fabricados pendurados. Quando o Tracking marcar a chegada e a NF final
entrar no schema, muda só a **fonte** das linhas — conciliação, árvore de decisão
e template seguem válidos.

Os cinco exemplos existem para cobrir **todos** os desfechos de `evaluateLine`,
não para encher a tela: fechamento limpo (0002), diferença real abaixo do limite
(0004 → "Bate" apesar de ≠ 0), divergência para baixo (0005 → "Diverge" **sem**
botão de contestar) e divergência para cima (0001, 0003 → "Sugerimos contestar").
Ao mexer nos números, mantenha os quatro casos representados — sem 0004 e 0005 a
tela não mostra a diferença entre "diferente" e "contestável".

O modal **não envia** nada (não há destinatário nem serviço de contestação): o
botão Enviar encerra dizendo exatamente isso, e anexo fica local. Não troque por
uma confirmação que sugira envio.

**"Causas mais comuns de divergência"** (`components/divergence-causes-block.tsx`
+ `computeDivergenceCauses` em `lib/conciliation.ts`, unit-testada) abre a
Camada 1, acima da lista. Responde o que a lista não responde: a lista diz QUAIS
embarques divergiram, a barra diz O QUE costuma divergir — a diferença entre
conferir um fechamento e negociar a próxima cotação. Três regras:

- **Denominador = linhas divergentes, não embarques.** As fatias somam 100% e as
  barras são comparáveis entre si. Contar embarques faria um embarque com três
  itens divergentes valer o mesmo que um com um só.
- **A função não conhece os itens.** Nada nela cita "Frete/THC/Prazo" nem
  `CONCILIATION_EXAMPLES`: recebe os exemplos por argumento e reusa
  `evaluateLine`. Quando a fonte virar NF final, troca-se o argumento e item novo
  ("Sobrestadia") entra sozinho no ranking.
- **Selo `preview`, não `pending`**, e a nota de rodapé explica: o cálculo é real,
  o volume é ilustrativo, porque roda sobre os exemplos EXEMPLO-. Mesma categoria
  do que ela resume — vira `real` junto com a lista, sem tocar no cálculo.

A Camada 1 é **resumo → detalhe**, o mesmo padrão de Meus Embarques > Lista: a
lista compacta responde "algum embarque divergiu?" e o "Ver detalhe" abre a
tabela item a item de UM embarque. As cinco tabelas já ficaram abertas ao mesmo
tempo e a leitura de desfecho sumia atrás de ~20 linhas de item — não volte
àquilo. O badge de desfecho é `components/divergence-badge.tsx`, **um só**
componente para a lista e o cabeçalho do detalhe: dois desenhos independentes
poderiam discordar sobre a mesma contagem. Nada disso muda o status conceitual —
banner "Conceitual" e selos `preview` seguem intactos.

### Minhas Preferências (`/portal/preferencias/`) — três abas

A área de conta do portal, e desde 26/08/2026 o único item de configuração da
sidebar. Três abas, no padrão de `inteligencia/layout.tsx` (faixa de links
`border-b`, item ativo por `pathname === href`) — **não invente um terceiro
padrão de navegação**:

| Aba | Rota | Arquivo |
|---|---|---|
| Perfil e notificações | `/portal/preferencias` | `preferencias/page.tsx` |
| Meus Exportadores | `/portal/preferencias/exportadores` | `preferencias/exportadores/page.tsx` |
| Meus Agentes | `/portal/preferencias/agentes` | `preferencias/agentes/page.tsx` |

- **As duas últimas eram itens de primeiro nível da sidebar** e desceram para cá
  porque são telas de CADASTRO/CONFIGURAÇÃO — no nível de cima se misturavam com
  as operacionais. Nada do conteúdo mudou na mudança: cada página continua com o
  próprio `PagePortalHeader`, como as abas de Inteligência fazem.
- **As rotas antigas continuam existindo como redirect** (`portal/exportadores/`
  e `portal/agentes/` viraram `page.tsx` de uma linha com `redirect()`, mesmo
  padrão de `inteligencia/page.tsx`). São para links diretos e favoritos; não as
  remova sem saber que ninguém mais chega por ali.
- **Exportador e agente são papéis distintos** e ficam lado a lado de propósito:
  o exportador fabrica e embarca a carga, o agente move o frete. Foi por
  confundir os dois que o dashboard de Inteligência deixou de se chamar
  "Fornecedores".

`preferencias/exportadores/page.tsx` — os exportadores que o próprio cliente
cadastra (`useMyExporters()`), disponíveis para vincular numa nova cotação. É a
única tela de cadastro de verdade do portal: agente o cliente só seleciona.

`preferencias/agentes/page.tsx` — os agentes que a Freitas pré-aprovou, via `useMyAgents()`
(`hooks/use-portal-agents.ts` → `GET /portal/agents`). Três regras:

- **O cliente não cadastra agente**, seleciona entre os pré-aprovados. O CTA
  "Solicitar novo agente" (`preferencias/agentes/components/request-agent-modal.tsx`)
  é PEDIDO: não existe fila de avaliação neste repo, então o botão de envio
  encerra dizendo que nada foi enviado — mesmo contrato do `dispute-draft-modal`
  da Auditoria.
- **O toggle ativo/pausado não é decorativo**: `setAgentActive` grava em
  `PUT /portal/preferences` e o backend (`app/agent_pause.py`) tira o agente
  pausado da montagem da RFQ. Vale para as **próximas** cotações — RFQ já
  montada não perde a seleção que o cliente fez antes.
- **O indicador de plano mostra o número real de ativos e só o LIMITE leva o
  selo** `pending`: `plan_limit`/`plan_name` vêm sempre nulos porque não há
  modelo de planos no schema. Não faça fallback para uma constante ("10", "Plano
  Free") — seria o único número inventado da tela.

`preferencias/page.tsx` — dois blocos com estatutos diferentes, e a tela mostra
isso:

- **Notificações** (sem selo, real): as mesmas quatro chaves da aba Alertas,
  lidas de `_shared/alert-type-preferences.ts`. Esse módulo é a **única**
  implementação da leitura/escrita da preferência; as duas telas o usam, porque
  duas cópias divergiriam no primeiro tipo novo de alerta e o cliente veria um
  switch ligado numa tela e desligado na outra. Continua em localStorage: o feed
  é montado no frontend e não há disparo de e-mail/push por trás.
- **Perfil de operação (DNA)** (moldura tracejada + selo `preview` no bloco
  inteiro): as escolhas são gravadas de verdade (migração 094), mas ainda não
  realimentam a cotação. É a **única** vez no portal em que `preview` não marca
  número fabricado — marca um bloco funcional cujo efeito a jusante não existe.
  O parágrafo do bloco é quem sustenta o selo; não o apague ao mexer no layout.
  Contatos internos, acordos comerciais e restrições contratuais **não** entram
  aqui (o backend nem aceita esses campos).
- "Agentes bloqueados" é a **mesma lista** do toggle de Meus Agentes (uma coluna
  só) e por isso leva selo `real` próprio dentro do bloco `preview`: bloquear
  ali tem efeito imediato na RFQ, e não pode parecer ensaio.

`preferencias/lib/operation-options.ts` guarda as opções de porto e incoterm.
São listas de **conveniência**, não catálogo — o backend grava texto livre e não
valida contra elas. Acrescentar item é seguro; remover um que algum cliente já
salvou some com o valor da tela (o dado continua no banco).

### Comparativo de propostas (`/portal/cotacoes/comparativo/`) — 06/10/2026

Rota nativa, só fixture (duas cotações fictícias em `lib/fixtures.ts`, `COT-DEMO-0417` e `COT-DEMO-0388`), sem API e sem tocar no detalhe real `/portal/cotacao/[id]`. Estado na URL: `?cotacao=&aba=mapa|recomendacao|historico&ordem=preco|prazo`. A tela só renderiza no cliente (`dynamic(..., { ssr: false })`), porque validade e chegada são relativas ao DIA de quem abre e servidor (UTC) e navegador (BRT) discordam à noite.

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Totais, selos factuais, ordenação, rótulos | `lib/comparison-model.ts` (puro) | Total sempre CALCULADO dos componentes; frete internacional é total da proposta; "TOTAL EM BRL" usa a PTAX comum da cotação. Vencida não leva "Menor preço"/"Menor prazo" e vai para o fim da ordenação. Mesmo agente duas vezes = "Opção 1/2" pela ordem de chegada. Texto do agente passa por `decodeText` (entidades HTML) e é impresso como texto; ausente = "—" |
| Motor da recomendação | `lib/recommendation-engine.ts` (puro) | Pesos e tolerâncias são constantes nomeadas (regra vigente, muda por decisão comercial). Critérios relativos usam a régua das ELEGÍVEIS. Free time ausente = 0 dia antes da equivalência; critério ausente em todas = 100. Inelegível: vencida, seguro exigido sem seguro, auditoria alta/crítica. Recomendada = janela de 10% sobre a mais barata elegível → rota direta → maior nota. `recommendationView` sem aprovação devolve só `{ state: 'em_revisao' }` |
| Portão do analista | `lib/analyst-approval.ts` + `use-analyst-approval.ts`; seção `_shared/demo/demo-section-comparativo.tsx` | Chave "Analista aprovou a recomendação" só no painel INTERNO (import dinâmico com condição inline). Em produção o hook devolve sempre `false` |
| Histórico do agente | `lib/agent-history.ts` (puro) + `components/agent-history-tab.tsx` | Lê `public/prototypes/centrix-inteligencia/data.js` e o `commitments` de `intel-engine.js` SÓ PARA LEITURA (import direto do arquivo do iframe; não edite a fixture por esta tela). Sem nota de agente; < 3 = "Amostra pequena"; agente fora da fixture (Epsilon Cargo) = "Sem histórico" |
| Aprovar | `components/approve-proposal-dialog.tsx` | Simulado, morre no refresh. O passo "Por que você escolheu esta proposta?" é opcional, não persiste e é ideia pendente de validação do Orsi (relatório won/lost futuro) |
| Resumo recolhível | `lib/summary-panel.ts` (puro), store `comparativo-summary-open` | Sem escolha gravada: recolhido abaixo de 1536px, aberto acima; a escolha do cliente vence a largura. Recolhido, a tabela ocupa a largura toda e as 5 propostas cabem a 1440px sem rolagem; a dica "Role a tabela" só aparece quando a rolagem é MEDIDA (ResizeObserver). Chips de arquivo têm largura máxima: sem ela o nome do arquivo alargava a coluna |
| Entrada | `cotacoes/previa/quotation-preview.tsx` | "Comparar propostas" na barra da prévia e um grupo no guia `?variacoes=1`. Não há link no Kanban: a prévia é a rota publicada de revisão, e um segundo `useDemoPanel` registraria outro Ctrl+Shift+D (alternaria duas vezes) |

Campos que faltam no backend: `docs/spec-campos-comparativo.md` (raiz).

Testes em `npm run test:unit`: `comparison-model`, `recommendation-engine`, `agent-history`, `summary-panel`.

## Quotation field utilities — `utils/quotation-fields.ts`

All shared logic for quotation field handling lives in `utils/quotation-fields.ts`. **Do not duplicate any of this in component or page files.**

| Export | Purpose |
|--------|---------|
| `quotationToFieldValues(q)` | Converts a `Quotation` API response to the flat `QuotationFieldValues` shape used by the form and grid. Single source of truth — both `nova-cotacao/page.tsx` and `[id]/page.tsx` import from here. |
| `toDatetimeLocal(iso)` | Converts an ISO datetime string to `datetime-local` input format. |
| `boolStr(v)` | Converts a nullable boolean to `''` / `'true'` / `'false'` (Select-compatible). |
| `getFieldVisibility(ctx)` | Returns all conditional-display flags for quotation fields based on `modal`, `tipo_embarque`, `carga_perigosa`, `incluir_entrega_destino_final`, and temperature values. |

### `getFieldVisibility` — invariant

**Every component that conditionally shows or hides a quotation field must derive that flag from `getFieldVisibility`.** Never compute visibility conditions inline in a component.

```typescript
// correct
const { isMaritime, showPorto, showTemperatura, ... } = getFieldVisibility(values);

// wrong — duplicates logic, will drift from the other component
const isMaritime = values.modal === 'MARITIMO';
```

The function accepts a `FieldVisibilityContext` (only the fields relevant to visibility — no need to pass the full `QuotationFieldValues`). It handles both string and boolean forms of `incluir_entrega_destino_final` so the same function works from the form (react-hook-form) and from the grid (`QuotationFieldValues`).

**Adding a new conditional field:** add the flag to `getFieldVisibility` and `FieldVisibility`, then use it in the relevant components. No inline condition in the component.

### `ExtractionResultsGrid` — shared between `nova-cotacao` and `[id]`

`app/cotacao/nova-cotacao/components/extraction-results-grid.tsx` is the single grid component used in both pages. It accepts:

- `values: QuotationFieldValues` — editable flat state
- `onChange` — field update handler
- `readOnly?` — disables all inputs (used in `[id]` when state is locked)
- `confidenceScores?` — AI extraction confidence per field
- `quotation?: Quotation` — pass the full quotation object to display equipment and volume line items

Always pass `quotation={...}` when rendering the grid so equipment/volume tables appear. The `Quotation` type includes `equipments?: QuotationEquipment[]` and `volumes?: QuotationVolume[]`, populated by both `GET /quotations/{id}` and `POST /quotations`.

## Forms

- Use react-hook-form with zod resolver for all forms with validation.
- Define zod schema adjacent to the form component.
- For simple forms without complex validation, controlled state with `useState` is acceptable.

## Environment variables

| Variable | Usage |
|----------|-------|
| `NEXT_PUBLIC_API` | AWS API Gateway base URL (used by `base_api`) |

No other env vars exist. All runtime config flows through this single variable.

## Code standards

- All code, comments, and commit messages in **English**.
- No emojis anywhere in the codebase.
- Comments only when logic is non-obvious — prefer self-documenting names.
- All imports at the **top of the file**, never mid-component.
- Explicit error handling in every mutation — no silent failures, no bare `catch {}`.
- Single-responsibility hooks; hooks fetch and mutate, components render.
- DRY: reuse existing hooks and helpers before adding new ones. Check `hooks/` before writing a new fetcher.
### Local preparation/waiting revision — 2026-09-13

Quotation preparation and waiting now use shared components in app/portal/cotacao/components/quotation-preparation.tsx. Keep prototype-only editable drafts separate from API-backed RFQ dispatch; never equate missing information with an unsent or client-hidden request. Scheduled sending to agents is demonstrated in the programado scenario with edit/cancel; the backend scheduler is not implemented. Public release is still 95cc4d9.


### Detail release package — 2026-09-13

Prepared on 786d229 to retain the published Configurações release. Includes preparation/waiting, progressive-response prototypes, and draft reuse of Nova Cotação's ManualForm. The 15 illustrative states persist form snapshots locally; draft save/review never calls quotation creation. Creation without draft props is unchanged. Kanban changes from codex/cotacao-kanban-cards are deliberately excluded. See GUIA-DEV.md for current review steps and integration boundaries; earlier local-only statuses describe previous checkpoints.

### Reusable quotation requests — local prototype, 2026-09-13

/portal/cotacoes/previa-habituais demonstrates entry from new quotation, history, supplier and preferred route. Reuses DraftRequestForm/ManualForm; an optional onSaveTemplate callback captures current form values without touching the normal create path. Named templates use an allow-list of stable fields, while occurrence data stays in a separate local draft. No API writes, calendar recurrence or changes to live Kanban/Configurações. See its README for local links, verification and integration limits. Branch codex/cotacao-habituais is not deployed.

## Inteligência personalizável — 02/10/2026 (feedback do Orsi)

Supersedes the four-block page ("Inteligência em blocos") and the Performance sub-tabs. Everything lives in the iframe `public/prototypes/centrix-inteligencia`:

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Fixture | `data.js` | 60 embarques fictícios (mar–set/2026): 5 exportadores, 4 agentes, 5 rotas, 3 incoterms (FOB/CIF/EXW), 4 países (China, Alemanha, Itália, EUA), 10 SKUs por ITEM. Só a Inteligência lê este arquivo (Embarques, Central e `shipment-indicators` não). Mesma API `D` de antes; nenhum nome real |
| Opções de filtro | `filterOptions` em `intel-engine.js` | Lista e contagem da base INTEIRA; desabilitada (nunca some) quando não sobra embarque no período + outros filtros; marcada nunca desabilita |
| Visões salvas | `captureView`/`restoreView`/`isActiveView` em `intel-layout.js`, chave `centrix-proto-v2:intelligence-views` | Visão = período + filtros + modo + blocos; abrir uma visão escreve na hash como qualquer filtro |
| Preparar relatório | `openReportPanel` em `intel-page.js`, `reportContext`/`viewSummary` no motor | Painel modal (`<dialog>`): salvar visão; revisão de exportador só com UM exportador (a página de Relatórios só recebe período/filtros); rota/agente = Planejado; e-mail e PDF simulados com selo "Prévia"; Copiar link é real |
| Motor | `intel-engine.js` (puro) + `intel-engine.test.cjs` | Filtros OU/E, opções dos dados, SKU por item, base única = período anterior de mesma duração, amostra < 3 sem variação, séries mensais calculadas. Nenhum número digitado na tela |
| Layout | `intel-layout.js` (puro) | Modos Completa/Objetiva e blocos ocultos em `centrix-proto-v2:intelligence-layout` (prefixo do store de demonstração: "Reiniciar" do painel limpa) |
| Página | `intel-page.js` | Só desenha; usa os helpers de `app.js` em tempo de chamada. Filtros na hash (`#executivo?exp=east,nord&sku=EC-240`), que o host espelha na URL do portal |
| Flags | `client-flags.js` | `CLIENT_FLAGS.assistants=false` (MCP fica para as ondas 2/3: `#assistentes` cai na visão geral) e `dataHelp=false` (indicadores "Dados a confirmar"). Ligar devolve tudo |

"Fornecedor" virou **Exportador** em todo texto do módulo; os hashes `#fornecedores/...` continuam (links antigos). Compromissos do serviço é calculado da MESMA fixture (os filtros valem), só leitura. Os indicadores de embarque de `embarques/lib/shipment-indicators.ts` não se aplicam aqui: a Inteligência lê a fixture própria, não `/portal/shipments`.

## Intelligence prototype publication — 2026-09-13

`/portal/inteligencia` hosts the approved static experience in a same-origin iframe from `public/prototypes/centrix-inteligencia`. Hash routes preserve periods and context across Performance, Partners, Routes/Locations, Reports and Assistants. Legacy Performance/Agents/Executive URLs remain entry points. Radar is published separately at `/portal/radar`; its existing release is preserved. All new analytics and assistant examples are demonstrative; MCP connection is planned, with no live integration. Report versions are browser-local. Operational modules and Frame are unchanged.
## Quotation card hierarchy — local revision, 2026-09-13

The branch codex/cotacao-kanban-cards adjusts only card context and stage-specific emphasis, plus supplier search. Columns and grouping remain unchanged. Review /portal/cotacoes/previa-cards and its README for nine illustrative examples and the missing supplier API projection. Public release remains 95cc4d9; this Kanban revision has not been pushed or deployed. Test with npm run test:quotation-cards.

## Complete quotation publication — 2026-09-13

Vinicius now authorizes publishing the approved card hierarchy on the actual /portal/cotacoes Kanban, superseding its earlier exclusion from detail-only releases. Columns/grouping remain unchanged. Include nine card examples, all 15 detail scenarios and four habitual-request entry points; the card preview links their review pages. Start from cd15780/17acfde to preserve published Panorama/Alertas, Configurações and quotation details. The supplier API projection may be absent; never replace it with a freight agent or fixture value. Normal creation and RFQ permissions remain unchanged. Sending schedules/additional invitations and reusable models still have their documented demonstration boundaries. GitHub push remains blocked pending specific fork authorization; Vercel deployment is explicitly authorized.

## Quotation history — local revision, 2026-09-13

Branch codex/cotacoes-historico adds Em andamento/Histórico, terminal-state filters and source-preserving new-remittance drafts through the shared ManualForm. Closed conference remains in detail. Local request/template stores are client-scoped and dispatch is simulated. See app/portal/cotacoes/HISTORICO.md for routes, verification and integration boundaries. Not deployed; future publication must incorporate concurrent Radar, Inteligência and Central de trabalho changes from the current public base.

## Full quotation journey published — 2026-09-13

All local quotation checkpoints above are now included in source 7f27704bd8367b2df025039586cab5a4902a9f39, merged onto current public base 177892f. Deployment dpl_8PbWCpWNQ2L9G2qoUG4LHeQtrCEB is promoted and verified at https://centrix-client-portal-prototype.vercel.app/portal/cotacoes. Includes Kanban, Aprovadas, Histórico, repeat drafts, actual early details and assisted draft entry, preserving concurrent public modules. 54 focused tests, local/Vercel builds and 28 public route checks pass. Browser verified tabs, draft assistance and received/available agents. Prototype-only behaviors and integration limits documented above still apply; publication does not imply real RFQ, opening-request or AI integration. See app/portal/cotacoes/PUBLICACAO-COMPLETA.md for source, verification and rollback. No GitHub push.


## "Cara de produto" — 30/09/2026 (feedback de marketing/comercial, Semanal 25/09)

Inventário e decisões em `docs/specs-prototipo/INVENTARIO-UX.md` (fora do git);
escala de urgência e padrão de insight documentados no `DESIGN.md` da raiz.

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Escala de urgência | `app/portal/_shared/urgency.ts` + `UrgencyBadge` | Pergunta "preciso agir, e até quando?", nunca etapa. Só Crítico (prazo vencido / custo correndo) e Atenção (≤3 dias ou trava a próxima etapa) têm cor. Documento sem prazo é Normal. Kanban, Embarques, alertas (iframe `alert-rules.js`), Home e Central usam a mesma fila (`collectHomeActions`) |
| Tokens `portal-danger-ink` / `portal-success-ink` | `styles/globals.css`, `tailwind.config.ts` | Texto de estado usa o INK (AA); no escuro colapsa no tom base e as placas /10 viram /8 |
| Insight escrito | `_shared/insight.ts` + `InsightLine`; `centrix-inteligencia/insights.js` | Variação sai do dado que a tela já desenha (nunca de uma base inventada); taxa em pontos, valor em %; mês com <3 elegíveis não compara; KPI comercial não fica vermelho |
| Inteligência em blocos | `public/prototypes/centrix-inteligencia/app.js` (`overview`) | Executivo, Performance, Preços e rotas, Assistentes; uma camada de abas por bloco. Hashes antigos = "aba de um bloco"; rotas de detalhe intocadas |
| Ajuda e suporte | `_shared/support-launcher.tsx`, `support-model.ts` | Só visual. Botão no inferior DIREITO, em portal no body, camada `--z-support` (globals.css), sem esconder por rolagem ou rota; a aba Demonstração fica no inferior esquerdo |
| Flutuante nunca cobre ação primária (07/10/2026) | `_shared/floating-safe-area.ts` (puro) + `use-bottom-action-bar.ts`; iframes: `public/prototypes/_shared/floating-safe.js` | Barra presa ao rodapé registra-se (`useBottomActionBar` como ref; nos iframes, `.drawer-footer`/`.drawer-actions`/`[data-bottom-action-bar]`); a mais alta vira `--floating-bottom-offset` e Ajuda + Demonstração sobem acima dela; abaixo de 1024px a Ajuda fica só ícone; o conteúdo usa `.portal-content-pad`. Limpeza só pelo callback ref (`null`), nunca em `useEffect` — o ciclo extra do StrictMode desregistrava a barra |
| Ajuda desvia de controles (08/12/2026) | `dodgeOffset` em `_shared/floating-safe-area.ts` (puro, testado) + `_shared/use-floating-dodge.ts` | No meio da rolagem, se o botão cruza um controle visível (link, botão, interruptor, campo, aba), ele sobe até logo acima do mais alto, com a folga das barras. O desvio usa `translateY` sem transição; o `bottom` continua só das barras de rodapé. Teto: 40% da janela; sem lugar livre, fica onde estava. Com o painel aberto, não se mexe. Não cobre controles dentro de iframes |
| "?" de ajuda | `components/help-tip.tsx`, `_shared/quotation-help.ts` | Popover (toque + teclado), alvo de 44px; `ManualForm` só mostra com `helpTips` |
| Boas-vindas | `_shared/onboarding.ts`, `onboarding-flow.tsx`, `use-onboarding.ts` | UM fluxo: tour → configuração inicial → temas da Home. Rotas preferidas têm UMA fonte (`centrix-proto-v2:onboarding`), lida por Configurações e Radar |
| "Você já embarcou esta carga" | `_shared/history-match.ts` | Produto + origem + destino; a ação reaproveita "Cotar novamente" |
| Tema nos iframes | `public/prototypes/_shared/theme-sync.{js,css}` | Ponte de protótipo: inversão de luminância com rotação de matiz. A versão integrada usa os tokens |
| Rótulos em 2ª pessoa | `ManualForm clientFacing` | "Sua referência", "Quando você precisa da carga"; a tela do analista mantém a redação dela |

## Painel de produção e cliente SaaS puro — 01/10/2026 (Prompt 3)

A gestão de acessos (empresas, convites, CSV, módulos por empresa, registro,
"ver como") é ferramenta INTERNA e **não está neste repositório principal**: o
protótipo dela fica na branch `feat/proto-interno-acessos` (fora da `main`), e a
especificação, na seção 10 de `_shared/demo/HANDOFF-BACKEND.md`. Não a traga de
volta para o portal externo.

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Painel em produção | `demo-sections.tsx`, `demo-sections-internal.tsx`, `demo-panel.tsx` | Sem `NEXT_PUBLIC_PROTO_INTERNAL=1`: título "Painel de demonstração" e só Tipo de cliente, Boas-vindas e Reiniciar. Ondas, Freitas simulada e as mesas de revisão (Cotação V2, PO, Fechamento direto) são import dinâmico com condição inline, fora do bundle. Para nada travar, em produção os módulos são fixos (todos) e a Freitas responde sozinha (8 s, `PRODUCTION_FREITAS_SIMULATION`), incluindo o fechamento direto |
| Variável `NEXT_PUBLIC_PROTO_INTERNAL` | `next.config.mjs` | Sempre definida (`'1'` ou `'0'`) para o compilador eliminar o ramo interno. `'1'` só no escopo Preview da Vercel; padrão desligado |
| Tipo de cliente | `client-kind.ts` + `DataSourceStrip`; seletor em `client-profile.ts` + `use-client-profile.ts` | Seção "Tipo de cliente" do painel (existe em produção): Com operação Freitas (padrão) ou SaaS puro. SaaS puro: nada vem preenchido (Radar, leitura de documento/PO, agente preferido da rota) em Nova cotação, Fechamento direto (`MANUAL_ROUTE_ID`) e Embarque via PO; o detalhe do embarque diz de onde vem cada dado |

Handoff para o backend: seções 8, 10, 11, 11b e 12 de `_shared/demo/HANDOFF-BACKEND.md` (a 12 é o risco do link público de cotação, que **não** foi construído).

## Visão por PO v2 e boas-vindas "uau" — 01/10/2026 (Prompt 4)

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Visão por PO | `_shared/demo/po-overview.ts` (puro) + `po-overview-tab.tsx` | Só datas que existem: prontidão da cotação (`data_prontidao`), partida = marco `OCEAN_TRANSIT` datado, chegada prevista. Eixo COMPARTILHADO com "Hoje"; trilho pontilhado só de hoje até a chegada. Risco = atraso >3 dias da companhia (mesma `delayRiskFromTracking`), exceção ou previsão vencida; é neutro (ícone), não vermelho. "Sem previsão" é a única cor de atenção (pede ação do cliente). Faixas: 7 / 30 dias. "Seus pedidos \| Exemplo": o exemplo (`po-overview-examples.ts`, puro) gera POs fictícios com datas RELATIVAS a hoje, nunca misturados aos do cliente; abre no exemplo só no Preview. Data `is_mock` dos pedidos do cliente leva selo `preview`. Ainda só para validação (RQ-12) |
| Onboarding → Performance (07/10/2026) | `_shared/onboarding-intel.ts` (puro) + `default-intel-view.ts`; `centrix-inteligencia/intel-layout.js` (`order`), `intel-page.js` (mini-guia, selo) | Rotas + prioridade viram a visão "Minha operação" gravada DIRETO em `centrix-proto-v2:intelligence-views` (mesma origem do iframe; sem postMessage para isso). Prioridade só ORDENA blocos (`order` no layout/visão; visão sem `order` abre na ordem padrão). Rota sem par na fixture entra como `Origem>Destino` e cai no vazio "Nenhum embarque neste recorte". Tour com 4 paradas (Performance antes da Ajuda) e CTA "Ver na prática" → `/portal/inteligencia?visao=minha-operacao&guia=1` (o host repassa ao iframe como `view`/`guide` e limpa a URL). Checklist com 5 itens, todos (menos convite) fechados pela ação: `inteligencia` no mount de `IntelligencePreview`, `visao` por `postMessage` `centrix:first-step`, `alertas` ao salvar `/portal/preferencias/alertas`. "Rever tour" e "Preferências de alertas" no painel da Ajuda. Backend: `docs/spec-onboarding-backend.md` |
| Boas-vindas | `_shared/welcome-wizard.tsx`, `route-map.tsx`, `onboarding.ts` | Substitui a antiga configuração inicial. "Pular" em toda tela (fecha e fica na página atual), retomável (`wizardStep`), sem citar a Freitas. A prioridade vira o 1º tema da Home, o papel ordena o resto (`themesForProfile`); grava o layout pelo endpoint da Home. Insight de rota é EXEMPLO fictício, sempre etiquetado. Fonte do portal aplicada no conteúdo do diálogo (portal do Radix fica fora do layout) |
| Revelação e Primeiros passos | `home/components/home-ready-banner.tsx`, `first-steps-card.tsx`, `_shared/use-first-steps.ts` | `revealPending` dispara a entrada em sequência (`.home-reveal`); checklist em `first-steps`, zerado por `resetOnboarding`. Animações só em `prefers-reduced-motion: no-preference` (globals.css) |

## Polimento antes do merge do PR #11 — 01/10/2026 (Prompt 5)

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Linha do tempo por PO | `po-overview.ts` (`atrasado`, `PO_AXIS_*`, `weeks`, `isBeforeAxis`, `shortDayLabel`) + `po-overview-tab.tsx` | Grupo **Atrasados** antes de "Chega esta semana" (previsão vencida e não confirmada nunca conta como "chega em 7 dias"). Janela do eixo presa em hoje −60 / +120 dias; data fora dela vira "◀ N dias atrás". Trilho âmbar da previsão vencida até "Hoje", rótulo ancorado à esquerda da linha |
| "Cotar esta rota agora" | `onboarding.ts::welcomeQuotationHref` + `nova-cotacao/page.tsx` | `fonte=boas_vindas` pré-preenche mesmo no SaaS puro (valor informado pelo cliente); o Radar continua bloqueado no SaaS. Não grava `portal_origin`. O passo "primeira cotação" fecha no ENVIO, nunca no clique |
| Mapa da Home | `home/components/home-route-map.tsx` | `ShipmentMap` ganhou só o slot opcional `children` (sem ele, nada muda) — é a única edição num componente reaproveitado da Home. Rotas da escolha do cliente em laranja; não são posição de carga |
| Contagem dos números | `home/lib/count-up.ts` (puro) + `count-up-on-reveal.tsx` | Anima o texto já renderizado e termina SEMPRE no texto original; zero e ano não contam; desligado com `prefers-reduced-motion` |
| Mini tour | `TOUR_STEPS` em `onboarding.ts`, `onboarding-flow.tsx` | 4 paradas desde 07/10/2026 (menu, Central, Performance, Ajuda), DEPOIS das boas-vindas e opcional; espera a revelação e não abre na Nova cotação |
| Primeiros passos | `first-steps-card.tsx`, `use-first-steps.ts` (`justDone`, `acknowledgeFirstStep`) | No topo da Home; botão do próximo passo; 5 itens desde 07/10/2026, barra fina faltando um (`firstStepsCompact`) |

## Foco — feedback do Orsi, 02/10/2026 (branch `feat/proto-ux-orsi-foco`)

Princípio: "quanto menos to-do list, melhor; o cliente precisa focar". Decisão de
negócio, prevalece sobre preferência técnica. Regras novas também no `DESIGN.md`
da raiz ("Focus" e "One source for shipment indicators").

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Fonte única de indicadores de embarque | `embarques/lib/shipment-indicators.ts` + `components/shipment-indicator-strip.tsx` (`ShipmentIndicatorStrip`, `useShipmentIndicators`) | Cinco indicadores, rótulos fixos: Precisam de você · Com chegada atrasada · Chegam nos próximos 7 dias · Sem previsão · Com exceção. Contam EMBARQUES sobre a carteira de `useShipmentsWithPo`. Panorama, lista, Visão por PO e banner da Home desenham a MESMA faixa; `shipment-indicators.test.ts` trava números e consumo. `panorama-summary.ts` e os chips de PO (`PO_FILTER_LABELS`) foram apagados — não recrie predicado paralelo |
| Aba Alertas removida | `embarques/page.tsx` | `?tab=alertas` redireciona para `?tab=lista&indicador=action`. Filtros úteis viraram recortes da lista: `?indicador=action` (Minha ação), `delayed` (Atrasos), `documentos` (Pendências documentais). `?filtro=atraso/excecao` abre os indicadores equivalentes no Panorama. Iframe `centrix-alertas` e componentes mortos que linkavam a aba foram apagados; `lib/price-alerts` e `lib/shipment-alerts` ficam |
| Feed "Atualizações" | `_shared/updates-feed.tsx` (React, Panorama de Embarques via `shipment-updates-feed.tsx`) e `updatesFeed` em `centrix-visao-geral/work.js` (Operação) | Só leitura: sem "Já vi", sem contador, sem CTA. Cor só para custo correndo (demurrage). Corte declarado. As duas implementações têm a mesma anatomia — mudou uma, mude a outra |
| Central — Meu dia | `centrix-visao-geral/work.js::renderDay` | Frase + "Fazer agora"; a frase conta EXATAMENTE a lista ("4 itens para fazer agora · 1 com prazo vencido · 2 vencem hoje · 1 sem vencimento hoje"), travado em `operation-panorama.test.cjs`. Sem cards de resumo. "Aguardando retorno" recolhido (`state.waitingOpen`). Prazo ausente = pílula neutra |
| Central — Operação | `centrix-visao-geral/operation.js::renderOperation` | Uma camada de resumo (faixa escura com a divisão por frente embutida), "Onde intervir" (máx. 4), Atualizações; fila recolhida só como destino dos atalhos. Sem "No horizonte" (chegadas = indicador do Panorama) nem distribuição por pessoa. O cenário é FICTÍCIO e separado de `/portal/shipments` (refs `EMB-DEMO-*`, relógio fixo 10/09/2026): por isso o sinal se chama "Chegadas alteradas", nunca o rótulo da fonte única. No topo, a linha "Seus embarques · dados reais" mostra os cinco indicadores REAIS: `visao-geral/page.tsx` calcula com `useShipmentIndicators` sobre `useShipmentsWithPo` e entrega em `window.portalIndicators` + evento `portal-indicators`; o iframe só desenha (`portalIndicatorsRow`), cada um levando a `/portal/embarques?tab=lista&indicador=<chave>`. Sem host, a linha não aparece. Barra, "Onde intervir" e Atualizações levam o selo "Exemplo ilustrativo"; teste proíbe os cinco rótulos padrão no código do cenário. Testes em `visao-geral/lib/*.test.cjs` |
| Auditoria — Preço do frete em Kanban | `centrix-auditoria/model.js` (`FREIGHT_COLUMNS`, `freightColumn`) + `app.js::freightBoard` | Colunas: "Com chegada confirmada, aguardando fatura" (fatura/referência ausente) · "Para análise" (caso pronto, ou fatura com controle a completar) · "Sob ajuste" (fixture `adjustment` em 0010 ou rascunho de contestação exportado). "Sem divergência" sai do quadro (linha recolhida). Testado em `scripts/audit-checks/checks.cjs` |
| Entrada "Adicionar à auditoria" só preço | `centrix-auditoria/entry*.js` | Sem escolha de escopo nem fonte "Eventos e comunicação"; `E.create` grava sempre `requested:['preco']` (operação semeada que já tinha performance a preserva). Etapa 4 = "Revisão e início". Testado em `entry-checks.cjs` |
| Panorama sem chip "Todos" | `shipment-map-workspace.tsx` | A faixa de indicadores é o filtro; a linha "Mostrando X · N de M · Ver todos" só aparece com recorte ativo |
| Performance fora da Auditoria | `centrix-inteligencia/app.js::serviceCommitments` (aba "Compromissos do serviço" do bloco Performance) | Relatório somente leitura, mesma fonte (`centrix-auditoria/{freight,performance,model}.js` carregados no index), sem CTA de contestação e sem link para o caso. Links antigos `#auditoria/performance` caem em Preço do frete com aviso |


## Ajustes do Vitor — 20/10/2026 (branch `feat/proto-ajustes-vitor`)

Revisão técnica do protótipo: Inteligência aprovada com ajustes pequenos; Nova
cotação precisa deixar claro que aceita várias cargas. Regras também no
`DESIGN.md` da raiz ("Vitor's review").

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Chips da Home clicáveis | `ShipmentIndicatorStrip variant="navy"` + `shipmentIndicatorHref` (`embarques/lib/shipment-indicators.ts`, testado em `shipment-indicator-href.test.ts`) | Destino = `/portal/embarques?tab=lista&indicador=<chave>`, a MESMA função da Central. Clicável com 0. A linha "N com prazo vencido · N vencem…" fica TEXTO: mistura cotação e embarque e nenhuma lista filtra por urgência |
| Primeiros passos em linhas | `home/components/first-steps-card.tsx`, `description` em `FIRST_STEPS` (`_shared/onboarding.ts`, `first-steps.test.ts`) | Qualquer ordem, cada linha com ação própria; "Recolher" é estado do componente. O passo continua fechando pela AÇÃO no destino. Barra fina com 4 de 5 mantida |
| Inteligência: filtros, período, definições, Raio X | `centrix-inteligencia/intel-engine.js` (`selectAllValues`, `clearFilter`, `periodStrip`, `kpiDefinition`, `DESTINATION_HINT`, testados em `intel-engine.test.cjs`) + `intel-page.js` | "Selecionar todos" ignora opção desabilitada; "Limpar" é só daquele filtro. Faixa "Mostrando: … · comparado com … · N embarques" fixa e repetida no relatório. "Como é calculado" lê `source`/`definition` de `data.js` com selo "Dado de exemplo"; sem fonte, "A definir com dados". "Chegada ao porto" virou "Chegada ao destino" em todo o iframe (alias antigo mantido no `data-help.js`). "Ver Raio X do exportador" = ficha existente `#fornecedores/<id>/resumo`, só com UM exportador |
| Várias cargas na Nova cotação | `ManualForm multiCargo` (só o portal passa) + `extra-cargo-card.tsx` + `_shared/demo/quotation-cargos.ts` (puro, `quotation-cargos.test.ts`) | Carga 1 = os campos de sempre do formulário; cargas 2..N em estado controlado. As regras da carga extra passam pela MESMA `evaluateHardblocks` (`hardblocksWithCargos`), nunca por uma lista própria. Seguro obrigatório e equipamentos FCL são do embarque, fora dos cartões. O backend não conhece cargas: `product` vira rótulo composto, volumes somados, cargas extras nas observações. Formato alvo em `docs/spec-cotacao-multiplas-cargas.md` |
| Dois blocos de documentos | aba "Enviar arquivos" (`nova-cotacao/page.tsx`) e zona de anexos do `ManualForm` com `clientFacing` | Só texto: "Documentos que preenchem a cotação" × "Documentos de apoio (só para consulta)". Comportamento igual |

## Inteligência em abas — 23/10/2026 (semanal de produto: Vinicius, Orsi, Vitor)

A primeira tela era longa demais. Agora: Visão geral enxuta + abas Exportadores,
Agentes de carga e Rotas, tudo no iframe `public/prototypes/centrix-inteligencia`.
Spec por aba/indicador (o que é fixture × o que depende de dado real) em
`docs/spec-inteligencia-abas.md`; regras visuais no `DESIGN.md` da raiz.

| O quê | Onde | Regra que não pode afrouxar |
|---|---|---|
| Abas, linhas, ordem, detalhe | `intel-tabs.js` (puro) + `intel-tabs.test.cjs` | `aba=` na URL; ausente = Visão geral (visão salva antiga). `sortRows`: volume por padrão, ausente sempre no fim. Colunas só factuais (`COLUMNS`), teste proíbe score/nota/ranking/melhor/pior. n < 3 = "Amostra pequena" |
| Página | `intel-page.js` (`tabNav`, `entityTab`, `comparisonTable`, `entityDetailHtml`) | Período e filtros ACIMA das abas, valendo para todas. Personalizar só na Visão geral. Detalhe no `<dialog>` de sempre (`entity-sheet` = folha de baixo < 700px); `sel=` na URL enquanto aberto, e o fechamento tira `sel` por `replaceState` (sem renavegar) também na URL do host |
| Visão geral | `IntelLayout.BLOCKS.completa` | Só destaque, funil, KPIs, gráficos e Performance por etapa. `precos`/`compromissos` saíram dos blocos (layout salvo com eles perde só o id); `onboarding-intel.ts` acompanha (teste compara as duas listas) |
| Completa/Objetiva | `CLIENT_FLAGS.modeSwitch` (`client-flags.js`) | `false`: botão some e a página fica na Completa. O código dos dois modos continua; reativar é trocar a chave. A confirmar com o Orsi |
| Raio X | `raioX()` em `intel-page.js` | "Ver Raio X do exportador" abre `#executivo?aba=exportadores&sel=<id>`; as fichas `#fornecedores/<id>/...` continuam e são o "Ver ficha completa" do painel |
| Hashes antigos | `LEGACY_SECTION_TAB` + `overview()` em `app.js` | `#exportadores`/`#agentes`/`#rotas` abrem a aba; `#compromissos` abre Agentes e rola até o bloco; `/portal/inteligencia/agentes` cai na aba Agentes |
| Relatório | `openReportPanel` | Aberto do painel, menciona "Aba X · <entidade>" e trata a entidade como filtrada para o atalho de conversa. Conteúdo do relatório NÃO mudou (o Orsi vai definir) |
| Tabela rolável | `style.css` | `.table-wrap{position:relative}`: sem isso o `.sr-only` do cabeçalho escapava e alargava a página a 390px |
| Simulador (Prévia) | `intel-sim.js` (puro) + `sim-reference.js` + `intel-sim.test.cjs`/`intel-sim-v2.test.cjs`; tela em `simulatorTab` (`intel-page.js`) | Histórico: v2 de 17/11/2026 (ver "Simulador v2" na seção da Inteligência). A versão de 23/10 (Cabe/Apertado/Não cabe em semanas) saiu |
| Janela do Simulador | `WINDOWS`/`readWindow`/`inWindow` em `intel-sim.js`; `simScope` em `intel-page.js` | `janela=6m\|12m\|tudo` (padrão 12m; visão antiga sem o parâmetro abre com 12m), pela data de saída até hoje. O período do painel NÃO vale no Simulador (a faixa fixa diz "Histórico usado"); os filtros globais valem |
| Relógio da demonstração | `data.js` (`D.shift`, `D.demoToday`, `D.shiftDate`) + `IntelligencePreview` repassa `?hoje=` | **Nenhum "hoje" congelado.** A fixture é gerada na data-base (13/09/2026) e deslocada em memória para hoje (ou `?hoje=`). No Node, `require('data.js')` devolve a data-base e o teste injeta o relógio. Textos com data passam por `D.cutoff`; hashes antigos (`period=jun`) andam com `D.shiftDate`. Fixture: 79 embarques (60 + 19 anteriores, só fora dos 90 dias) |

**"Hoje" congelado fora da Inteligência (levantado em 24/10/2026, NÃO corrigido):** `cotacoes/previa/model.ts` (`TODAY='2026-09-13'`: validade de ofertas e agendamento), `public/prototypes/centrix-visao-geral/data.js` (`NOW=10/09/2026`), `public/prototypes/centrix-auditoria` (datas de setembro em `model.js`, `entry.js`, `freight.js`), `public/prototypes/centrix-radar` (`app.js`, `prices.js`) e `embarques/previa/shipment-preview.tsx`. Ao mexer neles, aplique a mesma regra (data-base + deslocamento + relógio injetável).

