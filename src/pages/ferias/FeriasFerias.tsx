import { vendaADescontar } from "@/lib/feriasPeriodoUnico";
import { vendaContabilPorPeriodo } from "@/lib/feriasVenda";
import { useState, useMemo, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import jsPDF from "jspdf";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { 
  Wand2, Search, Calendar, AlertTriangle, CheckCircle2, 
  Loader2, Edit, Eye, Plus, Sparkles, CalendarMinus,
  FileText, Clock, XCircle, Download, ArrowUpDown, Printer,
  ChevronLeft, ChevronRight, Trash2, ChevronDown, ChevronUp,
  Send, Undo2, AlertCircle, HelpCircle, SlidersHorizontal, X,
  Award, ChevronRight as ChevronRightIcon
} from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { format, parseISO, addDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { FeriasDialog } from "@/components/ferias/ferias/FeriasDialog";
import { FeriasViewDialog } from "@/components/ferias/ferias/FeriasViewDialog";
import { GeradorFeriasDialog } from "@/components/ferias/gerador/GeradorFeriasDialog";
import { AntecipacaoFeriasDialog } from "@/components/ferias/ferias/AntecipacaoFeriasDialog";
import { ReducaoFeriasDialog } from "@/components/ferias/ferias/ReducaoFeriasDialog";
import { FormularioAnualDialog } from "@/components/ferias/formulario/FormularioAnualDialog";
import { FormularioAnualViewDialog } from "@/components/ferias/formulario/FormularioAnualViewDialog";
import { FormularioPDFGenerator } from "@/components/ferias/relatorios/FormularioPDFGenerator";
import { FormularioDadosPDFButton } from "@/components/ferias/relatorios/FormularioDadosPDFButton";
import { PeriodosAquisitivosTab } from "@/components/ferias/ferias/PeriodosAquisitivosTab";
import { PremiacaoDialog } from "@/components/ferias/ferias/PremiacaoDialog";
import {
  useFeriasPremiacoes, useDeletePremiacao,
  useSetExportacaoPremiacao, useSetRecebimentoPremiacao,
  type FeriasPremiacao,
} from "@/hooks/ferias/useFeriasPremiacoes";
import { ExportacaoCell, RecebimentoCell } from "@/components/ferias/ferias/PremiacaoSubRow";
import { gerarPremiacaoPDF } from "@/lib/premiacaoPdf";
import { formatBRL, calcularPremiacao } from "@/lib/premiacaoCalc";
import { useSystemAccess } from "@/hooks/useSystemAccess";
import { useUserRole } from "@/hooks/useUserRole";
import { usePagination } from "@/hooks/usePagination";
import { TablePagination } from "@/components/vendas/TableControls";
import { normalizeText } from "@/lib/textUtils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// ========== Types ==========

interface FeriasRecord {
  id: string;
  colaborador_id: string;
  quinzena1_inicio: string;
  quinzena1_fim: string;
  quinzena2_inicio: string | null;
  quinzena2_fim: string | null;
  gozo_diferente: boolean;
  gozo_flexivel: boolean;
  gozo_quinzena1_inicio: string | null;
  gozo_quinzena1_fim: string | null;
  gozo_quinzena2_inicio: string | null;
  gozo_quinzena2_fim: string | null;
  vender_dias: boolean;
  dias_vendidos: number | null;
  quinzena_venda: number | null;
  periodo_unico?: boolean | null;
  status: string;
  is_excecao: boolean;
  excecao_motivo: string | null;
  excecao_justificativa: string | null;
  origem: string | null;
  periodo_aquisitivo_inicio: string | null;
  periodo_aquisitivo_fim: string | null;
  enviado_contador: boolean | null;
  enviado_contador_em: string | null;
  enviado_contador_q1: boolean | null;
  enviado_contador_q2: boolean | null;
  created_at: string;
  colaborador: {
    id: string;
    nome: string;
    cpf: string | null;
    setor_titular: {
      id: string;
      nome: string;
    } | null;
  } | null;
}

interface GozoPeriodo {
  id: string;
  ferias_id: string;
  numero: number;
  dias: number;
  data_inicio: string;
  data_fim: string;
  referencia_periodo: number | null;
}

interface FormularioAnual {
  id: string;
  colaborador_id: string;
  ano_referencia: number;
  periodo1_mes: number | null;
  periodo1_quinzena: string | null;
  periodo2_mes: number | null;
  periodo2_quinzena: string | null;
  periodo3_mes: number | null;
  periodo3_quinzena: string | null;
  periodo_preferencia: number | null;
  vender_dias: boolean | null;
  dias_vender: number | null;
  observacao: string | null;
  status: string | null;
  created_at: string | null;
  updated_at: string | null;
  colaborador?: {
    id: string;
    nome: string;
    setor_titular?: { id: string; nome: string; } | null;
  } | null;
}

// ========== Constants ==========

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

import { getYearOptions, FERIAS_STATUS_LABELS as statusLabels, FERIAS_STATUS_COLORS as statusColors, isFeriasEmGozo } from "@/lib/dateUtils";

const formularioStatusConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  pendente: { label: "Pendente", color: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20", icon: <Clock className="h-3 w-3" /> },
  aprovado: { label: "Aprovado", color: "bg-green-500/10 text-green-600 border-green-500/20", icon: <CheckCircle2 className="h-3 w-3" /> },
  rejeitado: { label: "Rejeitado", color: "bg-destructive/10 text-destructive border-destructive/20", icon: <XCircle className="h-3 w-3" /> },
  em_analise: { label: "Em Análise", color: "bg-blue-500/10 text-blue-600 border-blue-500/20", icon: <AlertTriangle className="h-3 w-3" /> },
};

// ========== Component ==========

export default function FeriasFerias() {
  const queryClient = useQueryClient();
  const { canEdit } = useSystemAccess();
  const { hasAccess: hasRoleAccess } = useUserRole();
  const canEditFerias = canEdit("ferias");
  const isAdmin = hasRoleAccess(["super_admin", "admin", "manager"]);
  const [contadorConfirmId, setContadorConfirmId] = useState<string | null>(null);
  const [contadorQ1Checked, setContadorQ1Checked] = useState(false);
  const [contadorQ2Checked, setContadorQ2Checked] = useState(false);
  const [contadorMotivo, setContadorMotivo] = useState("");
  const [contadorMesFilter, setContadorMesFilter] = useState<string>("all");
  const [contadorPeriodoFilter, setContadorPeriodoFilter] = useState<string>("all");
  const [contadorAnosAquisitivos, setContadorAnosAquisitivos] = useState<string[]>([]);

  const [activeTab, setActiveTab] = useState("ferias");
  const [avisoStatus, setAvisoStatus] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [setorFilter, setSetorFilter] = useState<string>("all");
  const currentYear = new Date().getFullYear();
  const [anoFilter, setAnoFilter] = useState<string>(currentYear.toString());
  const [feriasSortField, setFeriasSortField] = useState<"nome" | "setor" | "status">("nome");
  const [feriasSortDir, setFeriasSortDir] = useState<"asc" | "desc">("asc");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [geradorDialogOpen, setGeradorDialogOpen] = useState(false);
  const [selectedFerias, setSelectedFerias] = useState<FeriasRecord | null>(null);
  const [antecipacaoDialogOpen, setAntecipacaoDialogOpen] = useState(false);
  const [reducaoDialogOpen, setReducaoDialogOpen] = useState(false);
  const [reducaoFerias, setReducaoFerias] = useState<FeriasRecord | null>(null);

  // Premiação
  const [premiacaoDialogOpen, setPremiacaoDialogOpen] = useState(false);
  const [premiacaoFerias, setPremiacaoFerias] = useState<FeriasRecord | null>(null);
  const [premiacaoEditing, setPremiacaoEditing] = useState<FeriasPremiacao | null>(null);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  // Formulários state
  const [formSearchTerm, setFormSearchTerm] = useState("");
  const [formAnoFilter, setFormAnoFilter] = useState<string>((currentYear + 1).toString());
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [formViewDialogOpen, setFormViewDialogOpen] = useState(false);
  const [selectedFormulario, setSelectedFormulario] = useState<FormularioAnual | null>(null);
  const [formulariosOpen, setFormulariosOpen] = useState(false);

  const years = getYearOptions(3, 3).map(String);

  const invalidateFeriasDashboardQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-proximas"] });
    queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-ferias-mes"] });
    queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-alertas"] });
  }, [queryClient]);

  // ========== Queries ==========

  const { data: ferias = [], isLoading: feriasLoading, error: feriasError } = useQuery({
    queryKey: ["ferias-ferias", anoFilter],
    queryFn: async () => {
      // A atualização automática da situação não pode impedir a listagem: se falhar, avisa e segue.
      const { error: statusError } = await supabase.rpc("atualizar_status_ferias");
      if (statusError) console.error("Erro ao atualizar status de férias:", statusError);
      setAvisoStatus(statusError ? statusError.message : null);
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select(`*, colaborador:ferias_colaboradores!colaborador_id (id, nome, setor_titular:ferias_setores!setor_titular_id (id, nome))`)
        .gte("quinzena1_inicio", `${anoFilter}-01-01`)
        .lte("quinzena1_inicio", `${anoFilter}-12-31`)
        .order("quinzena1_inicio", { ascending: false });
      if (error) throw error;
      const list = (data || []) as any[];
      const ids = Array.from(new Set(list.map(f => f.colaborador?.id).filter(Boolean)));
      const cpfMap = new Map<string, string>();
      if (ids.length) {
        const { data: sensiveis } = await (supabase as any)
          .from("ferias_colaboradores_dados_sensiveis")
          .select("colaborador_id, cpf")
          .in("colaborador_id", ids);
        for (const r of (sensiveis || [])) if (r.cpf) cpfMap.set(r.colaborador_id, r.cpf);
      }
      return list.map(f => f.colaborador
        ? { ...f, colaborador: { ...f.colaborador, cpf: cpfMap.get(f.colaborador.id) ?? null } }
        : f) as unknown as FeriasRecord[];
    },
  });

  const { data: formularios = [], isLoading: formLoading } = useQuery({
    queryKey: ["ferias-formularios", formAnoFilter],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_formulario_anual")
        .select(`*, colaborador:ferias_colaboradores!colaborador_id (id, nome, setor_titular:ferias_setores!setor_titular_id (id, nome))`)
        .eq("ano_referencia", parseInt(formAnoFilter))
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as FormularioAnual[];
    },
  });

  // Fetch gozo periods for ALL ferias (not just gozo_flexivel) to handle inconsistent flags
  const allFeriasIds = useMemo(() => ferias.map(f => f.id), [ferias]);
  
  const { data: gozoPeriodos = [] } = useQuery({
    queryKey: ["ferias-gozo-periodos-table", allFeriasIds],
    queryFn: async () => {
      if (allFeriasIds.length === 0) return [];
      const { data, error } = await supabase
        .from("ferias_gozo_periodos" as any)
        .select("id, ferias_id, numero, dias, data_inicio, data_fim, referencia_periodo, tipo")
        .in("ferias_id", allFeriasIds)
        .order("numero");
      if (error) throw error;
      return data as any as GozoPeriodo[];
    },
    enabled: allFeriasIds.length > 0,
  });

  // Group gozo periods by ferias_id
  const gozoPeriodosByFeriasId = useMemo(() => {
    const map: Record<string, GozoPeriodo[]> = {};
    for (const p of gozoPeriodos) {
      if (!map[p.ferias_id]) map[p.ferias_id] = [];
      map[p.ferias_id].push(p);
    }
    return map;
  }, [gozoPeriodos]);

  // Premiações por férias
  const { data: premiacoesByFeriasId = {} } = useFeriasPremiacoes(allFeriasIds);
  const deletePremiacao = useDeletePremiacao();

  const toggleExpand = useCallback((id: string) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const setExportacao = useSetExportacaoPremiacao();
  const setRecebimento = useSetRecebimentoPremiacao();

  async function reprintPremiacao(p: FeriasPremiacao, colaboradorNome: string) {
    await gerarPremiacaoPDF({
      colaborador: colaboradorNome,
      periodo: p.periodo,
      dataInicio: p.data_inicio,
      dataFim: p.data_fim,
      dataRecebimento: p.data_recebimento,
      valorPremiacao: Number(p.valor_premiacao),
      diasVendidos: p.dias_vendidos as 0 | 5 | 10 | 15,
    });
    await setExportacao.mutateAsync({ id: p.id, data: p.data_recebimento });
  }

  // Fetch all afastamentos for the year to detect conflicts
  const feriasColabIds = useMemo(() => [...new Set(ferias.map(f => f.colaborador_id).filter(Boolean))], [ferias]);
  const { data: allAfastamentos = [] } = useQuery({
    queryKey: ["ferias-afastamentos-table", anoFilter],
    queryFn: async () => {
      if (feriasColabIds.length === 0) return [];
      const { data, error } = await supabase
        .from("ferias_afastamentos")
        .select("id, colaborador_id, data_inicio, data_fim, motivo, motivo_descricao")
        .in("colaborador_id", feriasColabIds);
      if (error) throw error;
      return data || [];
    },
    enabled: feriasColabIds.length > 0,
  });

  // Map: ferias_id → has conflict with afastamento
  const feriasAfastamentoConflicts = useMemo(() => {
    const conflictSet = new Set<string>();
    for (const f of ferias) {
      if (!f.colaborador_id) continue;
      const colabAfasts = allAfastamentos.filter(a => a.colaborador_id === f.colaborador_id);
      if (colabAfasts.length === 0) continue;
      // Get vacation intervals
      const intervals: { start: string; end: string }[] = [];
      if (gozoPeriodosByFeriasId[f.id]?.length) {
        for (const p of gozoPeriodosByFeriasId[f.id]) {
          intervals.push({ start: p.data_inicio, end: p.data_fim });
        }
      } else if (f.gozo_diferente && f.gozo_quinzena1_inicio) {
        intervals.push({ start: f.gozo_quinzena1_inicio, end: f.gozo_quinzena1_fim! });
        if (f.gozo_quinzena2_inicio) intervals.push({ start: f.gozo_quinzena2_inicio, end: f.gozo_quinzena2_fim! });
      } else {
        intervals.push({ start: f.quinzena1_inicio, end: f.quinzena1_fim });
        if (f.quinzena2_inicio) intervals.push({ start: f.quinzena2_inicio, end: f.quinzena2_fim! });
      }
      for (const af of colabAfasts) {
        for (const iv of intervals) {
          if (af.data_inicio <= iv.end && af.data_fim >= iv.start) {
            conflictSet.add(f.id);
            break;
          }
        }
        if (conflictSet.has(f.id)) break;
      }
    }
    return conflictSet;
  }, [ferias, allAfastamentos, gozoPeriodosByFeriasId]);

  const { data: setores = [] } = useQuery({
    queryKey: ["ferias-setores-filter"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ferias_setores").select("id, nome").eq("is_active", true).order("nome");
      if (error) throw error;
      return data;
    },
  });

  // Anos aquisitivos disponíveis (para o filtro multi-seleção da aba Contador)
  const { data: anosAquisitivosDisponiveis = [] } = useQuery({
    queryKey: ["ferias-anos-aquisitivos-disponiveis"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select("periodo_aquisitivo_inicio")
        .not("periodo_aquisitivo_inicio", "is", null);
      if (error) throw error;
      const set = new Set<string>();
      for (const r of (data || []) as { periodo_aquisitivo_inicio: string | null }[]) {
        if (r.periodo_aquisitivo_inicio) set.add(r.periodo_aquisitivo_inicio.slice(0, 4));
      }
      return Array.from(set).sort((a, b) => b.localeCompare(a));
    },
  });

  // Férias filtradas por anos aquisitivos selecionados (sobrescreve query padrão na aba Contador)
  const { data: feriasPorAquisitivo = [], isLoading: feriasAquisitivoLoading } = useQuery({
    queryKey: ["ferias-contador-aquisitivos", contadorAnosAquisitivos],
    enabled: contadorAnosAquisitivos.length > 0,
    queryFn: async () => {
      const anos = [...contadorAnosAquisitivos].sort();
      const minYear = anos[0];
      const maxYear = anos[anos.length - 1];
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select(`*, colaborador:ferias_colaboradores!colaborador_id (id, nome, setor_titular:ferias_setores!setor_titular_id (id, nome))`)
        .gte("periodo_aquisitivo_inicio", `${minYear}-01-01`)
        .lte("periodo_aquisitivo_inicio", `${maxYear}-12-31`)
        .order("periodo_aquisitivo_inicio", { ascending: true });
      if (error) throw error;
      const list = ((data || []) as any[]).filter((f) => {
        const y = f.periodo_aquisitivo_inicio ? String(f.periodo_aquisitivo_inicio).slice(0, 4) : null;
        return y !== null && contadorAnosAquisitivos.includes(y);
      });
      const ids = Array.from(new Set(list.map((f) => f.colaborador?.id).filter(Boolean)));
      const cpfMap = new Map<string, string>();
      if (ids.length) {
        const { data: sensiveis } = await (supabase as any)
          .from("ferias_colaboradores_dados_sensiveis")
          .select("colaborador_id, cpf")
          .in("colaborador_id", ids);
        for (const r of (sensiveis || [])) if (r.cpf) cpfMap.set(r.colaborador_id, r.cpf);
      }
      return list.map((f) => f.colaborador
        ? { ...f, colaborador: { ...f.colaborador, cpf: cpfMap.get(f.colaborador.id) ?? null } }
        : f) as unknown as FeriasRecord[];
    },
  });

  // Delete mutations
  const deleteFeriasMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("ferias_ferias").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] });
      queryClient.invalidateQueries({ queryKey: ["ferias-colaboradores-com-ferias"] });
      invalidateFeriasDashboardQueries();
      toast.success("Férias excluída com sucesso!");
    },
    onError: () => toast.error("Erro ao excluir férias"),
  });

  const toggleEnviadoContadorMutation = useMutation({
    mutationFn: async ({ id, q1, q2, motivo, q1Antes, q2Antes }: { id: string; q1: boolean; q2: boolean; motivo?: string; q1Antes: boolean; q2Antes: boolean }) => {
      const enviado = q1 || q2;
      const { error } = await supabase.from("ferias_ferias").update({
        enviado_contador: enviado,
        enviado_contador_em: enviado ? new Date().toISOString() : null,
        enviado_contador_q1: q1,
        enviado_contador_q2: q2,
      } as any).eq("id", id);
      if (error) throw error;

      // Se houve reversão (q1 ou q2 passou de true -> false), registra evento auditado.
      const houveReversao = (q1Antes && !q1) || (q2Antes && !q2);
      if (houveReversao) {
        const { error: auditError } = await (supabase as any).rpc("registrar_evento_ferias", {
          p_record_id: id,
          p_action: "REVERSAO_ENVIO_CONTADOR",
          p_payload: {
            motivo: motivo || null,
            q1_antes: q1Antes,
            q2_antes: q2Antes,
            q1_depois: q1,
            q2_depois: q2,
            revertido_em: new Date().toISOString(),
          },
        });
        if (auditError) throw auditError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] });
      toast.success("Status de envio ao contador atualizado");
      setContadorConfirmId(null);
      setContadorMotivo("");
    },
    onError: () => toast.error("Erro ao atualizar status de envio"),
  });

  const deleteFormularioMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("ferias_formulario_anual").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ferias-formularios"] });
      queryClient.invalidateQueries({ queryKey: ["ferias-colaboradores-com-formulario"] });
      toast.success("Formulário excluído com sucesso!");
    },
    onError: () => toast.error("Erro ao excluir formulário"),
  });

  // ========== Filtered Data ==========

  const filteredFerias = useMemo(() => {
    return ferias.filter((f) => {
      const matchesSearch = normalizeText(f.colaborador?.nome || "").includes(normalizeText(searchTerm));
      const matchesStatus =
        statusFilter === "all" ||
        f.status === statusFilter ||
        (statusFilter === "em_gozo" && ["em_gozo_q1", "em_gozo_q2", "em_gozo"].includes(f.status));
      const matchesSetor = setorFilter === "all" || f.colaborador?.setor_titular?.id === setorFilter;
      return matchesSearch && matchesStatus && matchesSetor;
    }).sort((a, b) => {
      let valA = "", valB = "";
      if (feriasSortField === "nome") { valA = a.colaborador?.nome || ""; valB = b.colaborador?.nome || ""; }
      else if (feriasSortField === "setor") { valA = a.colaborador?.setor_titular?.nome || ""; valB = b.colaborador?.setor_titular?.nome || ""; }
      else { valA = a.status || ""; valB = b.status || ""; }
      return feriasSortDir === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
    });
  }, [ferias, searchTerm, statusFilter, setorFilter, feriasSortField, feriasSortDir]);

  const filteredFormularios = useMemo(() => {
    return formularios.filter((f) => {
      const matchesSearch = normalizeText(f.colaborador?.nome || "").includes(normalizeText(formSearchTerm));
      return matchesSearch;
    });
  }, [formularios, formSearchTerm]);

  const [feriasPerPage, setFeriasPerPage] = useState(25);
  const [formPerPage, setFormPerPage] = useState(25);
  const [contadorPerPage, setContadorPerPage] = useState(25);

  const feriasPagination = usePagination(filteredFerias, feriasPerPage);
  const formPagination = usePagination(filteredFormularios, formPerPage);

  const handleFeriasSort = useCallback((field: "nome" | "setor" | "status") => {
    if (feriasSortField === field) setFeriasSortDir(prev => prev === "asc" ? "desc" : "asc");
    else { setFeriasSortField(field); setFeriasSortDir("asc"); }
  }, [feriasSortField]);

  // ========== Handlers ==========

  const formatDate = (dateStr: string) => {
    try { return format(parseISO(dateStr), "dd/MM/yyyy", { locale: ptBR }); } catch { return dateStr; }
  };
  const formatPeriodo = (inicio: string, fim: string) => `${formatDate(inicio)} a ${formatDate(fim)}`;
  const formatMes = (mes: number | null) => mes ? MONTHS[mes - 1] : "—";

  const feriasStats = useMemo(() => ({
    total: filteredFerias.length,
    emGozo: filteredFerias.filter(f => isFeriasEmGozo(f.status)).length,
    excecoes: filteredFerias.filter(f => f.is_excecao).length,
    geradas: filteredFerias.filter(f => f.origem === "formulario_anual").length,
  }), [filteredFerias]);

  const [contadorSortField, setContadorSortField] = useState<"nome" | "setor">("nome");
  const [contadorSortDir, setContadorSortDir] = useState<"asc" | "desc">("asc");

  const handleContadorSort = useCallback((field: "nome" | "setor") => {
    if (contadorSortField === field) setContadorSortDir(prev => prev === "asc" ? "desc" : "asc");
    else { setContadorSortField(field); setContadorSortDir("asc"); }
  }, [contadorSortField]);

  const contadorData = useMemo(() => {
    // Quando há anos aquisitivos selecionados, usar query dedicada (ignora ano global de gozo).
    // Caso contrário, usar filteredFerias (mantém comportamento atual).
    let source: FeriasRecord[];
    if (contadorAnosAquisitivos.length > 0) {
      const term = normalizeText(searchTerm);
      source = feriasPorAquisitivo.filter((f) => {
        const matchSearch = !term || normalizeText(f.colaborador?.nome || "").includes(term);
        const matchSetor = setorFilter === "all" || f.colaborador?.setor_titular?.id === setorFilter;
        return matchSearch && matchSetor;
      });
    } else {
      source = filteredFerias;
    }
    const useGroups = contadorAnosAquisitivos.length > 1;
    return source
      .filter((f) => f.status !== "cancelada")
      .sort((a, b) => {
        if (useGroups) {
          const yA = a.periodo_aquisitivo_inicio?.slice(0, 4) || "";
          const yB = b.periodo_aquisitivo_inicio?.slice(0, 4) || "";
          if (yA !== yB) return yA.localeCompare(yB);
        }
        let valA = "", valB = "";
        if (contadorSortField === "nome") { valA = a.colaborador?.nome || ""; valB = b.colaborador?.nome || ""; }
        else { valA = a.colaborador?.setor_titular?.nome || ""; valB = b.colaborador?.setor_titular?.nome || ""; }
        return contadorSortDir === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
  }, [filteredFerias, feriasPorAquisitivo, contadorAnosAquisitivos, searchTerm, setorFilter, contadorSortField, contadorSortDir]);

  // Filtrar contadorData por mês e período
  const contadorDataFiltered = useMemo(() => {
    const mes = contadorMesFilter !== "all" ? parseInt(contadorMesFilter) : null;
    const result: Array<FeriasRecord & { _showQ1: boolean; _showQ2: boolean }> = [];
    for (const f of contadorData) {
      const q1Month = f.quinzena1_inicio ? new Date(f.quinzena1_inicio + "T00:00:00").getMonth() + 1 : null;
      const q2Month = f.quinzena2_inicio ? new Date(f.quinzena2_inicio + "T00:00:00").getMonth() + 1 : null;
      const q1Match = mes === null || q1Month === mes;
      const q2Match = mes === null || (!!f.quinzena2_inicio && q2Month === mes);
      const showQ1 = (contadorPeriodoFilter === "all" || contadorPeriodoFilter === "1") && q1Match;
      const showQ2 = (contadorPeriodoFilter === "all" || contadorPeriodoFilter === "2") && q2Match && !!f.quinzena2_inicio;
      if (!showQ1 && !showQ2) continue;
      result.push({ ...f, _showQ1: showQ1, _showQ2: showQ2 });
    }
    return result;
  }, [contadorData, contadorMesFilter, contadorPeriodoFilter]);

  // Resolve o período da venda: usa quinzena_venda quando definido,
  // caso contrário aplica padrão = 2º período.
  const resolveQuinzenaVenda = useCallback((f: FeriasRecord): 1 | 2 => {
    if (f.quinzena_venda === 1 || f.quinzena_venda === 2) return f.quinzena_venda as 1 | 2;
    return 2;
  }, []);

  const contadorFilteredPagination = usePagination(contadorDataFiltered, contadorPerPage);

  const calcAdjustedPeriodo = (inicio: string, fim: string, diasVendidos: number) => {
    if (diasVendidos <= 0) return formatPeriodo(inicio, fim);
    try {
      const restantes = 15 - diasVendidos;
      if (restantes <= 0) return "Vendido";
      const adjustedEnd = addDays(parseISO(inicio), restantes - 1);
      return `${formatDate(inicio)} a ${format(adjustedEnd, "dd/MM/yyyy", { locale: ptBR })}`;
    } catch { return formatPeriodo(inicio, fim); }
  };

  // Calcula dias vendidos por quinzena (Q1 e Q2) usando, em ordem:
  // 1) colunas explícitas dias_vendidos_q1 / dias_vendidos_q2
  // 2) ferias_gozo_periodos tipo 'vender' (15 - gozo_ref_n)
  // 3) legado: dias_vendidos + quinzena_venda
  const getVendaPorPeriodo = useCallback((f: FeriasRecord): { v1: number; v2: number } => {
    if (!f.vender_dias || !f.dias_vendidos) return { v1: 0, v2: 0 };
    const q1Col = (f as any).dias_vendidos_q1 as number | null | undefined;
    const q2Col = (f as any).dias_vendidos_q2 as number | null | undefined;
    if (q1Col != null || q2Col != null) {
      return { v1: Math.max(0, q1Col || 0), v2: Math.max(0, q2Col || 0) };
    }
    const periods = (gozoPeriodosByFeriasId[f.id] || []) as any[];
    const venderPeriods = periods.filter((p: any) => (p.tipo ?? "vender") === "vender");
    if (venderPeriods.length > 0) {
      const gozo1 = venderPeriods.filter((p: any) => p.referencia_periodo === 1).reduce((s: number, p: any) => s + (p.dias || 0), 0);
      const gozo2 = venderPeriods.filter((p: any) => p.referencia_periodo === 2).reduce((s: number, p: any) => s + (p.dias || 0), 0);
      const v1 = Math.max(0, 15 - gozo1);
      const v2 = Math.max(0, 15 - gozo2);
      if (v1 + v2 > 0 && Math.abs((v1 + v2) - f.dias_vendidos) <= 1) return { v1, v2 };
    }
    const qv = f.quinzena_venda === 1 || f.quinzena_venda === 2 ? f.quinzena_venda : null;
    const total = f.dias_vendidos;
    if (qv === 1) return { v1: total, v2: 0 };
    if (qv === 2) return { v1: 0, v2: total };
    return { v1: 0, v2: 0 };
  }, [gozoPeriodosByFeriasId]);

  const generateContadorPDF = useCallback(() => {
    if (contadorDataFiltered.length === 0) { toast.error("Nenhum dado para exportar"); return; }
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const margin = 15;

    const useGroups = contadorAnosAquisitivos.length > 1;
    const titleAnos = contadorAnosAquisitivos.length > 0
      ? [...contadorAnosAquisitivos].sort().join(", ")
      : anoFilter;
    const fileAnos = contadorAnosAquisitivos.length > 0
      ? [...contadorAnosAquisitivos].sort().join("-")
      : anoFilter;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(16);
    pdf.setFont("helvetica", "bold");
    pdf.text(`TABELA DE FÉRIAS - CONTADOR - ${titleAnos}`, pageWidth / 2, 15, { align: "center" });

    // Subtitle with filters
    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    const mesLabel = contadorMesFilter !== "all" ? MONTHS[parseInt(contadorMesFilter) - 1] : "Todos";
    const periodoLabel = contadorPeriodoFilter === "1" ? "1ª Quinzena" : contadorPeriodoFilter === "2" ? "2ª Quinzena" : "Ambos";
    pdf.text(`Mês: ${mesLabel} | Período: ${periodoLabel}`, pageWidth / 2, 21, { align: "center" });

    let yPos = 28;
    const showP1 = contadorPeriodoFilter === "all" || contadorPeriodoFilter === "1";
    const showP2 = contadorPeriodoFilter === "all" || contadorPeriodoFilter === "2";
    const colWidths = showP1 && showP2
      ? [46, 26, 42, 40, 40, 40, 33]
      : [52, 30, 46, 46, 56, 37];
    const headers = ["Colaborador", "CPF", "Setor", "Per. Aquisitivo",
      ...(showP1 ? ["1º Período"] : []),
      ...(showP2 ? ["2º Período"] : []),
      "Dias Vendidos",
    ];

    const drawTableHeader = () => {
      pdf.setFillColor(220, 220, 220);
      pdf.rect(margin, yPos - 5, pageWidth - margin * 2, 8, "F");
      pdf.setFontSize(8);
      pdf.setFont("helvetica", "bold");
      let hx = margin;
      headers.forEach((h, i) => { pdf.text(h, hx + 2, yPos); hx += colWidths[i]; });
      yPos += 8;
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
    };
    const drawGroupHeader = (ano: string) => {
      pdf.setFillColor(59, 130, 246);
      pdf.rect(margin, yPos - 5, pageWidth - margin * 2, 8, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(10);
      pdf.setFont("helvetica", "bold");
      pdf.text(`Período aquisitivo: ${ano}`, margin + 2, yPos + 1);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      yPos += 14;
    };

    drawTableHeader();

    let lastAno: string | null = null;

    contadorDataFiltered.forEach((f, idx) => {
      // Defensivo: garante que cabeçalhos anteriores não vazem estilo para o corpo
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(0, 0, 0);
      if (yPos > 184) {
        pdf.addPage();
        yPos = 15;
        drawTableHeader();
        // re-imprime cabeçalho de grupo na nova página se ainda estamos no mesmo grupo
        if (useGroups && lastAno) drawGroupHeader(lastAno);
      }

      const ano = f.periodo_aquisitivo_inicio ? f.periodo_aquisitivo_inicio.slice(0, 4) : "—";
      if (useGroups && ano !== lastAno) {
        if (yPos > 176) { pdf.addPage(); yPos = 15; drawTableHeader(); }
        drawGroupHeader(ano);
        lastAno = ano;
      }

      const nomeColLines = pdf.splitTextToSize(f.colaborador?.nome || "—", colWidths[0] - 4).slice(0, 2) as string[];
      const setorColLines = pdf.splitTextToSize(f.colaborador?.setor_titular?.nome || "—", colWidths[2] - 4).slice(0, 2) as string[];
      const lineCount = Math.max(1, nomeColLines.length, setorColLines.length);
      const rowH = f.quinzena_venda === 3 ? 16 : lineCount === 2 ? 12 : 8;

      if (idx % 2 === 1) {
        pdf.setFillColor(245, 245, 245);
        pdf.rect(margin, yPos - 5, pageWidth - margin * 2, rowH, "F");
      }

      const diasVendTotal = f.vender_dias && f.dias_vendidos ? Math.min(f.dias_vendidos, 10) : 0;
      const qVenda = resolveQuinzenaVenda(f);
      const { v1: vendP1, v2: vendP2 } = f.quinzena_venda === 3 ? vendaContabilPorPeriodo(f) : { v1: qVenda === 1 ? diasVendTotal : 0, v2: qVenda === 2 ? diasVendTotal : 0 };
      // Mostrar venda apenas se a quinzena correspondente está sendo exibida nesta linha
      const vendaVisivel = (qVenda === 1 && f._showQ1) || (qVenda === 2 && f._showQ2);
      const diasVendExibir = f.quinzena_venda === 3 ? (f._showQ1 ? 5 : 0) + (f._showQ2 ? 5 : 0) : vendaVisivel ? diasVendTotal : 0;

      let xPos = margin;
      pdf.text(nomeColLines, xPos + 2, yPos);
      xPos += colWidths[0];
      pdf.text((f.colaborador?.cpf || "—").substring(0, 14), xPos + 2, yPos);
      xPos += colWidths[1];
      pdf.text(setorColLines, xPos + 2, yPos);
      xPos += colWidths[2];
      pdf.text(f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim ? formatPeriodo(f.periodo_aquisitivo_inicio, f.periodo_aquisitivo_fim) : "—", xPos + 2, yPos);
      xPos += colWidths[3];
      if (showP1) {
        pdf.text(f._showQ1 ? calcAdjustedPeriodo(f.quinzena1_inicio, f.quinzena1_fim, vendaADescontar(f, vendP1)) : "—", xPos + 2, yPos);
        xPos += colWidths[4];
      }
      if (showP2) {
        pdf.text(f._showQ2 && f.quinzena2_inicio && f.quinzena2_fim ? calcAdjustedPeriodo(f.quinzena2_inicio, f.quinzena2_fim, vendP2) : "—", xPos + 2, yPos);
        xPos += colWidths[showP1 ? 5 : 4];
      }
      const textoVenda = diasVendExibir > 0 ? (f.quinzena_venda === 3 ? `${diasVendExibir} dias (${f._showQ1 && f._showQ2 ? "5 no 1º + 5 no 2º" : f._showQ1 ? "1º período" : "2º período"})` : `${diasVendExibir} dias (${qVenda}º período)`) : "—";
      pdf.text(pdf.splitTextToSize(textoVenda, colWidths[colWidths.length - 1] - 4), xPos + 2, yPos);

      yPos += rowH;
    });

    pdf.setFontSize(9);
    pdf.setTextColor(120, 120, 120);
    pdf.text(`Gerado em: ${format(new Date(), "dd/MM/yyyy 'às' HH:mm")} | * Dias vendidos limitados a 10 | Total: ${contadorDataFiltered.length}`, pageWidth / 2, pdf.internal.pageSize.getHeight() - 5, { align: "center" });

    pdf.save(`ferias-contador-${fileAnos}.pdf`);
    toast.success("PDF do contador exportado!");
  }, [contadorDataFiltered, anoFilter, contadorMesFilter, contadorPeriodoFilter, contadorAnosAquisitivos, formatPeriodo, resolveQuinzenaVenda]);

  const generateFeriasPDF = useCallback(() => {
    if (filteredFerias.length === 0) { toast.error("Nenhum dado para exportar"); return; }
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;

    const excecaoLabels: Record<string, string> = {
      mes_bloqueado: "Mês bloqueado",
      venda_acima_limite: "Venda > 10 dias",
      periodo_unico_30: "30 dias direto",
      familiar: "Familiar",
      conflito_setor: "Conflito setor",
      conflito_equipe: "Conflito equipe",
      ajuste_setor: "Ajuste setor",
      periodo_aquisitivo: "Per. aquisitivo",
      outro: "Outro",
    };

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(16);
    pdf.setFont("helvetica", "bold");
    pdf.text(`TABELA DE FÉRIAS - ${anoFilter}`, pageWidth / 2, 14, { align: "center" });

    pdf.setFontSize(9);
    pdf.setFont("helvetica", "normal");
    const statusLabel = statusFilter === "all" ? "Todos" : (statusLabels[statusFilter] || statusFilter);
    const setorLabel = setorFilter === "all" ? "Todos" : (setores.find((s: any) => s.id === setorFilter)?.nome || "—");
    const buscaLabel = searchTerm.trim() ? searchTerm.trim() : "—";
    pdf.text(`Busca: ${buscaLabel} | Status: ${statusLabel} | Setor: ${setorLabel}`, pageWidth / 2, 20, { align: "center" });

    const headers = ["Colaborador", "Setor", "Períodos", "Venda", "Status", "Origem", "Exceção"];
    const colWidths = [50, 42, 70, 22, 32, 22, 39];
    let yPos = 30;

    const drawHeader = () => {
      pdf.setFillColor(220, 220, 220);
      pdf.rect(margin, yPos - 5, pageWidth - margin * 2, 8, "F");
      pdf.setFontSize(8);
      pdf.setFont("helvetica", "bold");
      let hx = margin;
      headers.forEach((h, i) => { pdf.text(h, hx + 2, yPos); hx += colWidths[i]; });
      yPos += 8;
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
    };

    drawHeader();

    filteredFerias.forEach((f, idx) => {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(0, 0, 0);

      // Build períodos lines
      const periodosLines: string[] = [];
      const gps = gozoPeriodosByFeriasId[f.id];
      if (gps && gps.length) {
        const refsUsed = new Set(gps.map(p => p.referencia_periodo));
        for (const p of gps) periodosLines.push(`${formatPeriodo(p.data_inicio, p.data_fim)} (${p.dias}d)`);
        if (!refsUsed.has(2) && f.quinzena2_inicio && f.quinzena2_fim) {
          periodosLines.push(formatPeriodo(f.quinzena2_inicio, f.quinzena2_fim));
        } else if (!refsUsed.has(2) && !f.quinzena2_inicio) {
          periodosLines.push("2º pendente");
        }
      } else if (f.gozo_diferente && f.gozo_quinzena1_inicio) {
        periodosLines.push(formatPeriodo(f.gozo_quinzena1_inicio, f.gozo_quinzena1_fim!));
        if (f.gozo_quinzena2_inicio && f.gozo_quinzena2_fim) periodosLines.push(formatPeriodo(f.gozo_quinzena2_inicio, f.gozo_quinzena2_fim));
      } else {
        periodosLines.push(formatPeriodo(f.quinzena1_inicio, f.quinzena1_fim));
        if (f.quinzena2_inicio && f.quinzena2_fim) periodosLines.push(formatPeriodo(f.quinzena2_inicio, f.quinzena2_fim));
        else if ((f as any).periodo_unico) periodosLines.push("30 dias direto (período único)");
        else periodosLines.push("2º pendente");
      }

      const nomeLines = pdf.splitTextToSize(f.colaborador?.nome || "—", colWidths[0] - 4).slice(0, 2) as string[];
      const setorLines = pdf.splitTextToSize(f.colaborador?.setor_titular?.nome || "—", colWidths[1] - 4).slice(0, 2) as string[];

      const excecaoText = f.is_excecao
        ? `Sim (${excecaoLabels[f.excecao_motivo || ""] || f.excecao_motivo || "—"})`
        : "Não";
      const conflito = feriasAfastamentoConflicts.has(f.id);
      const excecaoLines: string[] = [excecaoText];
      if (conflito) excecaoLines.push("⚠ Conflito afast.");

      const lineCount = Math.max(nomeLines.length, setorLines.length, periodosLines.length, excecaoLines.length, 1);
      const rowH = lineCount * 4 + 2;

      if (yPos + rowH > pageHeight - 10) {
        pdf.addPage();
        yPos = 15;
        drawHeader();
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(245, 245, 245);
        pdf.rect(margin, yPos - 4, pageWidth - margin * 2, rowH, "F");
      }

      let xPos = margin;
      pdf.text(nomeLines, xPos + 2, yPos);
      xPos += colWidths[0];
      pdf.text(setorLines, xPos + 2, yPos);
      xPos += colWidths[1];
      pdf.text(periodosLines, xPos + 2, yPos);
      xPos += colWidths[2];
      pdf.text(f.vender_dias && f.dias_vendidos ? `${f.dias_vendidos}d` : "—", xPos + 2, yPos);
      xPos += colWidths[3];
      pdf.text(statusLabels[f.status] || f.status, xPos + 2, yPos);
      xPos += colWidths[4];
      pdf.text(f.origem === "formulario_anual" ? "Gerada" : "Manual", xPos + 2, yPos);
      xPos += colWidths[5];
      pdf.text(excecaoLines, xPos + 2, yPos);

      yPos += rowH;
    });

    pdf.setFontSize(9);
    pdf.setTextColor(120, 120, 120);
    pdf.text(`Gerado em: ${format(new Date(), "dd/MM/yyyy 'às' HH:mm")} | Total: ${filteredFerias.length}`, pageWidth / 2, pageHeight - 5, { align: "center" });

    pdf.save(`ferias-${anoFilter}.pdf`);
    toast.success("PDF exportado!");
  }, [filteredFerias, anoFilter, searchTerm, statusFilter, setorFilter, setores, formatPeriodo, gozoPeriodosByFeriasId, feriasAfastamentoConflicts]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Calendar className="h-8 w-8 text-primary" />
            Férias
          </h1>
          <p className="text-muted-foreground">Gerenciamento de férias dos colaboradores</p>
        </div>
        <div className="flex items-start gap-3">
          <div className="flex flex-col text-right">
            <div className="flex items-center justify-end gap-1">
              <Label className="text-sm font-medium whitespace-nowrap">Ano de referência</Label>
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="Ajuda sobre ano de referência">
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-xs text-xs">
                    Mostra as férias cujo <strong>1º período começa</strong> no ano escolhido. Ex.: para ver as férias marcadas para 2027, selecione 2027; férias que começam em dezembro de 2025 aparecem em 2025.
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            <span className="text-[11px] text-muted-foreground whitespace-nowrap">Ano em que as férias começam</span>
          </div>
          <Select value={anoFilter} onValueChange={setAnoFilter}>
            <SelectTrigger className="w-32"><SelectValue placeholder="Ano" /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3 lg:w-[600px]">
          <TabsTrigger value="ferias" className="flex items-center gap-2"><Calendar className="h-4 w-4" />Tabela de Férias</TabsTrigger>
          <TabsTrigger value="periodos" className="flex items-center gap-2"><Clock className="h-4 w-4" />Períodos Aquisitivos</TabsTrigger>
          <TabsTrigger value="contador" className="flex items-center gap-2"><Download className="h-4 w-4" />Tabela do Contador</TabsTrigger>
        </TabsList>

        {/* ========== ABA: TABELA DE FÉRIAS ========== */}
        <TabsContent value="ferias" className="mt-6 space-y-6">
          <div className="flex flex-wrap gap-2 justify-end">
            {canEditFerias && (
              <>
                <Button variant="outline" className="gap-2" onClick={() => setAntecipacaoDialogOpen(true)}><CalendarMinus className="h-4 w-4" />Lançar Férias Antecipadas</Button>
                <Button onClick={() => setGeradorDialogOpen(true)} className="gap-2"><Wand2 className="h-4 w-4" />Gerar Férias</Button>
                <Button onClick={() => { setSelectedFerias(null); setDialogOpen(true); }} variant="outline" className="gap-2"><Plus className="h-4 w-4" />Cadastro Manual</Button>
                <Button onClick={() => { setSelectedFormulario(null); setFormDialogOpen(true); }} variant="outline" className="gap-2"><FileText className="h-4 w-4" />Novo Formulário</Button>
              </>
            )}
            <Button variant="outline" className="gap-2" onClick={() => generateFeriasPDF()} disabled={filteredFerias.length === 0}>
              <Printer className="h-4 w-4" />Exportar PDF
            </Button>
          </div>

          {feriasError && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Não foi possível carregar as férias: {feriasError.message}. Recarregue a página para tentar novamente.</span>
            </div>
          )}
          {!feriasError && avisoStatus && (
            <div className="rounded-lg border border-orange-500/40 bg-orange-500/10 p-4 text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-orange-600" />
              <span>A situação das férias (aprovada, em gozo, concluída) não pôde ser atualizada agora: {avisoStatus} As férias abaixo foram carregadas normalmente.</span>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Total</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{feriasStats.total}</div></CardContent></Card>
            <Card className="border-green-500/20"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-green-600">Em Gozo</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold text-green-600">{feriasStats.emGozo}</div></CardContent></Card>
            <Card className="border-orange-500/20"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-orange-600">Exceções</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold text-orange-600">{feriasStats.excecoes}</div></CardContent></Card>
            <Card className="border-primary/20"><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-primary flex items-center gap-1"><Sparkles className="h-3 w-3" />Geradas</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold text-primary">{feriasStats.geradas}</div></CardContent></Card>
          </div>

          <div className="rounded-lg border bg-muted/40 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Filtros</span>
              </div>
              {(searchTerm !== "" || statusFilter !== "all" || setorFilter !== "all") && (
                <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setStatusFilter("all"); setSetorFilter("all"); }} className="gap-1 border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive">
                  <X className="h-4 w-4" />
                  Limpar filtros
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Buscar colaborador</Label>
                <div className="relative"><Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Nome do colaborador..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10 h-9" /></div>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Status</Label>
                <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="h-9"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="all">Todos os status</SelectItem>{Object.entries(statusLabels).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Setor</Label>
                <Select value={setorFilter} onValueChange={setSetorFilter}><SelectTrigger className="h-9"><SelectValue placeholder="Setor" /></SelectTrigger><SelectContent><SelectItem value="all">Todos os setores</SelectItem>{setores.map((s) => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}</SelectContent></Select>
              </div>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {(contadorAnosAquisitivos.length > 0 ? feriasAquisitivoLoading : feriasLoading) ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
              ) : filteredFerias.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Calendar className="h-12 w-12 mb-4 opacity-50" />
                  {feriasError
                    ? <p>As férias não puderam ser carregadas</p>
                    : <><p>Nenhuma férias encontrada</p><p className="text-sm">Clique em "Gerar Férias" para criar a partir dos formulários</p></>}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8"></TableHead>
                        <TableHead className="cursor-pointer select-none" onClick={() => handleFeriasSort("nome")}>Colaborador <ArrowUpDown className="inline h-3 w-3 ml-1" /></TableHead>
                        <TableHead className="cursor-pointer select-none" onClick={() => handleFeriasSort("setor")}>Setor <ArrowUpDown className="inline h-3 w-3 ml-1" /></TableHead>
                        <TableHead>Períodos</TableHead>
                        <TableHead>Venda</TableHead>
                        <TableHead className="cursor-pointer select-none" onClick={() => handleFeriasSort("status")}>Status <ArrowUpDown className="inline h-3 w-3 ml-1" /></TableHead>
                        <TableHead>Origem</TableHead>
                        <TableHead>Exceção</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {feriasPagination.paginatedItems.map((f) => {
                        const premList = premiacoesByFeriasId[f.id] || [];
                        const isExpanded = expandedRows.has(f.id);
                        const hasP1 = premList.some(p => p.periodo === 1);
                        const hasP2 = premList.some(p => p.periodo === 2);
                        const allDone = hasP1 && hasP2;
                        return (
                        <>
                         <TableRow key={f.id}>
                          <TableCell className="p-1">
                            <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => toggleExpand(f.id)} title={premList.length ? `${premList.length} premiação(ões)` : "Sem premiações"}>
                              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
                              {premList.length > 0 && <span className="sr-only">{premList.length}</span>}
                            </Button>
                          </TableCell>
                           <TableCell className="font-medium">
                             <div className="flex items-center gap-2 flex-wrap">
                               <span>{f.colaborador?.nome || "—"}</span>
                               {(() => {
                                 if (premList.length === 0) return null;
                                 const allConf = allDone && premList.every(p => p.recebimento_confirmado);
                                 if (allConf) {
                                   return <Badge variant="outline" className="bg-green-500/10 text-green-700 border-green-500/30 text-[10px] gap-1"><CheckCircle2 className="h-3 w-3" />Premiação quitada</Badge>;
                                 }
                                 if (allDone) {
                                   return <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-[10px] gap-1"><Award className="h-3 w-3" />Premiação lançada</Badge>;
                                 }
                                 return <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px] gap-1"><Award className="h-3 w-3" />1/2 premiação</Badge>;
                               })()}
                             </div>
                           </TableCell>
                          <TableCell>{f.colaborador?.setor_titular?.nome || "—"}</TableCell>
                          <TableCell className="text-sm">
                            {(() => {
                              const { v1, v2 } = getVendaPorPeriodo(f);
                              const flexPeriods = gozoPeriodosByFeriasId[f.id] || [];
                              const isFlex = flexPeriods.length > 0;
                              const isGozoDif = !isFlex && !!f.gozo_diferente && !!f.gozo_quinzena1_inicio;

                              const renderBloco = (
                                num: 1 | 2,
                                oficialIni: string | null,
                                oficialFim: string | null,
                                vendido: number,
                                gozoDifIni: string | null,
                                gozoDifFim: string | null,
                              ) => {
                                const subs = flexPeriods.filter((p: any) => p.referencia_periodo === num);
                                if (num === 2 && (f as any).periodo_unico) {
                                  return (
                                    <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-500/20 text-xs">30 dias direto</Badge>
                                  );
                                }
                                return (
                                  <div className="space-y-0.5">
                                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{num}º período</div>
                                    {oficialIni && oficialFim ? (
                                      <div>{formatPeriodo(oficialIni, oficialFim)}</div>
                                    ) : (
                                      <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 gap-1 text-xs">
                                        <Clock className="h-3 w-3" />{num}º pendente
                                      </Badge>
                                    )}
                                    {/* Sub-períodos flexíveis (gozo / venda) */}
                                    {subs.map((p: any) => {
                                      const label = p.tipo === "vender" ? "Gozo (venda)" : p.tipo === "gozo_diferente" ? "Gozo (datas dif.)" : "Gozo";
                                      return (
                                        <div key={p.id} className="text-xs text-muted-foreground">
                                          {label}: {formatPeriodo(p.data_inicio, p.data_fim)} ({p.dias}d)
                                        </div>
                                      );
                                    })}
                                    {/* Gozo em datas diferentes (legado) */}
                                    {isGozoDif && gozoDifIni && gozoDifFim && (
                                      <div className="text-xs text-muted-foreground">
                                        Gozo: {formatPeriodo(gozoDifIni, gozoDifFim)}
                                      </div>
                                    )}
                                    {/* Gozo ajustado (ramo padrão, venda parcial) */}
                                    {!f.periodo_unico && !isFlex && !isGozoDif && oficialIni && oficialFim && vendido > 0 && vendido < 15 && (
                                      <div className="text-xs text-muted-foreground">
                                        Gozo: {calcAdjustedPeriodo(oficialIni, oficialFim, vendido)}
                                      </div>
                                    )}
                                    {/* Sinalização de venda */}
                                    {vendido >= 15 && (
                                      <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[10px]">Vendido (15d)</Badge>
                                    )}
                                    {vendido > 0 && vendido < 15 && (
                                      <div className="text-[10px] text-primary">Vendido: {vendido} dias</div>
                                    )}
                                  </div>
                                );
                              };

                              return (
                                <div className="space-y-2">
                                  {renderBloco(1, f.quinzena1_inicio, f.quinzena1_fim, v1, f.gozo_quinzena1_inicio, f.gozo_quinzena1_fim)}
                                  {renderBloco(2, f.quinzena2_inicio, f.quinzena2_fim, v2, f.gozo_quinzena2_inicio, f.gozo_quinzena2_fim)}
                                </div>
                              );
                            })()}
                          </TableCell>
                          <TableCell>{(() => {
                            if (!f.vender_dias || !f.dias_vendidos) return <span className="text-muted-foreground text-xs">—</span>;
                            const { v1, v2 } = getVendaPorPeriodo(f);
                            if (v1 === 0 && v2 === 0) {
                              return <Badge variant="outline" className="text-xs">{f.dias_vendidos} dias</Badge>;
                            }
                            return (
                              <div className="flex flex-col gap-1">
                                {v1 > 0 && <Badge variant="outline" className="text-xs w-fit">1º período: {v1} dias</Badge>}
                                {v2 > 0 && <Badge variant="outline" className="text-xs w-fit">2º período: {v2} dias</Badge>}
                              </div>
                            );
                          })()}</TableCell>
                          <TableCell><Badge variant="outline" className={statusColors[f.status]}>{statusLabels[f.status] || f.status}</Badge></TableCell>
                          <TableCell>{f.origem === "formulario_anual" ? <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 gap-1"><Sparkles className="h-3 w-3" />Gerada</Badge> : <span className="text-muted-foreground text-xs">Manual</span>}</TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              {f.is_excecao ? <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/20 gap-1"><AlertTriangle className="h-3 w-3" />Sim</Badge> : <CheckCircle2 className="h-4 w-4 text-green-500" />}
                              {feriasAfastamentoConflicts.has(f.id) && (
                                <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 gap-1 text-xs">
                                  <AlertCircle className="h-3 w-3" />Conflito afast.
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button variant="ghost" size="sm" onClick={() => { setSelectedFerias(f); setViewDialogOpen(true); }}><Eye className="h-4 w-4" /></Button>
                              {canEditFerias && (
                                <>
                                  <Button variant="ghost" size="sm" onClick={() => { setSelectedFerias(f); setDialogOpen(true); }}><Edit className="h-4 w-4" /></Button>
                                  {f.status !== "concluida" && f.status !== "cancelada" && (
                                    <Button variant="ghost" size="sm" title="Antecipar Retorno das Férias" aria-label="Antecipar Retorno das Férias" onClick={() => { setReducaoFerias(f); setReducaoDialogOpen(true); }}><CalendarMinus className="h-4 w-4 text-warning" /></Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    title={allDone ? "Premiações já lançadas" : "Lançar premiação"}
                                    disabled={allDone}
                                    onClick={() => { setPremiacaoFerias(f); setPremiacaoEditing(null); setPremiacaoDialogOpen(true); }}
                                  >
                                    <Award className={`h-4 w-4 ${allDone ? "text-muted-foreground" : "text-primary"}`} />
                                  </Button>
                                  <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                      <AlertDialogHeader>
                                        <AlertDialogTitle>Excluir férias</AlertDialogTitle>
                                        <AlertDialogDescription>Tem certeza que deseja excluir as férias de <strong>{f.colaborador?.nome}</strong>? Esta ação não pode ser desfeita.</AlertDialogDescription>
                                      </AlertDialogHeader>
                                      <AlertDialogFooter>
                                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                        <AlertDialogAction onClick={() => deleteFeriasMutation.mutate(f.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Excluir</AlertDialogAction>
                                      </AlertDialogFooter>
                                    </AlertDialogContent>
                                  </AlertDialog>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow key={f.id + "-prem"} className="bg-muted/20">
                            <TableCell colSpan={9} className="p-3">
                              {premList.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-2">Nenhuma premiação lançada para estas férias.</p>
                              ) : (
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Premiações lançadas</div>
                                  <Table>
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead>Período</TableHead>
                                        <TableHead>Datas de gozo</TableHead>
                                        <TableHead>Vendidos / Gozados</TableHead>
                                        <TableHead>Valor mensal</TableHead>
                                        <TableHead>Valor recebido</TableHead>
                                        <TableHead>Recebimento</TableHead>
                                        <TableHead>Última exportação</TableHead>
                                        <TableHead>Recebimento atestado</TableHead>
                                        <TableHead className="text-right">Ações</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {premList.map(p => {
                                        const canDelete = !(p.periodo === 1 && hasP2);
                                        return (
                                          <TableRow key={p.id}>
                                            <TableCell><Badge variant="outline">{p.periodo === 1 ? "1ª Quinzena" : "2ª Quinzena"}</Badge></TableCell>
                                            <TableCell className="text-sm">{formatPeriodo(p.data_inicio, p.data_fim)}</TableCell>
                                            <TableCell className="text-sm">{p.dias_vendidos}d / {p.dias_gozados}d</TableCell>
                                            <TableCell className="text-sm">{formatBRL(Number(p.valor_premiacao))}</TableCell>
                                            <TableCell className="text-sm">{formatBRL(calcularPremiacao(Number(p.valor_premiacao), p.dias_vendidos as any).recebe)}</TableCell>
                                            <TableCell className="text-sm">{format(parseISO(p.data_recebimento), "dd/MM/yyyy")}</TableCell>
                                            <TableCell>
                                              <ExportacaoCell
                                                p={p}
                                                canEdit={canEditFerias}
                                                onGerar={() => reprintPremiacao(p, f.colaborador?.nome || "—")}
                                              />
                                            </TableCell>
                                            <TableCell>
                                              <RecebimentoCell
                                                p={p}
                                                canEdit={canEditFerias}
                                                onConfirmar={(d) => setRecebimento.mutateAsync({ id: p.id, confirmado: true, data: d })}
                                                onRemover={() => setRecebimento.mutateAsync({ id: p.id, confirmado: false })}
                                              />
                                            </TableCell>
                                            <TableCell className="text-right">
                                              <div className="flex justify-end gap-1">
                                                {canEditFerias && (
                                                  <>
                                                    <Button
                                                      variant="ghost"
                                                      size="sm"
                                                      disabled={p.recebimento_confirmado}
                                                      title={p.recebimento_confirmado ? "Desmarque o atesto para editar" : "Editar"}
                                                      onClick={() => { setPremiacaoFerias(f); setPremiacaoEditing(p); setPremiacaoDialogOpen(true); }}
                                                    ><Edit className="h-4 w-4" /></Button>
                                                    <AlertDialog>
                                                      <AlertDialogTrigger asChild>
                                                        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={!canDelete} title={canDelete ? "Apagar" : "Apague o 2º antes do 1º"}><Trash2 className="h-4 w-4" /></Button>
                                                      </AlertDialogTrigger>
                                                      <AlertDialogContent>
                                                        <AlertDialogHeader>
                                                          <AlertDialogTitle>Apagar premiação</AlertDialogTitle>
                                                          <AlertDialogDescription>Apagar a premiação do {p.periodo === 1 ? "1º" : "2º"} período de <strong>{f.colaborador?.nome}</strong>? Esta ação não pode ser desfeita.</AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                                          <AlertDialogAction onClick={() => deletePremiacao.mutate(p.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Apagar</AlertDialogAction>
                                                        </AlertDialogFooter>
                                                      </AlertDialogContent>
                                                    </AlertDialog>
                                                  </>
                                                )}
                                              </div>
                                            </TableCell>
                                          </TableRow>
                                        );
                                      })}
                                    </TableBody>
                                  </Table>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                        </>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <TablePagination
                    currentPage={feriasPagination.currentPage}
                    totalPages={feriasPagination.totalPages}
                    itemsPerPage={feriasPerPage}
                    onPageChange={feriasPagination.setCurrentPage}
                    onItemsPerPageChange={(v) => { setFeriasPerPage(v); feriasPagination.setCurrentPage(1); }}
                    totalItems={filteredFerias.length}
                  />
                </div>
              )}
            </CardContent>
          </Card>

          {/* ========== SEÇÃO COLAPSÁVEL: FORMULÁRIOS ANUAIS ========== */}
          <Collapsible open={formulariosOpen} onOpenChange={setFormulariosOpen}>
            <Card>
              <CollapsibleTrigger asChild>
                <CardHeader className="cursor-pointer select-none hover:bg-muted/50 transition-colors">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-medium flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      Formulários Anuais ({formularios.length} registros)
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      <FormularioPDFGenerator anoReferencia={parseInt(formAnoFilter)} />
                      {formulariosOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                    </div>
                  </div>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="pt-0 space-y-4">
                  <FormularioDadosPDFButton
                    formularios={filteredFormularios}
                    ano={Number(formAnoFilter)}
                    disabled={formLoading}
                    filtros={`Busca: ${formSearchTerm || "Todos"}`}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="relative"><Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Buscar colaborador..." value={formSearchTerm} onChange={(e) => setFormSearchTerm(e.target.value)} className="pl-10" /></div>
                    <Select value={formAnoFilter} onValueChange={setFormAnoFilter}><SelectTrigger><SelectValue placeholder="Ano" /></SelectTrigger><SelectContent>{years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent></Select>
                  </div>

                  {formLoading ? (
                    <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
                  ) : filteredFormularios.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                      <FileText className="h-10 w-10 mb-3 opacity-50" /><p className="text-sm">Nenhum formulário encontrado</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Colaborador</TableHead>
                            <TableHead>Setor</TableHead>
                            <TableHead>1ª Opção</TableHead>
                            <TableHead>2ª Opção</TableHead>
                            <TableHead>3ª Opção</TableHead>
                            <TableHead>Preferido</TableHead>
                            <TableHead>Venda</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Ações</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {formPagination.paginatedItems.map((f) => {
                            const status = formularioStatusConfig[f.status || "pendente"];
                            return (
                              <TableRow key={f.id}>
                                <TableCell className="font-medium">{f.colaborador?.nome || "—"}</TableCell>
                                <TableCell>{f.colaborador?.setor_titular?.nome || "—"}</TableCell>
                                <TableCell className="text-sm">{formatMes(f.periodo1_mes)}</TableCell>
                                <TableCell className="text-sm">{formatMes(f.periodo2_mes)}</TableCell>
                                <TableCell className="text-sm">{formatMes(f.periodo3_mes)}</TableCell>
                                <TableCell>{f.periodo_preferencia ? <Badge variant="secondary" className="text-xs">{f.periodo_preferencia}ª opção</Badge> : "—"}</TableCell>
                                <TableCell>{f.vender_dias && f.dias_vender ? <Badge variant="outline" className="text-xs">{f.dias_vender} dias</Badge> : <span className="text-muted-foreground text-xs">Não</span>}</TableCell>
                                <TableCell><Badge variant="outline" className={`${status.color} gap-1`}>{status.icon}{status.label}</Badge></TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-1">
                                    <Button variant="ghost" size="sm" onClick={() => { setSelectedFormulario(f); setFormViewDialogOpen(true); }}><Eye className="h-4 w-4" /></Button>
                                    {canEditFerias && (
                                      <>
                                        <Button variant="ghost" size="sm" onClick={() => { setSelectedFormulario(f); setFormDialogOpen(true); }}><Edit className="h-4 w-4" /></Button>
                                        <AlertDialog>
                                          <AlertDialogTrigger asChild>
                                            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                                          </AlertDialogTrigger>
                                          <AlertDialogContent>
                                            <AlertDialogHeader>
                                              <AlertDialogTitle>Excluir formulário</AlertDialogTitle>
                                              <AlertDialogDescription>Tem certeza que deseja excluir o formulário de <strong>{f.colaborador?.nome}</strong>? Esta ação não pode ser desfeita.</AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                              <AlertDialogAction onClick={() => deleteFormularioMutation.mutate(f.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Excluir</AlertDialogAction>
                                            </AlertDialogFooter>
                                          </AlertDialogContent>
                                        </AlertDialog>
                                      </>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                      <TablePagination
                        currentPage={formPagination.currentPage}
                        totalPages={formPagination.totalPages}
                        itemsPerPage={formPerPage}
                        onPageChange={formPagination.setCurrentPage}
                        onItemsPerPageChange={(v) => { setFormPerPage(v); formPagination.setCurrentPage(1); }}
                        totalItems={filteredFormularios.length}
                      />
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        </TabsContent>

        {/* ========== ABA: PERÍODOS AQUISITIVOS ========== */}
        <TabsContent value="periodos" className="mt-6">
          <PeriodosAquisitivosTab />
        </TabsContent>

        {/* ========== ABA: TABELA DO CONTADOR ========== */}
        <TabsContent value="contador" className="mt-6 space-y-6">
          <div className="rounded-lg border bg-muted/40 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Filtros</span>
              </div>
              <div className="flex items-center gap-2">
                {(searchTerm !== "" || setorFilter !== "all" || contadorMesFilter !== "all" || contadorPeriodoFilter !== "all" || contadorAnosAquisitivos.length > 0) && (
                  <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setSetorFilter("all"); setContadorMesFilter("all"); setContadorPeriodoFilter("all"); setContadorAnosAquisitivos([]); }} className="gap-1 border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive">
                    <X className="h-4 w-4" />
                    Limpar filtros
                  </Button>
                )}
                <Button variant="outline" size="sm" className="gap-1" onClick={() => generateContadorPDF()}><Printer className="h-4 w-4" />Exportar PDF</Button>
              </div>
            </div>
              <div className="flex flex-wrap gap-3">
                <div className="flex flex-col space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Buscar colaborador</Label>
                  <div className="relative"><Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Nome do colaborador..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-10 h-9 w-56" /></div>
                </div>
                <div className="flex flex-col space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Setor</Label>
                  <Select value={setorFilter} onValueChange={setSetorFilter}><SelectTrigger className="w-48 h-9"><SelectValue placeholder="Setor" /></SelectTrigger><SelectContent><SelectItem value="all">Todos os setores</SelectItem>{setores.map((s) => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="flex flex-col space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Mês</Label>
                  <Select value={contadorMesFilter} onValueChange={setContadorMesFilter}><SelectTrigger className="w-44 h-9"><SelectValue placeholder="Mês" /></SelectTrigger><SelectContent><SelectItem value="all">Todos os meses</SelectItem>{MONTHS.map((m, i) => <SelectItem key={i} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="flex flex-col space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Período</Label>
                  <Select value={contadorPeriodoFilter} onValueChange={setContadorPeriodoFilter}><SelectTrigger className="w-40 h-9"><SelectValue placeholder="Período" /></SelectTrigger><SelectContent><SelectItem value="all">Ambos</SelectItem><SelectItem value="1">1ª Quinzena</SelectItem><SelectItem value="2">2ª Quinzena</SelectItem></SelectContent></Select>
                </div>
                <div className="flex flex-col space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">Anos aquisitivos (múltiplo)</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className="w-56 h-9 justify-between font-normal">
                        <span className="truncate">
                          {contadorAnosAquisitivos.length === 0
                            ? "Usar ano global"
                            : contadorAnosAquisitivos.length === 1
                              ? contadorAnosAquisitivos[0]
                              : contadorAnosAquisitivos.length <= 3
                                ? [...contadorAnosAquisitivos].sort().join(", ")
                                : `${contadorAnosAquisitivos.length} anos selecionados`}
                        </span>
                        <ChevronDown className="h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56 p-2" align="start">
                      <div className="space-y-1 max-h-64 overflow-y-auto">
                        {anosAquisitivosDisponiveis.length === 0 ? (
                          <p className="text-xs text-muted-foreground p-2">Nenhum ano disponível</p>
                        ) : (
                          <>
                            <label className="flex items-center gap-2 p-1.5 rounded hover:bg-muted cursor-pointer text-sm border-b border-border pb-2 mb-1">
                              <Checkbox
                                checked={contadorAnosAquisitivos.length === anosAquisitivosDisponiveis.length && anosAquisitivosDisponiveis.length > 0}
                                onCheckedChange={(v) => {
                                  setContadorAnosAquisitivos(v ? [...anosAquisitivosDisponiveis] : []);
                                }}
                              />
                              <span className="font-medium">
                                {contadorAnosAquisitivos.length === anosAquisitivosDisponiveis.length && anosAquisitivosDisponiveis.length > 0
                                  ? "Desselecionar todos"
                                  : "Selecionar todos"}
                              </span>
                            </label>
                            {anosAquisitivosDisponiveis.map((ano) => {
                              const checked = contadorAnosAquisitivos.includes(ano);
                              return (
                                <label key={ano} className="flex items-center gap-2 p-1.5 rounded hover:bg-muted cursor-pointer text-sm">
                                  <Checkbox
                                    checked={checked}
                                    onCheckedChange={(v) => {
                                      setContadorAnosAquisitivos((prev) =>
                                        v ? [...prev, ano] : prev.filter((y) => y !== ano)
                                      );
                                    }}
                                  />
                                  <span>{ano}</span>
                                </label>
                              );
                            })}
                          </>
                        )}
                      </div>
                      {contadorAnosAquisitivos.length > 0 && (
                        <Button variant="ghost" size="sm" className="w-full mt-2 text-xs" onClick={() => setContadorAnosAquisitivos([])}>
                          Limpar seleção
                        </Button>
                      )}
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              {contadorAnosAquisitivos.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Filtro de anos aquisitivos ativo — o ano global do topo está sendo ignorado nesta aba.
                </p>
              )}
          </div>

          <Card>
            <CardContent className="p-0">
              {feriasLoading ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
              ) : contadorDataFiltered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground"><Download className="h-12 w-12 mb-4 opacity-50" /><p>Nenhuma férias encontrada para os filtros selecionados</p></div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="cursor-pointer select-none" onClick={() => handleContadorSort("nome")}>Colaborador <ArrowUpDown className="inline h-3 w-3 ml-1" /></TableHead>
                        <TableHead className="cursor-pointer select-none" onClick={() => handleContadorSort("setor")}>Setor <ArrowUpDown className="inline h-3 w-3 ml-1" /></TableHead>
                        <TableHead>Período Aquisitivo</TableHead>
                        {(contadorPeriodoFilter === "all" || contadorPeriodoFilter === "1") && <TableHead>1º Período</TableHead>}
                        {(contadorPeriodoFilter === "all" || contadorPeriodoFilter === "2") && <TableHead>2º Período</TableHead>}
                        <TableHead>Dias Vendidos</TableHead>
                        <TableHead className="text-center">Enviado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(() => {
                        const useGroups = contadorAnosAquisitivos.length > 1;
                        const colSpan = 4
                          + ((contadorPeriodoFilter === "all" || contadorPeriodoFilter === "1") ? 1 : 0)
                          + ((contadorPeriodoFilter === "all" || contadorPeriodoFilter === "2") ? 1 : 0)
                          + 1; // Enviado
                        let lastAno: string | null = null;
                        const rows: React.ReactNode[] = [];
                        for (const f of contadorFilteredPagination.paginatedItems) {
                          const ano = f.periodo_aquisitivo_inicio ? f.periodo_aquisitivo_inicio.slice(0, 4) : "—";
                          if (useGroups && ano !== lastAno) {
                            rows.push(
                              <TableRow key={`group-${ano}`} className="bg-muted/60 hover:bg-muted/60">
                                <TableCell colSpan={colSpan} className="font-semibold text-sm py-2">
                                  Período aquisitivo: {ano}
                                </TableCell>
                              </TableRow>
                            );
                            lastAno = ano;
                          }
                          rows.push(
                            <TableRow key={f.id}>
                          <TableCell className="font-medium">{f.colaborador?.nome || "—"}</TableCell>
                          <TableCell>{f.colaborador?.setor_titular?.nome || "—"}</TableCell>
                          <TableCell className="text-sm">{f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim ? formatPeriodo(f.periodo_aquisitivo_inicio, f.periodo_aquisitivo_fim) : "—"}</TableCell>
                          {(() => null)()}
                          {(contadorPeriodoFilter === "all" || contadorPeriodoFilter === "1") && (() => {
                            const diasVendTotal = f.vender_dias && f.dias_vendidos ? Math.min(f.dias_vendidos, 10) : 0;
                            const qVenda = resolveQuinzenaVenda(f);
                            const vendP1 = f.quinzena_venda === 3 ? 5 : qVenda === 1 ? diasVendTotal : 0;
                            return <TableCell className="text-sm">{f._showQ1 ? calcAdjustedPeriodo(f.quinzena1_inicio, f.quinzena1_fim, vendaADescontar(f, vendP1)) : "—"}</TableCell>;
                          })()}
                          {(contadorPeriodoFilter === "all" || contadorPeriodoFilter === "2") && (() => {
                            const diasVendTotal = f.vender_dias && f.dias_vendidos ? Math.min(f.dias_vendidos, 10) : 0;
                            const qVenda = resolveQuinzenaVenda(f);
                            const vendP2 = f.quinzena_venda === 3 ? 5 : qVenda === 2 ? diasVendTotal : 0;
                            return <TableCell className="text-sm">{f._showQ2 && f.quinzena2_inicio && f.quinzena2_fim ? calcAdjustedPeriodo(f.quinzena2_inicio, f.quinzena2_fim, vendP2) : "—"}</TableCell>;
                          })()}
                          <TableCell>{(() => {
                            if (!f.vender_dias || !f.dias_vendidos) return <span className="text-muted-foreground text-xs">—</span>;
                            if (f.quinzena_venda === 3) {
                              const totalSplit = (f._showQ1 ? 5 : 0) + (f._showQ2 ? 5 : 0);
                              return <Badge variant="outline" className="text-xs">{totalSplit} dias ({f._showQ1 && f._showQ2 ? "5 no 1º + 5 no 2º" : f._showQ1 ? "1º período" : "2º período"})</Badge>;
                            }
                            const total = Math.min(f.dias_vendidos, 10);
                            const qv = resolveQuinzenaVenda(f);
                            const vendaVisivel = (qv === 1 && f._showQ1) || (qv === 2 && f._showQ2);
                            if (!vendaVisivel) return <span className="text-muted-foreground text-xs">—</span>;
                            return <Badge variant="outline" className="text-xs">{total} dias ({qv}º período)</Badge>;
                          })()}</TableCell>
                          <TableCell className="text-center">
                            {(() => {
                              const isQ1Sent = !!f.enviado_contador_q1;
                              const isQ2Sent = !!f.enviado_contador_q2;
                              const hasQ2 = !!f.quinzena2_inicio;
                              const isFullySent = hasQ2 ? (isQ1Sent && isQ2Sent) : isQ1Sent;
                              const isPartiallySent = !isFullySent && (isQ1Sent || isQ2Sent);

                              return (
                                <div className="flex flex-col items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className={`gap-1 ${isFullySent ? "text-green-600 hover:text-green-700" : isPartiallySent ? "text-yellow-600 hover:text-yellow-700" : "text-muted-foreground hover:text-primary"}`}
                                    title={isFullySent ? `Todos os períodos enviados${f.enviado_contador_em ? ` em ${formatDate(f.enviado_contador_em)}` : ""}` : isPartiallySent ? "Envio parcial — clique para gerenciar" : "Marcar como enviado ao contador"}
                                    onClick={() => {
                                      setContadorConfirmId(f.id);
                                      setContadorQ1Checked(isQ1Sent);
                                      setContadorQ2Checked(isQ2Sent);
                                      setContadorMotivo("");
                                    }}
                                  >
                                    {isFullySent ? <CheckCircle2 className="h-4 w-4" /> : isPartiallySent ? <Clock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                                    <span className="text-xs">{isFullySent ? "Enviado" : isPartiallySent ? "Parcial" : "Pendente"}</span>
                                  </Button>
                                  <div className="flex gap-1">
                                    <Badge variant="outline" className={`text-[10px] px-1 py-0 ${isQ1Sent ? "bg-green-500/10 text-green-600 border-green-500/20" : "bg-yellow-500/10 text-yellow-600 border-yellow-500/20"}`}>
                                      1ª {isQ1Sent ? "✓" : "○"}
                                    </Badge>
                                    {hasQ2 ? (
                                      <Badge variant="outline" className={`text-[10px] px-1 py-0 ${isQ2Sent ? "bg-green-500/10 text-green-600 border-green-500/20" : "bg-yellow-500/10 text-yellow-600 border-yellow-500/20"}`}>
                                        2ª {isQ2Sent ? "✓" : "○"}
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-[10px] px-1 py-0 text-muted-foreground">
                                        2ª —
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                          </TableCell>
                            </TableRow>
                          );
                        }
                        return rows;
                      })()}
                    </TableBody>
                  </Table>
                  <TablePagination
                    currentPage={contadorFilteredPagination.currentPage}
                    totalPages={contadorFilteredPagination.totalPages}
                    itemsPerPage={contadorPerPage}
                    onPageChange={contadorFilteredPagination.setCurrentPage}
                    onItemsPerPageChange={(v) => { setContadorPerPage(v); contadorFilteredPagination.setCurrentPage(1); }}
                    totalItems={contadorDataFiltered.length}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ========== DIALOGS ========== */}
      <FeriasDialog open={dialogOpen} onOpenChange={setDialogOpen} ferias={selectedFerias} anoReferencia={parseInt(anoFilter)} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] }); queryClient.invalidateQueries({ queryKey: ["ferias-gozo-periodos-table"] }); queryClient.invalidateQueries({ queryKey: ["ferias-colaboradores-com-ferias"] }); setSelectedFerias(null); setDialogOpen(false); }} />
      <FeriasViewDialog open={viewDialogOpen} onOpenChange={setViewDialogOpen} ferias={selectedFerias} />
      <GeradorFeriasDialog open={geradorDialogOpen} onOpenChange={setGeradorDialogOpen} anoReferencia={parseInt(anoFilter)} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] }); queryClient.invalidateQueries({ queryKey: ["ferias-formularios"] }); }} />
      <AntecipacaoFeriasDialog open={antecipacaoDialogOpen} onOpenChange={setAntecipacaoDialogOpen} />
      <ReducaoFeriasDialog open={reducaoDialogOpen} onOpenChange={setReducaoDialogOpen} ferias={reducaoFerias} colaboradorNome={reducaoFerias?.colaborador?.nome || ""} onSuccess={() => queryClient.invalidateQueries({ queryKey: ["ferias-ferias"] })} />
      <FormularioAnualDialog open={formDialogOpen} onOpenChange={setFormDialogOpen} formulario={selectedFormulario} anoReferencia={parseInt(formAnoFilter)} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["ferias-formularios"] }); queryClient.invalidateQueries({ queryKey: ["ferias-colaboradores-com-formulario"] }); setFormDialogOpen(false); }} />
      <FormularioAnualViewDialog open={formViewDialogOpen} onOpenChange={setFormViewDialogOpen} formulario={selectedFormulario} />

      {premiacaoFerias && (
        <PremiacaoDialog
          open={premiacaoDialogOpen}
          onOpenChange={(o) => { setPremiacaoDialogOpen(o); if (!o) setPremiacaoEditing(null); }}
          ferias={premiacaoFerias as any}
          gozoPeriodos={gozoPeriodosByFeriasId[premiacaoFerias.id] || []}
          existingPremiacoes={premiacoesByFeriasId[premiacaoFerias.id] || []}
          editing={premiacaoEditing}
        />
      )}

      {/* Confirm dialog for managing enviado_contador */}
      {(() => {
        const confirmFerias = contadorConfirmId ? contadorDataFiltered.find(f => f.id === contadorConfirmId) || ferias.find(f => f.id === contadorConfirmId) : null;
        const hasQ2 = !!confirmFerias?.quinzena2_inicio;

        const handleConfirm = () => {
          if (!contadorConfirmId) return;
          if (!confirmFerias) return;
          const q1Antes = !!confirmFerias.enviado_contador_q1;
          const q2Antes = !!confirmFerias.enviado_contador_q2;
          const houveReversao = (q1Antes && !contadorQ1Checked) || (q2Antes && !contadorQ2Checked);
          if (houveReversao && contadorMotivo.trim().length < 10) {
            toast.error("Informe o motivo da reversão (mínimo 10 caracteres)");
            return;
          }
          toggleEnviadoContadorMutation.mutate({
            id: contadorConfirmId,
            q1: contadorQ1Checked,
            q2: contadorQ2Checked,
            motivo: houveReversao ? contadorMotivo.trim() : undefined,
            q1Antes,
            q2Antes,
          });
        };

        const hasChanges = confirmFerias
          ? contadorQ1Checked !== !!confirmFerias.enviado_contador_q1 || contadorQ2Checked !== !!confirmFerias.enviado_contador_q2
          : false;
        const houveReversaoUI = confirmFerias
          ? (!!confirmFerias.enviado_contador_q1 && !contadorQ1Checked) || (!!confirmFerias.enviado_contador_q2 && !contadorQ2Checked)
          : false;
        const motivoOK = !houveReversaoUI || contadorMotivo.trim().length >= 10;

        return (
          <Dialog open={!!contadorConfirmId} onOpenChange={(open) => { if (!open) { setContadorConfirmId(null); setContadorMotivo(""); } }}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Gerenciar envio ao contador</DialogTitle>
                <DialogDescription>
                  {confirmFerias?.colaborador?.nome && (
                    <span className="font-medium text-foreground">{confirmFerias.colaborador.nome}</span>
                  )}
                  {confirmFerias?.periodo_aquisitivo_inicio && confirmFerias?.periodo_aquisitivo_fim && (
                    <span className="block text-xs mt-1">
                      Período aquisitivo: {formatDate(confirmFerias.periodo_aquisitivo_inicio)} a {formatDate(confirmFerias.periodo_aquisitivo_fim)}
                    </span>
                  )}
                  <span className="block mt-2">Marque os períodos já encaminhados ao contador:</span>
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="flex items-start space-x-3 p-3 rounded-md border">
                  <Checkbox
                    id="periodo-q1"
                    checked={contadorQ1Checked}
                    onCheckedChange={(v) => setContadorQ1Checked(!!v)}
                  />
                  <div className="flex flex-col">
                    <Label htmlFor="periodo-q1" className="font-medium cursor-pointer">1ª Quinzena</Label>
                    <span className="text-xs text-muted-foreground">{confirmFerias ? formatPeriodo(confirmFerias.quinzena1_inicio, confirmFerias.quinzena1_fim) : ""}</span>
                  </div>
                </div>
                {hasQ2 && (
                  <div className="flex items-start space-x-3 p-3 rounded-md border">
                    <Checkbox
                      id="periodo-q2"
                      checked={contadorQ2Checked}
                      onCheckedChange={(v) => setContadorQ2Checked(!!v)}
                    />
                    <div className="flex flex-col">
                      <Label htmlFor="periodo-q2" className="font-medium cursor-pointer">2ª Quinzena</Label>
                      <span className="text-xs text-muted-foreground">{confirmFerias?.quinzena2_inicio && confirmFerias?.quinzena2_fim ? formatPeriodo(confirmFerias.quinzena2_inicio, confirmFerias.quinzena2_fim) : ""}</span>
                    </div>
                  </div>
                )}
              </div>
              {houveReversaoUI && (
                <Alert variant="destructive" className="mt-2">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="space-y-2">
                    <p className="text-sm font-medium">
                      Você está revertendo um envio já registrado ao contador.
                    </p>
                    <p className="text-xs">
                      Informe o motivo — a reversão fica registrada na auditoria com seu usuário e data.
                    </p>
                    <Textarea
                      placeholder="Motivo da reversão (mín. 10 caracteres). Ex.: envio incorreto, dados divergentes, cancelamento pelo contador…"
                      value={contadorMotivo}
                      onChange={(e) => setContadorMotivo(e.target.value)}
                      rows={3}
                      className="bg-background text-foreground"
                    />
                    <p className="text-[10px] text-muted-foreground">{contadorMotivo.trim().length}/10 caracteres mínimos</p>
                  </AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => { setContadorConfirmId(null); setContadorMotivo(""); }}>Cancelar</Button>
                <Button onClick={handleConfirm} disabled={toggleEnviadoContadorMutation.isPending || !hasChanges || !motivoOK}>
                  {toggleEnviadoContadorMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Salvar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
}
