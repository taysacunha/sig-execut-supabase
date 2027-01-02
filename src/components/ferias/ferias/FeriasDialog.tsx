import { useFeriasAntecipacoes, useFeriasRetornos } from "@/hooks/ferias/useFeriasAntecipacoes";
import { concessivoDoPeriodo, podeVincularPeriodo, selecionarPeriodoConcluido } from "@/lib/feriasPeriodoAquisitivo";
import { diasGozoInterno, totalAntecipado } from "@/lib/feriasAntecipacoes";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { ExcecaoPeriodosSection, type GozoPeriodo } from "./ExcecaoPeriodosSection";
import { resolverVendaConsolidada, validarVendaDividida } from "@/lib/feriasVenda";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Loader2, AlertTriangle, Calendar, Check, ChevronsUpDown, Users, Info, ShieldAlert, FileCheck, CalendarClock } from "lucide-react";
import { format, parseISO, addDays, addYears, differenceInDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { diffFerias, type FeriasDiffResult } from "@/lib/feriasDiff";
import { ConfirmarAlteracoesFeriasDialog } from "./ConfirmarAlteracoesFeriasDialog";
import { SugestoesDatasFerias } from "./SugestoesDatasFerias";
import { AvisoSalvarFeriasDialog } from "./AvisoSalvarFeriasDialog";
import { sugestoesCadastro } from "@/lib/feriasSugestoesCadastro";
import { mesesSeguidos, descricaoMesesSeguidos } from "@/lib/feriasMesesSeguidos";
import { lerRegrasInicio } from "@/lib/feriasRegrasInicio";
import { fetchFeriados, fetchRules } from "@/lib/vacationGenerator";
import { PeriodoUnicoSection } from "./PeriodoUnicoSection";
import { camposPeriodoUnico, diasGozoUnico, fimPeriodoUnico, validarPeriodoUnico, vendaUnico } from "@/lib/feriasPeriodoUnico";

// Aceita data vazia OU com ano entre 1990 e 2100 (evita erro de digitação tipo "0225")
const isReasonableDate = (s: string | undefined | null) => {
  if (!s) return true;
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(s);
  if (!m) return false;
  const y = parseInt(m[1], 10);
  return y >= 1990 && y <= 2100;
};
const dateYearMsg = "Ano inválido — use uma data entre 1990 e 2100";
const reasonableDate = (required: boolean) =>
  required
    ? z.string().min(1, "Data de início é obrigatória").refine(isReasonableDate, dateYearMsg)
    : z.string().optional().or(z.literal("")).refine(isReasonableDate, dateYearMsg);

const feriasSchema = z.object({
  colaborador_id: z.string().min(1, "Colaborador é obrigatório"),
  quinzena1_inicio: reasonableDate(true),
  quinzena1_fim: z.string().min(1, "Data de fim é obrigatória").refine(isReasonableDate, dateYearMsg),
  quinzena2_inicio: reasonableDate(false),
  quinzena2_fim: reasonableDate(false),
  opcao_adicional: z.enum(["nenhum", "vender", "gozo_diferente"]).default("nenhum"),
  gozo_periodos: z.enum(["1", "2", "ambos"]).default("ambos"),
  gozo_quinzena1_inicio: reasonableDate(false),
  gozo_quinzena1_fim: reasonableDate(false),
  gozo_quinzena2_inicio: reasonableDate(false),
  gozo_quinzena2_fim: reasonableDate(false),
  dias_vendidos: z.number().min(0).max(30).optional(),
  quinzena_venda: z.number().int().min(1).max(3).optional(),
  gozo_venda_inicio: reasonableDate(false),
  gozo_venda_fim: reasonableDate(false),
  gozo_venda_periodos: z.enum(["1", "2"]).default("1"),
  gozo_venda_q1_inicio: reasonableDate(false),
  gozo_venda_q1_fim: reasonableDate(false),
  gozo_venda_q2_inicio: reasonableDate(false),
  gozo_venda_q2_fim: reasonableDate(false),
  is_excecao: z.boolean().default(false),
  excecao_motivo: z.string().optional(),
  excecao_justificativa: z.string().optional(),
});

type FeriasFormData = z.infer<typeof feriasSchema>;

interface FeriasDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ferias?: any | null;
  anoReferencia?: number;
  onSuccess: () => void;
}

interface ConflictInfo {
  colaborador_nome: string;
  tipo: string;
  periodo: string;
  motivo_vinculo?: string;
}

export function FeriasDialog({ open, onOpenChange, ferias, anoReferencia, onSuccess }: FeriasDialogProps) {
  const queryClient = useQueryClient();
  const isEditing = !!ferias;
  const [conflicts, setConflicts] = useState<ConflictInfo[]>([]);
  const [checkingConflicts, setCheckingConflicts] = useState(false);
  // Ausências dos colegas que não podem coincidir, usadas para sugerir datas livres
  const [ocupadosSetor, setOcupadosSetor] = useState<{ inicio: string; fim: string }[]>([]);
  // Aviso ao salvar com conflito de setor ou com os dois períodos em meses seguidos
  const [avisoSalvar, setAvisoSalvar] = useState<{ tipo: "conflito" } | { tipo: "seguidos"; data: FeriasFormData } | null>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const [comboboxOpen, setComboboxOpen] = useState(false);
  const [gozoDateError, setGozoDateError] = useState<string | null>(null);
  const [excecaoTipo, setExcecaoTipo] = useState<"vender" | "gozo_diferente" | null>(null);
  const [excDistribuicaoTipo, setExcDistribuicaoTipo] = useState("");
  const [excDiasVendidos, setExcDiasVendidos] = useState(0);
  const [excPeriodos, setExcPeriodos] = useState<GozoPeriodo[]>([]);
  // Snapshot dos períodos de gozo como estão salvos no banco (para o diff de confirmação)
  const [originalPeriodos, setOriginalPeriodos] = useState<GozoPeriodo[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingData, setPendingData] = useState<FeriasFormData | null>(null);
  const [pendingDiff, setPendingDiff] = useState<FeriasDiffResult | null>(null);
  const [excHydrating, setExcHydrating] = useState(false);
  // Período (1 ou 2) ao qual os dias vendidos serão atribuídos no relatório do contador
  // (necessário em modo exceção quando a distribuição é "ambos" ou "livre").
  const [excQuinzenaVenda, setExcQuinzenaVenda] = useState<number>(1);
  const [selectedPeriodoKey, setSelectedPeriodoKey] = useState<string>("");

  const form = useForm<FeriasFormData>({
    resolver: zodResolver(feriasSchema) as unknown as Resolver<FeriasFormData>,
    defaultValues: {
      colaborador_id: "",
      quinzena1_inicio: "",
      quinzena1_fim: "",
      quinzena2_inicio: "",
      quinzena2_fim: "",
      opcao_adicional: "nenhum",
      gozo_periodos: "ambos",
      gozo_quinzena1_inicio: "",
      gozo_quinzena1_fim: "",
      gozo_quinzena2_inicio: "",
      gozo_quinzena2_fim: "",
      dias_vendidos: 0,
      quinzena_venda: 1,
      gozo_venda_inicio: "",
      gozo_venda_fim: "",
      gozo_venda_periodos: "1",
      gozo_venda_q1_inicio: "",
      gozo_venda_q1_fim: "",
      gozo_venda_q2_inicio: "",
      gozo_venda_q2_fim: "",
      is_excecao: false,
      excecao_motivo: "",
      excecao_justificativa: "",
    },
  });

  const handleDiasVendidosChange = useCallback((dias: number) => {
    setExcDiasVendidos(dias);
    form.setValue("dias_vendidos", dias, { shouldDirty: true, shouldValidate: true });
  }, [form]);

  const { data: colaboradores = [] } = useQuery({
    queryKey: ["ferias-colaboradores-select"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_colaboradores")
        .select("id, nome, setor_titular_id, data_admissao, familiar_id")
        .eq("status", "ativo")
        .order("nome");
      if (error) throw error;
      return data;
    },
  });

  const { data: colaboradoresComFerias = [] } = useQuery({
    queryKey: ["ferias-colaboradores-com-ferias", anoReferencia],
    queryFn: async () => {
      if (!anoReferencia) return [];
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select("colaborador_id")
        .gte("quinzena1_inicio", `${anoReferencia}-01-01`)
        .lte("quinzena1_inicio", `${anoReferencia}-12-31`)
        .in("status", ["aprovada", "em_gozo_q1", "q1_concluida", "em_gozo_q2", "pendente", "em_gozo"]);
      if (error) throw error;
      return (data || []).map(f => f.colaborador_id).filter(Boolean) as string[];
    },
    enabled: open,
  });

  const { data: colaboradoresComFormulario = [] } = useQuery({
    queryKey: ["ferias-colaboradores-com-formulario-dialog", anoReferencia],
    queryFn: async () => {
      if (!anoReferencia) return [];
      const { data, error } = await supabase
        .from("ferias_formulario_anual")
        .select("colaborador_id")
        .eq("ano_referencia", anoReferencia);
      if (error) throw error;
      return (data || []).map(f => f.colaborador_id).filter(Boolean) as string[];
    },
    enabled: open,
  });

  const colaboradoresDisponiveis = colaboradores.filter(c => {
    if (isEditing && ferias?.colaborador_id === c.id) return true;
    return !colaboradoresComFerias.includes(c.id) && !colaboradoresComFormulario.includes(c.id);
  });

  const selectedColabId = form.watch("colaborador_id");
  const selectedColab = colaboradores.find(c => c.id === selectedColabId);
  const familiarId = selectedColab?.familiar_id;
  const familiarNome = familiarId ? colaboradores.find(c => c.id === familiarId)?.nome : null;

  // Fetch afastamentos for selected collaborator
  const { data: afastamentos = [] } = useQuery({
    queryKey: ["ferias-afastamentos-dialog", selectedColabId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_afastamentos")
        .select("id, data_inicio, data_fim, motivo, motivo_descricao")
        .eq("colaborador_id", selectedColabId!)
        .order("data_inicio");
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedColabId,
  });

  // Fetch available credits for selected collaborator
  const { data: antecipacoes = [] } = useFeriasAntecipacoes();
  const { data: retornos = [] } = useFeriasRetornos();
  const { data: creditosDisponiveis = [] } = useQuery({
    queryKey: ["ferias-creditos-dialog", selectedColabId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_folgas_creditos")
        .select("id, dias, tipo")
        .eq("colaborador_id", selectedColabId!)
        .eq("status", "disponivel");
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedColabId,
  });

  const creditosFolga = creditosDisponiveis.filter((c: any) => c.tipo === "folga");
  const creditosFerias = creditosDisponiveis.filter((c: any) => c.tipo === "ferias");
  const totalDiasFolga = creditosFolga.reduce((s: number, c: any) => s + (c.dias || 0), 0);
  const totalDiasFerias = creditosFerias.reduce((s: number, c: any) => s + (c.dias || 0), 0);

  const { data: feriasFamiliar } = useQuery({
    queryKey: ["ferias-familiar", familiarId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select("quinzena1_inicio, quinzena1_fim, quinzena2_inicio, quinzena2_fim, gozo_diferente, gozo_quinzena1_inicio, gozo_quinzena1_fim, gozo_quinzena2_inicio, gozo_quinzena2_fim, status")
        .eq("colaborador_id", familiarId!)
        .in("status", ["aprovada", "em_gozo_q1", "q1_concluida", "em_gozo_q2", "pendente", "em_gozo"]);
      if (error) throw error;
      return data;
    },
    enabled: !!familiarId,
  });

  // ===== Watch declarations =====
  const q1Inicio = form.watch("quinzena1_inicio");
  const q2Inicio = form.watch("quinzena2_inicio");
  const q1Fim = form.watch("quinzena1_fim");
  const q2Fim = form.watch("quinzena2_fim");
  const opcaoAdicional = form.watch("opcao_adicional");
  const isExcecao = form.watch("is_excecao");
  const diasVendidos = form.watch("dias_vendidos") || 0;
  const quinzenaVenda = form.watch("quinzena_venda") || 1;
  const gozoPeriodos = form.watch("gozo_periodos");
  const gozoVendaInicio = form.watch("gozo_venda_inicio");
  const gozoVendaFim = form.watch("gozo_venda_fim");
  const gozoVendaPeriodos = form.watch("gozo_venda_periodos");
  const gozoVendaQ1Inicio = form.watch("gozo_venda_q1_inicio");
  const gozoVendaQ2Inicio = form.watch("gozo_venda_q2_inicio");
  const gozoQ1Inicio = form.watch("gozo_quinzena1_inicio");
  const gozoQ2Inicio = form.watch("gozo_quinzena2_inicio");

  // Q1 considerada "já gozada": editando um registro em que o 1º período oficial
  // permanece igual ao banco e já terminou, ou está em status posterior ao Q1.
  const q1JaGozada = useMemo(() => {
    if (!isEditing || !ferias) return false;
    const q1Unchanged = q1Inicio === ferias.quinzena1_inicio && q1Fim === ferias.quinzena1_fim;
    if (!q1Unchanged || !ferias.quinzena1_fim) return false;

    const statusConsumido = ["q1_concluida", "em_gozo_q2", "em_gozo", "concluida"].includes(ferias.status);
    const fimQ1JaPassou = parseISO(ferias.quinzena1_fim) < new Date();
    return statusConsumido || fimQ1JaPassou;
  }, [isEditing, ferias, q1Inicio, q1Fim]);

  // Correção histórica: quando marcada, permite ao gestor definir o 1º período
  // como período da venda mesmo com q1JaGozada. Precisa de motivo (>=10 chars)
  // e será registrada em module_audit_logs no submit.
  const [permitirCorrecaoQV, setPermitirCorrecaoQV] = useState(false);
  const [motivoCorrecaoQV, setMotivoCorrecaoQV] = useState("");
  const [correcaoDialogOpen, setCorrecaoDialogOpen] = useState(false);
  const [correcaoDialogMotivo, setCorrecaoDialogMotivo] = useState("");
  const [correcaoDialogConfirmado, setCorrecaoDialogConfirmado] = useState(false);

  // ===== Cancelamento do 2º período (ex.: desligamento) =====
  // Não transforma o cadastro em exceção — as regras/datas seguem como padrão.
  const [q2Cancelado, setQ2Cancelado] = useState(false);
  // ===== 30 dias direto (período único enviado ao contador), em Padrão ou em Exceção =====
  const [periodoUnico, setPeriodoUnico] = useState(false);
  const [unicoVende, setUnicoVende] = useState(false);
  const [unicoDias, setUnicoDias] = useState(0);
  // Gozo interno em datas diferentes das oficiais (só em Exceção); null = mesmas datas do contador
  const [unicoGozo, setUnicoGozo] = useState<GozoPeriodo[] | null>(null);
  const [unicoDiasSalvos, setUnicoDiasSalvos] = useState(0);
  const unicoVendidos = unicoVende ? vendaUnico(unicoDias) : 0;
  const diasQ1Oficial = periodoUnico ? diasGozoUnico(unicoVendidos) : 15;
  // Com retorno antecipado ativo, o gozo interno só muda desfazendo o retorno.
  const retornoAtivo = !!ferias && retornos.some(r => r.ferias_id === ferias.id && r.status === "ativo");
  const [q2CancMotivo, setQ2CancMotivo] = useState("");
  const [q2CancJustificativa, setQ2CancJustificativa] = useState("");
  const [q2CancDialogOpen, setQ2CancDialogOpen] = useState(false);
  const [q2CancDialogMotivo, setQ2CancDialogMotivo] = useState("desligamento");
  const [q2CancDialogJustificativa, setQ2CancDialogJustificativa] = useState("");

  const Q2_MOTIVOS: Record<string, string> = {
    desligamento: "Desligamento",
    aviso_previo: "Aviso prévio",
    outro: "Outro",
  };

  const confirmarCancelamentoQ2 = () => {
    if (q2CancDialogJustificativa.trim().length < 5) {
      toast.error("Informe a justificativa do cancelamento.");
      return;
    }
    if (excQuinzenaVenda === 3 && excDiasVendidos > 0) {
      toast.error("A venda está dividida entre os dois períodos. Ajuste a alocação da venda antes de cancelar o segundo período.");
      return;
    }
    setQ2Cancelado(true);
    setQ2CancMotivo(q2CancDialogMotivo);
    setQ2CancJustificativa(q2CancDialogJustificativa.trim());
    form.setValue("quinzena2_inicio", "");
    form.setValue("quinzena2_fim", "");
    form.setValue("gozo_quinzena2_inicio", "");
    form.setValue("gozo_quinzena2_fim", "");
    form.setValue("gozo_venda_q2_inicio", "");
    form.setValue("gozo_venda_q2_fim", "");
    if (form.getValues("quinzena_venda") === 2 && form.getValues("opcao_adicional") === "vender") {
      form.setValue("gozo_venda_inicio", "");
      form.setValue("gozo_venda_fim", "");
      form.setValue("dias_vendidos", 0);
      form.setValue("opcao_adicional", "nenhum");
      toast.warning("A venda estava vinculada ao 2º período e foi removida.");
    }
    setQ2CancDialogOpen(false);
  };

  const reativarQ2 = () => {
    setQ2Cancelado(false);
    setQ2CancMotivo("");
    setQ2CancJustificativa("");
  };

  const togglePeriodoUnico = (on: boolean) => {
    setPeriodoUnico(on);
    if (on) {
      setQ2Cancelado(false);
      form.setValue("quinzena2_inicio", "");
      form.setValue("quinzena2_fim", "");
      // A venda já escolhida acompanha, dentro do limite do período único.
      const vendidos = form.getValues("opcao_adicional") === "vender" || excecaoTipo === "vender" ? vendaUnico(form.getValues("dias_vendidos")) : 0;
      setUnicoVende(vendidos > 0);
      setUnicoDias(vendidos);
      setUnicoGozo(null);
    } else if (form.getValues("excecao_motivo") === "periodo_unico_30") {
      form.setValue("excecao_motivo", "");
    }
    // A distribuição 15 + 15 e a do período único não se misturam.
    form.setValue("opcao_adicional", "nenhum");
    form.setValue("dias_vendidos", 0);
    setExcecaoTipo(null);
    setExcDistribuicaoTipo("");
    setExcDiasVendidos(0);
    setExcQuinzenaVenda(1);
    setExcPeriodos([]);
  };

  const bloqueioPeriodoUnico = !!ferias?.enviado_contador_q2 || (!!ferias?.enviado_contador_q1 && !ferias?.periodo_unico);
  const periodoUnicoCard = (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">30 dias direto</p>
          <p className="text-xs text-muted-foreground">
            Envia ao contador um único período, sem 2º período: 30 dias corridos, menos os vendidos (até 10). Vale para Padrão e para Exceção.
          </p>
        </div>
        <Switch checked={periodoUnico} onCheckedChange={togglePeriodoUnico} disabled={bloqueioPeriodoUnico} aria-label="30 dias direto" />
      </div>
      {bloqueioPeriodoUnico && !periodoUnico && (
        <p className="text-xs text-muted-foreground">Indisponível: período já enviado ao contador.</p>
      )}
    </div>
  );

  const q2CanceladoBanner = (
    <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 space-y-1">
      <p className="text-sm font-medium text-destructive flex items-center gap-2">
        <AlertTriangle className="h-4 w-4" />
        2º período cancelado — {Q2_MOTIVOS[q2CancMotivo] || q2CancMotivo || "Motivo não informado"}
      </p>
      {q2CancJustificativa && (
        <p className="text-xs text-muted-foreground">{q2CancJustificativa}</p>
      )}
      <p className="text-xs text-muted-foreground">
        O colaborador não gozará este período. As demais regras do cadastro permanecem padrão.
      </p>
    </div>
  );

  // Reseta quando o dialog fecha
  useEffect(() => {
    if (!open) {
      setPermitirCorrecaoQV(false);
      setMotivoCorrecaoQV("");
    }
  }, [open]);

  // Uma correção histórica já persistida deve ser preservada ao reabrir o
  // cadastro. O bloqueio existe para impedir uma NOVA troca de Q2 para Q1,
  // não para ocultar ou desfazer um Q1 que já está registrado no banco.
  const q1HistoricoJaRegistrado = isEditing
    && ferias?.vender_dias === true
    && (ferias?.quinzena_venda === 1 || ferias?.quinzena_venda === 3);
  const q1BloqueadoParaVenda = q1JaGozada
    && !permitirCorrecaoQV
    && !q1HistoricoJaRegistrado;

  const isVenda = opcaoAdicional === "vender";
  const isGozoDiferente = opcaoAdicional === "gozo_diferente";
  const quinzenaVendaEfetiva = q1BloqueadoParaVenda ? 2 : quinzenaVenda;
  const diasDisponiveisPadrao = q1JaGozada ? 15 : 30;
  const diasGozo = Math.max(0, diasDisponiveisPadrao - diasVendidos);
  const diasGozoNoPeriodoVenda = Math.max(0, 15 - diasVendidos);
  const isVendaPadrao = isVenda && diasVendidos <= 10 && diasVendidos >= 1;
  const isVendaExcecao = isVenda && diasVendidos > 10;
  const forceSingleGozo = isVendaExcecao && diasVendidos > 15;

  const buildNewVacationIntervals = useCallback((data: FeriasFormData): { start: Date; end: Date }[] => {
    const intervals: { start: Date; end: Date }[] = [];
    const shouldSkipConsumedQ1 = q1JaGozada;

    if (periodoUnico) {
      if (shouldSkipConsumedQ1) return intervals;
      const internos = data.is_excecao ? (unicoGozo || []).filter(p => p.data_inicio && p.data_fim) : [];
      if (internos.length > 0) return internos.map(p => ({ start: parseISO(p.data_inicio), end: parseISO(p.data_fim) }));
      const fim = fimPeriodoUnico(data.quinzena1_inicio, unicoVendidos);
      return fim ? [{ start: parseISO(data.quinzena1_inicio), end: parseISO(fim) }] : intervals;
    }

    // Venda estruturada (com sub-períodos): usada tanto na exceção quanto no
    // modo padrão quando o gestor opta por distribuir o gozo.
    if (excecaoTipo === "vender" && excPeriodos.length > 0) {
      for (const p of excPeriodos) {
        if (shouldSkipConsumedQ1 && p.referencia_periodo === 1) continue;
        if (p.data_inicio && p.data_fim) intervals.push({ start: parseISO(p.data_inicio), end: parseISO(p.data_fim) });
      }
      return intervals;
    }

    if (data.opcao_adicional === "vender" && (data.dias_vendidos || 0) > 0) {
      // Fallback: venda padrão sem períodos estruturados.
      const vendaPeriodo = shouldSkipConsumedQ1 ? 2 : (data.quinzena_venda || 1);
      if (vendaPeriodo === 3) {
        for (const [inicio, fim] of [[data.gozo_quinzena1_inicio, data.gozo_quinzena1_fim], [data.gozo_quinzena2_inicio, data.gozo_quinzena2_fim]]) {
          if (inicio && fim) intervals.push({ start: parseISO(inicio), end: parseISO(fim) });
        }
      } else if (vendaPeriodo === 1) {
        if (data.gozo_venda_inicio && data.gozo_venda_fim) intervals.push({ start: parseISO(data.gozo_venda_inicio), end: parseISO(data.gozo_venda_fim) });
        if (data.quinzena2_inicio && data.quinzena2_fim) intervals.push({ start: parseISO(data.quinzena2_inicio), end: parseISO(data.quinzena2_fim) });
      } else {
        if (!shouldSkipConsumedQ1 && data.quinzena1_inicio && data.quinzena1_fim) intervals.push({ start: parseISO(data.quinzena1_inicio), end: parseISO(data.quinzena1_fim) });
        if (data.gozo_venda_inicio && data.gozo_venda_fim) intervals.push({ start: parseISO(data.gozo_venda_inicio), end: parseISO(data.gozo_venda_fim) });
      }
      return intervals;
    }

    if (data.opcao_adicional === "gozo_diferente") {
      if (!shouldSkipConsumedQ1 && (data.gozo_periodos === "1" || data.gozo_periodos === "ambos") && data.gozo_quinzena1_inicio && data.gozo_quinzena1_fim) {
        intervals.push({ start: parseISO(data.gozo_quinzena1_inicio), end: parseISO(data.gozo_quinzena1_fim) });
      }
      if ((data.gozo_periodos === "2" || data.gozo_periodos === "ambos") && data.gozo_quinzena2_inicio && data.gozo_quinzena2_fim) {
        intervals.push({ start: parseISO(data.gozo_quinzena2_inicio), end: parseISO(data.gozo_quinzena2_fim) });
      }
      return intervals;
    }

    if (!shouldSkipConsumedQ1 && data.quinzena1_inicio && data.quinzena1_fim) intervals.push({ start: parseISO(data.quinzena1_inicio), end: parseISO(data.quinzena1_fim) });
    if (data.quinzena2_inicio && data.quinzena2_fim) intervals.push({ start: parseISO(data.quinzena2_inicio), end: parseISO(data.quinzena2_fim) });
    return intervals;
  }, [q1JaGozada, excecaoTipo, excPeriodos, periodoUnico, unicoGozo, unicoVendidos]);

  const isResettingRef = useRef(false);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (forceSingleGozo) {
      form.setValue("gozo_venda_periodos", "1");
    }
  }, [forceSingleGozo]);

  useEffect(() => {
    if (q1BloqueadoParaVenda && isVenda && quinzenaVenda !== 2 && quinzenaVenda !== 3) {
      form.setValue("quinzena_venda", 2);
      form.setValue("gozo_venda_inicio", "");
      form.setValue("gozo_venda_fim", "");
      setGozoDateError(null);
    }
  }, [q1BloqueadoParaVenda, isVenda, quinzenaVenda]);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (q1Inicio) {
      try {
        const endDate = addDays(parseISO(q1Inicio), diasQ1Oficial - 1);
        form.setValue("quinzena1_fim", format(endDate, "yyyy-MM-dd"));
      } catch { /* ignore */ }
    }
  }, [q1Inicio, diasQ1Oficial]);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (q2Inicio) {
      try {
        const endDate = addDays(parseISO(q2Inicio), 14);
        form.setValue("quinzena2_fim", format(endDate, "yyyy-MM-dd"));
      } catch { /* ignore */ }
    }
  }, [q2Inicio]);

  useEffect(() => {
    if (gozoVendaInicio && isVendaPadrao && diasGozoNoPeriodoVenda > 0) {
      try {
        const endDate = addDays(parseISO(gozoVendaInicio), diasGozoNoPeriodoVenda - 1);
        form.setValue("gozo_venda_fim", format(endDate, "yyyy-MM-dd"));
      } catch { /* ignore */ }
    }
  }, [gozoVendaInicio, isVendaPadrao, diasGozoNoPeriodoVenda]);

  useEffect(() => {
    if (!isVendaPadrao || !gozoVendaInicio || quinzenaVendaEfetiva === 3) {
      setGozoDateError(null);
      return;
    }
    try {
      const periodoInicio = quinzenaVendaEfetiva === 1 ? q1Inicio : q2Inicio;
      const periodoFim = quinzenaVendaEfetiva === 1 ? q1Fim : q2Fim;
      if (!periodoInicio || !periodoFim) { setGozoDateError(null); return; }
      const gozoStart = parseISO(gozoVendaInicio);
      const gozoEnd = addDays(gozoStart, diasGozoNoPeriodoVenda - 1);
      const pStart = parseISO(periodoInicio);
      const pEnd = parseISO(periodoFim);
      if (gozoStart < pStart) {
        setGozoDateError(`A data de início do gozo não pode ser antes de ${format(pStart, "dd/MM/yyyy")}`);
      } else if (gozoEnd > pEnd) {
        setGozoDateError(`A data final do gozo (${format(gozoEnd, "dd/MM/yyyy")}) ultrapassa o fim do período (${format(pEnd, "dd/MM/yyyy")})`);
      } else {
        setGozoDateError(null);
      }
    } catch { setGozoDateError(null); }
  }, [gozoVendaInicio, isVendaPadrao, quinzenaVendaEfetiva, q1Inicio, q1Fim, q2Inicio, q2Fim, diasGozoNoPeriodoVenda]);

  useEffect(() => {
    if (gozoVendaQ1Inicio && isVendaExcecao && diasVendidos >= 1) {
      try {
        let dias: number;
        if (gozoVendaPeriodos === "1" || forceSingleGozo) { dias = diasGozo; } else { dias = Math.ceil(diasGozo / 2); }
        if (dias > 0) {
          const endDate = addDays(parseISO(gozoVendaQ1Inicio), dias - 1);
          form.setValue("gozo_venda_q1_fim", format(endDate, "yyyy-MM-dd"));
        }
      } catch { /* ignore */ }
    }
  }, [gozoVendaQ1Inicio, isVendaExcecao, diasVendidos, gozoVendaPeriodos]);

  useEffect(() => {
    if (gozoVendaQ2Inicio && isVendaExcecao && diasVendidos >= 1 && gozoVendaPeriodos === "2") {
      try {
        const dias = Math.floor(diasGozo / 2);
        if (dias > 0) {
          const endDate = addDays(parseISO(gozoVendaQ2Inicio), dias - 1);
          form.setValue("gozo_venda_q2_fim", format(endDate, "yyyy-MM-dd"));
        }
      } catch { /* ignore */ }
    }
  }, [gozoVendaQ2Inicio, isVendaExcecao, diasVendidos, gozoVendaPeriodos]);

  useEffect(() => {
    if (gozoQ1Inicio && isGozoDiferente) {
      try {
        const endDate = addDays(parseISO(gozoQ1Inicio), 14);
        form.setValue("gozo_quinzena1_fim", format(endDate, "yyyy-MM-dd"));
      } catch { /* ignore */ }
    }
  }, [gozoQ1Inicio, isGozoDiferente]);

  useEffect(() => {
    if (gozoQ2Inicio && isGozoDiferente) {
      try {
        const endDate = addDays(parseISO(gozoQ2Inicio), 14);
        form.setValue("gozo_quinzena2_fim", format(endDate, "yyyy-MM-dd"));
      } catch { /* ignore */ }
    }
  }, [gozoQ2Inicio, isGozoDiferente]);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (isVenda && diasVendidos > 10) {
      form.setValue("is_excecao", true);
      form.setValue("excecao_motivo", "venda_acima_limite");
    }
  }, [isVenda, diasVendidos]);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (!isExcecao && opcaoAdicional === "gozo_diferente") {
      form.setValue("opcao_adicional", "nenhum");
    }
    if (!isExcecao && isVenda && diasVendidos > 10) {
      form.setValue("dias_vendidos", 10);
    }
  }, [isExcecao]);

  useEffect(() => {
    if (isResettingRef.current) return;
    if (opcaoAdicional === "nenhum") {
      form.setValue("gozo_quinzena1_inicio", "");
      form.setValue("gozo_quinzena1_fim", "");
      form.setValue("gozo_quinzena2_inicio", "");
      form.setValue("gozo_quinzena2_fim", "");
      form.setValue("dias_vendidos", 0);
      form.setValue("gozo_venda_inicio", "");
      form.setValue("gozo_venda_fim", "");
      form.setValue("gozo_venda_q1_inicio", "");
      form.setValue("gozo_venda_q1_fim", "");
      form.setValue("gozo_venda_q2_inicio", "");
      form.setValue("gozo_venda_q2_fim", "");
      setGozoDateError(null);
    } else if (opcaoAdicional === "vender") {
      form.setValue("gozo_quinzena1_inicio", "");
      form.setValue("gozo_quinzena1_fim", "");
      form.setValue("gozo_quinzena2_inicio", "");
      form.setValue("gozo_quinzena2_fim", "");
    } else if (opcaoAdicional === "gozo_diferente") {
      form.setValue("dias_vendidos", 0);
      form.setValue("gozo_venda_inicio", "");
      form.setValue("gozo_venda_fim", "");
      form.setValue("gozo_venda_q1_inicio", "");
      form.setValue("gozo_venda_q1_fim", "");
      form.setValue("gozo_venda_q2_inicio", "");
      form.setValue("gozo_venda_q2_fim", "");
      setGozoDateError(null);
    }
  }, [opcaoAdicional]);

  // Reset form when ferias changes or dialog opens
  useEffect(() => {
    if (!open) return;
    isResettingRef.current = true;
    setSelectedPeriodoKey(ferias?.periodo_aquisitivo_inicio && ferias?.periodo_aquisitivo_fim ? `${ferias.periodo_aquisitivo_inicio}|${ferias.periodo_aquisitivo_fim}` : "");
    if (ferias) {
      const hasFlexible = !!ferias.gozo_flexivel;
      const hasVenda = ferias.vender_dias && (ferias.dias_vendidos || 0) > 0;
      const hasGozo = ferias.gozo_diferente;
      // Respeita o que foi salvo: venda padrão (<= 10 dias) não é exceção.
      const inferredIsExcecao = !!(ferias.is_excecao || (hasFlexible && !hasVenda));
      let opcao: "nenhum" | "vender" | "gozo_diferente" = "nenhum";
      // Os 30 dias direto têm venda e gozo próprios, fora da distribuição 15 + 15.
      if (ferias.periodo_unico) opcao = "nenhum";
      else if (hasVenda) opcao = "vender";
      else if (hasGozo) opcao = "gozo_diferente";

      const isStdSale = hasVenda && (ferias.dias_vendidos || 0) <= 10;
      const qv = ferias.quinzena_venda || 1;

      form.reset({
        colaborador_id: ferias.colaborador_id || "",
        quinzena1_inicio: ferias.quinzena1_inicio || "",
        quinzena1_fim: ferias.quinzena1_fim || "",
        quinzena2_inicio: ferias.quinzena2_inicio || "",
        quinzena2_fim: ferias.quinzena2_fim || "",
        opcao_adicional: opcao,
        gozo_periodos: hasGozo
          ? (ferias.gozo_quinzena1_inicio && ferias.gozo_quinzena2_inicio ? "ambos" : ferias.gozo_quinzena1_inicio ? "1" : ferias.gozo_quinzena2_inicio ? "2" : "ambos")
          : "ambos",
        gozo_quinzena1_inicio: hasGozo ? (ferias.gozo_quinzena1_inicio || "") : "",
        gozo_quinzena1_fim: hasGozo ? (ferias.gozo_quinzena1_fim || "") : "",
        gozo_quinzena2_inicio: hasGozo ? (ferias.gozo_quinzena2_inicio || "") : "",
        gozo_quinzena2_fim: hasGozo ? (ferias.gozo_quinzena2_fim || "") : "",
        dias_vendidos: ferias.periodo_unico ? 0 : ferias.dias_vendidos || 0,
        quinzena_venda: qv,
        gozo_venda_inicio: isStdSale ? (qv === 1 ? (ferias.gozo_quinzena1_inicio || "") : (ferias.gozo_quinzena2_inicio || "")) : "",
        gozo_venda_fim: isStdSale ? (qv === 1 ? (ferias.gozo_quinzena1_fim || "") : (ferias.gozo_quinzena2_fim || "")) : "",
        gozo_venda_periodos: hasVenda && !isStdSale && ferias.gozo_quinzena2_inicio ? "2" : "1",
        gozo_venda_q1_inicio: hasVenda && !isStdSale ? (ferias.gozo_quinzena1_inicio || "") : "",
        gozo_venda_q1_fim: hasVenda && !isStdSale ? (ferias.gozo_quinzena1_fim || "") : "",
        gozo_venda_q2_inicio: hasVenda && !isStdSale ? (ferias.gozo_quinzena2_inicio || "") : "",
        gozo_venda_q2_fim: hasVenda && !isStdSale ? (ferias.gozo_quinzena2_fim || "") : "",
        is_excecao: inferredIsExcecao,
        excecao_motivo: ferias.excecao_motivo || "",
        excecao_justificativa: ferias.excecao_justificativa || "",
      });
    } else {
      form.reset({
        colaborador_id: "",
        quinzena1_inicio: "",
        quinzena1_fim: "",
        quinzena2_inicio: "",
        quinzena2_fim: "",
        opcao_adicional: "nenhum",
        gozo_periodos: "ambos",
        gozo_quinzena1_inicio: "",
        gozo_quinzena1_fim: "",
        gozo_quinzena2_inicio: "",
        gozo_quinzena2_fim: "",
        dias_vendidos: 0,
        quinzena_venda: 1,
        gozo_venda_inicio: "",
        gozo_venda_fim: "",
        gozo_venda_periodos: "1",
        gozo_venda_q1_inicio: "",
        gozo_venda_q1_fim: "",
        gozo_venda_q2_inicio: "",
        gozo_venda_q2_fim: "",
        is_excecao: false,
        excecao_motivo: "",
        excecao_justificativa: "",
      });
    }
    setConflicts([]);
    setGozoDateError(null);
    setQ2Cancelado(!!ferias?.q2_cancelado);
    setPeriodoUnico(!!ferias?.periodo_unico);
    setUnicoVende(!!ferias?.periodo_unico && !!ferias?.vender_dias);
    setUnicoDias(ferias?.periodo_unico ? vendaUnico(ferias?.dias_vendidos) : 0);
    setUnicoGozo(null);
    setUnicoDiasSalvos(0);
    setQ2CancMotivo(ferias?.q2_cancelamento_motivo || "");
    setQ2CancJustificativa(ferias?.q2_cancelamento_justificativa || "");
    setQ2CancDialogMotivo(ferias?.q2_cancelamento_motivo || "desligamento");
    setQ2CancDialogJustificativa(ferias?.q2_cancelamento_justificativa || "");
    if (!ferias) {
      setExcecaoTipo(null);
      setExcDistribuicaoTipo("");
      setExcDiasVendidos(0);
      setExcPeriodos([]);
      setOriginalPeriodos([]);
      setExcQuinzenaVenda(1);
      setExcHydrating(false);
    } else {
      // Always try to load gozo_periodos when editing, regardless of gozo_flexivel flag
      setExcHydrating(true);
      (async () => {
        const { data: existingPeriodos } = await supabase
          .from("ferias_gozo_periodos" as any)
          .select("id, ferias_id, numero, dias, data_inicio, data_fim, referencia_periodo, tipo")
          .eq("ferias_id", ferias.id)
          .order("numero");
        const loaded = ((existingPeriodos as any[]) || []).sort((a, b) => {
          const byDate = (a.data_inicio || "").localeCompare(b.data_inicio || "");
          return byDate !== 0 ? byDate : (a.numero || 0) - (b.numero || 0);
        });
        if (ferias.periodo_unico) {
          const salvos: GozoPeriodo[] = loaded.map((p: any) => ({ id: p.id, dias: p.dias, data_inicio: p.data_inicio, data_fim: p.data_fim, referencia_periodo: p.referencia_periodo ?? 1, tipo: "gozo_diferente" }));
          // Gozo ajustado por crédito fica só no registro principal, sem linhas próprias.
          if (salvos.length === 0 && ferias.gozo_diferente && ferias.gozo_quinzena1_inicio && ferias.gozo_quinzena1_fim) {
            salvos.push({ id: crypto.randomUUID(), dias: differenceInDays(parseISO(ferias.gozo_quinzena1_fim), parseISO(ferias.gozo_quinzena1_inicio)) + 1, data_inicio: ferias.gozo_quinzena1_inicio, data_fim: ferias.gozo_quinzena1_fim, referencia_periodo: 1, tipo: "gozo_diferente" });
          }
          setUnicoGozo(salvos.length > 0 ? salvos : null);
          setUnicoDiasSalvos(salvos.reduce((s, p) => s + p.dias, 0));
          setOriginalPeriodos(loaded.length > 0 ? salvos : []);
          setExcecaoTipo(null);
          setExcDistribuicaoTipo("");
          setExcDiasVendidos(0);
          setExcPeriodos([]);
          setExcQuinzenaVenda(1);
        } else if (loaded.length > 0) {
          // Infer excecaoTipo from periodo data
          const tipos = [...new Set(loaded.map((p: any) => p.tipo))];
          const inferredTipo: "vender" | "gozo_diferente" | null = 
            tipos.includes("vender") ? "vender" : 
            tipos.includes("gozo_diferente") ? "gozo_diferente" : 
            (ferias.vender_dias ? "vender" : ferias.gozo_diferente ? "gozo_diferente" : null);
          
          // Infer distribuicaoTipo from referencia_periodo values
          const venderRows = loaded.filter((p: any) => p.tipo !== "gozo_diferente");
          const refs = [...new Set(venderRows.map((p: any) => p.referencia_periodo))];
          let inferredDist = ferias.distribuicao_tipo || "";
          if (!inferredDist) {
            if (refs.includes(0)) inferredDist = "livre";
            else if (refs.includes(1) && refs.includes(2)) inferredDist = "ambos";
            else if (refs.includes(1)) inferredDist = "1";
            else if (refs.includes(2)) inferredDist = "2";
          }

          // Venda padrão (≤10 dias vendidos) com gozo_flexível deve continuar
          // abrindo no modo padrão, pois o gestor escolheu "Vender dias" sem
          // ativar a exceção formal. Apenas venda >10 ou gozo_diferente ficam
          // permanentemente como exceção.
          const isVenderPadrao = inferredTipo === "vender" && (ferias.dias_vendidos || 0) <= 10;
          form.setValue("is_excecao", !isVenderPadrao);
          form.setValue("opcao_adicional", inferredTipo || "nenhum");
          setExcecaoTipo(inferredTipo);
          setExcDistribuicaoTipo(inferredDist);
          setExcDiasVendidos(ferias.dias_vendidos || 0);
          setExcQuinzenaVenda(ferias.quinzena_venda || (inferredDist === "2" ? 2 : 1));
          const hidratados = loaded.map((p: any) => ({
            id: p.id || crypto.randomUUID(),
            referencia_periodo: p.referencia_periodo,
            dias: p.dias,
            data_inicio: p.data_inicio,
            data_fim: p.data_fim,
            tipo: (p.tipo === "gozo_diferente" ? "gozo_diferente" : "vender") as "vender" | "gozo_diferente",
          }));
          setExcPeriodos(hidratados);
          setOriginalPeriodos(hidratados);
        } else {
          setOriginalPeriodos([]);
          // No gozo_periodos found — use flags from the main record
          const isVenderPadrao = ferias.vender_dias && (ferias.dias_vendidos || 0) <= 10;
          const hasException = !!(ferias.is_excecao || (ferias.gozo_flexivel && !isVenderPadrao));
          form.setValue("is_excecao", hasException);
          const inferredOpcao = ferias.vender_dias ? "vender" : ferias.gozo_diferente ? "gozo_diferente" : "nenhum";
          form.setValue("opcao_adicional", inferredOpcao);
          setExcecaoTipo(inferredOpcao === "nenhum" ? null : inferredOpcao);

          // Fallback: sintetizar excPeriodos a partir dos campos planos (legado),
          // para que o formulário de exceção mostre as datas já cadastradas mesmo
          // sem linhas em ferias_gozo_periodos.
          const sintetizados: GozoPeriodo[] = [];
          let inferredDistFallback = ferias.distribuicao_tipo || "";

          if (inferredOpcao === "vender") {
            const qv = ferias.quinzena_venda || 1;
            const diasVend = ferias.dias_vendidos || 0;
            const diasGozoTotal = Math.max(0, 30 - diasVend);
            // Tenta pegar as datas de gozo legacy de acordo com o período de venda
            const g1i = ferias.gozo_quinzena1_inicio;
            const g1f = ferias.gozo_quinzena1_fim;
            const g2i = ferias.gozo_quinzena2_inicio;
            const g2f = ferias.gozo_quinzena2_fim;
            const tem1 = !!(g1i && g1f);
            const tem2 = !!(g2i && g2f);
            if (tem1 && tem2) {
              if (!inferredDistFallback) inferredDistFallback = "ambos";
              sintetizados.push({
                id: crypto.randomUUID(), referencia_periodo: 1,
                dias: Math.ceil(diasGozoTotal / 2),
                data_inicio: g1i || "", data_fim: g1f || "", tipo: "vender",
              });
              sintetizados.push({
                id: crypto.randomUUID(), referencia_periodo: 2,
                dias: Math.floor(diasGozoTotal / 2),
                data_inicio: g2i || "", data_fim: g2f || "", tipo: "vender",
              });
            } else if (tem1) {
              if (!inferredDistFallback) inferredDistFallback = qv === 1 ? "2" : "1";
              sintetizados.push({
                id: crypto.randomUUID(),
                referencia_periodo: qv === 1 ? 2 : 1,
                dias: diasGozoTotal,
                data_inicio: g1i || "", data_fim: g1f || "", tipo: "vender",
              });
            } else if (tem2) {
              if (!inferredDistFallback) inferredDistFallback = qv === 1 ? "2" : "1";
              sintetizados.push({
                id: crypto.randomUUID(),
                referencia_periodo: qv === 1 ? 2 : 1,
                dias: diasGozoTotal,
                data_inicio: g2i || "", data_fim: g2f || "", tipo: "vender",
              });
            }
          } else if (inferredOpcao === "gozo_diferente") {
            const g1i = ferias.gozo_quinzena1_inicio;
            const g1f = ferias.gozo_quinzena1_fim;
            const g2i = ferias.gozo_quinzena2_inicio;
            const g2f = ferias.gozo_quinzena2_fim;
            const tem1 = !!(g1i && g1f);
            const tem2 = !!(g2i && g2f);
            if (tem1 && tem2 && !inferredDistFallback) inferredDistFallback = "ambos";
            else if (tem1 && !inferredDistFallback) inferredDistFallback = "1";
            else if (tem2 && !inferredDistFallback) inferredDistFallback = "2";
            if (tem1) sintetizados.push({
              id: crypto.randomUUID(), referencia_periodo: 1, dias: 15,
              data_inicio: g1i || "", data_fim: g1f || "", tipo: "gozo_diferente",
            });
            if (tem2) sintetizados.push({
              id: crypto.randomUUID(), referencia_periodo: 2, dias: 15,
              data_inicio: g2i || "", data_fim: g2f || "", tipo: "gozo_diferente",
            });
          }

          setExcDistribuicaoTipo(inferredDistFallback);
          setExcDiasVendidos(ferias.dias_vendidos || 0);
          setExcQuinzenaVenda(ferias.quinzena_venda || (inferredDistFallback === "2" ? 2 : 1));
          setExcPeriodos(sintetizados);
        }
        // Aumentar a janela de hidratação para garantir que os efeitos de
        // ExcecaoPeriodosSection (que dependem de `periodos`/`distribuicaoTipo`)
        // não interpretem o estado carregado como mudança manual do usuário.
        setTimeout(() => setExcHydrating(false), 300);
      })();
    }
    setTimeout(() => { isResettingRef.current = false; }, 0);
  }, [ferias, open]);

  // No modo padrão, quando o gestor escolhe "Vender dias de férias", ativa
  // o formulário estruturado (excecaoTipo=vender) sem marcar o registro como
  // exceção formal. Isso permite usar o mesmo componente de sub-períodos.
  useEffect(() => {
    if (isResettingRef.current) return;
    const isExcecao = form.watch("is_excecao");
    const opcao = form.watch("opcao_adicional");
    if (opcao === "vender" && !isExcecao && excecaoTipo !== "vender") {
      setExcecaoTipo("vender");
      const dv = form.getValues("dias_vendidos") || 0;
      const qv = form.getValues("quinzena_venda") || 1;
      setExcDiasVendidos(dv);
      setExcQuinzenaVenda(qv);
      setExcDistribuicaoTipo(dv > 0 && dv <= 10 ? String(qv) : "1");
    }
    if (opcao !== "vender" && excecaoTipo === "vender" && !isExcecao) {
      setExcecaoTipo(null);
      setExcDistribuicaoTipo("");
      setExcDiasVendidos(0);
      setExcQuinzenaVenda(1);
      setExcPeriodos([]);
    }
  }, [form.watch("opcao_adicional"), form.watch("is_excecao"), excecaoTipo]);

  // Mantém os campos legados do formulário sincronizados com o estado
  // estruturado de venda, para que cálculos de diff e fallback continuem
  // consistentes.
  useEffect(() => {
    if (isResettingRef.current) return;
    if (excecaoTipo === "vender") {
      form.setValue("quinzena_venda", excQuinzenaVenda);
      form.setValue("dias_vendidos", excDiasVendidos);
    }
  }, [excecaoTipo, excQuinzenaVenda, excDiasVendidos]);

  // Check conflicts
  const checkConflicts = async (data: FeriasFormData) => {
    // Intervalos de ausência REAIS de um registro existente.
    // Prioriza sub-períodos flexíveis; depois as datas de gozo gravadas
    // (existem também em venda padrão); por último o período oficial.
    const intervalosAusencia = (
      reg: any,
      gozoRows?: { data_inicio: string; data_fim: string }[],
    ): { start: Date; end: Date }[] => {
      const out: { start: Date; end: Date }[] = [];
      if (gozoRows && gozoRows.length > 0) {
        for (const gp of gozoRows) out.push({ start: parseISO(gp.data_inicio), end: parseISO(gp.data_fim) });
        return out;
      }
      const vend1 = reg.dias_vendidos_q1 ?? (reg.quinzena_venda === 1 ? reg.dias_vendidos : 0) ?? 0;
      const vend2 = reg.dias_vendidos_q2 ?? (reg.quinzena_venda === 2 ? reg.dias_vendidos : 0) ?? 0;

      // 1º período
      if (reg.gozo_quinzena1_inicio && reg.gozo_quinzena1_fim) {
        out.push({ start: parseISO(reg.gozo_quinzena1_inicio), end: parseISO(reg.gozo_quinzena1_fim) });
      } else if (vend1 < 15 && reg.quinzena1_inicio && reg.quinzena1_fim) {
        out.push({ start: parseISO(reg.quinzena1_inicio), end: parseISO(reg.quinzena1_fim) });
      }

      // 2º período
      if (reg.gozo_quinzena2_inicio && reg.gozo_quinzena2_fim) {
        out.push({ start: parseISO(reg.gozo_quinzena2_inicio), end: parseISO(reg.gozo_quinzena2_fim) });
      } else if (vend2 < 15 && reg.quinzena2_inicio && reg.quinzena2_fim) {
        out.push({ start: parseISO(reg.quinzena2_inicio), end: parseISO(reg.quinzena2_fim) });
      }
      return out;
    };

    if (!data.colaborador_id) return;
    setCheckingConflicts(true);
    const foundConflicts: ConflictInfo[] = [];
    const ocupados: { inicio: string; fim: string }[] = [];
    try {
      const selectedColab = colaboradores.find((c) => c.id === data.colaborador_id);
      if (!selectedColab) return;

      // (a) mesmo setor titular; (b) eu cubro o setor titular dele; (c) ele cobre meu setor titular
      const [{ data: mySubsRows }, { data: coversMyRows }] = await Promise.all([
        supabase
          .from("ferias_colaborador_setores_substitutos")
          .select("setor_id")
          .eq("colaborador_id", data.colaborador_id),
        supabase
          .from("ferias_colaborador_setores_substitutos")
          .select("colaborador_id")
          .eq("setor_id", selectedColab.setor_titular_id),
      ]);

      const mySubstituteSectors = (mySubsRows || [])
        .map((s: any) => s.setor_id)
        .filter(Boolean) as string[];
      const colabsThatCoverMySector = (coversMyRows || [])
        .map((c: any) => c.colaborador_id)
        .filter((id: string | null) => id && id !== data.colaborador_id) as string[];

      // Caso (a) + (b): por setor titular
      const setorIdsForTitular = [selectedColab.setor_titular_id, ...mySubstituteSectors];
      const { data: byTitular } = await supabase
        .from("ferias_colaboradores")
        .select("id, nome, setor_titular_id")
        .in("setor_titular_id", setorIdsForTitular)
        .eq("status", "ativo")
        .neq("id", data.colaborador_id);

      // Caso (c): por id (quem cobre meu setor)
      let byCoverage: { id: string; nome: string; setor_titular_id: string }[] = [];
      if (colabsThatCoverMySector.length > 0) {
        const { data } = await supabase
          .from("ferias_colaboradores")
          .select("id, nome, setor_titular_id")
          .in("id", colabsThatCoverMySector)
          .eq("status", "ativo");
        byCoverage = (data as any) || [];
      }

      const sameSetorMap = new Map<string, { id: string; nome: string; setor_titular_id: string }>();
      [...(byTitular || []), ...byCoverage].forEach((c: any) => sameSetorMap.set(c.id, c));
      const sameSetorColabs = Array.from(sameSetorMap.values());

      const mesmoSetorIds = new Set(
        (byTitular || [])
          .filter((c: any) => c.setor_titular_id === selectedColab.setor_titular_id)
          .map((c: any) => c.id)
      );
      const euCubroIds = new Set(
        (byTitular || [])
          .filter((c: any) => c.setor_titular_id !== selectedColab.setor_titular_id)
          .map((c: any) => c.id)
      );
      const eleCobreIds = new Set(colabsThatCoverMySector);

      // Buscar nomes dos setores envolvidos para mensagens explicativas.
      const setorIdsParaNome = new Set<string>([selectedColab.setor_titular_id, ...mySubstituteSectors]);
      sameSetorColabs.forEach(c => setorIdsParaNome.add(c.setor_titular_id));
      const setorNomeMap: Record<string, string> = {};
      if (setorIdsParaNome.size > 0) {
        const { data: setoresRows } = await supabase
          .from("ferias_setores")
          .select("id, nome")
          .in("id", Array.from(setorIdsParaNome));
        (setoresRows || []).forEach((s: any) => { setorNomeMap[s.id] = s.nome; });
      }
      const meuSetorNome = setorNomeMap[selectedColab.setor_titular_id] || "setor titular";

      if (sameSetorColabs && sameSetorColabs.length > 0) {
        const colabIds = sameSetorColabs.map((c) => c.id);
        const { data: existingFerias } = await supabase
          .from("ferias_ferias")
          .select("*, colaborador:ferias_colaboradores!colaborador_id(nome, setor_titular_id)")
          .in("colaborador_id", colabIds)
          .in("status", ["pendente", "aprovada", "em_gozo_q1", "q1_concluida", "em_gozo_q2", "em_gozo"]);

        if (existingFerias && existingFerias.length > 0) {
          const newIntervals = buildNewVacationIntervals(data);

          // Batch-fetch gozo_periodos for existing ferias with gozo_flexivel
          const flexivelIds = existingFerias
            .filter(ef => ef.gozo_flexivel && !(ferias && ef.id === ferias.id))
            .map(ef => ef.id);
          
          let gozoPeriodosMap: Record<string, { data_inicio: string; data_fim: string }[]> = {};
          if (flexivelIds.length > 0) {
            const { data: gozoPeriodos } = await supabase
              .from("ferias_gozo_periodos" as any)
              .select("ferias_id, data_inicio, data_fim")
              .in("ferias_id", flexivelIds);
            if (gozoPeriodos) {
              for (const gp of gozoPeriodos as any[]) {
                if (!gozoPeriodosMap[gp.ferias_id]) gozoPeriodosMap[gp.ferias_id] = [];
                gozoPeriodosMap[gp.ferias_id].push(gp);
              }
            }
          }

          for (const ef of existingFerias) {
            if (ferias && ef.id === ferias.id) continue;

            // Extract real absence intervals for existing vacation
            const efIntervals = intervalosAusencia(
              ef,
              ef.gozo_flexivel ? gozoPeriodosMap[ef.id] : undefined,
            );

            for (const ei of efIntervals) ocupados.push({ inicio: format(ei.start, "yyyy-MM-dd"), fim: format(ei.end, "yyyy-MM-dd") });

            // Check overlap between new and existing intervals
            let overlap = false;
            for (const ni of newIntervals) {
              for (const ei of efIntervals) {
                if (ni.start <= ei.end && ni.end >= ei.start) {
                  overlap = true;
                  break;
                }
              }
              if (overlap) break;
            }

            if (overlap) {
              const colabId = (ef as any).colaborador_id;
              let tipo = "Mesmo setor";
              let motivo = "";
              const outroSetorId = (ef.colaborador as any)?.setor_titular_id;
              const outroSetorNome = (outroSetorId && setorNomeMap[outroSetorId]) || "setor";
              const outroNome = (ef.colaborador as any)?.nome || "Colaborador";
              if (mesmoSetorIds.has(colabId)) {
                tipo = "Mesmo setor";
                motivo = `Ambos têm ${meuSetorNome} como setor titular.`;
              } else if (euCubroIds.has(colabId)) {
                tipo = "Setor substituto (você cobre)";
                motivo = `Você está cadastrado como substituto do setor ${outroSetorNome} (titular de ${outroNome}).`;
              } else if (eleCobreIds.has(colabId)) {
                tipo = "Setor substituto (ele cobre)";
                motivo = `${outroNome} está cadastrado como substituto do seu setor titular (${meuSetorNome}).`;
              }
              const periodoStr = efIntervals
                .map(i => `${format(i.start, "dd/MM")} - ${format(i.end, "dd/MM")}`)
                .join(" / ");
              foundConflicts.push({
                colaborador_nome: (ef.colaborador as any)?.nome || "Desconhecido",
                tipo,
                periodo: periodoStr,
                motivo_vinculo: motivo || undefined,
              });
            }
          }
        }
      }

      const { data: familyConflicts } = await supabase
        .from("ferias_conflitos")
        .select("*, colaborador1:colaborador1_id(id, nome), colaborador2:colaborador2_id(id, nome)")
        .or(`colaborador1_id.eq.${data.colaborador_id},colaborador2_id.eq.${data.colaborador_id}`);

      if (familyConflicts && familyConflicts.length > 0) {
        for (const fc of familyConflicts) {
          const relatedId = fc.colaborador1_id === data.colaborador_id ? fc.colaborador2_id : fc.colaborador1_id;
          const relatedName = fc.colaborador1_id === data.colaborador_id ? (fc.colaborador2 as any)?.nome : (fc.colaborador1 as any)?.nome;

          const { data: relatedFerias } = await supabase
            .from("ferias_ferias")
            .select("*")
            .eq("colaborador_id", relatedId)
            .in("status", ["pendente", "aprovada", "em_gozo_q1", "q1_concluida", "em_gozo_q2", "em_gozo"]);

          if (relatedFerias) {
            const newIntervals = buildNewVacationIntervals(data);

            // Fetch gozo_periodos for flexible related ferias
            const flexRelIds = relatedFerias.filter(rf => rf.gozo_flexivel).map(rf => rf.id);
            let relGozoMap: Record<string, { data_inicio: string; data_fim: string }[]> = {};
            if (flexRelIds.length > 0) {
              const { data: relGozos } = await supabase
                .from("ferias_gozo_periodos" as any)
                .select("ferias_id, data_inicio, data_fim")
                .in("ferias_id", flexRelIds);
              if (relGozos) {
                for (const gp of relGozos as any[]) {
                  if (!relGozoMap[gp.ferias_id]) relGozoMap[gp.ferias_id] = [];
                  relGozoMap[gp.ferias_id].push(gp);
                }
              }
            }

            for (const rf of relatedFerias) {
              if (ferias && rf.id === ferias.id) continue;

              // Extract real intervals for related vacation
              const rfIntervals = intervalosAusencia(
                rf,
                rf.gozo_flexivel ? relGozoMap[rf.id] : undefined,
              );

              // Family: conflict when NO overlap (they want to coincide)
              let hasOverlap = false;
              for (const ni of newIntervals) {
                for (const ri of rfIntervals) {
                  if (ni.start <= ri.end && ni.end >= ri.start) {
                    hasOverlap = true;
                    break;
                  }
                }
                if (hasOverlap) break;
              }

              if (!hasOverlap) {
                const periodoStr = rfIntervals
                  .map(i => `${format(i.start, "dd/MM")} - ${format(i.end, "dd/MM")}`)
                  .join(" / ");
                foundConflicts.push({
                  colaborador_nome: relatedName || "Familiar",
                  tipo: "Familiar sem coincidência",
                  periodo: periodoStr,
                });
              }
            }
          }
        }
      }

      setOcupadosSetor(ocupados);
      setConflicts(foundConflicts);
    } catch (error) {
      console.error("Error checking conflicts:", error);
    } finally {
      setCheckingConflicts(false);
    }
  };

  const watchedFields = form.watch([
    "colaborador_id",
    "quinzena1_inicio",
    "quinzena1_fim",
    "quinzena2_inicio",
    "quinzena2_fim",
    "opcao_adicional",
    "dias_vendidos",
    "quinzena_venda",
    "gozo_venda_inicio",
    "gozo_venda_fim",
    "gozo_quinzena1_inicio",
    "gozo_quinzena1_fim",
    "gozo_quinzena2_inicio",
    "gozo_quinzena2_fim",
    "is_excecao",
  ]);
  
  useEffect(() => {
    if (!open) {
      setConflicts([]);
      return;
    }
    // Recalcula sempre que datas/opções mudarem (debounce para não disparar a cada tecla).
    const t = setTimeout(() => {
      const values = form.getValues();
      if (values.colaborador_id && values.quinzena1_inicio && values.quinzena1_fim) {
        checkConflicts(values);
      } else {
        setConflicts([]);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ferias?.id, JSON.stringify(watchedFields), JSON.stringify(excPeriodos), JSON.stringify(unicoGozo)]);

  const { data: regrasFerias } = useQuery({ queryKey: ["ferias-regras-cadastro"], queryFn: fetchRules, enabled: open });
  const { data: feriadosFerias } = useQuery({ queryKey: ["ferias-feriados-cadastro"], queryFn: fetchFeriados, enabled: open });

  // Os dois períodos de 15 dias no mesmo mês ou em meses seguidos: na prática, 30 dias.
  const periodosSeguidos = !periodoUnico && !q2Cancelado && mesesSeguidos(q1Inicio, q2Inicio);
  // Sugestões só no cadastro simples; com gozo distribuído, as datas de ausência são outras.
  const sugestoesDatas = useMemo(() => {
    if (excecaoTipo || (periodoUnico && isExcecao && unicoGozo) || !q1Inicio || !q1Fim || (conflicts.length === 0 && !periodosSeguidos)) return [];
    return sugestoesCadastro({
      q1: { inicio: q1Inicio, fim: q1Fim },
      q2: q2Inicio && q2Fim && !q2Cancelado ? { inicio: q2Inicio, fim: q2Fim } : null,
      ocupados: ocupadosSetor,
      admissao: selectedColab?.data_admissao,
      regras: lerRegrasInicio(regrasFerias),
      feriados: feriadosFerias || [],
      bloqueado1: !!ferias?.enviado_contador_q1 || q1JaGozada,
      bloqueado2: !!ferias?.enviado_contador_q2,
      periodoUnico,
    });
  }, [excecaoTipo, q1Inicio, q1Fim, q2Inicio, q2Fim, q2Cancelado, conflicts.length, periodosSeguidos, ocupadosSetor, selectedColab?.data_admissao, regrasFerias, feriadosFerias, ferias?.enviado_contador_q1, ferias?.enviado_contador_q2, q1JaGozada, periodoUnico, isExcecao, unicoGozo]);

  const aplicarSugestao = (periodo: 1 | 2, inicio: string) => {
    form.setValue(periodo === 1 ? "quinzena1_inicio" : "quinzena2_inicio", inicio, { shouldDirty: true, shouldValidate: true });
    setAvisoSalvar(null);
    toast.success(`${periodo}º período alterado para a data sugerida. Conflitos conferidos novamente.`);
  };

  const registrarExcecaoConflito = () => {
    form.setValue("is_excecao", true, { shouldDirty: true });
    if (!form.getValues("excecao_motivo")) form.setValue("excecao_motivo", "conflito_setor", { shouldDirty: true });
    setAvisoSalvar(null);
    corpoRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    toast.info("Marcado como exceção por conflito de setor. Preencha a justificativa no topo e salve novamente.", { duration: 7000 });
  };

  // Fetch all ferias for selected collaborator to calculate period balances
  const { data: colabAllFerias = [] } = useQuery({
    queryKey: ["ferias-colab-periodos", selectedColabId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select("id, colaborador_id, quinzena1_inicio, quinzena1_fim, quinzena2_inicio, quinzena2_fim, dias_vendidos, status, periodo_aquisitivo_inicio, periodo_aquisitivo_fim, gozo_diferente, gozo_quinzena1_inicio, gozo_quinzena1_fim, gozo_quinzena2_inicio, gozo_quinzena2_fim, q2_cancelado, periodo_unico")
        .eq("colaborador_id", selectedColabId!)
        .neq("status", "cancelada");
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedColabId,
  });

  const { data: colabQuitacoes = [] } = useQuery({
    queryKey: ["ferias-colab-quitacoes", selectedColabId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_periodos_quitados" as any)
        .select("id, colaborador_id, periodo_inicio, dias_quitados")
        .eq("colaborador_id", selectedColabId!);
      if (error) throw error;
      return (data as any[]) || [];
    },
    enabled: !!selectedColabId,
  });

  // Build acquisition periods for selected collaborator
  const periodosAquisitivos = useMemo(() => {
    if (!selectedColab?.data_admissao) return [];
    const today = parseISO(q1Inicio || format(new Date(), "yyyy-MM-dd"));
    const admissao = parseISO(selectedColab.data_admissao);
    const anosDesde = Math.floor(differenceInDays(today, admissao) / 365);
    const maxP = Math.max(anosDesde + 1, 1);
    const result: Array<{ inicio: string; fim: string; saldo: number; label: string }> = [];

    for (let i = 0; i < maxP; i++) {
      const pInicio = addYears(admissao, i);
      const pFim = addYears(admissao, i + 1);
      if (pInicio > today) continue;
      const inicioStr = format(pInicio, "yyyy-MM-dd");
      const fimStr = format(pFim, "yyyy-MM-dd");
      const concessivoFim = addYears(pFim, 1);

      // Calculate days used
      const linked = colabAllFerias.filter(f => {
        // Exclude current ferias being edited
        if (ferias && f.id === ferias.id) return false;
        if (f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim) {
          return f.periodo_aquisitivo_inicio === inicioStr && f.periodo_aquisitivo_fim === fimStr;
        }
        const q1 = f.quinzena1_inicio;
        return q1 >= inicioStr && q1 < format(concessivoFim, "yyyy-MM-dd");
      });

      let diasUsados = 0;
      for (const f of linked) {
        diasUsados += diasGozoInterno(f) + (f.dias_vendidos || 0);
      }

      // Add manual quitações
      const quit = colabQuitacoes.find((q: any) => q.periodo_inicio === inicioStr);
      if (quit) diasUsados += (quit as any).dias_quitados || 0;

      const diasAntecipados = totalAntecipado(antecipacoes, selectedColabId, inicioStr);
      const diasReservados = retornos.filter(r => r.status === "ativo" && r.ferias?.colaborador_id === selectedColabId && r.ferias?.periodo_aquisitivo_inicio === inicioStr).reduce((s, r) => s + r.dias, 0);
      const saldo = Math.max(0, 30 - diasUsados - diasAntecipados - diasReservados);
      const inicioFmt = format(pInicio, "dd/MM/yyyy");
      const fimFmt = format(pFim, "dd/MM/yyyy");
      const statusLabel = saldo === 0 ? "Sem saldo" : concessivoFim <= today ? `⚠ Vencido (${saldo}d)` : `${saldo}d disponíveis`;

      result.push({
        inicio: inicioStr,
        fim: fimStr,
        saldo,
        label: `${inicioFmt} a ${fimFmt} — ${statusLabel}`,
      });
    }
    return result;
  }, [selectedColab, colabAllFerias, colabQuitacoes, ferias, antecipacoes, retornos, selectedColabId, q1Inicio]);

  // Preserva uma escolha válida; ao alterar a data nunca seleciona um período em formação.
  useEffect(() => {
    if (isResettingRef.current) return;
    setSelectedPeriodoKey(atual => {
      const escolhido = periodosAquisitivos.find(p => `${p.inicio}|${p.fim}` === atual);
      if (escolhido && podeVincularPeriodo(escolhido, q1Inicio)) return atual;
      // Um vínculo antigo fora da regra continua visível para revisão enquanto a data não muda.
      const original = ferias?.periodo_aquisitivo_inicio && ferias?.periodo_aquisitivo_fim
        ? `${ferias.periodo_aquisitivo_inicio}|${ferias.periodo_aquisitivo_fim}` : "";
      if (original && atual === original && q1Inicio === ferias.quinzena1_inicio) return atual;
      const devido = selecionarPeriodoConcluido(periodosAquisitivos, q1Inicio);
      return devido ? `${devido.inicio}|${devido.fim}` : "";
    });
  }, [q1Inicio, selectedColabId, periodosAquisitivos, ferias]);

  const periodoAquisitivo = useMemo(() => {
    if (!selectedPeriodoKey) return null;
    const [inicio, fim] = selectedPeriodoKey.split("|");
    if (!inicio || !fim) return null;
    return { inicio, fim };
  }, [selectedPeriodoKey]);

  // Vínculo já gravado antes da regra e não alterado: fica sinalizado para revisão, sem travar outras edições.
  const vinculoAntigoMantido = !!ferias && !!periodoAquisitivo
    && periodoAquisitivo.inicio === ferias.periodo_aquisitivo_inicio && periodoAquisitivo.fim === ferias.periodo_aquisitivo_fim
    && q1Inicio === ferias.quinzena1_inicio;
  const periodoBloqueado = !!periodoAquisitivo && !!q1Inicio && !podeVincularPeriodo(periodoAquisitivo, q1Inicio) && !vinculoAntigoMantido;

  const formatDateBR = (dateStr: string) => {
    try { return format(parseISO(dateStr), "dd/MM/yyyy", { locale: ptBR }); } catch { return dateStr; }
  };

  // Monta o payload (função pura em relação ao formulário/estado atual),
  // para que o diff "antes → depois" possa ser calculado antes de salvar.
  const buildPayloadCore = (data: FeriasFormData) => {
      let gozoQ1Inicio = null;
      let gozoQ1Fim = null;
      let gozoQ2Inicio = null;
      let gozoQ2Fim = null;
      let venderDias = false;
      let diasVend = 0;
      let quinzenaVendaVal: number | null = null;
      let gozoDiferente = false;
      let gozoFlexivel = false;
      let distribuicaoTipoVal: string | null = null;
      let diasVendQ1: number | null = null;
      let diasVendQ2: number | null = null;

      const diasInclusive = (ini?: string | null, fim?: string | null) => {
        if (!ini || !fim) return 0;
        try { return Math.max(0, differenceInDays(parseISO(fim), parseISO(ini)) + 1); } catch { return 0; }
      };

      if (excecaoTipo === "vender") {
        const venda = resolverVendaConsolidada({
          opcaoAdicional: data.opcao_adicional,
          excecaoTipo,
          diasVendidos: data.dias_vendidos,
          quinzenaVenda: excQuinzenaVenda,
          q1BloqueadoParaVenda,
          isExcecao: data.is_excecao,
        });
        // Venda estruturada: usada tanto na exceção (>10 dias vendidos) quanto
        // no modo padrão quando o gestor opta por distribuir o gozo em
        // sub-períodos. O exc* state é a fonte única da verdade para vender.
        gozoFlexivel = excPeriodos.length > 0;
        distribuicaoTipoVal = excDistribuicaoTipo || null;
        venderDias = venda.venderDias;
        diasVend = venda.diasVendidos;
        // Período da venda para o contador: respeita a escolha explícita do
        // gestor no seletor. A distribuição do gozo interno não deve sobrescrever
        // essa informação, pois o contador precisa saber em qual quinzena a
        // venda foi registrada oficialmente.
        quinzenaVendaVal = venda.quinzenaVenda;
        if (excPeriodos.length > 0) {
          const p1 = excPeriodos.filter(p => p.referencia_periodo === 1);
          const p2 = excPeriodos.filter(p => p.referencia_periodo === 2);
          const livres = excPeriodos.filter(p => p.referencia_periodo === 0);
          if (p1.length > 0) {
            gozoQ1Inicio = p1[0].data_inicio || null;
            gozoQ1Fim = p1[p1.length - 1].data_fim || null;
          }
          if (p2.length > 0) {
            gozoQ2Inicio = p2[0].data_inicio || null;
            gozoQ2Fim = p2[p2.length - 1].data_fim || null;
          }
          if (livres.length > 0 && !gozoQ1Inicio && !gozoQ2Inicio) {
            gozoQ1Inicio = livres[0].data_inicio || null;
            gozoQ1Fim = livres[livres.length - 1].data_fim || null;
          }
        }
        // Calcular dias vendidos explícitos por quinzena.
        if (data.is_excecao) {
          // Exceção (>10 dias vendidos): a distribuição do gozo interno define
          // quantos dias foram vendidos em cada quinzena.
          const venderRows = excPeriodos.filter(p => (p.tipo || "vender") === "vender");
          const gozo1 = venderRows.filter(p => p.referencia_periodo === 1).reduce((s, p) => s + (p.dias || 0), 0);
          const gozo2 = venderRows.filter(p => p.referencia_periodo === 2).reduce((s, p) => s + (p.dias || 0), 0);
          const hasRef1 = venderRows.some(p => p.referencia_periodo === 1);
          const hasRef2 = venderRows.some(p => p.referencia_periodo === 2);
          const v1 = hasRef1 ? Math.max(0, 15 - gozo1) : (excDistribuicaoTipo === "2" ? 15 : 0);
          const v2 = hasRef2 ? Math.max(0, 15 - gozo2) : (excDistribuicaoTipo === "1" ? 15 : 0);
          // Só grava se a soma bater (com tolerância 1) com o total declarado.
          if (Math.abs((v1 + v2) - diasVend) <= 1) {
            diasVendQ1 = v1;
            diasVendQ2 = v2;
          }
        } else {
          // Venda padrão (≤10 dias): a venda oficial fica toda na quinzena
          // selecionada pelo gestor, independente de como o gozo foi distribuído.
          diasVendQ1 = venda.diasVendidosQ1;
          diasVendQ2 = venda.diasVendidosQ2;
        }
      } else if (data.is_excecao && excecaoTipo === "gozo_diferente") {
        gozoFlexivel = true;
        gozoDiferente = true;
        const p1 = excPeriodos.filter(p => p.referencia_periodo === 1);
        const p2 = excPeriodos.filter(p => p.referencia_periodo === 2);
        if (p1.length > 0) {
          gozoQ1Inicio = p1[0].data_inicio || null;
          gozoQ1Fim = p1[p1.length - 1].data_fim || null;
        }
        if (p2.length > 0) {
          gozoQ2Inicio = p2[0].data_inicio || null;
          gozoQ2Fim = p2[p2.length - 1].data_fim || null;
        }
      } else {
        if (data.opcao_adicional === "vender" && (data.dias_vendidos || 0) > 0) {
          // Fallback: venda padrão sem períodos estruturados (caso raro de
          // registros legados ou estado temporário).
          venderDias = true;
          diasVend = data.dias_vendidos || 0;
          const venda = resolverVendaConsolidada({ opcaoAdicional: data.opcao_adicional, excecaoTipo, diasVendidos: data.dias_vendidos, quinzenaVenda: data.quinzena_venda, q1BloqueadoParaVenda, isExcecao: data.is_excecao });
          quinzenaVendaVal = venda.quinzenaVenda;

          if (diasVend <= 10) {
            if (quinzenaVendaVal === 3) {
              gozoQ1Inicio = data.gozo_quinzena1_inicio || null;
              gozoQ1Fim = data.gozo_quinzena1_fim || null;
              gozoQ2Inicio = data.gozo_quinzena2_inicio || null;
              gozoQ2Fim = data.gozo_quinzena2_fim || null;
            } else if (quinzenaVendaVal === 1) {
              gozoQ1Inicio = data.gozo_venda_inicio || null;
              gozoQ1Fim = data.gozo_venda_fim || null;
            } else {
              gozoQ2Inicio = data.gozo_venda_inicio || null;
              gozoQ2Fim = data.gozo_venda_fim || null;
            }
            // Venda padrão: tudo na quinzena escolhida.
            diasVendQ1 = venda.diasVendidosQ1;
            diasVendQ2 = venda.diasVendidosQ2;
          } else {
            gozoQ1Inicio = data.gozo_venda_q1_inicio || null;
            gozoQ1Fim = data.gozo_venda_q1_fim || null;
            if (data.gozo_venda_periodos === "2") {
              gozoQ2Inicio = data.gozo_venda_q2_inicio || null;
              gozoQ2Fim = data.gozo_venda_q2_fim || null;
            }
            // Venda exceção (>10): venda por quinzena = 15 - gozo daquela quinzena.
            // Se gozo_venda_periodos === "1": só Q1 tem gozo (Q2 100% vendida).
            const gozoDiasQ1 = diasInclusive(gozoQ1Inicio, gozoQ1Fim);
            const gozoDiasQ2 = data.gozo_venda_periodos === "2" ? diasInclusive(gozoQ2Inicio, gozoQ2Fim) : 0;
            const v1 = Math.max(0, 15 - gozoDiasQ1);
            const v2 = Math.max(0, 15 - gozoDiasQ2);
            if (Math.abs((v1 + v2) - diasVend) <= 1) {
              diasVendQ1 = v1;
              diasVendQ2 = v2;
            }
          }
        } else if (data.opcao_adicional === "gozo_diferente") {
          gozoDiferente = true;
          if (data.gozo_periodos === "1" || data.gozo_periodos === "ambos") {
            gozoQ1Inicio = data.gozo_quinzena1_inicio || null;
            gozoQ1Fim = data.gozo_quinzena1_fim || null;
          }
          if (data.gozo_periodos === "2" || data.gozo_periodos === "ambos") {
            gozoQ2Inicio = data.gozo_quinzena2_inicio || null;
            gozoQ2Fim = data.gozo_quinzena2_fim || null;
          }
        }
      }

      const payload: any = {
        colaborador_id: data.colaborador_id,
        quinzena1_inicio: data.quinzena1_inicio,
        quinzena1_fim: data.quinzena1_fim,
        quinzena2_inicio: q2Cancelado ? null : (data.quinzena2_inicio || null),
        quinzena2_fim: q2Cancelado ? null : (data.quinzena2_fim || null),
        q2_cancelado: q2Cancelado,
        q2_cancelamento_motivo: q2Cancelado ? q2CancMotivo : null,
        q2_cancelamento_justificativa: q2Cancelado ? q2CancJustificativa : null,
        gozo_diferente: gozoDiferente,
        gozo_quinzena1_inicio: gozoQ1Inicio,
        gozo_quinzena1_fim: gozoQ1Fim,
        gozo_quinzena2_inicio: q2Cancelado ? null : gozoQ2Inicio,
        gozo_quinzena2_fim: q2Cancelado ? null : gozoQ2Fim,
        vender_dias: venderDias,
        dias_vendidos: venderDias ? diasVend : null,
        quinzena_venda: venderDias ? quinzenaVendaVal : null,
        dias_vendidos_q1: venderDias ? diasVendQ1 : null,
        dias_vendidos_q2: venderDias ? diasVendQ2 : null,
        status: isEditing ? ferias.status : "aprovada",
        is_excecao: data.is_excecao,
        excecao_motivo: data.is_excecao ? data.excecao_motivo : null,
        excecao_justificativa: data.is_excecao ? data.excecao_justificativa : null,
        periodo_aquisitivo_inicio: periodoAquisitivo?.inicio || null,
        periodo_aquisitivo_fim: periodoAquisitivo?.fim || null,
        gozo_flexivel: gozoFlexivel,
        distribuicao_tipo: distribuicaoTipoVal,
        periodo_unico: periodoUnico,
      };

      if (periodoUnico) {
        const campos = camposPeriodoUnico({ inicio: data.quinzena1_inicio, excecao: data.is_excecao, justificativa: data.excecao_justificativa, vende: unicoVende, diasVendidos: unicoDias, gozoInterno: unicoGozo });
        Object.assign(payload, campos, retornoAtivo ? {
          gozo_diferente: ferias.gozo_diferente, gozo_flexivel: ferias.gozo_flexivel, distribuicao_tipo: ferias.distribuicao_tipo,
          gozo_quinzena1_inicio: ferias.gozo_quinzena1_inicio, gozo_quinzena1_fim: ferias.gozo_quinzena1_fim,
        } : {});
        return { payload, gozoFlexivel: !!payload.gozo_flexivel };
      }

      return { payload, gozoFlexivel };
  };

  // Save mutation
  const mutation = useMutation({
    mutationFn: async (data: FeriasFormData) => {
      if (periodoBloqueado) throw new Error("O período concessivo ainda não começou. Escolha um período já concluído; antecipações são lançadas em Lançar Férias Antecipadas.");
      const { payload, gozoFlexivel } = buildPayloadCore(data);
      payload.q2_cancelado_em = q2Cancelado
        ? (ferias?.q2_cancelado ? ferias.q2_cancelado_em : new Date().toISOString())
        : null;
      payload.q2_cancelado_por = q2Cancelado
        ? (ferias?.q2_cancelado ? ferias.q2_cancelado_por : (await supabase.auth.getUser()).data.user?.id ?? null)
        : null;

      let feriasId: string;
      let savedFerias: any;
      if (isEditing) {
        const { data: updated, error } = await supabase
          .from("ferias_ferias")
          .update(payload)
          .eq("id", ferias.id)
          .select()
          .single();
        if (error) throw error;
        feriasId = ferias.id;
        savedFerias = updated;
      } else {
        const { data: inserted, error } = await supabase.from("ferias_ferias").insert(payload).select().single();
        if (error) throw error;
        feriasId = inserted.id;
        savedFerias = inserted;
      }

      const linhasGozo = periodoUnico ? (unicoGozo || []) : excPeriodos;
      if (periodoUnico && retornoAtivo) {
        // O gozo interno está vinculado ao crédito do retorno antecipado: permanece como está.
      } else if (gozoFlexivel && linhasGozo.length > 0) {
        const { error: removeError } = await supabase.from("ferias_gozo_periodos" as any).delete().eq("ferias_id", feriasId);
        if (removeError) throw removeError;
        const periodosPayload = linhasGozo
          .filter(p => p.data_inicio && p.data_fim && p.dias > 0)
          .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
          .map((p, idx) => ({
            ferias_id: feriasId,
            tipo: p.tipo || excecaoTipo,
            referencia_periodo: p.referencia_periodo ?? 1,
            numero: idx + 1,
            dias: p.dias,
            data_inicio: p.data_inicio,
            data_fim: p.data_fim,
          }));
        if (periodosPayload.length > 0) {
          const { error: pError } = await supabase.from("ferias_gozo_periodos" as any).insert(periodosPayload);
          if (pError) throw pError;
        }
      } else if (isEditing) {
        const { error: removeError } = await supabase.from("ferias_gozo_periodos" as any).delete().eq("ferias_id", feriasId);
        if (removeError) throw removeError;
      }

      return savedFerias;
    },
    onSuccess: async (savedFerias) => {
      toast.success(isEditing ? "Férias atualizada com sucesso!" : "Férias cadastrada com sucesso!");
      queryClient.setQueriesData<any[]>({ queryKey: ["ferias-ferias"] }, (current) => {
        if (!current || !savedFerias) return current;
        return current.map((item) => item.id === savedFerias.id
          ? { ...item, ...savedFerias, colaborador: item.colaborador }
          : item);
      });
      queryClient.invalidateQueries({ queryKey: ["ferias-colaboradores-com-ferias"] });
      queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-proximas"] });
      queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-ferias-mes"] });
      queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-alertas"] });
      await queryClient.invalidateQueries({ queryKey: ["ferias-gozo-periodos-table"] });
      await queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] });
      for (const key of ["ferias-contador", "ferias-calendario", "ferias-ativas-gerador", "ferias-gozo-periodos", "ferias-gozo-periodos-folgas-gerador", "ferias-folgas-mapa-setor-ferias", "ferias-premiacoes"]) {
        await queryClient.invalidateQueries({ queryKey: [key] });
      }
      onSuccess();
    },
    onError: (error) => {
      console.error("Error saving férias:", error);
      toast.error(error instanceof Error ? error.message : "Erro ao salvar férias");
    },
  });

  const validateVacation = (data: FeriasFormData) => {
    const errors: string[] = [];
    let requiresException = false;
    let exceptionReason = "";

    const q1ShouldValidateMonth = !q1JaGozada || data.quinzena1_inicio !== ferias?.quinzena1_inicio || data.quinzena1_fim !== ferias?.quinzena1_fim;
    const q1Start = parseISO(data.quinzena1_inicio);
    const q1Month = q1Start.getMonth() + 1;
    if (q1ShouldValidateMonth && (q1Month === 1 || q1Month === 12)) {
      requiresException = true;
      exceptionReason = "mes_bloqueado";
      errors.push("Férias em janeiro ou dezembro no 1º período requerem exceção");
    }

    if (!periodoUnico && !q2Cancelado && !data.quinzena2_inicio) {
      errors.push("Informe o 2º período ou cancele-o com justificativa");
    }

    if (data.quinzena2_inicio && !periodoUnico) {
      const q2Start = parseISO(data.quinzena2_inicio);
      const q2Month = q2Start.getMonth() + 1;
      if (q2Month === 1 || q2Month === 12) {
        requiresException = true;
        exceptionReason = "mes_bloqueado";
        errors.push("Férias em janeiro ou dezembro no 2º período requerem exceção");
      }
    }

    if (data.opcao_adicional === "vender" && data.dias_vendidos && data.dias_vendidos > 10) {
      requiresException = true;
      exceptionReason = "venda_acima_limite";
      errors.push("Venda acima de 10 dias requer exceção");
    }
    if (conflicts.length > 0 && !data.is_excecao) {
      requiresException = true;
      exceptionReason = "conflito_setor";
      errors.push(`Conflito de setor: ${conflicts.map(c => c.colaborador_nome).join(", ")}`);
    }
    return { isValid: errors.length === 0 || data.is_excecao, errors, requiresException, exceptionReason };
  };

  // Check afastamento conflicts with vacation periods
  const afastamentoConflicts = useMemo(() => {
    if (afastamentos.length === 0) return [];
    const vacIntervals = buildNewVacationIntervals(form.getValues())
      .map((periodo) => ({ start: format(periodo.start, "yyyy-MM-dd"), end: format(periodo.end, "yyyy-MM-dd") }));
    const conflicts: { afastamento: typeof afastamentos[0]; periodo: string }[] = [];
    for (const af of afastamentos) {
      for (const vi of vacIntervals) {
        if (af.data_inicio <= vi.end && af.data_fim >= vi.start) {
          conflicts.push({ afastamento: af, periodo: `${formatDateBR(vi.start)} a ${formatDateBR(vi.end)}` });
          break;
        }
      }
    }
    return conflicts;
  }, [afastamentos, buildNewVacationIntervals, q1Inicio, q1Fim, q2Inicio, q2Fim, opcaoAdicional, diasVendidos, quinzenaVendaEfetiva, gozoVendaInicio, gozoVendaFim, isExcecao, form]);

  /** Avisa e devolve true quando as férias em Padrão só podem seguir como exceção. */
  const exigeExcecao = (data: FeriasFormData): boolean => {
    const validation = validateVacation(data);
    if (validation.requiresException && !data.is_excecao && validation.exceptionReason === "conflito_setor") {
      // Conflito com colega: mostra o conflito, as datas livres e a opção de seguir como exceção.
      setAvisoSalvar({ tipo: "conflito" });
      return true;
    }
    if (validation.requiresException && !data.is_excecao) {
      const motivoLabel: Record<string, string> = {
        mes_bloqueado: "Férias em janeiro ou dezembro",
        venda_acima_limite: "Venda acima de 10 dias",
        periodo_unico_30: "30 dias direto (período único)",
        conflito_setor: "Conflito de setor",
      };
      const label = motivoLabel[validation.exceptionReason] || "Esta operação";
      const detalhes = validation.errors.length > 0 ? ` Motivo: ${validation.errors.join("; ")}.` : "";
      toast.error(
        `${label} exige cadastro como exceção.${detalhes} Clique em "Exceção" no topo do formulário e preencha motivo + justificativa.`,
        { duration: 6000 }
      );
      return true;
    }
    return false;
  };

  const onSubmit = (data: FeriasFormData) => {
    if (periodoBloqueado) {
      toast.error("O período concessivo ainda não começou na data dessas férias. Escolha outro período; para gozo antecipado, use Lançar Férias Antecipadas.");
      return;
    }
    if (periodoUnico) {
      const erro = validarPeriodoUnico({ inicio: data.quinzena1_inicio, excecao: data.is_excecao, justificativa: data.excecao_justificativa, vende: unicoVende, diasVendidos: unicoDias, gozoInterno: retornoAtivo ? null : unicoGozo, diasInternosSalvos: unicoDiasSalvos });
      if (erro) { toast.error(erro); return; }
      if (ferias?.enviado_contador_q1 && !ferias?.periodo_unico) {
        toast.error("O 1º período já foi enviado ao contador. Regularize o envio antes de converter para 30 dias direto.");
        return;
      }
      if (ferias?.enviado_contador_q2) {
        toast.error("O 2º período já foi enviado ao contador. Não é possível converter para 30 dias direto.");
        return;
      }
      const d30 = { ...data, quinzena1_fim: fimPeriodoUnico(data.quinzena1_inicio, unicoVendidos), quinzena2_inicio: "", quinzena2_fim: "", opcao_adicional: "nenhum" as const, dias_vendidos: 0 };
      // Em Padrão valem as mesmas travas das demais férias padrão.
      if (!data.is_excecao) {
        if (retornoAtivo && originalPeriodos.length > 0) {
          toast.error("Há retorno antecipado com crédito vinculado ao gozo interno. Desfaça-o em Créditos / Débitos antes de mudar para Padrão.");
          return;
        }
        if (exigeExcecao(d30)) return;
        if (afastamentoConflicts.length > 0) {
          toast.error("Férias conflitam com período de afastamento. Ajuste as datas antes de salvar.");
          return;
        }
      }
      concluirSalvar(d30);
      return;
    }
    const periodoVendaAtual = excecaoTipo === "vender" ? excQuinzenaVenda : data.quinzena_venda;
    const vendaAtiva = data.opcao_adicional === "vender" || excecaoTipo === "vender";
    const splitEnvolvido = periodoVendaAtual === 3 || ferias?.quinzena_venda === 3;
    const alocacaoAlterada = splitEnvolvido && isEditing && (periodoVendaAtual !== ferias?.quinzena_venda || data.dias_vendidos !== ferias?.dias_vendidos || !vendaAtiva);
    const erroVenda = validarVendaDividida({ periodo: vendaAtiva ? periodoVendaAtual : null, dias: (excecaoTipo === "vender" ? excDiasVendidos : data.dias_vendidos) || 0, q1Bloqueado: q1BloqueadoParaVenda, q2Cancelado, q2Inicio: data.quinzena2_inicio, q2Fim: data.quinzena2_fim, alocacaoAlterada, enviadoQ1: ferias?.enviado_contador_q1, enviadoQ2: ferias?.enviado_contador_q2 });
    if (erroVenda) { toast.error(erroVenda); return; }
    if (!q2Cancelado && !data.quinzena2_inicio) {
      toast.error('Informe o 2º período ou use "Cancelar 2º período" com motivo e justificativa.');
      return;
    }
    if (exigeExcecao(data)) return;
    if (data.is_excecao && (!data.excecao_motivo || !data.excecao_justificativa)) {
      toast.error("Preencha o motivo e justificativa da exceção");
      return;
    }
    if (gozoDateError) {
      toast.error(gozoDateError);
      return;
    }
    // Block save if vacation overlaps afastamento
    if (afastamentoConflicts.length > 0) {
      toast.error("Férias conflitam com período de afastamento. Ajuste as datas antes de salvar.");
      return;
    }
    // Validate sub-period chronological order and overlaps
    if (excecaoTipo && excPeriodos.length > 1) {
      const preenchidos = excPeriodos.filter(p => p.data_inicio && p.data_fim);
      for (let i = 1; i < preenchidos.length; i++) {
        if (preenchidos[i].data_inicio < preenchidos[i - 1].data_inicio) {
          toast.error("Os subperíodos devem ser informados em ordem cronológica.");
          return;
        }
      }
      const sorted = [...preenchidos].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].data_inicio <= sorted[i - 1].data_fim) {
          toast.error(`Sub-períodos se sobrepõem: ${formatDateBR(sorted[i - 1].data_inicio)} e ${formatDateBR(sorted[i].data_inicio)}`);
          return;
        }
      }
    }
    // Períodos em meses seguidos: pede confirmação quando as datas são novas ou foram alteradas.
    const datasAlteradas = !ferias || data.quinzena1_inicio !== ferias.quinzena1_inicio || data.quinzena2_inicio !== (ferias.quinzena2_inicio || "");
    if (!q2Cancelado && datasAlteradas && mesesSeguidos(data.quinzena1_inicio, data.quinzena2_inicio)) {
      setAvisoSalvar({ tipo: "seguidos", data });
      return;
    }
    concluirSalvar(data);
  };

  const concluirSalvar = (data: FeriasFormData) => {
    // Em edição: exigir confirmação explícita mostrando "antes → depois".
    if (isEditing && ferias) {
      const { payload } = buildPayloadCore(data);
      const diff = diffFerias(ferias, payload, originalPeriodos, periodoUnico && retornoAtivo ? originalPeriodos : payload.gozo_flexivel ? (periodoUnico ? unicoGozo || [] : excPeriodos) : []);
      if (diff.rows.length > 0 || diff.periodosMudaram) {
        setPendingData(data);
        setPendingDiff(diff);
        setConfirmOpen(true);
        return;
      }
    }
    executeSave(data);
  };

  const executeSave = (data: FeriasFormData) => {
    // Se houve correção histórica de período da venda, registrar auditoria após salvar.
    const finalQV = buildPayloadCore(data).payload.quinzena_venda;
    const qvAntes = ferias?.quinzena_venda ?? null;
    const deveAuditar = permitirCorrecaoQV && finalQV !== qvAntes;
    const q2CanceladoAntes = !!ferias?.q2_cancelado;
    const q2MudouCancelamento = isEditing && q2CanceladoAntes !== q2Cancelado;
    const diffParaAuditoria = isEditing ? pendingDiff : null;

    mutation.mutate(data, {
      onSuccess: async () => {
        setConfirmOpen(false);
        setPendingData(null);
        if (diffParaAuditoria && ferias?.id) {
          try {
            await (supabase as any).rpc("registrar_evento_ferias", {
              p_record_id: ferias.id,
              p_action: "ALTERACAO_FERIAS",
              p_payload: {
                alteracoes: diffParaAuditoria.rows.map((r) => ({
                  campo: r.label,
                  antes: r.antes,
                  depois: r.depois,
                })),
                periodos_gozo: diffParaAuditoria.periodosMudaram
                  ? { antes: diffParaAuditoria.periodosAntes, depois: diffParaAuditoria.periodosDepois }
                  : null,
                confirmado_em: new Date().toISOString(),
              },
            });
          } catch (e) {
            console.error("Falha ao registrar auditoria da alteração:", e);
          }
        }
        if (q2MudouCancelamento && ferias?.id) {
          try {
            await (supabase as any).rpc("registrar_evento_ferias", {
              p_record_id: ferias.id,
              p_action: q2Cancelado ? "CANCELAMENTO_PERIODO_2" : "REATIVACAO_PERIODO_2",
              p_payload: {
                motivo: q2Cancelado ? q2CancMotivo : null,
                justificativa: q2Cancelado ? q2CancJustificativa : null,
                periodo_anterior: q2Cancelado
                  ? { inicio: ferias.quinzena2_inicio, fim: ferias.quinzena2_fim }
                  : null,
                registrado_em: new Date().toISOString(),
              },
            });
          } catch (e) {
            console.error("Falha ao registrar auditoria do 2º período:", e);
          }
        }
        if (deveAuditar && ferias?.id) {
          try {
            await (supabase as any).rpc("registrar_evento_ferias", {
              p_record_id: ferias.id,
              p_action: "CORRECAO_QUINZENA_VENDA",
              p_payload: {
                motivo: motivoCorrecaoQV,
                quinzena_venda_antes: qvAntes,
                quinzena_venda_depois: finalQV,
                dias_vendidos_q1_depois: buildPayloadCore(data).payload.dias_vendidos_q1,
                dias_vendidos_q2_depois: buildPayloadCore(data).payload.dias_vendidos_q2,
                corrigido_em: new Date().toISOString(),
              },
            });
          } catch (e) {
            console.error("Falha ao registrar auditoria de correção:", e);
          }
        }
      },
    });
  };

  const outroPeriodoLabel = quinzenaVendaEfetiva === 1 ? "2º" : "1º";
  const periodoVendaLabel = quinzenaVendaEfetiva === 1 ? "1º" : "2º";

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            {isEditing ? "Editar Férias" : "Nova Férias"}
          </DialogTitle>
        </DialogHeader>

        {isEditing && ferias?.enviado_contador && (
          <Alert variant="destructive" className="shrink-0 border-orange-500/50 bg-orange-500/10 py-2">
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle className="text-sm mb-0.5">Férias já enviada ao contador</AlertTitle>
            <AlertDescription className="text-sm leading-relaxed">
              Enviada ao contador{ferias.enviado_contador_em ? ` em ${format(parseISO(ferias.enviado_contador_em), "dd/MM/yyyy", { locale: ptBR })}` : ""}. Alterações aqui ficam só no sistema interno.
            </AlertDescription>
          </Alert>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col min-h-0 flex-1">
            <div ref={corpoRef} className="space-y-6 overflow-y-auto min-h-0 flex-1 pr-1">

            {/* SEÇÃO 1: Tipo de Cadastro */}
            <div className="space-y-3">
              <p className="text-sm font-medium">Tipo de cadastro</p>
              <div className="flex gap-2">
                <Button type="button" variant={!isExcecao ? "default" : "outline"} size="sm"
                  onClick={() => { form.setValue("is_excecao", false); }}>
                  Padrão
                </Button>
                <Button type="button" variant={isExcecao ? "destructive" : "outline"} size="sm"
                  onClick={() => form.setValue("is_excecao", true)}>
                  <ShieldAlert className="h-4 w-4 mr-1" /> Exceção
                </Button>
              </div>
              {isExcecao && (
                <Card className="border-destructive/30 bg-destructive/5">
                  <CardContent className="pt-4 space-y-3">
                    <FormField control={form.control} name="excecao_motivo" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Motivo da exceção *</FormLabel>
                        <Select onValueChange={field.onChange} value={periodoUnico ? "periodo_unico_30" : field.value} disabled={periodoUnico}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Selecione o motivo" /></SelectTrigger></FormControl>
                          <SelectContent>
                            {periodoUnico && <SelectItem value="periodo_unico_30">30 dias direto (período único)</SelectItem>}
                            <SelectItem value="mes_bloqueado">Férias em janeiro/dezembro</SelectItem>
                            <SelectItem value="venda_acima_limite">Venda acima de 10 dias</SelectItem>
                            <SelectItem value="conflito_setor">Conflito de setor</SelectItem>
                            <SelectItem value="conflito_equipe">Conflito de equipe</SelectItem>
                            <SelectItem value="ajuste_setor">Ajuste de setor</SelectItem>
                            <SelectItem value="periodo_aquisitivo">Período aquisitivo irregular</SelectItem>
                            <SelectItem value="outro">Outro</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="excecao_justificativa" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Justificativa *</FormLabel>
                        <FormControl><Textarea placeholder="Descreva a justificativa para a exceção..." {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </CardContent>
                </Card>
              )}
            </div>

            <Separator />

            {/* SEÇÃO 2: Colaborador e Períodos Oficiais */}
            <div className="space-y-4">
              <FormField control={form.control} name="colaborador_id" render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Colaborador *</FormLabel>
                  <Popover open={comboboxOpen} onOpenChange={setComboboxOpen}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button variant="outline" role="combobox" aria-expanded={comboboxOpen}
                          className={cn("w-full justify-between", !field.value && "text-muted-foreground")} disabled={isEditing}>
                          {field.value ? colaboradores.find(c => c.id === field.value)?.nome || "Selecione..." : "Buscar colaborador..."}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Buscar por nome..." />
                        <CommandList>
                          <CommandEmpty>Nenhum colaborador encontrado.</CommandEmpty>
                          {colaboradoresDisponiveis.map((c) => (
                            <CommandItem key={c.id} value={c.nome} onSelect={() => { field.onChange(c.id); setComboboxOpen(false); }}>
                              <Check className={cn("mr-2 h-4 w-4", field.value === c.id ? "opacity-100" : "opacity-0")} />
                              {c.nome}
                            </CommandItem>
                          ))}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )} />

              {familiarId && feriasFamiliar && feriasFamiliar.length > 0 && (
                <Alert className="border-primary/20 bg-primary/5">
                  <Users className="h-4 w-4" />
                  <AlertTitle>Familiar vinculado: {familiarNome || "—"}</AlertTitle>
                  <AlertDescription className="text-sm">
                    <p className="mb-1">Férias do familiar:</p>
                    <ul className="list-disc list-inside">
                      {feriasFamiliar.map((ff, i) => {
                        const q1i = ff.gozo_diferente && ff.gozo_quinzena1_inicio ? ff.gozo_quinzena1_inicio : ff.quinzena1_inicio;
                        const q1f = ff.gozo_diferente && ff.gozo_quinzena1_fim ? ff.gozo_quinzena1_fim : ff.quinzena1_fim;
                        const q2i = ff.gozo_diferente && ff.gozo_quinzena2_inicio ? ff.gozo_quinzena2_inicio : ff.quinzena2_inicio;
                        const q2f = ff.gozo_diferente && ff.gozo_quinzena2_fim ? ff.gozo_quinzena2_fim : ff.quinzena2_fim;
                        return <li key={i}>1º: {formatDateBR(q1i)} a {formatDateBR(q1f)}{q2i ? ` | 2º: ${formatDateBR(q2i)} a ${formatDateBR(q2f!)}` : ""}</li>;
                      })}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {familiarId && (!feriasFamiliar || feriasFamiliar.length === 0) && (
                <Alert className="border-muted">
                  <Users className="h-4 w-4" />
                  <AlertTitle>Familiar vinculado: {familiarNome || "—"}</AlertTitle>
                  <AlertDescription className="text-sm text-muted-foreground">Nenhuma férias cadastrada para o familiar ainda.</AlertDescription>
                </Alert>
              )}

              {selectedColabId && antecipacoes.some(a => a.colaborador_id === selectedColabId && a.status === "ativo") && (
                <Alert><AlertTitle>Férias antecipadas — débito interno</AlertTitle><AlertDescription className="space-y-2">{antecipacoes.filter(a => a.colaborador_id === selectedColabId && a.status === "ativo").map(a => <p key={a.id}>{a.dias} dia(s) já gozados: {format(parseISO(a.data_inicio), "dd/MM/yyyy")} a {format(parseISO(a.data_fim), "dd/MM/yyyy")}. Período aquisitivo: {format(parseISO(a.periodo_inicio), "dd/MM/yyyy")}. Não geram crédito; ajuste o gozo interno restante na seção de Exceções, preservando as datas oficiais do contador.</p>)}</AlertDescription></Alert>
              )}
              {selectedColabId && creditosDisponiveis.length > 0 && (
                <Alert className="border-amber-500/30 bg-amber-50 dark:bg-amber-950/20">
                  <Info className="h-4 w-4" />
                  <AlertTitle>Créditos disponíveis</AlertTitle>
                  <AlertDescription className="text-sm">
                    Este colaborador possui <strong>{creditosDisponiveis.length} crédito(s)</strong> disponível(is)
                    {totalDiasFolga > 0 && ` (${totalDiasFolga} dia(s) de folga`}
                    {totalDiasFolga > 0 && totalDiasFerias > 0 && `, `}
                    {totalDiasFerias > 0 && `${totalDiasFolga > 0 ? "" : "("}${totalDiasFerias} dia(s) de férias`}
                    {(totalDiasFolga > 0 || totalDiasFerias > 0) && `)`}.
                    Para utilizá-los corretamente, vá para a página <strong>Créditos</strong> e clique em "Usar".
                  </AlertDescription>
                </Alert>
              )}

              {selectedColabId && periodosAquisitivos.length > 0 && (
                <Card className="border-primary/20 bg-primary/5">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2"><Info className="h-4 w-4 text-primary" />Período Aquisitivo</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Select value={selectedPeriodoKey} onValueChange={setSelectedPeriodoKey}>
                      <SelectTrigger aria-label="Período aquisitivo" className="h-auto min-h-10 text-left whitespace-normal">
                        <SelectValue placeholder="Selecione o período aquisitivo" />
                      </SelectTrigger>
                      <SelectContent>
                       {periodosAquisitivos
                         .filter(p => {
                           // Keep the currently selected period visible even if quitado (when editing)
                           const key = `${p.inicio}|${p.fim}`;
                           if (key === selectedPeriodoKey) return true;
                           return p.saldo > 0;
                         })
                         .map(p => (
                           <SelectItem key={`${p.inicio}|${p.fim}`} value={`${p.inicio}|${p.fim}`} disabled={!podeVincularPeriodo(p, q1Inicio)}>
                             <span className="block">Aquisitivo: {p.label}</span>
                             <span className="block text-xs text-muted-foreground">Concessivo: {formatDateBR(concessivoDoPeriodo(p).inicio)} a {formatDateBR(concessivoDoPeriodo(p).fim)}{!podeVincularPeriodo(p, q1Inicio) ? " — ainda não iniciou na data das férias" : ""}</span>
                           </SelectItem>
                         ))}
                      </SelectContent>
                    </Select>
                    {periodoAquisitivo ? (
                      <div className="mt-3 space-y-1 text-sm" data-testid="resumo-periodo-concessivo">
                        <p><strong>Aquisitivo:</strong> {formatDateBR(periodoAquisitivo.inicio)} a {formatDateBR(periodoAquisitivo.fim)}</p>
                        <p><strong>Concessivo:</strong> {formatDateBR(concessivoDoPeriodo(periodoAquisitivo).inicio)} a {formatDateBR(concessivoDoPeriodo(periodoAquisitivo).fim)}</p>
                        {!podeVincularPeriodo(periodoAquisitivo, q1Inicio) && <Alert variant="destructive"><AlertTitle>Período concessivo ainda não iniciado</AlertTitle><AlertDescription>Este vínculo não pode ser salvo. Escolha um período já concluído. O gozo antecipado continua disponível em Lançar Férias Antecipadas.</AlertDescription></Alert>}
                        <p className="text-xs text-muted-foreground">O saldo já desconta férias cadastradas, quitações e antecipações.</p>
                      </div>
                    ) : (
                      <Alert className="mt-3"><AlertTitle>Selecione um período já concluído</AlertTitle><AlertDescription>Os períodos em formação ficam bloqueados pela data de início das férias. Se não houver saldo disponível, revise os vínculos ou use o fluxo de Férias Antecipadas para antecipar o gozo.</AlertDescription></Alert>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Afastamentos alert */}
              {afastamentos.length > 0 && (
                <Alert className={afastamentoConflicts.length > 0 ? "border-destructive/50 bg-destructive/10" : "border-amber-500/30 bg-amber-500/10"}>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle className="text-sm">
                    {afastamentoConflicts.length > 0 ? "⚠️ Conflito com afastamento!" : "Afastamentos registrados"}
                  </AlertTitle>
                  <AlertDescription className="text-xs space-y-1">
                    {afastamentos.map(af => (
                      <div key={af.id} className={afastamentoConflicts.some(c => c.afastamento.id === af.id) ? "font-semibold text-destructive" : ""}>
                        {formatDateBR(af.data_inicio)} a {formatDateBR(af.data_fim)} — {af.motivo_descricao || af.motivo}
                        {afastamentoConflicts.some(c => c.afastamento.id === af.id) && " (CONFLITO)"}
                      </div>
                    ))}
                    {afastamentoConflicts.length > 0 && (
                      <p className="mt-2 font-semibold text-destructive">Ajuste as datas de férias para não sobrepor períodos de afastamento.</p>
                    )}
                  </AlertDescription>
                </Alert>
              )}
              {/* Períodos oficiais (enviados ao contador) */}
              {isExcecao ? (
                <Card className="border-emerald-500/40 bg-emerald-500/5">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                      <FileCheck className="h-4 w-4" /> Enviado ao contador — Períodos oficiais
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Datas oficiais{periodoUnico ? "" : " de 15 dias"} que constarão no relatório enviado ao contador.
                      O gozo real (interno) é configurado abaixo.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {periodoUnicoCard}
                    <Card>
                      <CardHeader className="pb-3"><CardTitle className="text-sm">{periodoUnico ? "Período único (30 dias direto)" : "1º Período (15 dias)"}</CardTitle></CardHeader>
                      <CardContent className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="quinzena1_inicio" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Data de Início *</FormLabel>
                            <FormControl>
                              <Input
                                type="date"
                                {...field}
                                min="1990-01-01"
                                max="2100-12-31"
                                disabled={!!ferias?.enviado_contador_q1}
                                className={ferias?.enviado_contador_q1 ? "bg-muted cursor-not-allowed" : undefined}
                              />
                            </FormControl>
                            {ferias?.enviado_contador_q1 && (
                              <p className="text-xs text-muted-foreground mt-1">Já enviado ao contador — não pode ser alterado.</p>
                            )}
                            <FormMessage />
                          </FormItem>
                        )} />
                        <FormItem>
                          <FormLabel>Data de Fim (automático)</FormLabel>
                          <Input type="date" value={q1Fim} readOnly className="bg-muted cursor-not-allowed" />
                          {q1Inicio && q1Fim && <p className="text-xs text-muted-foreground mt-1">{diasQ1Oficial} dias a partir de {formatDateBR(q1Inicio)}</p>}
                        </FormItem>
                      </CardContent>
                    </Card>
                    <Card className={periodoUnico ? "hidden" : undefined}>
                      <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-sm">2º Período (15 dias)</CardTitle>
                        {!ferias?.enviado_contador_q2 && (
                          q2Cancelado ? (
                            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={reativarQ2}>Reativar 2º período</Button>
                          ) : (
                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setQ2CancDialogOpen(true)}>Cancelar 2º período</Button>
                          )
                        )}
                      </CardHeader>
                      {q2Cancelado ? (
                        <CardContent>{q2CanceladoBanner}</CardContent>
                      ) : (
                      <CardContent className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="quinzena2_inicio" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Data de Início *</FormLabel>
                            <FormControl>
                              <Input
                                type="date"
                                {...field}
                                min="1990-01-01"
                                max="2100-12-31"
                                disabled={!!ferias?.enviado_contador_q2}
                                className={ferias?.enviado_contador_q2 ? "bg-muted cursor-not-allowed" : undefined}
                              />
                            </FormControl>
                            {ferias?.enviado_contador_q2 && (
                              <p className="text-xs text-muted-foreground mt-1">Já enviado ao contador — não pode ser alterado.</p>
                            )}
                            <FormMessage />
                          </FormItem>
                        )} />
                        <FormItem>
                          <FormLabel>Data de Fim (automático)</FormLabel>
                          <Input type="date" value={q2Fim} readOnly className="bg-muted cursor-not-allowed" />
                          {q2Inicio && q2Fim && <p className="text-xs text-muted-foreground mt-1">15 dias a partir de {formatDateBR(q2Inicio)}</p>}
                        </FormItem>
                      </CardContent>
                      )}
                    </Card>

                    {/* Período da venda (informação obrigatória para o relatório do contador) */}
                    {excecaoTipo === "vender" && excDiasVendidos > 0 && (
                      <div className="space-y-2 pt-2 border-t border-emerald-500/20">
                        <Label className="text-sm font-medium flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                          <FileCheck className="h-4 w-4" />
                          Período da venda (enviado ao contador)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Selecione em qual período de férias os <strong>{Math.min(excDiasVendidos, 10)} dia{Math.min(excDiasVendidos, 10) !== 1 ? "s" : ""} vendidos</strong> serão alocados no relatório do contador.
                        </p>
                        <Select
                          value={String(excQuinzenaVenda === 3 ? 3 : q1BloqueadoParaVenda ? 2 : excQuinzenaVenda)}
                          onValueChange={(v) => setExcQuinzenaVenda(parseInt(v))}
                        >
                          <SelectTrigger className="w-full max-w-[380px] bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(!q1JaGozada || permitirCorrecaoQV || q1HistoricoJaRegistrado) && <SelectItem value="1">1º Período</SelectItem>}
                            <SelectItem value="2">2º Período</SelectItem>
                            {(excDiasVendidos >= 10 || excQuinzenaVenda === 3) && !q2Cancelado && q2Inicio && q2Fim && (!q1BloqueadoParaVenda || excQuinzenaVenda === 3) && (
                              <SelectItem value="3">5 dias no 1º + 5 dias no 2º</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        {q1JaGozada && (
                          <div className="flex items-center gap-2 pt-1">
                            {q1HistoricoJaRegistrado && !permitirCorrecaoQV ? (
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <FileCheck className="h-3.5 w-3.5" />
                                Período histórico registrado
                              </div>
                            ) : !permitirCorrecaoQV ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => { setCorrecaoDialogMotivo(""); setCorrecaoDialogConfirmado(false); setCorrecaoDialogOpen(true); }}
                              >
                                Corrigir período histórico
                              </Button>
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Correção histórica ativa — a mudança será auditada
                                <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => { setPermitirCorrecaoQV(false); setMotivoCorrecaoQV(""); setExcQuinzenaVenda(2); }}>
                                  Cancelar
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <>
                  {periodoUnicoCard}
                  <Card>
                    <CardHeader className="pb-3"><CardTitle className="text-sm">{periodoUnico ? "Período único (30 dias direto)" : "1º Período (15 dias)"}</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-2 gap-4">
                       <FormField control={form.control} name="quinzena1_inicio" render={({ field }) => (
                         <FormItem><FormLabel>Data de Início *</FormLabel><FormControl><Input type="date" min="1990-01-01" max="2100-12-31" {...field} /></FormControl><FormMessage /></FormItem>
                       )} />
                      <FormItem>
                        <FormLabel>Data de Fim (automático)</FormLabel>
                        <Input type="date" value={q1Fim} readOnly className="bg-muted cursor-not-allowed" />
                        {q1Inicio && q1Fim && <p className="text-xs text-muted-foreground mt-1">{diasQ1Oficial} dias a partir de {formatDateBR(q1Inicio)}</p>}
                      </FormItem>
                    </CardContent>
                  </Card>
                  <Card className={periodoUnico ? "hidden" : undefined}>
                    <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
                      <CardTitle className="text-sm">2º Período (15 dias)</CardTitle>
                      {!ferias?.enviado_contador_q2 && (
                        q2Cancelado ? (
                          <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={reativarQ2}>Reativar 2º período</Button>
                        ) : (
                          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setQ2CancDialogOpen(true)}>Cancelar 2º período</Button>
                        )
                      )}
                    </CardHeader>
                    {q2Cancelado ? (
                      <CardContent>{q2CanceladoBanner}</CardContent>
                    ) : (
                    <CardContent className="grid grid-cols-2 gap-4">
                       <FormField control={form.control} name="quinzena2_inicio" render={({ field }) => (
                         <FormItem><FormLabel>Data de Início *</FormLabel><FormControl><Input type="date" min="1990-01-01" max="2100-12-31" {...field} /></FormControl><FormMessage /></FormItem>
                       )} />
                      <FormItem>
                        <FormLabel>Data de Fim (automático)</FormLabel>
                        <Input type="date" value={q2Fim} readOnly className="bg-muted cursor-not-allowed" />
                        {q2Inicio && q2Fim && <p className="text-xs text-muted-foreground mt-1">15 dias a partir de {formatDateBR(q2Inicio)}</p>}
                      </FormItem>
                    </CardContent>
                    )}
                  </Card>
                </>
              )}
            </div>

            <Separator />

            {/* SEÇÃO 3: Opções adicionais */}
            {periodoUnico ? (
              <PeriodoUnicoSection
                excecao={isExcecao}
                inicio={q1Inicio}
                vende={unicoVende}
                onVendeChange={setUnicoVende}
                diasVendidos={unicoDias}
                onDiasVendidosChange={setUnicoDias}
                gozoInterno={unicoGozo}
                onGozoInternoChange={setUnicoGozo}
                vendaBloqueada={!!ferias?.periodo_unico && !!ferias?.enviado_contador_q1}
                gozoBloqueado={retornoAtivo}
              />
            ) : isExcecao ? (
              <Card className="border-amber-500/40 bg-amber-500/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2 text-amber-700 dark:text-amber-400">
                    <CalendarClock className="h-4 w-4" /> Gozo interno (real) — Sistema interno
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Datas que o colaborador efetivamente vai gozar. Usado apenas internamente —
                    não aparece no relatório do contador.
                  </p>
                </CardHeader>
                <CardContent>
                  <ExcecaoPeriodosSection
                  excecaoTipo={excecaoTipo}
                  onExcecaoTipoChange={setExcecaoTipo}
                  distribuicaoTipo={excDistribuicaoTipo}
                  onDistribuicaoTipoChange={setExcDistribuicaoTipo}
                  diasVendidos={excDiasVendidos}
                  onDiasVendidosChange={handleDiasVendidosChange}
                  periodos={excPeriodos}
                  onPeriodosChange={setExcPeriodos}
                  q1Inicio={q1Inicio}
                  q1Fim={q1Fim}
                  q2Inicio={q2Inicio}
                  q2Fim={q2Fim}
                  isHydrating={excHydrating}
                  q1JaGozada={q1JaGozada}
                  />
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <p className="text-sm font-medium">Vender dias de férias</p>
                <RadioGroup value={opcaoAdicional} onValueChange={(v) => form.setValue("opcao_adicional", v as any)} className="flex flex-col gap-3">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="nenhum" id="opcao-nenhum" />
                    <Label htmlFor="opcao-nenhum">Nenhum</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="vender" id="opcao-vender" />
                    <Label htmlFor="opcao-vender">Vender dias de férias</Label>
                  </div>
                </RadioGroup>

                {isVendaPadrao && (
                  <div className="space-y-4 pl-7 border-l-2 border-primary/20">
                    {q1JaGozada && (
                      <Alert className="border-amber-500/40 bg-amber-500/10">
                        <Info className="h-4 w-4" />
                        <AlertTitle className="text-sm">1º período já gozado</AlertTitle>
                        <AlertDescription className="text-sm">
                          A venda padrão será aplicada somente ao 2º período. O 1º período permanece histórico e não será recalculado nem validado contra conflitos.
                        </AlertDescription>
                      </Alert>
                    )}

                    <ExcecaoPeriodosSection
                      excecaoTipo={excecaoTipo}
                      onExcecaoTipoChange={() => {}}
                      distribuicaoTipo={excDistribuicaoTipo}
                      onDistribuicaoTipoChange={setExcDistribuicaoTipo}
                      diasVendidos={form.watch("dias_vendidos") || 0}
                      onDiasVendidosChange={handleDiasVendidosChange}
                      periodos={excPeriodos}
                      onPeriodosChange={setExcPeriodos}
                      q1Inicio={q1Inicio}
                      q1Fim={q1Fim}
                      q2Inicio={q2Inicio}
                      q2Fim={q2Fim}
                      isHydrating={excHydrating}
                      q1JaGozada={q1JaGozada}
                      hideTipoToggle={true}
                      allowLivre={false}
                      diasDisponiveis={diasDisponiveisPadrao}
                      title="Vender dias de férias"
                    />

                    <Card className="border-muted bg-muted/30">
                      <CardContent className="pt-4 space-y-2">
                        <div className="flex justify-between text-sm"><span>Dias totais do período aquisitivo:</span><span className="font-semibold">30 dias</span></div>
                        {q1JaGozada && <div className="flex justify-between text-sm text-muted-foreground"><span>Já gozados (1º período):</span><span className="font-semibold">-15 dias</span></div>}
                        {q1JaGozada && <div className="flex justify-between text-sm"><span>Disponíveis para ajuste:</span><span className="font-semibold">15 dias</span></div>}
                        <div className="border-t pt-2 flex justify-between text-sm font-bold"><span>Dias de gozo:</span><span>{diasGozo} dias</span></div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {isVenda && diasVendidos === 0 && (
                  <div className="space-y-4 pl-7 border-l-2 border-primary/20">
                    <FormField control={form.control} name="dias_vendidos" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Quantidade de dias a vender (máx. 10)</FormLabel>
                        <FormControl>
                          <Input type="number" min={1} max={10} {...field} value={field.value ?? 0}
                            onChange={(e) => field.onChange(Math.min(10, Math.max(0, parseInt(e.target.value) || 0)))} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                )}
              </div>
            )}

            {/* SEÇÃO 4: Conflitos */}
            {conflicts.length > 0 && (
              <>
                <Separator />
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Conflitos Detectados</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc list-inside mt-2 space-y-1">
                      {conflicts.map((c, i) => (
                        <li key={i}>
                          <strong>{c.colaborador_nome}</strong> ({c.tipo}): {c.periodo}
                          {c.motivo_vinculo && (
                            <div className="text-xs text-muted-foreground ml-5 mt-0.5">
                              {c.motivo_vinculo}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-sm">
                      {isExcecao ? "Cadastro marcado como exceção: preencha motivo e justificativa no topo para prosseguir." : "Escolha uma das datas livres abaixo ou registre como exceção para prosseguir."}
                    </p>
                    {!isExcecao && (
                      <Button type="button" size="sm" variant="outline" className="mt-2 bg-background text-foreground" onClick={registrarExcecaoConflito}>
                        Manter as datas e registrar como exceção
                      </Button>
                    )}
                  </AlertDescription>
                </Alert>
              </>
            )}
            {periodosSeguidos && q1Inicio && q2Inicio && (
              <Alert className="border-destructive/40 bg-destructive/5">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <AlertTitle>Períodos em meses seguidos</AlertTitle>
                <AlertDescription className="text-sm">
                  {descricaoMesesSeguidos(q1Inicio, q2Inicio)}: na prática, 30 dias de férias, o que via de regra não é permitido. Escolha uma data com intervalo entre os períodos ou confirme ao salvar.
                </AlertDescription>
              </Alert>
            )}
            <SugestoesDatasFerias grupos={sugestoesDatas} onAplicar={aplicarSugestao} />
            </div>

            <div className="shrink-0 flex justify-end gap-3 pt-4 mt-4 border-t bg-background">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit" disabled={mutation.isPending || !!gozoDateError}>
                {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isEditing ? "Salvar" : "Cadastrar"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>

    <Dialog open={q2CancDialogOpen} onOpenChange={setQ2CancDialogOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Cancelar o 2º período
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            As datas do 2º período serão removidas deste cadastro. O restante das férias
            continua como <strong>Padrão</strong> — isso não marca a férias como exceção.
          </p>
          <div className="space-y-2">
            <Label className="text-sm">Motivo</Label>
            <Select value={q2CancDialogMotivo} onValueChange={setQ2CancDialogMotivo}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="desligamento">Desligamento</SelectItem>
                <SelectItem value="aviso_previo">Aviso prévio</SelectItem>
                <SelectItem value="outro">Outro</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-sm">Justificativa</Label>
            <Textarea
              value={q2CancDialogJustificativa}
              onChange={(e) => setQ2CancDialogJustificativa(e.target.value)}
              placeholder="Ex.: colaboradora desligada, não gozará o 2º período."
              rows={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setQ2CancDialogOpen(false)}>Voltar</Button>
            <Button type="button" variant="destructive" onClick={confirmarCancelamentoQ2}>Confirmar cancelamento</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    <Dialog open={correcaoDialogOpen} onOpenChange={setCorrecaoDialogOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            Corrigir período histórico da venda
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>
            O 1º período aquisitivo já foi gozado. Ative essa correção apenas quando o
            <strong> período informado ao contador estiver incorreto</strong> e for necessário
            realocar a venda para o 1º período. A alteração será registrada na auditoria com seu
            usuário, motivo e horário.
          </p>
          <div>
            <Label className="text-xs">Motivo (mínimo 10 caracteres)</Label>
            <Textarea
              rows={3}
              value={correcaoDialogMotivo}
              onChange={(e) => setCorrecaoDialogMotivo(e.target.value)}
              placeholder="Ex.: envio ao contador anterior estava com o período errado; venda ocorreu no 1º período."
            />
            <p className="text-[10px] text-muted-foreground mt-1">
              {correcaoDialogMotivo.trim().length}/10 caracteres mínimos
            </p>
          </div>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={correcaoDialogConfirmado}
              onChange={(e) => setCorrecaoDialogConfirmado(e.target.checked)}
              className="mt-0.5"
            />
            <span>Confirmo que a correção reflete a realidade e será auditada.</span>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setCorrecaoDialogOpen(false)}>Cancelar</Button>
          <Button
            disabled={correcaoDialogMotivo.trim().length < 10 || !correcaoDialogConfirmado}
            onClick={() => {
              setMotivoCorrecaoQV(correcaoDialogMotivo.trim());
              setPermitirCorrecaoQV(true);
              setCorrecaoDialogOpen(false);
            }}
          >
            Ativar correção
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <AvisoSalvarFeriasDialog
      open={avisoSalvar?.tipo === "conflito"}
      onOpenChange={(o) => { if (!o) setAvisoSalvar(null); }}
      titulo="Férias em conflito com colega"
      descricao="As datas coincidem com as férias de quem não pode se ausentar ao mesmo tempo. Troque para uma data livre ou siga registrando como exceção, com justificativa."
      textoContinuar="Manter e registrar como exceção"
      onContinuar={registrarExcecaoConflito}
    >
      <ul className="list-disc space-y-1 pl-5">
        {conflicts.map((c, i) => <li key={i}><strong>{c.colaborador_nome}</strong> ({c.tipo}): {c.periodo}</li>)}
      </ul>
      <SugestoesDatasFerias grupos={sugestoesDatas} onAplicar={aplicarSugestao} />
    </AvisoSalvarFeriasDialog>

    <AvisoSalvarFeriasDialog
      open={avisoSalvar?.tipo === "seguidos"}
      onOpenChange={(o) => { if (!o) setAvisoSalvar(null); }}
      titulo="Períodos em meses seguidos"
      descricao={`${q1Inicio && q2Inicio ? descricaoMesesSeguidos(q1Inicio, q2Inicio) : "Os dois períodos estão em meses seguidos"}: na prática, 30 dias de férias. Via de regra isso não é permitido. Deseja salvar assim mesmo?`}
      textoContinuar="Salvar mesmo assim"
      onContinuar={() => {
        const pendente = avisoSalvar?.tipo === "seguidos" ? avisoSalvar.data : null;
        setAvisoSalvar(null);
        if (pendente) concluirSalvar(pendente);
      }}
    >
      <SugestoesDatasFerias grupos={sugestoesDatas.filter((g) => g.motivo === "meses_seguidos")} onAplicar={aplicarSugestao} />
    </AvisoSalvarFeriasDialog>

    <ConfirmarAlteracoesFeriasDialog
      open={confirmOpen}
      onOpenChange={(o) => {
        setConfirmOpen(o);
        if (!o) {
          setPendingData(null);
          setPendingDiff(null);
        }
      }}
      diff={pendingDiff}
      colaboradorNome={selectedColab?.nome}
      isSaving={mutation.isPending}
      onConfirm={() => {
        if (pendingData) executeSave(pendingData);
      }}
    />
    </>
  );
}
