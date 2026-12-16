'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, ChevronDown, Plus, UploadCloud, X } from 'lucide-react';
import {
  Button,
  Combobox,
  MultiCombobox,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@/components/ui';
import {
  AIRPORTS_DEPARTURE_OPTIONS,
  AIRPORTS_DESTINATION_OPTIONS,
  INCOTERM_OPTIONS,
  PORTS_DEPARTURE_OPTIONS,
  PORTS_DESTINATION_OPTIONS,
} from '@/constants';
import { cn } from '@/lib/utils';
import { createQuotation } from '@/hooks/use-quotations';
import { uploadFileToS3 } from '@/lib/upload-file';
import { defaultDeadlineDatetimeLocal, dnaInsuranceDefault, getFieldVisibility, parseBool, parseBrNumber, resolveDnaDestinationYard, todayISODate } from '@/utils/quotation-fields';
import type {
  CargaPerigosa,
  CreateEquipmentItem,
  CreateQuotationPayload,
  CreateVolumeItem,
  Currency,
  Quotation,
  QuotationModal,
  ServiceType,
  TipoCotacao,
  TipoEmbarque,
} from '@/types/quotation';
import type { ClientDna, PriceOrPerformance } from '@/types/client';
import { CardSection } from '@arboria-tech/arboria-ui';
import { ACCEPTED_UPLOAD_TYPES, getFileIcon } from '@/lib/file-icons';
import { EquipmentDialog } from './equipment-dialog';
import { EquipmentsTable } from './equipments-table';
import { VolumeDialog } from './volume-dialog';
import { VolumesTable } from './volumes-table';
import {
  FieldBlockHint,
  FieldBlocksProvider,
  FieldBlocksSummary,
  FieldCollapse,
  FieldHintStyleProvider,
  FieldReadProvider,
  ObservationSuggestions,
  ReadMark,
  SubmitBlockedNote,
  fieldAnchor,
  goToField,
} from './field-blocks';
import { PendingQuestions, ReadyCheck, type PendingQuestionsApi } from './pending-questions';
import { SegmentedChoice, YES_NO_OPTIONS } from './segmented-choice';
import { answeredProgress, askedQuestions } from '@/app/portal/_shared/demo/quotation-checkout';
import {
  ignoreSuggestion as addIgnored,
  ignoredFor,
  reconcileIgnored,
  splitSuggestionsByQuestion,
  suggestionValueLabel,
  type IgnoredSuggestions,
} from '@/app/portal/_shared/demo/particularities-suggestions';
import { useBottomActionBar } from '@/app/portal/_shared/use-bottom-action-bar';
import type { HardblockReport } from '@/app/portal/_shared/demo/quotation-hardblocks';
import { HelpTip } from '@/components/help-tip';
import {
  cargoCountSummary,
  cargoField,
  combinedProductLabel,
  countVolumes,
  emptyCargo,
  extraCargoLines,
  type ExtraCargo,
} from '@/app/portal/_shared/demo/quotation-cargos';
import {
  cargoVolumeBrief,
  formatVolumeTotals,
  shipmentVolumeTotals,
  volumesForPayload,
} from '@/app/portal/_shared/demo/quotation-volumes';
import { ExtraCargoCard } from './extra-cargo-card';
import { CargoVolumesEditor } from './cargo-volumes-editor';
import { CLIENT_INSURANCE_QUESTION } from './field-blocks';

export { CLIENT_INSURANCE_QUESTION };
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const manualFormSchema = z.object({
  // Embarque
  tipo_cotacao: z.enum(['REAL', 'ESTIMATIVA']).optional(),
  data_cotacao: z.string().optional(),
  service_type: z.enum(['IMPORTACAO', 'EXPORTACAO']).optional(),
  modal: z.enum(['AEREO', 'MARITIMO', 'RODOVIARIO']).optional(),
  tipo_embarque: z.enum(['FCL', 'LCL', 'BREAK_BULK']).optional(),
  origin: z.string().optional(),
  porto_embarque: z.string().optional(),
  porto_destino: z.array(z.string()).optional(),
  aeroporto_embarque: z.string().optional(),
  aeroporto_destino: z.array(z.string()).optional(),
  incluir_entrega_destino_final: z.enum(['', 'true', 'false']).optional(),
  endereco_entrega_final: z.string().optional(),
  incoterm: z.string().optional(),
  ptax_negociada: z.string().optional(),
  price_or_performance: z.enum(['', 'PRECO', 'PERFORMANCE']).optional(),
  // Mercadoria
  product: z.string().optional(),
  // Portal-only (Cotação V2 hardblocks): the analyst form never renders it.
  ncm: z.string().optional(),
  carga_perigosa: z.enum(['NAO', 'RA', 'IMO']).optional(),
  un_number: z.string().optional(),
  imo_class: z.string().optional(),
  stackability: z.enum(['', 'true', 'false']).optional(),
  carga_tombavel: z.enum(['', 'true', 'false']).optional(),
  temperatura_min: z.string().optional(),
  temperatura_max: z.string().optional(),
  // Condicoes
  desired_deadline: z.string().optional(),
  data_prontidao: z.string().min(1, 'Data de prontidão é obrigatória'),
  data_limite_necessidade: z.string().optional(),
  declared_value: z.string().optional(),
  declared_value_currency: z.enum(['BRL', 'USD', 'EUR', 'GBP', 'CNY', 'ARS', 'CLP', 'MXN', 'CHF']).optional(),
  insurance_required: z.enum(['', 'true', 'false']).optional(),
  destination_yard: z.string().optional(),
  client_reference: z.string().optional(),
  observations: z.string().optional(),
});

export type ManualFormValues = z.infer<typeof manualFormSchema>;

/**
 * With `hardblocks` the Orsi list is the ONLY gate to sending (Cotação V2): a
 * required field outside it would enable the button and then refuse the click
 * with an error at the bottom of the page. Readiness date is the one such
 * field; the backend create does not require it either.
 */
const hardblockFormSchema = manualFormSchema.extend({
  data_prontidao: z.string().optional(),
});

/** Renders children only while `open`: the analyst form's plain behaviour. */
function PlainReveal({ open, children }: { open: boolean; className?: string; closedOffset?: string; children: React.ReactNode }) {
  return open ? <>{children}</> : null;
}

export type ManualFormDraft = {
  values: Partial<ManualFormValues>;
  equipments: CreateEquipmentItem[];
  volumes: CreateVolumeItem[];
  flags?: Partial<Record<'showRefrigerada' | 'agenteDefineLocalColeta' | 'agenteDefinePortoEmbarque' | 'agenteDefinePortoDestino' | 'agenteDefineAeroportoEmbarque' | 'agenteDefineAeroportoDestino' | 'cargaPerigosaDeclarada', boolean>>;
  /** Cargas 2..N (portal, `multiCargo`). A carga 1 são os campos de sempre. */
  cargos?: ExtraCargo[];
};

interface ManualFormProps {
  draft?: {
    initial: ManualFormDraft;
    onSave: (snapshot: ManualFormDraft) => void;
    onReview: (snapshot: ManualFormDraft) => void;
    onSaveTemplate?: (snapshot: ManualFormDraft) => void;
    onAssist?: (snapshot: ManualFormDraft) => void;
  };
  clientId: string | null;
  /**
   * `snapshot` is what the client typed, for callers that keep a copy of it
   * (the portal's Cotação V2 stores it to diff the next submission).
   */
  onQuotationCreated: (quotation: Quotation, snapshot?: ManualFormDraft) => void;
  disabled?: boolean;
  clientDna?: ClientDna | null;
  attachmentFiles?: File[];
  onAttachmentFilesChange?: (files: File[]) => void;
  createFn?: typeof createQuotation;
  /**
   * Optional exporter step. The portal renders its own self-service selector
   * here (pick an existing exporter or register a new one); the analyst screen
   * passes nothing and the block is omitted entirely. Kept as a slot so this
   * shared form does not have to import portal-only components.
   */
  exporterSection?: React.ReactNode;
  /** Exporter chosen in `exporterSection`, submitted as `exporter_id`. */
  exporterId?: string | null;
  /**
   * Seed values merged over the blank defaults. Used by the portal's "Cotar
   * agora" deep link from the Radar de Preços, which arrives knowing the modal
   * and the two ports. Only the fields it names are touched — everything else
   * keeps the same blank default, so a partial seed never hides a required
   * field. The analyst screen passes nothing and behaves exactly as before.
   */
  initialValues?: Partial<ManualFormValues>;
  /**
   * Label of the submit button. Optional, and the default is exactly the text
   * this form has always shown — the analyst screen passes nothing and is
   * unchanged. The portal's Cotação V2 overrides it with "Enviar para a
   * Freitas": there the click no longer ends in a quotation the client then
   * dispatches themselves, it ends in the Freitas' review queue.
   */
  submitLabel?: string;
  /**
   * Blocking rules evaluated on every change (portal Cotação V2 only). When
   * present the form shows a "faltam N itens" summary, the reason under each
   * pending field, reveals the conditional fields the rules ask for, asks the
   * dangerous-goods question explicitly (Sim/Não, no default) and keeps the
   * submit disabled until nothing blocks. Absent — the analyst screen — none of
   * it renders.
   */
  hardblocks?: (snapshot: ManualFormDraft) => HardblockReport;
  /**
   * The CLIENT is filling the form (portal). Labels speak to them in the second
   * person: "Referência do cliente" written to the client reads as if a third
   * party were meant. The analyst screen passes nothing and keeps its wording.
   */
  clientFacing?: boolean;
  /**
   * Texto do "?" de ajuda por campo (portal). Só os campos que geram duvida;
   * a tela do analista nao passa nada e nao ganha icone nenhum.
   */
  helpTips?: Partial<Record<ManualFormHelpField, string>>;
  /** Called on every change (portal: "você já embarcou esta carga"). */
  onValuesChange?: (values: Partial<ManualFormValues>) => void;
  /**
   * Portal: the Carga column becomes a list of cards ("Carga 1", "Carga 2"...)
   * with "+ Adicionar carga". Cargo 1 is the form's own fields; cargos 2..N are
   * `ExtraCargoCard`s. Shipment-wide cargo fields (FCL equipments, mandatory
   * insurance) move below the cards. The analyst screen passes nothing.
   */
  multiCargo?: boolean;
  /**
   * Portal stepped flow: the response deadline is asked in a later step, so the
   * field leaves this form. Its value stays in the form state (default +2 days)
   * and the caller overrides it. The analyst screen passes nothing.
   */
  hideDesiredDeadline?: boolean;
  /**
   * Portal: what the document reading filled, by field. A field whose current
   * value still equals the read one wears a discreet "lido do documento" mark;
   * once the client changes it, the mark goes. The analyst passes nothing.
   */
  documentValues?: Record<string, string | string[]>;
  /**
   * Portal: the volume rows the document reading (packing list) filled for
   * cargo 1. While the rows are still exactly these, the block wears the
   * "lido do documento" mark. The analyst passes nothing.
   */
  documentVolumes?: CreateVolumeItem[];
  /**
   * Portal: suggestions from the free text (labelled "Particularidades" when
   * present) for fields that have their own control. Shown under the box with
   * "Usar" / "Ignorar"; nothing is applied without the click.
   */
  observationSuggestions?: (
    text: string,
    current: Partial<ManualFormValues>,
    ignored: ReadonlySet<string>,
  ) => ObservationSuggestion[];
  /**
   * Portal stepped flow: who owns the ignored suggestions. Step ④ must not
   * offer again what step ② ignored, and the form is remounted when ④ applies
   * one, so the list lives in the flow. Editing Particularidades clears it.
   * Without it the form keeps its own list.
   */
  ignoredSuggestions?: {
    value: IgnoredSuggestions | null;
    onChange: (next: IgnoredSuggestions | null) => void;
  };
  /** Portal stepped flow: the hardblock copy speaks of the step, not of sending. */
  blockedCopy?: {
    /** "para seguir" in "Faltam 3 itens para seguir". */
    purpose: string;
    hint: string;
    ready: string;
    /** Next to the disabled button: "Complete os 3 itens acima para continuar". */
    note: (count: number) => string;
  };
  /**
   * Portal step ② (09/12/2026): "começar pelo que falta". The pending
   * hardblocks become one-click questions at the top (`PendingQuestions`), the
   * full form folds into "Conferir o que a IA leu (N campos)", a pending field
   * shows only an amber border, and the footer is a sticky "Faltam N /
   * Continuar". Needs `hardblocks`. The analyst passes nothing.
   */
  questionsFirst?: {
    /** Heading of the questions ("Responda para continuar"). */
    title: string;
    /** Fields the document reading filled; `null` = no reading (form opens). */
    readCount: number | null;
    /** "Lido de invoice.pdf": one line above the folded form. */
    sourceLine?: React.ReactNode;
    /** Rendered between the questions and the source line. */
    notice?: React.ReactNode;
    /** Bump it to unfold the full form (the "Editar" of step ④). */
    openSignal?: number;
  };
}

export interface ObservationSuggestion {
  id: string;
  field: 'data_limite_necessidade' | 'carga_perigosa' | 'insurance_required';
  value: string;
  question: string;
  acceptLabel?: string;
}

export type ManualFormHelpField =
  | 'incoterm'
  | 'price_or_performance'
  | 'carga_perigosa'
  | 'un_number'
  | 'stackability'
  | 'carga_tombavel'
  | 'declared_value'
  | 'ncm'
  | 'temperatura_min';

export interface ManualPayloadContext {
  clientId: string | null;
  exporterId?: string | null;
  /** Names of the files that go with the quotation (`files`). */
  attachmentNames?: string[];
  /** Hardblock mode: the incoterm requires the final delivery address. */
  deliveryAddressApplies?: boolean;
  /**
   * Portal volume rows (`multiCargo`): blank rows are dropped and `volume_m3`
   * is the CBM of `quotation-volumes.ts`. The analyst passes nothing: its
   * dialog stores the air chargeable weight in that same field.
   */
  portalVolumes?: boolean;
}

/**
 * The create payload for a form snapshot. Extracted from the submit so the
 * portal's stepped flow (which reviews the snapshot before creating it) sends
 * EXACTLY what this form sends: one builder, two callers.
 */
export function buildManualQuotationPayload(
  draft: ManualFormDraft,
  ctx: ManualPayloadContext,
): CreateQuotationPayload {
  const values = draft.values;
  const flags = draft.flags ?? {};
  const extras = draft.cargos ?? [];
  // Portal: blank rows stay out, and each line carries the CBM of
  // `quotation-volumes.ts` as `volume_m3` — what the RFQ summary and the
  // proposal card add up later.
  const joined = [...draft.volumes, ...extras.flatMap((cargo) => cargo.volumes)];
  const allVolumes = ctx.portalVolumes ? volumesForPayload(joined) : joined;
  return {
    source: 'manual',
    client_id: ctx.clientId ?? undefined,
    exporter_id: ctx.exporterId || undefined,
    tipo_cotacao: values.tipo_cotacao as TipoCotacao | undefined,
    data_cotacao: values.data_cotacao || undefined,
    service_type: values.service_type as ServiceType | undefined,
    modal: values.modal as QuotationModal | undefined,
    tipo_embarque: values.tipo_embarque as TipoEmbarque | undefined,
    origin: flags.agenteDefineLocalColeta ? undefined : (values.origin || undefined),
    porto_embarque: values.porto_embarque || undefined,
    porto_destino: values.porto_destino?.length ? values.porto_destino : undefined,
    aeroporto_embarque: values.aeroporto_embarque || undefined,
    aeroporto_destino: values.aeroporto_destino?.length ? values.aeroporto_destino : undefined,
    incluir_entrega_destino_final: parseBool(values.incluir_entrega_destino_final),
    endereco_entrega_final:
      values.incluir_entrega_destino_final === 'true' || ctx.deliveryAddressApplies
        ? values.endereco_entrega_final || undefined
        : undefined,
    incoterm: values.incoterm || undefined,
    ptax_negociada: values.ptax_negociada || undefined,
    price_or_performance: (values.price_or_performance || undefined) as PriceOrPerformance | undefined,
    // Several cargos: today's backend has ONE product field, so it gets a
    // composed label ("Peças + 2 outras cargas") that every later screen
    // reads as is. The full list goes to the observations below and to the
    // review snapshot; the target payload is docs/spec-cotacao-multiplas-cargas.md.
    product: extras.length
      ? combinedProductLabel([values.product ?? '', ...extras.map((cargo) => cargo.product)])
      : values.product || undefined,
    ncm: values.ncm || undefined,
    carga_perigosa: values.carga_perigosa as CargaPerigosa | undefined,
    un_number: values.un_number || undefined,
    imo_class: values.imo_class || undefined,
    stackability: parseBool(values.stackability),
    carga_tombavel: parseBool(values.carga_tombavel),
    temperatura_min: values.temperatura_min ? parseFloat(values.temperatura_min) : undefined,
    temperatura_max: values.temperatura_max ? parseFloat(values.temperatura_max) : undefined,
    desired_deadline: values.desired_deadline ? new Date(values.desired_deadline).toISOString() : undefined,
    data_prontidao: values.data_prontidao || undefined,
    data_limite_necessidade: values.data_limite_necessidade || undefined,
    declared_value: values.declared_value ? parseBrNumber(values.declared_value) : undefined,
    declared_value_currency: values.declared_value_currency as Currency | undefined,
    insurance_required: parseBool(values.insurance_required),
    agente_define_local_coleta: flags.agenteDefineLocalColeta || undefined,
    agente_define_porto_embarque: flags.agenteDefinePortoEmbarque || undefined,
    agente_define_porto_destino: flags.agenteDefinePortoDestino || undefined,
    agente_define_aeroporto_embarque: flags.agenteDefineAeroportoEmbarque || undefined,
    agente_define_aeroporto_destino: flags.agenteDefineAeroportoDestino || undefined,
    destination_yard: values.destination_yard || undefined,
    client_reference: values.client_reference || undefined,
    // The agents read the observations: with several cargos they also get the
    // volumes of each one and the shipment total, from the same totals the
    // form and the receipt show.
    observations: extras.length
      ? [
          values.observations?.trim(),
          `Cargas adicionais:\n${extraCargoLines(extras).join('\n')}`,
          `Volumes por carga:\n${cargoVolumeBrief([
            { product: values.product ?? '', volumes: draft.volumes },
            ...extras,
          ]).join('\n')}`,
        ].filter(Boolean).join('\n\n')
      : values.observations || undefined,
    equipments: draft.equipments.length > 0 ? draft.equipments : undefined,
    volumes: allVolumes.length > 0 ? allVolumes : undefined,
    files: ctx.attachmentNames?.length ? ctx.attachmentNames : undefined,
  };
}

/** Sends each attachment to its presigned URL, matched by file name. */
export async function uploadManualAttachments(
  uploadUrls: { filename: string; upload_url: string }[] | undefined,
  files: File[] | undefined,
): Promise<void> {
  if (!files?.length || !uploadUrls?.length) return;
  await Promise.all(
    uploadUrls.map(async (info) => {
      const file = files.find((f) => f.name === info.filename);
      if (!file) return;
      await uploadFileToS3(info.upload_url, file);
    }),
  );
}

export function ManualForm({ clientId, onQuotationCreated, disabled, clientDna, attachmentFiles, onAttachmentFilesChange, createFn = createQuotation, exporterSection, exporterId, initialValues, draft, submitLabel, hardblocks, clientFacing, helpTips, onValuesChange, multiCargo, hideDesiredDeadline, documentValues, documentVolumes, observationSuggestions, ignoredSuggestions: ignoredControl, blockedCopy, questionsFirst }: ManualFormProps) {
  // O rotulo com o "?" ao lado. Botao FORA do <label>: dentro dele, o clique
  // no "?" tambem focaria o campo.
  const withTip = (field: ManualFormHelpField, label: string, node: React.ReactNode) =>
    helpTips?.[field] ? (
      <div className="flex items-center gap-0.5">
        {node}
        <HelpTip label={label} text={helpTips[field]!} />
      </div>
    ) : (
      node
    );
  // Label plus the "lido do documento" icon, only where a reading exists.
  const withRead = (field: string, node: React.ReactNode) =>
    documentValues ? (
      <div className="flex items-center gap-1">
        {node}
        <ReadMark field={field} />
      </div>
    ) : (
      node
    );
  // Two-up rows stack on a phone in the portal: at 375px two selects side by
  // side cut "FOB - Free On Board" to "FOB - Fr...". The analyst keeps 2 cols.
  const pairGrid = cn('grid gap-3', clientFacing ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2');
  const span2 = clientFacing ? 'sm:col-span-2' : 'col-span-2';
  const [fullOpen, setFullOpen] = useState(questionsFirst ? questionsFirst.readCount === null : true);
  const [seenOpenSignal, setSeenOpenSignal] = useState(questionsFirst?.openSignal ?? 0);
  if ((questionsFirst?.openSignal ?? 0) !== seenOpenSignal) {
    // Adjusted during render, not in an effect: the caller scrolls to a field
    // in the very next frame, and the field must already be visible then.
    setSeenOpenSignal(questionsFirst?.openSignal ?? 0);
    setFullOpen(true);
  }
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDraggingAttachments, setIsDraggingAttachments] = useState(false);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [equipments, setEquipments] = useState<CreateEquipmentItem[]>(draft?.initial.equipments ?? []);
  const [volumes, setVolumes] = useState<CreateVolumeItem[]>(draft?.initial.volumes ?? []);
  const [equipmentDialogOpen, setEquipmentDialogOpen] = useState(false);
  const [editingEquipmentIndex, setEditingEquipmentIndex] = useState<number | null>(null);
  const [volumeDialogOpen, setVolumeDialogOpen] = useState(false);
  const [editingVolumeIndex, setEditingVolumeIndex] = useState<number | null>(null);
  // Which cargo the volume dialog writes to: 1 = the form's own volumes,
  // 2..N = `extraCargos[n - 2]`.
  const [volumeCargo, setVolumeCargo] = useState(1);
  const [extraCargos, setExtraCargos] = useState<ExtraCargo[]>(draft?.initial.cargos ?? []);
  const cargoSeq = useRef(extraCargos.length);
  const [focusCargoId, setFocusCargoId] = useState<string | null>(null);
  const addCargoRef = useRef<HTMLButtonElement>(null);
  const [showRefrigerada, setShowRefrigerada] = useState(draft?.initial.flags?.showRefrigerada ?? false);
  const [agenteDefineLocalColeta, setAgenteDefineLocalColeta] = useState(draft?.initial.flags?.agenteDefineLocalColeta ?? false);
  const [agenteDefinePortoEmbarque, setAgenteDefinePortoEmbarque] = useState(draft?.initial.flags?.agenteDefinePortoEmbarque ?? false);
  const [agenteDefinePortoDestino, setAgenteDefinePortoDestino] = useState(draft?.initial.flags?.agenteDefinePortoDestino ?? false);
  const [agenteDefineAeroportoEmbarque, setAgenteDefineAeroportoEmbarque] = useState(draft?.initial.flags?.agenteDefineAeroportoEmbarque ?? false);
  const [agenteDefineAeroportoDestino, setAgenteDefineAeroportoDestino] = useState(draft?.initial.flags?.agenteDefineAeroportoDestino ?? false);
  // "Sim" to dangerous goods before a classification is chosen — a state the
  // `carga_perigosa` enum cannot hold. Only the hardblock mode asks it.
  const [cargaPerigosaDeclarada, setCargaPerigosaDeclarada] = useState(draft?.initial.flags?.cargaPerigosaDeclarada ?? false);
  const [ownIgnored, setOwnIgnored] = useState<IgnoredSuggestions | null>(null);
  const ignoredState = ignoredControl ? ignoredControl.value : ownIgnored;
  const setIgnoredState = ignoredControl ? ignoredControl.onChange : setOwnIgnored;

  const form = useForm<ManualFormValues>({
    resolver: zodResolver(hardblocks ? hardblockFormSchema : manualFormSchema),
    defaultValues: {
      tipo_cotacao: undefined,
      data_cotacao: todayISODate(),
      service_type: undefined,
      modal: undefined,
      tipo_embarque: undefined,
      origin: '',
      porto_embarque: '',
      porto_destino: [],
      aeroporto_embarque: '',
      aeroporto_destino: [],
      incluir_entrega_destino_final: '',
      endereco_entrega_final: '',
      incoterm: undefined,
      ptax_negociada: undefined,
      price_or_performance: '',
      product: '',
      carga_perigosa: undefined,
      un_number: '',
      imo_class: '',
      stackability: '',
      carga_tombavel: '',
      temperatura_min: '',
      temperatura_max: '',
      desired_deadline: defaultDeadlineDatetimeLocal(2),
      data_prontidao: '',
      data_limite_necessidade: '',
      declared_value: '',
      declared_value_currency: 'BRL',
      insurance_required: '',
      destination_yard: '',
      client_reference: '',
      observations: '',
      // Merged last so a seeded field wins over its blank default, and only
      // over the ones it names.
      ...initialValues,
      ...draft?.initial.values,
    },
  });

  useEffect(() => {
    if (!onValuesChange) return;
    onValuesChange(form.getValues());
    const subscription = form.watch((values) => onValuesChange(values as Partial<ManualFormValues>));
    return () => subscription.unsubscribe();
  }, [form, onValuesChange]);

  const watchModal = form.watch('modal');
  const watchTipoEmbarque = form.watch('tipo_embarque');
  const watchCargaPerigosa = form.watch('carga_perigosa');
  const watchServiceType = form.watch('service_type');

  const {
    isMaritime,
    isAir,
    isRoad,
    isFCL,
    isExportation,
    showDestinationYard,
    showVolumeSection,
    showUnNumber,
    showImoClass,
  } = getFieldVisibility({
    modal: watchModal,
    tipo_embarque: watchTipoEmbarque,
    carga_perigosa: watchCargaPerigosa,
    service_type: watchServiceType,
  });

  // Portal (multiCargo): the volume rows show for EVERY shipment, from the
  // start (the analyst's `showVolumeSection` waits for the modal). In FCL they
  // are optional — the `volumes` hardblock skips FCL, which asks equipments.
  const showPortalVolumes = true;

  // Track which client's DNA has already been applied so that clearing a field
  // and triggering a re-render (or a component remount) does not re-populate it.
  const appliedDnaClientIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!clientDna) {
      appliedDnaClientIdRef.current = null;
      return;
    }
    // Skip if we have already applied suggestions for this client in this session.
    if (appliedDnaClientIdRef.current === clientDna.client_id) return;
    appliedDnaClientIdRef.current = clientDna.client_id;

    const current = form.getValues();
    if (!current.modal && clientDna.modality) {
      form.setValue('modal', clientDna.modality as ManualFormValues['modal']);
    }
    if (!current.tipo_embarque && clientDna.tipo_embarque) {
      form.setValue('tipo_embarque', clientDna.tipo_embarque as ManualFormValues['tipo_embarque']);
    }
    if (!current.destination_yard) {
      // Modal may be empty if being set for the first time in this same effect.
      const modal = current.modal || clientDna.modality || null;
      const tipoEmbarque = current.tipo_embarque || clientDna.tipo_embarque || null;
      const yard = resolveDnaDestinationYard(clientDna, modal, tipoEmbarque);
      if (yard) form.setValue('destination_yard', yard);
    }
    if (!current.price_or_performance && clientDna.price_or_performance) {
      form.setValue('price_or_performance', clientDna.price_or_performance);
    }
    if (!current.product && clientDna.cargo_profile) {
      form.setValue('product', clientDna.cargo_profile);
    }
    if (!current.insurance_required) {
      const d = dnaInsuranceDefault(clientDna.insurance_responsibility?.value);
      if (d) form.setValue('insurance_required', d);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientDna]);

  const cargaPerigosaActive = watchCargaPerigosa !== undefined && watchCargaPerigosa !== 'NAO';

  const handleAttachmentFiles = useCallback(
    (incoming: globalThis.File[]) => {
      if (!onAttachmentFilesChange) return;
      const existing = new Set((attachmentFiles ?? []).map((f) => f.name));
      const newFiles = incoming.filter((f) => !existing.has(f.name));
      onAttachmentFilesChange([...(attachmentFiles ?? []), ...newFiles]);
    },
    [attachmentFiles, onAttachmentFilesChange],
  );

  const handleAttachmentDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingAttachments(false);
      handleAttachmentFiles(Array.from(e.dataTransfer.files));
    },
    [handleAttachmentFiles],
  );

  const handleAttachmentInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleAttachmentFiles(Array.from(e.target.files ?? []));
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
  };

  const draftSnapshot = (values: Partial<ManualFormValues>): ManualFormDraft => ({
    values, equipments, volumes,
    flags: { showRefrigerada, agenteDefineLocalColeta, agenteDefinePortoEmbarque, agenteDefinePortoDestino, agenteDefineAeroportoEmbarque, agenteDefineAeroportoDestino, cargaPerigosaDeclarada },
    ...(multiCargo ? { cargos: extraCargos } : {}),
  });

  const extras = multiCargo ? extraCargos : [];
  const allVolumes = [...volumes, ...extras.flatMap((cargo) => cargo.volumes)];
  const updateCargo = (id: string, patch: Partial<ExtraCargo>) =>
    setExtraCargos((prev) => prev.map((cargo) => (cargo.id === id ? { ...cargo, ...patch } : cargo)));
  const addCargo = () => {
    cargoSeq.current += 1;
    const cargo = emptyCargo(`carga-extra-${cargoSeq.current}`);
    setExtraCargos((prev) => [...prev, cargo]);
    setFocusCargoId(cargo.id);
  };
  const removeCargo = (id: string) => {
    setExtraCargos((prev) => prev.filter((cargo) => cargo.id !== id));
    addCargoRef.current?.focus();
  };
  // A new card takes the focus on its first field: otherwise a keyboard user
  // who pressed "+ Adicionar carga" is left on the button with no sign of where
  // the new card went.
  useEffect(() => {
    if (!focusCargoId) return;
    const index = extraCargos.findIndex((cargo) => cargo.id === focusCargoId);
    setFocusCargoId(null);
    if (index === -1) return;
    const target = document.getElementById(`${fieldAnchor(cargoField(index + 2, 'product'))}-input`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.focus({ preventScroll: true });
  }, [focusCargoId, extraCargos]);

  // Re-evaluated on every render, and `watch()` re-renders on every change:
  // switching the incoterm revalidates without anyone asking.
  const watched = form.watch();
  const report = hardblocks ? hardblocks(draftSnapshot(watched)) : null;
  // Fields that still hold exactly what the document reading put there.
  const readMap = documentValues
    ? new Map(
        Object.entries(documentValues).map(([field, value]) => [
          field,
          JSON.stringify(watched[field as keyof ManualFormValues] ?? '') === JSON.stringify(value),
        ]),
      )
    : null;
  const suggestions = observationSuggestions
    ? observationSuggestions(
        watched.observations ?? '',
        watched,
        ignoredFor(ignoredState, watched.observations),
      )
    : [];
  const ignoreSuggestion = (suggestion: ObservationSuggestion) =>
    setIgnoredState(addIgnored(ignoredState, watched.observations, suggestion.id));
  // Edited Particularidades: the suggestions are recomputed from scratch and
  // the ignored list starts over (it does not come back on undo).
  const watchedObservations = watched.observations;
  useEffect(() => {
    const next = reconcileIgnored(ignoredState, watchedObservations);
    if (next !== ignoredState) setIgnoredState(next);
  }, [ignoredState, watchedObservations, setIgnoredState]);
  const applySuggestion = (suggestion: ObservationSuggestion) => {
    if (suggestion.field === 'carga_perigosa') {
      // Same effect as answering "Não" in the dangerous-goods select.
      setCargaPerigosaDeclarada(false);
      form.setValue('carga_perigosa', 'NAO', { shouldDirty: true });
      form.setValue('un_number', '');
      form.setValue('imo_class', '');
      return;
    }
    if (suggestion.field === 'insurance_required') {
      form.setValue('insurance_required', suggestion.value as ManualFormValues['insurance_required'], { shouldDirty: true });
      return;
    }
    form.setValue('data_limite_necessidade', suggestion.value, { shouldDirty: true });
  };
  const blocked = (report?.blocks.length ?? 0) > 0;
  const blockMap = new Map((report?.blocks ?? []).map((block) => [block.field, block]));
  const countLabel = report ? (report.blocks.length === 1 ? 'Falta 1 item' : `Faltam ${report.blocks.length} itens`) : '';
  const blockedNote = blockedCopy ? blockedCopy.note(report?.blocks.length ?? 0) : undefined;
  const Reveal = report ? FieldCollapse : PlainReveal;
  const dangerousAnswer =
    watchCargaPerigosa === 'NAO' ? 'nao' : cargaPerigosaActive || cargaPerigosaDeclarada ? 'sim' : '';

  const answerDangerous = (answer: 'sim' | 'nao') => {
    if (answer === 'nao') {
      setCargaPerigosaDeclarada(false);
      form.setValue('carga_perigosa', 'NAO', { shouldDirty: true });
      form.setValue('un_number', '');
      form.setValue('imo_class', '');
    } else {
      setCargaPerigosaDeclarada(true);
      if (form.getValues('carga_perigosa') === 'NAO') form.setValue('carga_perigosa', undefined);
    }
  };
  const chooseModal = (value: NonNullable<ManualFormValues['modal']>) => {
    form.setValue('modal', value, { shouldDirty: true });
    form.setValue('tipo_embarque', undefined);
    form.setValue('porto_embarque', '');
    form.setValue('porto_destino', []);
    form.setValue('aeroporto_embarque', '');
    form.setValue('aeroporto_destino', []);
    form.setValue('incluir_entrega_destino_final', '');
  };
  const openField = (field: string) => {
    setFullOpen(true);
    window.requestAnimationFrame(() => goToField(field));
  };
  const questionsApi: PendingQuestionsApi = {
    form,
    dangerousAnswer: dangerousAnswer as '' | 'sim' | 'nao',
    answerDangerous,
    chooseModal,
    letAgentsPickDestination: (field) => {
      if (field === 'porto_destino') setAgenteDefinePortoDestino(true);
      else setAgenteDefineAeroportoDestino(true);
      form.setValue(field, [], { shouldDirty: true });
    },
    isExportation,
    isRoad,
    openField,
  };
  const questionsMode = !!(questionsFirst && report);
  const footerBarRef = useBottomActionBar();
  const footerAnchorRef = useRef<HTMLDivElement>(null);
  const [footerBox, setFooterBox] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const anchor = footerAnchorRef.current;
    if (!questionsMode || !anchor) return;
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      // Hidden step (display: none) measures 0: keep the last box.
      if (rect.width > 0) setFooterBox({ left: rect.left, width: rect.width });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(anchor);
    // The column can move without changing size (sidebar collapsed).
    const main = anchor.closest('main');
    if (main) observer.observe(main);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [questionsMode]);
  const pendingCount = report?.blocks.length ?? 0;
  // Footer progress: every question this visit asked, answered or not, so the
  // count WALKS ("2 de 5 respondidas") instead of "Faltam 5" standing still.
  const asked = useRef<ReadonlySet<string>>(new Set());
  asked.current = askedQuestions(asked.current, (report?.blocks ?? []).map((block) => block.field));
  const progress = answeredProgress(asked.current.size, pendingCount);
  // One decision, one place: a suggestion for a field that is a pending
  // question is offered inside that question, not again in the block.
  const { inQuestion: questionSuggestions, inBlock: blockSuggestions } = questionsMode
    ? splitSuggestionsByQuestion(suggestions, new Set(blockMap.keys()))
    : { inQuestion: new Map<string, ObservationSuggestion>(), inBlock: suggestions };

  const handleSubmit = async (values: ManualFormValues) => {
    // The button is disabled while anything blocks; this covers Enter in a field.
    if (blocked) return;
    // Draft review must never create a quotation or upload attachments.
    if (draft) {
      draft.onReview(draftSnapshot(values));
      return;
    }
    setIsSubmitting(true);

    const result = await createFn(
      buildManualQuotationPayload(draftSnapshot(values), {
        clientId,
        exporterId,
        attachmentNames: attachmentFiles?.map((f) => f.name),
        deliveryAddressApplies: report?.applies.deliveryAddress,
        portalVolumes: !!multiCargo,
      }),
    );

    if (result?.quotation) {
      await uploadManualAttachments(result.upload_urls, attachmentFiles);
      setIsSubmitting(false);
      onQuotationCreated(result.quotation, draftSnapshot(values));
    } else {
      setIsSubmitting(false);
    }
  };


  // The Carga block, in pieces: the analyst layout stacks them as it always
  // did; the portal's `multiCargo` layout puts the cargo-1 pieces in the
  // "Carga 1" card and the shipment-wide ones (equipments, insurance) below the
  // list of cards.
  const cargoOneFields = (
    <>
    <FormField
      control={form.control}
      name="product"
      render={({ field }) => (
        <FormItem id={fieldAnchor('product')}>
          {withRead('product', <FormLabel>Produto / Mercadoria</FormLabel>)}
          <FormControl>
            <Input placeholder="Ex: Eletrônicos, Têxteis..." {...field} />
          </FormControl>
          <FormMessage />
          <FieldBlockHint field="product" />
        </FormItem>
      )}
    />

    {report && (
      <FieldCollapse open={report.applies.ncm} closedOffset="-mt-3">
        <FormField
          control={form.control}
          name="ncm"
          render={({ field }) => (
            <FormItem id={fieldAnchor('ncm')}>
              {withTip('ncm', 'NCM', <FormLabel>NCM</FormLabel>)}
              <FormControl>
                <Input inputMode="numeric" placeholder="Ex: 8517.62.77" {...field} />
              </FormControl>
              <FormMessage />
              <FieldBlockHint field="ncm" />
            </FormItem>
          )}
        />
      </FieldCollapse>
    )}

    {/* Carga Perigosa */}
    <div className="flex flex-col gap-2">
      {report ? (
        // Hardblock mode: an explicit Sim/Não with NO default. A
        // switch that starts off reads as "Não" to someone who never
        // looked at it — exactly the answer that must not slip by.
        <div id={fieldAnchor('carga_perigosa')} className="flex flex-col gap-2">
          {withTip('carga_perigosa', 'Carga perigosa', <Label id="carga-perigosa-rotulo" htmlFor={clientFacing ? undefined : 'carga-perigosa-resposta'}>Carga perigosa</Label>)}
          {clientFacing ? (
            <SegmentedChoice
              labelledBy="carga-perigosa-rotulo"
              options={[
                { value: 'sim', label: 'Sim' },
                { value: 'nao', label: 'Não' },
              ]}
              value={dangerousAnswer || undefined}
              onChange={(answer) => answerDangerous(answer as 'sim' | 'nao')}
            />
          ) : (
          <Select
            value={dangerousAnswer}
            onValueChange={(answer) => answerDangerous(answer as 'sim' | 'nao')}
          >
            <SelectTrigger id="carga-perigosa-resposta">
              <SelectValue placeholder="Selecionar..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nao">Não</SelectItem>
              <SelectItem value="sim">Sim</SelectItem>
            </SelectContent>
          </Select>
          )}
          <FieldBlockHint field="carga_perigosa" />
        </div>
      ) : (
      <div className="flex items-center gap-2">
        <Switch
          checked={cargaPerigosaActive}
          onCheckedChange={(checked) => {
            if (!checked) {
              form.setValue('carga_perigosa', 'NAO');
              form.setValue('un_number', '');
              form.setValue('imo_class', '');
            } else {
              form.setValue('carga_perigosa', 'RA');
            }
          }}
        />
        {withTip('carga_perigosa', 'Carga perigosa', <Label>Carga Perigosa</Label>)}
      </div>
      )}

      <Reveal open={report ? dangerousAnswer === 'sim' : cargaPerigosaActive} closedOffset="-mt-2">
        <div className={pairGrid}>
          <FormField
            control={form.control}
            name="carga_perigosa"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Classificação</FormLabel>
                <Select onValueChange={field.onChange} value={field.value === 'NAO' ? '' : (field.value ?? '')}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecionar..." />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="RA">RA — Radioativo</SelectItem>
                    <SelectItem value="IMO">IMO — Perigoso (IMDG)</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {(report ? report.applies.unNumber : showUnNumber) && (
            <FormField
              control={form.control}
              name="un_number"
              render={({ field }) => (
                <FormItem id={fieldAnchor('un_number')}>
                  {withTip('un_number', 'UN', <FormLabel>UN</FormLabel>)}
                  <FormControl>
                    <Input placeholder="Ex: UN1263" {...field} />
                  </FormControl>
                  <FormMessage />
                  <FieldBlockHint field="un_number" />
                </FormItem>
              )}
            />
          )}

          {showImoClass && (
            <FormField
              control={form.control}
              name="imo_class"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>IMO (Classe)</FormLabel>
                  <FormControl>
                    <Input placeholder="Ex: 3, 6.1, 8" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
        </div>
      </Reveal>
    </div>

    {/* Empilhável + Tombável */}
    <div className={pairGrid}>
      <FormField
        control={form.control}
        name="stackability"
        render={({ field }) => (
          <FormItem id={fieldAnchor('stackability')}>
            {withTip('stackability', 'Empilhável', <FormLabel>Empilhável</FormLabel>)}
            {clientFacing ? (
              <SegmentedChoice label="Empilhável" options={YES_NO_OPTIONS} value={field.value || undefined} onChange={field.onChange} />
            ) : (
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar..." />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="true">Sim</SelectItem>
                <SelectItem value="false">Não</SelectItem>
              </SelectContent>
            </Select>
            )}
            <FormMessage />
            <FieldBlockHint field="stackability" />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="carga_tombavel"
        render={({ field }) => (
          <FormItem id={fieldAnchor('carga_tombavel')}>
            {withTip('carga_tombavel', 'Carga tombável', <FormLabel>Carga Tombável</FormLabel>)}
            {clientFacing ? (
              <SegmentedChoice label="Carga tombável" options={YES_NO_OPTIONS} value={field.value || undefined} onChange={field.onChange} />
            ) : (
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar..." />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="true">Sim</SelectItem>
                <SelectItem value="false">Não</SelectItem>
              </SelectContent>
            </Select>
            )}
            <FormMessage />
            <FieldBlockHint field="carga_tombavel" />
          </FormItem>
        )}
      />
    </div>

    {/* Carga Refrigerada */}
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Switch
          checked={showRefrigerada}
          onCheckedChange={(checked) => {
            setShowRefrigerada(checked);
            if (!checked) {
              form.setValue('temperatura_min', '');
              form.setValue('temperatura_max', '');
            }
          }}
        />
        <Label>Carga Refrigerada</Label>
      </div>

      <Reveal open={showRefrigerada} closedOffset="-mt-2">
        <div className={pairGrid}>
          <FormField
            control={form.control}
            name="temperatura_min"
            render={({ field }) => (
              <FormItem id={fieldAnchor('temperatura_min')}>
                {withTip('temperatura_min', 'Temperatura mínima', <FormLabel>Temp. Mín (°C)</FormLabel>)}
                <FormControl>
                  <Input type="number" placeholder="Mín" {...field} />
                </FormControl>
                <FormMessage />
                <FieldBlockHint field="temperatura_min" />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="temperatura_max"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Temp. Máx (°C)</FormLabel>
                <FormControl>
                  <Input type="number" placeholder="Máx" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      </Reveal>
    </div>

    </>
  );
  const equipmentsBlock = (
    <>
    {/* FCL: equipment list */}
    {isFCL && (
      <EquipmentsTable
        equipments={equipments}
        onAdd={() => {
          setEditingEquipmentIndex(null);
          setEquipmentDialogOpen(true);
        }}
        onEdit={(i) => {
          setEditingEquipmentIndex(i);
          setEquipmentDialogOpen(true);
        }}
        onDelete={(i) => setEquipments((prev) => prev.filter((_, idx) => idx !== i))}
      />
    )}

    </>
  );
  const cargoOneVolumes = (
    <>
    {/* LCL / Air / Break Bulk: volume list */}
    {showVolumeSection && (
      <VolumesTable
        volumes={volumes}
        modal={watchModal}
        onAdd={() => {
          setVolumeCargo(1);
          setEditingVolumeIndex(null);
          setVolumeDialogOpen(true);
        }}
        onEdit={(i) => {
          setVolumeCargo(1);
          setEditingVolumeIndex(i);
          setVolumeDialogOpen(true);
        }}
        onDelete={(i) => setVolumes((prev) => prev.filter((_, idx) => idx !== i))}
      />
    )}

    </>
  );
  const declaredValueField = (
    <FormItem className={span2} id={fieldAnchor('declared_value')}>
      {withTip('declared_value', 'Valor da carga', <FormLabel>Valor da Carga</FormLabel>)}
      <div className="flex gap-2">
        <FormField
          control={form.control}
          name="declared_value_currency"
          render={({ field }) => (
            <Select onValueChange={field.onChange} value={field.value ?? 'BRL'}>
              <FormControl>
                <SelectTrigger className="w-24 shrink-0">
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="BRL">BRL</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
                <SelectItem value="CNY">CNY</SelectItem>
                <SelectItem value="ARS">ARS</SelectItem>
                <SelectItem value="CLP">CLP</SelectItem>
                <SelectItem value="MXN">MXN</SelectItem>
                <SelectItem value="CHF">CHF</SelectItem>
              </SelectContent>
            </Select>
          )}
        />
        <FormField
          control={form.control}
          name="declared_value"
          render={({ field }) => (
            <FormControl>
              <Input type="text" inputMode="decimal" placeholder="0.00" className="flex-1" {...field} />
            </FormControl>
          )}
        />
      </div>
      <FieldBlockHint field="declared_value" />
    </FormItem>

  );
  const insuranceField = (
    <FormField
      control={form.control}
      name="insurance_required"
      render={({ field }) => (
        <FormItem id={fieldAnchor('insurance_required')}>
          {/* Portal (Orsi, 10/12/2026): the client is asked whether to use the
              freight agent's insurance. Same field (`insurance_required`) and
              same payload; the analyst screen keeps its label. */}
          <FormLabel>{clientFacing ? CLIENT_INSURANCE_QUESTION : 'Seguro Obrigatório'}</FormLabel>
          {clientFacing ? (
              <SegmentedChoice label={CLIENT_INSURANCE_QUESTION} options={YES_NO_OPTIONS} value={field.value || undefined} onChange={field.onChange} />
            ) : (
            <Select onValueChange={field.onChange} value={field.value}>
            <FormControl>
              <SelectTrigger>
                <SelectValue placeholder="Selecionar..." />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="true">Sim</SelectItem>
              <SelectItem value="false">Não</SelectItem>
            </SelectContent>
          </Select>
            )}
          <FormMessage />
          <FieldBlockHint field="insurance_required" />
        </FormItem>
      )}
    />
  );

  return (
    <Form {...form}>
      <FieldBlocksProvider value={report ? blockMap : null}>
      <FieldReadProvider value={readMap}>
      <FieldHintStyleProvider value={questionsMode ? 'border' : 'reason'}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className={cn('flex flex-col', questionsMode ? 'pending-borders gap-6' : 'gap-5')}>
        {draft?.onAssist && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/20 p-4"><div><p className="text-sm font-medium">Já tem os dados em um e-mail ou documento?</p><p className="text-xs text-muted-foreground">Use a IA para ajudar a preencher e confira as sugestões antes de aplicar.</p></div><Button type="button" variant="outline" onClick={() => draft.onAssist?.(draftSnapshot(form.getValues()))}>Preencher com IA</Button></div>}

        {report && questionsFirst && (
          <>
            <PendingQuestions
              blocks={report.blocks}
              api={questionsApi}
              title={questionsFirst.title}
              readyLabel={blockedCopy?.ready ?? 'Tudo certo: nada falta para seguir.'}
              suggestionFor={(field) => {
                const suggestion = questionSuggestions.get(field as ObservationSuggestion['field']);
                return suggestion
                  ? {
                      value: suggestionValueLabel(suggestion),
                      apply: () => applySuggestion(suggestion),
                    }
                  : undefined;
              }}
            />
            {/* The suggestions live HERE in this mode, not under the text box:
                the full form starts folded, and a suggestion inside it was
                one the client never saw. */}
            {blockSuggestions.length > 0 && (
              <ObservationSuggestions
                title="Encontramos no seu texto"
                note="Em Particularidades você escreveu algo que tem campo próprio. Nada é preenchido sem o seu clique."
                suggestions={blockSuggestions}
                onUse={applySuggestion}
                onUseAll={() => blockSuggestions.forEach(applySuggestion)}
                onIgnore={ignoreSuggestion}
              />
            )}
            {questionsFirst.notice}
            <div className="flex flex-col gap-2">
              {questionsFirst.sourceLine}
              <button
                type="button"
                aria-expanded={fullOpen}
                aria-controls="formulario-completo"
                onClick={() => setFullOpen((open) => !open)}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-base font-medium text-foreground">
                  {questionsFirst.readCount
                    ? `Conferir o que a IA leu (${questionsFirst.readCount} ${questionsFirst.readCount === 1 ? 'campo' : 'campos'})`
                    : 'Todos os dados da cotação'}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn('h-5 w-5 shrink-0 text-portal-neutral transition-transform motion-reduce:transition-none', fullOpen && 'rotate-180')}
                />
              </button>
            </div>
          </>
        )}

        {report && !questionsFirst && (
          <FieldBlocksSummary
            blocks={report.blocks}
            countLabel={countLabel}
            readyLabel={blockedCopy?.ready ?? 'Tudo pronto: os itens obrigatórios estão preenchidos.'}
            purpose={blockedCopy?.purpose}
            hint={blockedCopy?.hint}
          />
        )}

        {/* The three blocks have very different field counts (Embarque is the
            longest, Observações the shortest), and `items-start` let each card
            end wherever its content did — a staircase of three different card
            heights on the same row. Default stretch alignment gives them one
            shared height, so the row reads as three columns of one form instead
            of three unrelated cards. Below `lg` they stack: at 3 columns the
            two-up fields inside each block get too narrow to read. */}
        {/* multiCargo (portal): more room per block. Three columns only from
            2xl; at 1440 the form shares the row with the sidebar and the V2
            side panel, and three blocks there left ~250px per column. */}
        <div id="formulario-completo" className={questionsMode && !fullOpen ? 'hidden' : 'contents'}>
        {/* questionsFirst: one column, ~760px. Three blocks side by side were
            what cut the Incoterm to "FOB - Free On B...". */}
        <div className={cn('grid grid-cols-1', questionsMode ? 'gap-6' : multiCargo ? 'gap-6 xl:grid-cols-2 2xl:grid-cols-3' : 'gap-4 lg:grid-cols-3')}>

          {/* ── Bloco 1: Embarque ── */}
          <CardSection
            number={1}
            title="Embarque"
            subtitle="Origem, destino e informações de transporte"
          >
            {exporterSection ? (
              <div className="mb-4 flex flex-col gap-2">
                <Label>Exportador</Label>
                {exporterSection}
              </div>
            ) : null}

            <div className={pairGrid}>
              <FormField
                control={form.control}
                name="tipo_cotacao"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('tipo_cotacao')}>
                    {withRead('tipo_cotacao', <FormLabel>Tipo de Cotação</FormLabel>)}
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="REAL">Real</SelectItem>
                        <SelectItem value="ESTIMATIVA">Estimativa</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    <FieldBlockHint field="tipo_cotacao" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="data_cotacao"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Data da Cotação</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="service_type"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('service_type')}>
                    {withRead('service_type', <FormLabel>Tipo de Serviço</FormLabel>)}
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="IMPORTACAO">Importação</SelectItem>
                        <SelectItem value="EXPORTACAO">Exportação</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    <FieldBlockHint field="service_type" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="modal"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('modal')}>
                    {withRead('modal', <FormLabel>Modal</FormLabel>)}
                    <Select
                      onValueChange={(value) => chooseModal(value as NonNullable<ManualFormValues['modal']>)}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="AEREO">Aéreo</SelectItem>
                        <SelectItem value="MARITIMO">Marítimo</SelectItem>
                        <SelectItem value="RODOVIARIO">Rodoviário</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    <FieldBlockHint field="modal" />
                  </FormItem>
                )}
              />

              {isMaritime && (
                <FormField
                  control={form.control}
                  name="tipo_embarque"
                  render={({ field }) => (
                    <FormItem>
                      {withRead('tipo_embarque', <FormLabel>Tipo de Embarque</FormLabel>)}
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecionar..." />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="FCL">FCL — Full Container</SelectItem>
                          <SelectItem value="LCL">LCL — Consolidado</SelectItem>
                          <SelectItem value="BREAK_BULK">Break Bulk</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                      <FieldBlockHint field="tipo_embarque" />
                    </FormItem>
                  )}
                />
              )}

              <FormField
                control={form.control}
                name="incoterm"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('incoterm')}>
                    {withRead('incoterm', withTip('incoterm', 'Incoterm', <FormLabel>Incoterm</FormLabel>))}
                    <FormControl>
                      <Combobox
                        value={field.value ?? ''}
                        onValueChange={field.onChange}
                        options={INCOTERM_OPTIONS}
                        placeholder="Selecionar..."
                        searchPlaceholder="Buscar incoterm..."
                      />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="incoterm" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="ptax_negociada"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>PTAX Negociada</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {['1%', '2%', '3%', '4%', '5%'].map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="price_or_performance"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('price_or_performance')}>
                    {withRead('price_or_performance', withTip('price_or_performance', 'Fator de escolha', <FormLabel>Fator de Escolha</FormLabel>))}
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="PRECO">Preco</SelectItem>
                        <SelectItem value="PERFORMANCE">Performance</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    <FieldBlockHint field="price_or_performance" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="origin"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('origin')}>
                    <FormLabel>Local de coleta</FormLabel>
                    <div className="flex items-center gap-2 mb-1">
                      <Switch
                        checked={agenteDefineLocalColeta}
                        onCheckedChange={(v) => {
                          setAgenteDefineLocalColeta(v);
                          if (v) field.onChange('');
                        }}
                        className="scale-75 origin-left"
                      />
                      <span className="text-xs text-muted-foreground">Deixar que agentes decidam</span>
                    </div>
                    <FormControl>
                      <Input
                        placeholder="Ex: Shanghai, CN"
                        {...field}
                        disabled={agenteDefineLocalColeta}
                      />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="origin" />
                  </FormItem>
                )}
              />

              {(isMaritime || isRoad) && (
                <>
                  <FormField
                    control={form.control}
                    name="porto_embarque"
                    render={({ field }) => (
                      <FormItem id={fieldAnchor('porto_embarque')}>
                        {withRead('porto_embarque', <FormLabel>{isRoad ? 'Fronteira de Embarque' : 'Porto de Embarque'}</FormLabel>)}
                        <div className="flex items-center gap-2 mb-1">
                          <Switch
                            checked={agenteDefinePortoEmbarque}
                            onCheckedChange={(v) => {
                              setAgenteDefinePortoEmbarque(v);
                              if (v) field.onChange('');
                            }}
                            className="scale-75 origin-left"
                          />
                          <span className="text-xs text-muted-foreground">Deixar que agentes decidam</span>
                        </div>
                        <FormControl>
                          {isRoad ? (
                            <Input
                              placeholder="Ex: Foz do Iguaçu"
                              {...field}
                              disabled={agenteDefinePortoEmbarque}
                            />
                          ) : (
                            <Combobox
                              value={field.value ?? ''}
                              onValueChange={field.onChange}
                              options={isExportation ? PORTS_DESTINATION_OPTIONS : PORTS_DEPARTURE_OPTIONS}
                              placeholder="Selecionar porto..."
                              searchPlaceholder="Buscar porto de origem..."
                              disabled={agenteDefinePortoEmbarque}
                            />
                          )}
                        </FormControl>
                        <FormMessage />
                        <FieldBlockHint field="porto_embarque" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="porto_destino"
                    render={({ field }) => (
                      <FormItem id={fieldAnchor('porto_destino')}>
                        <FormLabel>{isRoad ? 'Fronteira de Destino' : 'Porto de Destino'}</FormLabel>
                        <div className="flex items-center gap-2 mb-1">
                          <Switch
                            checked={agenteDefinePortoDestino}
                            onCheckedChange={(v) => {
                              setAgenteDefinePortoDestino(v);
                              if (v) field.onChange([]);
                            }}
                            className="scale-75 origin-left"
                          />
                          <span className="text-xs text-muted-foreground">Deixar que agentes decidam</span>
                        </div>
                        <FormControl>
                          {isRoad ? (
                            <Input
                              placeholder="Ex: Ciudad del Este"
                              value={(field.value as string[] | undefined)?.[0] ?? ''}
                              onChange={(e) => field.onChange(e.target.value ? [e.target.value] : [])}
                              disabled={agenteDefinePortoDestino}
                            />
                          ) : (
                            <MultiCombobox
                              value={(field.value as string[] | undefined) ?? []}
                              onValueChange={field.onChange}
                              options={isExportation ? PORTS_DEPARTURE_OPTIONS : PORTS_DESTINATION_OPTIONS}
                              placeholder="Selecionar portos..."
                              searchPlaceholder="Buscar porto de destino..."
                              disabled={agenteDefinePortoDestino}
                            />
                          )}
                        </FormControl>
                        <FormMessage />
                        <FieldBlockHint field="porto_destino" />
                      </FormItem>
                    )}
                  />
                </>
              )}

              {isAir && (
                <>
                  <FormField
                    control={form.control}
                    name="aeroporto_embarque"
                    render={({ field }) => (
                      <FormItem id={fieldAnchor('aeroporto_embarque')}>
                        <FormLabel>Aeroporto de Embarque</FormLabel>
                        <div className="flex items-center gap-2 mb-1">
                          <Switch
                            checked={agenteDefineAeroportoEmbarque}
                            onCheckedChange={(v) => {
                              setAgenteDefineAeroportoEmbarque(v);
                              if (v) field.onChange('');
                            }}
                            className="scale-75 origin-left"
                          />
                          <span className="text-xs text-muted-foreground">Deixar que agentes decidam</span>
                        </div>
                        <FormControl>
                          <Combobox
                            value={field.value ?? ''}
                            onValueChange={field.onChange}
                            options={isExportation ? AIRPORTS_DESTINATION_OPTIONS : AIRPORTS_DEPARTURE_OPTIONS}
                            placeholder="Selecionar aeroporto..."
                            searchPlaceholder="Buscar por código ou cidade..."
                            disabled={agenteDefineAeroportoEmbarque}
                          />
                        </FormControl>
                        <FormMessage />
                        <FieldBlockHint field="aeroporto_embarque" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="aeroporto_destino"
                    render={({ field }) => (
                      <FormItem id={fieldAnchor('aeroporto_destino')}>
                        <FormLabel>Aeroporto de Desembarque</FormLabel>
                        <div className="flex items-center gap-2 mb-1">
                          <Switch
                            checked={agenteDefineAeroportoDestino}
                            onCheckedChange={(v) => {
                              setAgenteDefineAeroportoDestino(v);
                              if (v) field.onChange([]);
                            }}
                            className="scale-75 origin-left"
                          />
                          <span className="text-xs text-muted-foreground">Deixar que agentes decidam</span>
                        </div>
                        <FormControl>
                          <MultiCombobox
                            value={field.value ?? []}
                            onValueChange={field.onChange}
                            options={isExportation ? AIRPORTS_DEPARTURE_OPTIONS : AIRPORTS_DESTINATION_OPTIONS}
                            placeholder="Selecionar aeroporto(s)..."
                            searchPlaceholder="Buscar por código ou cidade..."
                            disabled={agenteDefineAeroportoDestino}
                          />
                        </FormControl>
                        <FormMessage />
                        <FieldBlockHint field="aeroporto_destino" />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="incluir_entrega_destino_final"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Entrega porta-a-porta?</FormLabel>
                        {clientFacing ? (
                          <SegmentedChoice
                            label="Entrega porta-a-porta?"
                            options={YES_NO_OPTIONS}
                            value={field.value || undefined}
                            onChange={(val) => {
                              field.onChange(val);
                              if (val !== 'true') form.setValue('endereco_entrega_final', '');
                            }}
                          />
                        ) : (
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            if (val !== 'true') form.setValue('endereco_entrega_final', '');
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecionar..." />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="true">Sim</SelectItem>
                            <SelectItem value="false">Não</SelectItem>
                          </SelectContent>
                        </Select>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {form.watch('incluir_entrega_destino_final') === 'true' && (
                    <FormField
                      control={form.control}
                      name="endereco_entrega_final"
                      render={({ field }) => (
                        <FormItem id={fieldAnchor('endereco_entrega_final')} className={span2}>
                          <FormLabel>Endereço de Entrega Final</FormLabel>
                          <FormControl>
                            <Input placeholder="Ex: Rua das Flores, 123..." {...field} />
                          </FormControl>
                          <FormMessage />
                          <FieldBlockHint field="endereco_entrega_final" />
                        </FormItem>
                      )}
                    />
                  )}
                </>
              )}

              {/* DAP/DDP: the freight goes to the door, so the portal asks for
                  the address whatever the modal. The air "porta-a-porta" field
                  above already covers it when it is showing. */}
              {report && !(isAir && form.watch('incluir_entrega_destino_final') === 'true') && (
                <FieldCollapse open={report.applies.deliveryAddress} className={span2} closedOffset="-mt-3">
                  <FormField
                    control={form.control}
                    name="endereco_entrega_final"
                    render={({ field }) => (
                      <FormItem id={fieldAnchor('endereco_entrega_final')}>
                        <FormLabel>Endereço de entrega final</FormLabel>
                        <FormControl>
                          <Input placeholder="Rua, número, cidade e CEP" {...field} />
                        </FormControl>
                        <FormMessage />
                        <FieldBlockHint field="endereco_entrega_final" />
                      </FormItem>
                    )}
                  />
                </FieldCollapse>
              )}
            </div>
          </CardSection>

          {/* ── Bloco 2: Carga ── */}
          <CardSection
            number={2}
            title="Carga"
            subtitle={multiCargo ? 'Uma ou mais cargas, cada uma com seus volumes' : 'Produto, volumes e características da mercadoria'}
          >
            {multiCargo ? (
              <div className="flex flex-col gap-4">
                <p className="portal-small text-portal-neutral">
                  Esta cotação é um embarque. Ele pode levar várias cargas, e cada
                  carga, vários volumes. Rota, datas e seguro valem para o embarque
                  inteiro.
                </p>
                {/* The list scrolls on its own at xl, where the three blocks
                    sit side by side; below that it is the page that scrolls. */}
                <div
                  role="region"
                  aria-label="Cargas desta cotação"
                  tabIndex={0}
                  className={cn('flex flex-col gap-4 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', !questionsMode && 'xl:max-h-[calc(100dvh-16rem)] xl:overflow-y-auto xl:pr-2')}
                >
                  <article
                    aria-labelledby="carga-1-titulo"
                    className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
                  >
                    <h3 id="carga-1-titulo" className="portal-h3">
                      Carga 1
                    </h3>
                    {cargoOneFields}
                    {showPortalVolumes && (
                      <CargoVolumesEditor
                        field="volumes"
                        cargoTitle="Carga 1"
                        optional={isFCL}
                        volumes={volumes}
                        onChange={setVolumes}
                        read={!!documentVolumes?.length && JSON.stringify(volumes) === JSON.stringify(documentVolumes)}
                        disabled={disabled}
                      />
                    )}
                    {declaredValueField}
                  </article>
                  {extraCargos.map((cargo, index) => (
                    <ExtraCargoCard
                      key={cargo.id}
                      number={index + 2}
                      cargo={cargo}
                      onChange={(patch) => updateCargo(cargo.id, patch)}
                      onRemove={() => removeCargo(cargo.id)}
                      hardblockMode={!!report}
                      showNcm={report?.applies.ncm ?? false}
                      showVolumes={showPortalVolumes}
                      volumesOptional={isFCL}
                      onVolumesChange={(next) => updateCargo(cargo.id, { volumes: next })}
                      disabled={disabled}
                    />
                  ))}
                </div>
                <Button
                  ref={addCargoRef}
                  type="button"
                  variant="outline"
                  className="gap-1.5 self-start"
                  onClick={addCargo}
                  aria-label={`Adicionar carga (hoje: ${1 + extraCargos.length})`}
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Adicionar carga
                </Button>
                <section
                  aria-labelledby="carga-embarque-titulo"
                  className="flex flex-col gap-3 border-t border-border pt-4"
                >
                  <h3 id="carga-embarque-titulo" className="portal-h3">
                    Do embarque inteiro
                  </h3>
                  {showPortalVolumes && extraCargos.length > 0 && (
                    <p className="text-sm text-foreground" aria-live="polite">
                      <span className="text-foreground/75">Total do embarque ({1 + extraCargos.length} cargas): </span>
                      <span className="font-medium tabular-nums">
                        {formatVolumeTotals(shipmentVolumeTotals([volumes, ...extraCargos.map((cargo) => cargo.volumes)]))}
                      </span>
                    </p>
                  )}
                  {equipmentsBlock}
                  {insuranceField}
                </section>
              </div>
            ) : (
            <div className="flex flex-col gap-3">
              {cargoOneFields}
              {equipmentsBlock}
              {cargoOneVolumes}

              <div className={pairGrid}>
                {/* Spans both columns: this field is a currency select (fixed
                    96px) plus an amount input sharing one half-width cell, which
                    left the amount at ~28px of usable width at 1280px — too
                    narrow to read or type into. Full width gives the input the
                    remaining ~180px. Also fixes the same field on the analyst
                    screen, which renders this shared form. */}
{declaredValueField}
                {insuranceField}
              </div>
            </div>
            )}
          </CardSection>

          {/* ── Bloco 3: Observacoes ── */}
          {/* `contents` keeps the analyst grid untouched; in the portal's two-
              column layout Observações takes the whole second row. */}
          <div className={multiCargo && !questionsMode ? 'xl:col-span-2 2xl:col-span-1' : 'contents'}>
          <CardSection
            number={3}
            title="Observações"
            subtitle="Prazos, condições e informações adicionais"
          >
            <div className={pairGrid}>
              {!hideDesiredDeadline && (
              <FormField
                control={form.control}
                name="desired_deadline"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{clientFacing ? 'Receber propostas até' : 'Deadline envio cotacao'}</FormLabel>
                    <FormControl>
                      <Input type="datetime-local" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              )}

              <FormField
                control={form.control}
                name="data_prontidao"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('data_prontidao')}>
                    <FormLabel>Data de prontidão da carga</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="data_prontidao" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="data_limite_necessidade"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('data_limite_necessidade')} className={span2}>
                    <FormLabel>{clientFacing ? 'Quando você precisa da carga no destino' : 'Data de chegada solicitada pelo cliente'}</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="data_limite_necessidade" />
                  </FormItem>
                )}
              />

              {showDestinationYard && (
                <FormField
                  control={form.control}
                  name="destination_yard"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Recinto de Destino</FormLabel>
                      <FormControl>
                        <Input placeholder="Ex: Recinto Santos" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <FormField
                control={form.control}
                name="client_reference"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('client_reference')}>
                    <FormLabel>{clientFacing ? 'Sua referência (PO ou pedido)' : 'Referência do Cliente'}</FormLabel>
                    <FormControl>
                      <Input placeholder="Ex: PO-12345" {...field} />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="client_reference" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="observations"
                render={({ field }) => (
                  <FormItem id={fieldAnchor('observations')} className={span2}>
                    {withRead('observations', <FormLabel>{observationSuggestions ? 'Particularidades' : 'Observações'}</FormLabel>)}
                    <FormControl>
                      <Textarea
                        placeholder="Informações adicionais sobre a cotação..."
                        className="resize-none"
                        rows={3}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                    <FieldBlockHint field="observations" />
                    {suggestions.length > 0 && !questionsMode && (
                      <ObservationSuggestions
                        suggestions={suggestions}
                        onUse={applySuggestion}
                        onUseAll={() => suggestions.forEach(applySuggestion)}
                        onIgnore={ignoreSuggestion}
                      />
                    )}
                  </FormItem>
                )}
              />
            </div>
          </CardSection>
          </div>
        </div>
        </div>

        <div className="flex flex-col gap-3 pt-2">
          {onAttachmentFilesChange && (!questionsMode || fullOpen) && (
            <div className="flex flex-col gap-2">
              <div
                onDrop={handleAttachmentDrop}
                onDragOver={(e) => { e.preventDefault(); setIsDraggingAttachments(true); }}
                onDragLeave={() => setIsDraggingAttachments(false)}
                onClick={() => attachmentInputRef.current?.click()}
                className={cn(
                  'border-2 border-dashed rounded-lg px-4 py-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors',
                  isDraggingAttachments
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50 hover:bg-muted/30',
                  isSubmitting && 'pointer-events-none opacity-50',
                )}
              >
                <UploadCloud className="w-5 h-5 text-muted-foreground" />
                <div className="text-center">
                  <p className="text-sm font-medium">
                    {clientFacing ? 'Documentos de apoio (só para consulta)' : 'Documentação do processo'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {clientFacing
                      ? 'BL, certificado de origem e outros arquivos ficam anexados para consulta. Eles não preenchem os campos acima. PDF, Word, Excel, imagens.'
                      : 'Arraste ou clique para anexar — PDF, Word, Excel, imagens'}
                  </p>
                </div>
                <input
                  ref={attachmentInputRef}
                  type="file"
                  accept={ACCEPTED_UPLOAD_TYPES}
                  multiple
                  className="hidden"
                  onChange={handleAttachmentInput}
                  disabled={isSubmitting}
                />
              </div>

              {(attachmentFiles ?? []).length > 0 && (
                <div className="flex flex-col gap-1">
                  {(attachmentFiles ?? []).map((file, index) => {
                    const Icon = getFileIcon(file.name);
                    return (
                    <div
                      key={`${file.name}-${index}`}
                      className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-1.5"
                    >
                      <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="text-sm truncate flex-1">{file.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {formatBytes(file.size)}
                      </span>
                      {!isSubmitting && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 shrink-0"
                          onClick={() =>
                            onAttachmentFilesChange(
                              (attachmentFiles ?? []).filter((_, i) => i !== index),
                            )
                          }
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {multiCargo && !questionsMode && (
            <p role="status" className="portal-body text-right text-foreground/80">
              <span className="font-medium text-foreground">Resumo do envio:</span>{' '}
              {cargoCountSummary(
                1 + extraCargos.length,
                showPortalVolumes ? countVolumes(allVolumes) : null,
                isFCL ? equipments.length : null,
              )}
            </p>
          )}
          {questionsMode ? (
            // Fixed and quiet: the count on the left, the way on the right.
            // FIXED, not sticky: the portal's <main> is `overflow-auto` but it
            // is the window that scrolls, so `sticky` never engages there. The
            // in-flow placeholder keeps the column's width and leaves room at
            // the end, so the bar never covers the last field.
            <div ref={footerAnchorRef} className="h-[4.25rem]">
            <div
              ref={footerBarRef}
              data-fixed-footer
              style={footerBox ? { left: footerBox.left, width: footerBox.width } : undefined}
              className={cn(
                'fixed bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-portal-canvas/95 py-3 backdrop-blur supports-[backdrop-filter]:bg-portal-canvas/85',
                !footerBox && 'invisible',
              )}
            >
              {/* The top hairline IS the progress: it fills as answers land. */}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -top-px h-0.5 origin-left bg-brand-indigo transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: `scaleX(${progress.total ? progress.answered / progress.total : 1})` }}
              />
              <p role="status" className="flex items-center gap-1.5 text-sm font-medium">
                {pendingCount > 0 ? (
                  <a
                    href="#resumo-pendencias"
                    onClick={(event) => {
                      event.preventDefault();
                      const top = document.getElementById('resumo-pendencias');
                      top?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      top?.focus({ preventScroll: true });
                    }}
                    className="tabular-nums text-foreground underline-offset-4 hover:underline"
                  >
                    {progress.label}
                  </a>
                ) : (
                  <span className="flex items-center gap-1.5 text-portal-success-ink">
                    <ReadyCheck />
                    {progress.label}
                  </span>
                )}
              </p>
              <span className="flex flex-wrap gap-2">
                {draft && <Button type="button" variant="ghost" onClick={() => draft.onSave(draftSnapshot(form.getValues()))}>Salvar rascunho</Button>}
                <Button id="continuar-dados" type="submit" disabled={isSubmitting || disabled || blocked}>
                  {submitLabel ?? 'Continuar'}
                </Button>
              </span>
            </div>
            </div>
          ) : (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {blocked && <SubmitBlockedNote countLabel={countLabel} text={blockedNote} />}
            {draft?.onSaveTemplate && <Button type="button" variant="ghost" onClick={() => draft.onSaveTemplate?.(draftSnapshot(form.getValues()))}>Salvar como habitual</Button>}
            {draft && <Button type="button" variant="outline" onClick={() => draft.onSave(draftSnapshot(form.getValues()))}>Salvar rascunho</Button>}
            <Button
              type="submit"
              disabled={isSubmitting || disabled || blocked}
            >
              {draft ? (submitLabel ?? 'Revisar solicitação') : isSubmitting ? 'Criando cotação...' : (submitLabel ?? 'Criar cotação manual')}
            </Button>
          </div>
          )}
        </div>
      </form>
      </FieldHintStyleProvider>
      </FieldReadProvider>
      </FieldBlocksProvider>

      <EquipmentDialog
        open={equipmentDialogOpen}
        onOpenChange={(open) => {
          setEquipmentDialogOpen(open);
          if (!open) setEditingEquipmentIndex(null);
        }}
        initialValues={editingEquipmentIndex !== null ? equipments[editingEquipmentIndex] : undefined}
        onAdd={(item) => {
          if (editingEquipmentIndex !== null) {
            setEquipments((prev) => prev.map((e, idx) => (idx === editingEquipmentIndex ? item : e)));
          } else {
            setEquipments((prev) => [...prev, item]);
          }
        }}
      />

      <VolumeDialog
        open={volumeDialogOpen}
        onOpenChange={(open) => {
          setVolumeDialogOpen(open);
          if (!open) setEditingVolumeIndex(null);
        }}
        modal={watchModal}
        initialValues={
          editingVolumeIndex === null
            ? undefined
            : volumeCargo === 1
              ? volumes[editingVolumeIndex]
              : extraCargos[volumeCargo - 2]?.volumes[editingVolumeIndex]
        }
        onAdd={(item) => {
          const upsert = (prev: CreateVolumeItem[]) =>
            editingVolumeIndex !== null
              ? prev.map((v, idx) => (idx === editingVolumeIndex ? item : v))
              : [...prev, item];
          if (volumeCargo === 1) {
            setVolumes(upsert);
          } else {
            const cargo = extraCargos[volumeCargo - 2];
            if (cargo) updateCargo(cargo.id, { volumes: upsert(cargo.volumes) });
          }
        }}
      />
    </Form>
  );
}

