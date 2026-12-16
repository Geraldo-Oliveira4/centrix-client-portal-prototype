'use client';

// Nova Cotação do portal em quatro passos (checkout, 09/12/2026).
//
//   ① Documentos → ② Dados da carga → ③ Agentes e prazo → ④ Revisar e enviar
//
// Só existe com `cotacaoV2` ligada; com a flag desligada a página continua a
// tela única de antes. O `ManualForm` é o MESMO da tela do analista — o fluxo
// em passos vive aqui, e o formulário só ganhou props opcionais:
//
// - o passo ② usa o modo `draft` que o formulário já tinha: "Continuar" não
//   cria a cotação, devolve o snapshot (e continua travado enquanto houver
//   hardblock); "Salvar rascunho" guarda o snapshot neste navegador;
// - a cotação só é criada no passo ④, por `buildManualQuotationPayload`, a
//   mesma função que o submit do formulário usa. O envio para o backend é o de
//   sempre; o que muda é QUANDO ele acontece.
//
// As regras de navegação moram em `quotation-steps.ts` (puro e testado). A
// lista de obrigatórios é a de `quotation-hardblocks.ts`, sem cópia.
//
// Refino de 09/12/2026: cada passo mostra uma coisa só. O "fechar direto"
// aparece só no ①, o "O que acontece depois de enviar" só no ④ (dentro do
// recibo), e o ② começa pelas perguntas pendentes (`questionsFirst` do
// formulário), com o resto recolhido em "Conferir o que a IA leu".
//
// "Começar de uma cotação frequente" (10/12/2026, Vinicius: "tem que ser
// touchless"): no ①, até três cartões montados das cotações anteriores do
// cliente (`frequent-quotations.ts`, puro e testado). Escolher um NÃO avança:
// marca o cartão, e os campos vazios do ② são completados por ele quando o
// cliente lê os documentos ou segue sem eles. Documento vence o cartão, o
// cartão só preenche campo vazio, e valor e peso nunca vêm dele.
//
// O formulário fica MONTADO (escondido) nos passos ③ e ④: equipamentos,
// volumes, cargas extras e anexos são estado interno dele, e desmontá-lo para
// voltar no "Editar" exigiria reconstruir tudo isso de um snapshot.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { ArrowRight, Check, FileCheck2, FileText, History, Loader2, Repeat } from 'lucide-react';

import { Button, Progress } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  ManualForm,
  buildManualQuotationPayload,
  uploadManualAttachments,
  type ManualFormDraft,
  type ManualFormValues,
} from '@/app/cotacao/nova-cotacao/components/manual-form';
import { FIELD_BLOCKS_SUMMARY_ID, fieldAnchor } from '@/app/cotacao/nova-cotacao/components/field-blocks';
import { UploadZone } from '@/app/cotacao/nova-cotacao/components/upload-zone';
import { PortalExporterSelect } from '@/app/portal/components/portal-exporter-select';
import { useMyExporters } from '@/hooks/use-portal-exporters';
import {
  applyFrequentQuotation,
  type FrequentQuotation,
} from '@/app/portal/_shared/demo/frequent-quotations';
import { normalize as normalizeName } from '@/app/portal/_shared/history-match';
import { QUOTATION_HELP } from '@/app/portal/_shared/quotation-help';
import { evaluateHardblocks, requireVolumes } from '@/app/portal/_shared/demo/quotation-hardblocks';
import {
  cargoSnapshot,
  combinedProductLabel,
  hardblocksWithCargos,
} from '@/app/portal/_shared/demo/quotation-cargos';
import {
  snapshotFromDraft,
  type FormSnapshot,
} from '@/app/portal/_shared/demo/quotation-form-snapshot';
import {
  INITIAL_STEP_STATE,
  QUOTATION_STEPS,
  QUOTATION_STEP_LABELS,
  advance,
  editBlock,
  guardSubmit,
  navigateTo,
  type QuotationStep,
  type ReviewBlock,
  type StepState,
} from '@/app/portal/_shared/demo/quotation-steps';
import {
  ignoredFor,
  reviewOfferLabel,
  suggestFromParticularities,
  type IgnoredSuggestions,
  type ParticularitySuggestion,
} from '@/app/portal/_shared/demo/particularities-suggestions';
import {
  DOCUMENT_READ_DURATION_MS,
  readQuotationDocuments,
  type DocumentReadResult,
} from '@/app/portal/_shared/demo/quotation-document-read';
import { routeKey, type RouteEnds } from '@/app/portal/_shared/demo/agent-route-history';
import { setDemoValue, useDemoValue } from '@/app/portal/_shared/demo/use-demo-store';
import { useOfflineStatus } from '@/lib/offline/use-offline-status';
import type { CreateQuotationResponse, Quotation } from '@/types/quotation';
import type { CreatePortalQuotationPayload } from '@/types/portal';
import type { Exporter } from '@/types/exporter';
import type { PortalAgent } from '@/types/portal-agent';
import { StepBar } from './step-bar';
import { AgentsStep } from './agents-step';
import { focusFirstPendingQuestion } from '@/app/cotacao/nova-cotacao/components/pending-questions';
import { ReviewStep, type ReviewCargo } from './review-step';

/** Os documentos dos quais a Freitas LÊ os dados da cotação. */
const PORTAL_EXPECTED_DOCUMENTS = [
  'PO / pedido',
  'Invoice',
  'Packing List',
  'E-mail do exportador',
];

/** Onde o rascunho do passo ② fica, dentro da camada de demonstração. */
const DRAFT_KEY = 'nova-cotacao:rascunho';

interface SavedDraft {
  savedAt: string;
  draft: ManualFormDraft;
  exporter: Exporter | null;
  read: DocumentReadResult | null;
}

function parseSavedDraft(raw: string | null): SavedDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as SavedDraft | null;
    return value && value.draft && typeof value.savedAt === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Para cada bloco do checkout, o campo onde o "Editar" leva o cliente. */
const EDIT_ANCHOR: Record<Exclude<ReviewBlock, 'agentes'>, string> = {
  rota: 'modal',
  carga: 'product',
  datas: 'data_prontidao',
  particularidades: 'observations',
};

const EMPTY_DRAFT: ManualFormDraft = { values: {}, equipments: [], volumes: [] };

/**
 * O snapshot que vai para a revisão da Freitas. Com várias cargas ele leva o
 * MESMO produto composto e TODOS os volumes que a criação mandou ao backend:
 * sem isso a primeira edição na revisão acusaria "Produto" e "Equipamentos e
 * volumes" alterados sem o cliente ter mexido em nada.
 */
export function submittedSnapshot(
  draft: ManualFormDraft,
  exporterName: string | null,
): FormSnapshot {
  const cargos = draft.cargos ?? [];
  // Created here, so it carries the volume rule to the Freitas review.
  if (cargos.length === 0) return requireVolumes(snapshotFromDraft(draft, exporterName));
  return requireVolumes(snapshotFromDraft(
    {
      ...draft,
      values: {
        ...draft.values,
        product: combinedProductLabel([
          draft.values.product ?? '',
          ...cargos.map((cargo) => cargo.product),
        ]),
      },
      volumes: [...draft.volumes, ...cargos.flatMap((cargo) => cargo.volumes)],
    },
    exporterName,
  ));
}

function withDeadline(draft: ManualFormDraft, deadline: string): ManualFormDraft {
  return { ...draft, values: { ...draft.values, desired_deadline: deadline } };
}

function routeOf(draft: ManualFormDraft | null): RouteEnds {
  const v = draft?.values ?? {};
  return {
    origin: v.porto_embarque || v.aeroporto_embarque || v.origin || null,
    destination: v.porto_destino?.[0] || v.aeroporto_destino?.[0] || null,
  };
}

/** Rola até o campo e o foca, sem o contorno de pendência do "ir para o campo". */
function scrollToField(field: string) {
  const target = document.getElementById(fieldAnchor(field));
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target
    .querySelector<HTMLElement>(
      'input:not([disabled]):not([type=checkbox]), textarea, button[role=combobox], button:not([disabled])',
    )
    ?.focus({ preventScroll: true });
}

export function SteppedQuotation({
  autoFill,
  initialValues,
  createFn,
  onSent,
  onValuesChange,
  historyNotice,
  directClose,
  frequent = [],
}: {
  /** Operação Freitas: há leitura de documentos. SaaS puro: não há. */
  autoFill: boolean;
  initialValues?: Partial<ManualFormValues>;
  createFn: (payload: CreatePortalQuotationPayload) => Promise<CreateQuotationResponse | null>;
  /** Depois de criada pela API: entra na fila de revisão da Freitas. */
  onSent: (quotation: Quotation, snapshot: FormSnapshot) => void;
  onValuesChange: (values: Partial<ManualFormValues>) => void;
  /** "Você já embarcou esta carga", no passo ②, depois das perguntas. */
  historyNotice?: React.ReactNode;
  /** "Já embarca sempre com o mesmo agente?": só no passo ①. */
  directClose?: React.ReactNode;
  /** Até três cotações frequentes do cliente; vazio = o bloco não aparece. */
  frequent?: FrequentQuotation[];
}) {
  const [steps, setSteps] = useState<StepState>(INITIAL_STEP_STATE);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [reading, setReading] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const [read, setRead] = useState<DocumentReadResult | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [formInitial, setFormInitial] = useState<ManualFormDraft>(EMPTY_DRAFT);
  const [formMounted, setFormMounted] = useState(false);
  const [snapshot, setSnapshot] = useState<ManualFormDraft | null>(null);
  const [exporter, setExporter] = useState<Exporter | null>(null);
  const [deadline, setDeadline] = useState('');
  // What the client ignored in ②, so ④ does not offer it again. Tied to the
  // Particularidades text it was ignored under; editing that text clears it.
  const [ignored, setIgnored] = useState<IgnoredSuggestions | null>(null);
  const [agentSel, setAgentSel] = useState<{ key: string | null; ids: ReadonlySet<string> } | null>(null);
  const [chosenAgents, setChosenAgents] = useState<PortalAgent[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [bounced, setBounced] = useState(false);
  // Bumped by "Editar" (④): unfolds the full form of ② before the scroll.
  const [openSignal, setOpenSignal] = useState(0);
  // The frequent quotation chosen in ①, and the one already poured into ②.
  const [chosenCard, setChosenCard] = useState<FrequentQuotation | null>(null);
  const [appliedCardId, setAppliedCardId] = useState<string | null>(null);
  // What the mounted form holds right now: the card must not overwrite it.
  const liveValues = useRef<Partial<ManualFormValues>>({});
  const handleValuesChange = useCallback(
    (values: Partial<ManualFormValues>) => {
      liveValues.current = values;
      onValuesChange(values);
    },
    [onValuesChange],
  );
  const { exporters } = useMyExporters();
  const savedDraft = useDemoValue(DRAFT_KEY, parseSavedDraft);
  const offline = useOfflineStatus().status === 'offline';

  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  // Where to land after the next step change: a field (Editar), the summary
  // (envio devolvido) or the step heading (everything else).
  const landing = useRef<{ kind: 'heading' } | { kind: 'field'; field: string } | { kind: 'summary' }>({ kind: 'heading' });

  const exporterName = exporter?.name ?? null;
  const hardblocks = useCallback(
    (draft: ManualFormDraft) => {
      // A new quotation: the volume rule applies (only new ones carry it).
      const snap = requireVolumes(snapshotFromDraft(draft, exporterName));
      return hardblocksWithCargos(evaluateHardblocks(snap), snap, draft.cargos ?? [], evaluateHardblocks);
    },
    [exporterName],
  );

  const goTo = useCallback((next: StepState) => {
    setSteps(next);
  }, []);

  // No scroll on the first render: the page opens at its own top, with the
  // header and the prefill banners in view.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = landing.current;
    landing.current = { kind: 'heading' };
    const frame = window.requestAnimationFrame(() => {
      if (target.kind === 'field') {
        scrollToField(target.field);
      } else if (target.kind === 'summary') {
        document
          .getElementById(FIELD_BLOCKS_SUMMARY_ID)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        headingRef.current?.focus({ preventScroll: true });
      } else {
        topRef.current?.scrollIntoView({ block: 'start' });
        // ②: straight to the first pending question (the heading still
        // names the step for whoever lands there with nothing pending).
        if (!(steps.current === 'dados' && focusFirstPendingQuestion())) {
          headingRef.current?.focus({ preventScroll: true });
        }
      }
      // A short arrival, never a choreography: 180 ms of fade and 6 px of
      // rise on the step that just appeared, none with reduced motion. The
      // step ② form stays mounted (hidden) between steps, so this animates
      // the panel instead of remounting anything.
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        panelRef.current?.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [steps.current]);

  useEffect(() => {
    if (steps.current !== 'dados') setBounced(false);
  }, [steps.current]);

  const persistDraft = (draft: ManualFormDraft) =>
    setDemoValue(DRAFT_KEY, {
      savedAt: new Date().toISOString(),
      draft,
      exporter,
      read,
    } satisfies SavedDraft);

  // ── ① Documentos ────────────────────────────────────────────────────────
  /**
   * The card's exporter, when the client has not picked one and the card's
   * name matches one of their registered exporters. Never creates one.
   */
  const adoptCardExporter = (card: FrequentQuotation | null) => {
    if (!card?.exporterName || exporter) return;
    const wanted = normalizeName(card.exporterName);
    const match = exporters.find((item) => normalizeName(item.name) === wanted);
    if (match) setExporter(match);
  };

  /**
   * Remounts ② with `current` + the documents (which win, as before) + the
   * chosen card on whatever is still empty.
   */
  const pourIntoForm = (
    base: ManualFormDraft,
    current: Partial<ManualFormValues>,
    documents: Record<string, string | string[]>,
    documentVolumes: ManualFormDraft['volumes'] = [],
  ) => {
    const withDocuments = { ...(initialValues ?? {}), ...current, ...(documents as Partial<ManualFormValues>) };
    setFormInitial({
      ...base,
      values: applyFrequentQuotation(withDocuments, chosenCard, documents),
      // The packing list fills cargo 1's volumes only while the client has
      // none: rows already typed are never replaced by a re-read.
      volumes: base.volumes.length > 0 ? base.volumes : documentVolumes,
    });
    setFormKey((key) => key + 1);
    setFormMounted(true);
    setAppliedCardId(chosenCard?.id ?? null);
    adoptCardExporter(chosenCard);
  };

  const openDataStep = (
    values: Record<string, string | string[]>,
    documentVolumes: ManualFormDraft['volumes'] = [],
  ) => {
    const base = snapshot ?? formInitial;
    pourIntoForm(base, formMounted ? { ...base.values, ...liveValues.current } : base.values, values, documentVolumes);
    const result = advance(steps, 0);
    goTo(result.state);
  };

  const readDocuments = () => {
    if (!uploadFiles.length) return;
    setReading(true);
    setReadProgress(0);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      setReadProgress(Math.min(100, Math.round((elapsed / DOCUMENT_READ_DURATION_MS) * 100)));
      if (elapsed < DOCUMENT_READ_DURATION_MS) return;
      window.clearInterval(timer);
      const result = readQuotationDocuments(uploadFiles.map((file) => file.name));
      setRead(result);
      setReading(false);
      openDataStep(result.values, result.volumes);
    }, 100);
  };

  const skipDocuments = () => {
    if (formMounted) {
      // A card chosen after coming back to ①: pour it into what the form
      // holds now, without touching anything already filled.
      if (chosenCard && chosenCard.id !== appliedCardId) {
        const base = snapshot ?? formInitial;
        pourIntoForm(base, { ...base.values, ...liveValues.current }, read?.values ?? {});
      }
      goTo(advance(steps, 0).state);
      return;
    }
    openDataStep({});
  };

  const resumeDraft = (saved: SavedDraft) => {
    setFormInitial(saved.draft);
    setSnapshot(saved.draft);
    setRead(saved.read);
    setExporter(saved.exporter);
    setFormKey((key) => key + 1);
    setFormMounted(true);
    goTo({ current: 'dados', reviewReached: false });
  };

  // ── ② Dados da carga ────────────────────────────────────────────────────
  const continueFromData = (draft: ManualFormDraft) => {
    const result = advance(steps, hardblocks(draft).blocks.length);
    if (!result.ok) return;
    setSnapshot(draft);
    if (!deadline) setDeadline(draft.values.desired_deadline ?? '');
    persistDraft(draft);
    goTo(result.state);
  };

  const saveDraft = (draft: ManualFormDraft) => {
    setSnapshot(draft);
    persistDraft(draft);
    toast.success('Rascunho salvo neste navegador. Você pode sair e continuar depois.');
  };

  // ── ③ Agentes e prazo ───────────────────────────────────────────────────
  const route = routeOf(snapshot);
  const key = routeKey(route);
  const selected = agentSel && agentSel.key === key ? agentSel.ids : null;

  const continueFromAgents = (agents: PortalAgent[]) => {
    setChosenAgents(agents);
    setAgentSel({ key, ids: new Set(agents.map((agent) => agent.id)) });
    goTo(advance(steps, 0).state);
  };

  // ── ④ Revisar e enviar ──────────────────────────────────────────────────
  const finalDraft = snapshot ? withDeadline(snapshot, deadline) : null;
  const reviewSnapshot = useMemo(
    () => (finalDraft ? submittedSnapshot(finalDraft, exporterName) : null),
    [finalDraft, exporterName],
  );
  // Carga 1..N for the receipt: cargo 1 is the form's own fields, the extras
  // get the shipment snapshot with their fields on top (`cargoSnapshot`, the
  // same one the hardblocks read).
  const reviewCargos = useMemo<ReviewCargo[]>(() => {
    if (!finalDraft) return [];
    const shipment = snapshotFromDraft(finalDraft, exporterName);
    return [
      { title: 'Carga 1', snapshot: shipment, volumes: finalDraft.volumes },
      ...(finalDraft.cargos ?? []).map((cargo, index) => ({
        title: `Carga ${index + 2}`,
        snapshot: cargoSnapshot(shipment, cargo),
        volumes: cargo.volumes,
      })),
    ];
  }, [finalDraft, exporterName]);
  const reviewIsFcl =
    finalDraft?.values.modal === 'MARITIMO' && finalDraft?.values.tipo_embarque === 'FCL';

  const documents = useMemo(() => {
    const seen = new Map<string, File>();
    for (const file of [...uploadFiles, ...attachmentFiles]) seen.set(file.name, file);
    return Array.from(seen.values());
  }, [uploadFiles, attachmentFiles]);

  const edit = (block: ReviewBlock) => {
    if (block !== 'agentes') setOpenSignal((n) => n + 1);
    landing.current =
      block === 'agentes' ? { kind: 'heading' } : { kind: 'field', field: EDIT_ANCHOR[block] };
    goTo(editBlock(steps, block));
  };

  const submit = async () => {
    if (!finalDraft || !reviewSnapshot) return;
    const report = hardblocks(finalDraft);
    const guard = guardSubmit(steps, report.blocks.length);
    if (!guard.ok) {
      setBounced(true);
      landing.current = { kind: 'summary' };
      goTo(guard.state);
      return;
    }
    setSubmitting(true);
    const result = await createFn(
      buildManualQuotationPayload(finalDraft, {
        clientId: null,
        exporterId: exporter?.id ?? null,
        attachmentNames: documents.map((file) => file.name),
        deliveryAddressApplies: report.applies.deliveryAddress,
        portalVolumes: true,
      }),
    );
    if (!result?.quotation) {
      setSubmitting(false);
      return;
    }
    await uploadManualAttachments(result.upload_urls, documents);
    setDemoValue(DRAFT_KEY, null);
    onSent(result.quotation, {
      ...reviewSnapshot,
      // Lido por ninguém ainda: a revisão da Freitas não mostra a escolha. Ver
      // o PR do checkout.
      agentes_preferidos: chosenAgents.map((agent) => agent.name),
    });
  };

  const stepNumber = QUOTATION_STEPS.indexOf(steps.current) + 1;
  const appliedCard = appliedCardId && chosenCard?.id === appliedCardId ? chosenCard : null;

  // Campo em branco com sugestão em Particularidades (data de chegada,
  // perigosa, seguro): o recibo oferece a sugestão em vez de um "não
  // informado" seco. Aplicar remonta o formulário a partir do snapshot, para o
  // ② e o ④ não divergirem.
  const reviewSuggestions = finalDraft
    ? suggestFromParticularities(
        finalDraft.values.observations,
        {
          data_limite_necessidade: finalDraft.values.data_limite_necessidade,
          carga_perigosa: finalDraft.values.carga_perigosa,
          insurance_required: finalDraft.values.insurance_required,
        },
        ignoredFor(ignored, finalDraft.values.observations),
      )
    : [];
  const applyReviewSuggestion = (suggestion: ParticularitySuggestion) => {
    if (!snapshot) return;
    const values = { ...snapshot.values };
    let flags = snapshot.flags;
    if (suggestion.field === 'carga_perigosa') {
      // Same effect as answering "Não" at the top of step ②.
      values.carga_perigosa = 'NAO';
      values.un_number = '';
      values.imo_class = '';
      flags = { ...flags, cargaPerigosaDeclarada: false };
    } else if (suggestion.field === 'insurance_required') {
      values.insurance_required = suggestion.value as ManualFormValues['insurance_required'];
    } else {
      values.data_limite_necessidade = suggestion.value;
    }
    const next: ManualFormDraft = { ...snapshot, values, flags };
    setSnapshot(next);
    setFormInitial(next);
    setFormKey((k) => k + 1);
    persistDraft(next);
  };
  const reviewOffers = Object.fromEntries(
    reviewSuggestions.map((suggestion) => [
      suggestion.field,
      { label: reviewOfferLabel(suggestion), apply: () => applyReviewSuggestion(suggestion) },
    ]),
  );

  return (
    <div ref={topRef} className="scroll-mt-4 space-y-8">
      <StepBar
        state={steps}
        sticky={!offline}
        onNavigate={(step: QuotationStep) => goTo(navigateTo(steps, step))}
      />

      <div ref={panelRef} className="min-w-0 space-y-6">
        {/* The step bar already shows the step name; the heading stays for
            screen readers and as the focus target after each step change. */}
        <h2 ref={headingRef} tabIndex={-1} className="sr-only">
          Passo {stepNumber} de {QUOTATION_STEPS.length}: {QUOTATION_STEP_LABELS[steps.current]}
        </h2>

        {steps.current === 'documentos' && (
          <>
            <DocumentsStep
              autoFill={autoFill}
              files={uploadFiles}
              onFilesChange={setUploadFiles}
              reading={reading}
              progress={readProgress}
              onRead={readDocuments}
              onSkip={skipDocuments}
              alreadyRead={read !== null}
              saved={formMounted ? null : savedDraft}
              onResume={resumeDraft}
              onDiscard={() => setDemoValue(DRAFT_KEY, null)}
              frequent={frequent}
              chosen={chosenCard}
              onChoose={(card) => setChosenCard((current) => (current?.id === card.id ? null : card))}
            />
            {directClose}
          </>
        )}

        {formMounted && (
          <div hidden={steps.current !== 'dados'} className="space-y-4">
            {bounced && (
              <p role="alert" className="portal-body rounded-lg border border-portal-warning/40 bg-portal-warning/10 px-4 py-3 text-foreground">
                Antes de enviar, responda o que falta abaixo. Depois de continuar,
                você volta para a revisão.
              </p>
            )}
            <ManualForm
              key={formKey}
              clientId={null}
              onQuotationCreated={() => undefined}
              disabled={submitting}
              attachmentFiles={attachmentFiles}
              onAttachmentFilesChange={setAttachmentFiles}
              createFn={createFn}
              initialValues={initialValues}
              exporterId={exporter?.id ?? null}
              draft={{ initial: formInitial, onSave: saveDraft, onReview: continueFromData }}
              submitLabel="Continuar"
              hardblocks={hardblocks}
              blockedCopy={{
                purpose: 'para seguir',
                hint: '',
                ready: 'Tudo certo: nada falta para seguir.',
                note: (count) => (count === 1 ? 'Falta 1' : `Faltam ${count}`),
              }}
              questionsFirst={{
                title: 'Falta responder',
                readCount: read && read.fields.length > 0 ? read.fields.length : null,
                openSignal,
                notice: historyNotice,
                sourceLine:
                  (read && read.sources.length > 0) || appliedCard ? (
                    <div className="space-y-1">
                      {read && read.sources.length > 0 && (
                        <p className="flex flex-wrap items-center gap-1.5 text-sm text-foreground/75">
                          <FileCheck2 aria-hidden="true" className="h-4 w-4 shrink-0 text-portal-neutral" />
                          Lido de {read.sources.join(', ')}
                        </p>
                      )}
                      {appliedCard && (
                        <p className="flex items-start gap-1.5 text-sm text-foreground/75">
                          <Repeat aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-portal-neutral" />
                          <span className="min-w-0">
                            Campos vazios completados com a cotação frequente {appliedCard.route} ·{' '}
                            {appliedCard.product}. Valores e pesos são deste embarque.
                          </span>
                        </p>
                      )}
                    </div>
                  ) : undefined,
              }}
              hideDesiredDeadline
              documentValues={read?.values}
              documentVolumes={read?.volumes}
              ignoredSuggestions={{ value: ignored, onChange: setIgnored }}
              observationSuggestions={(text, current, ignored) =>
                suggestFromParticularities(
                  text,
                  {
                    data_limite_necessidade: current.data_limite_necessidade,
                    carga_perigosa: current.carga_perigosa,
                    insurance_required: current.insurance_required,
                  },
                  ignored,
                )
              }
              clientFacing
              onValuesChange={handleValuesChange}
              helpTips={QUOTATION_HELP}
              multiCargo
              exporterSection={
                <PortalExporterSelect
                  value={exporter?.id ?? null}
                  onChange={setExporter}
                  disabled={submitting}
                />
              }
            />
          </div>
        )}

        {steps.current === 'agentes' && (
          <AgentsStep
            route={route}
            selected={selected}
            onSelectedChange={(ids) => setAgentSel({ key, ids })}
            deadline={deadline}
            onDeadlineChange={setDeadline}
            onContinue={continueFromAgents}
          />
        )}

        {steps.current === 'revisar' && reviewSnapshot && (
          <ReviewStep
            snapshot={reviewSnapshot}
            cargos={reviewCargos}
            fcl={reviewIsFcl}
            agentNames={chosenAgents.map((agent) => agent.name)}
            documents={documents.map((file) => file.name)}
            submitting={submitting}
            onEdit={edit}
            onSubmit={submit}
            deadline={deadline}
            offers={reviewOffers}
          />
        )}
      </div>
    </div>
  );
}

function DocumentsStep({
  autoFill,
  files,
  onFilesChange,
  reading,
  progress,
  onRead,
  onSkip,
  alreadyRead,
  saved,
  onResume,
  onDiscard,
  frequent,
  chosen,
  onChoose,
}: {
  autoFill: boolean;
  files: File[];
  onFilesChange: (files: File[]) => void;
  reading: boolean;
  progress: number;
  onRead: () => void;
  onSkip: () => void;
  alreadyRead: boolean;
  saved: SavedDraft | null;
  onResume: (saved: SavedDraft) => void;
  onDiscard: () => void;
  frequent: FrequentQuotation[];
  chosen: FrequentQuotation | null;
  onChoose: (card: FrequentQuotation) => void;
}) {
  return (
    <div className="space-y-4">
      {saved && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-indigo-800/30 bg-brand-indigo-100 px-4 py-3"
        >
          <p className="portal-body flex items-center gap-2 text-foreground/80">
            <History className="h-5 w-5 shrink-0 text-brand-indigo" />
            Você tem uma solicitação em preparo, salva em{' '}
            {new Date(saved.savedAt).toLocaleString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })}
            .
          </p>
          <span className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={onDiscard}>
              Descartar
            </Button>
            <Button type="button" variant="outline" onClick={() => onResume(saved)}>
              Continuar de onde parei
            </Button>
          </span>
        </div>
      )}

      {frequent.length > 0 && (
        <FrequentQuotations frequent={frequent} chosen={chosen} onChoose={onChoose} autoFill={autoFill} />
      )}

      {!autoFill ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border p-6">
          <FileText className="h-6 w-6 text-portal-neutral" />
          <h3 className="portal-h3">Sem leitura automática de documentos</h3>
          <p className="portal-body max-w-2xl text-foreground/75">
            Na sua conta ninguém lê os documentos para montar a cotação: não há
            operação da Freitas nem integração por trás. Preencha os dados no
            próximo passo e anexe os arquivos em “Documentos de apoio”.
          </p>
          <Button type="button" onClick={onSkip} className="mt-2">
            Continuar <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <h3 className="portal-h3">Documentos que preenchem a cotação</h3>
            <p className="text-sm text-foreground/75">
              PO ou pedido, Invoice, Packing List ou o próprio e-mail do
              exportador. A IA lê esses documentos e preenche o próximo passo;
              você só confere. BL e certificado de origem são documentos de
              apoio: anexe no próximo passo, em “Documentos de apoio”.
            </p>
          </div>
          <UploadZone
            files={files}
            onFilesChange={onFilesChange}
            msgUploadProgress={0}
            isUploading={reading}
            title="Arraste aqui os documentos que preenchem a cotação"
            expectedDocuments={PORTAL_EXPECTED_DOCUMENTS}
          />
          {reading && (
            <div role="status" className="space-y-2">
              <p className="portal-body flex items-center gap-2 text-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-brand-indigo" />
                Lendo os documentos…
              </p>
              <Progress value={progress} aria-label="Leitura dos documentos" />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onSkip} disabled={reading}>
              {alreadyRead
                ? 'Continuar sem ler de novo'
                : chosen
                  ? 'Continuar sem documentos'
                  : 'Preencher sem documentos'}
            </Button>
            <Button type="button" onClick={onRead} disabled={!files.length || reading}>
              {reading ? 'Lendo…' : 'Ler documentos e continuar'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * "Começar de uma cotação frequente": até três cartões, acima do upload.
 * Discreto, no desenho dos passos (borda fina, sem caixa colorida); empilham
 * em uma coluna abaixo de `sm`, então não há rolagem lateral no celular.
 */
function FrequentQuotations({
  frequent,
  chosen,
  onChoose,
  autoFill,
}: {
  frequent: FrequentQuotation[];
  chosen: FrequentQuotation | null;
  onChoose: (card: FrequentQuotation) => void;
  autoFill: boolean;
}) {
  return (
    <section aria-labelledby="cotacao-frequente-titulo" className="space-y-2">
      <h3 id="cotacao-frequente-titulo" className="text-base font-semibold text-foreground">
        Começar de uma cotação frequente
      </h3>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {frequent.map((card) => {
          const selected = chosen?.id === card.id;
          return (
            <li key={card.id} className="min-w-0">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onChoose(card)}
                className={cn(
                  'flex h-full w-full min-w-0 flex-col items-start gap-1 rounded-lg border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected ? 'border-brand-indigo-800 ring-1 ring-brand-indigo-800' : 'border-border',
                )}
              >
                <span className="flex w-full items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-medium text-foreground">{card.route}</span>
                  {selected && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-brand-indigo">
                      <Check aria-hidden="true" className="h-4 w-4" />
                      Escolhida
                    </span>
                  )}
                </span>
                <span className="min-w-0 break-words text-sm text-foreground/75">
                  {card.modal} · {card.product}
                </span>
                <span className="text-[13px] text-portal-neutral">{card.usage}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-[13px] text-foreground/75">
        {chosen
          ? autoFill
            ? 'Os campos vazios do próximo passo vêm desta cotação; o que os documentos trouxerem vale mais. Valores e pesos você informa. Envie a invoice e o packing list abaixo.'
            : 'Os campos vazios do próximo passo vêm desta cotação. Valores e pesos você informa.'
          : 'Escolha uma para não digitar rota, modal e mercadoria de novo.'}
      </p>
    </section>
  );
}
