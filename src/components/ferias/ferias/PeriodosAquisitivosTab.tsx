import { useFeriasAntecipacoes, useFeriasRetornos } from "@/hooks/ferias/useFeriasAntecipacoes";
import { saldoComAntecipacoes, totalAntecipado } from "@/lib/feriasAntecipacoes";
import { diasGozoSeparados, statusSaldoZerado } from "@/lib/feriasGozoProgramado";
import { useState, useMemo, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import jsPDF from "jspdf";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Search, Loader2, ArrowUpDown, CheckCircle2, Clock, AlertTriangle, XCircle, Undo2, CheckCheck, Printer, ChevronDown, Timer, CalendarClock } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { format, parseISO, addYears, differenceInDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { usePagination } from "@/hooks/usePagination";
import { TablePagination } from "@/components/vendas/TableControls";
import { normalizeText } from "@/lib/textUtils";
import { toast } from "@/hooks/use-toast";
import { QuitarPeriodoDialog } from "./QuitarPeriodoDialog";
import { podeQuitarPeriodo } from "./quitacaoPeriodo";

// ========== Types ==========

interface PeriodoAquisitivo {
  colaboradorId: string;
  colaboradorNome: string;
  setorNome: string;
  setorId: string;
  dataAdmissao: string;
  periodoInicio: string;
  periodoFim: string;
  concessivoInicio: string;
  concessivoFim: string;
  diasDireito: number;
  diasGozados: number;
  /** Férias já agendadas que ainda não começaram: reservam o saldo, mas não foram gozadas. */
  diasProgramados: number;
  diasVendidos: number;
  diasQuitados: number;
  diasAntecipados: number;
  diasReservados: number;
  saldo: number;
  status: "quitado" | "programado" | "parcial" | "pendente" | "a_vencer" | "vencido";
  quitacaoManualId?: string;
}

// ========== Helpers ==========


function buildPeriodosAquisitivos(
  colaboradores: any[],
  feriasRecords: any[],
  gozoPeriodos: any[],
  quitacoes: any[],
  today: Date,
  antecipacoes: Array<{colaborador_id: string; periodo_inicio: string; dias: number; status: string}>,
  retornos: Array<{dias: number; status: string; ferias: {colaborador_id: string; periodo_aquisitivo_inicio: string | null} | null}>,
): PeriodoAquisitivo[] {
  const result: PeriodoAquisitivo[] = [];

  const gozoMap: Record<string, any[]> = {};
  for (const p of gozoPeriodos) {
    if (!gozoMap[p.ferias_id]) gozoMap[p.ferias_id] = [];
    gozoMap[p.ferias_id].push(p);
  }

  const quitMap: Record<string, any> = {};
  for (const q of quitacoes) {
    quitMap[`${q.colaborador_id}-${q.periodo_inicio}`] = q;
  }

  const hojeStr = format(today, "yyyy-MM-dd");

  for (const colab of colaboradores) {
    const admissao = parseISO(colab.data_admissao);
    const anosDesde = Math.floor(differenceInDays(today, admissao) / 365);
    const maxPeriodos = Math.max(anosDesde + 1, 1);

    for (let i = 0; i < maxPeriodos; i++) {
      const periodoInicio = addYears(admissao, i);
      const periodoFim = addYears(admissao, i + 1);
      const concessivoInicio = periodoFim;
      const concessivoFim = addYears(periodoFim, 1);

      if (periodoInicio > today) continue;

      const periodoInicioStr = format(periodoInicio, "yyyy-MM-dd");
      const periodoFimStr = format(periodoFim, "yyyy-MM-dd");

      const colabFerias = feriasRecords.filter(f => {
        if (f.colaborador_id !== colab.id) return false;
        if (f.status === "cancelada") return false;
        if (f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim) {
          return f.periodo_aquisitivo_inicio === periodoInicioStr && f.periodo_aquisitivo_fim === periodoFimStr;
        }
        const q1 = f.quinzena1_inicio;
        return q1 >= periodoInicioStr && q1 < format(concessivoFim, "yyyy-MM-dd");
      });

      let diasGozados = 0;
      let diasProgramados = 0;
      let diasVendidos = 0;

      for (const f of colabFerias) {
        const gozo = diasGozoSeparados(f, gozoMap[f.id] || [], hojeStr);
        diasGozados += gozo.gozados;
        diasProgramados += gozo.programados;
        diasVendidos += f.dias_vendidos || 0;
      }

      const quitacao = quitMap[`${colab.id}-${periodoInicioStr}`];
      const diasQuitados = quitacao?.dias_quitados || 0;

      const diasAntecipados = totalAntecipado(antecipacoes, colab.id, periodoInicioStr);
      const diasReservados = retornos.filter(r => r.status === "ativo" && r.ferias?.colaborador_id === colab.id && r.ferias?.periodo_aquisitivo_inicio === periodoInicioStr).reduce((s, r) => s + r.dias, 0);
      const saldo = saldoComAntecipacoes(30, diasGozados + diasProgramados, diasVendidos, diasQuitados, diasAntecipados + diasReservados);

      const diasParaVencer = differenceInDays(concessivoFim, today);

      let status: PeriodoAquisitivo["status"];
      if (saldo <= 0) {
        status = statusSaldoZerado(diasProgramados);
      } else if (concessivoFim <= today && saldo > 0) {
        status = "vencido";
      } else if (diasParaVencer <= 60 && diasParaVencer > 0 && saldo > 0 && (diasGozados === 0 && diasProgramados === 0 && diasVendidos === 0 && diasQuitados === 0)) {
        status = "a_vencer";
      } else if (diasParaVencer <= 60 && diasParaVencer > 0 && saldo > 0) {
        // parcial but about to expire — still a_vencer
        status = "a_vencer";
      } else if (diasGozados > 0 || diasProgramados > 0 || diasVendidos > 0 || diasQuitados > 0 || diasAntecipados > 0) {
        status = "parcial";
      } else {
        status = "pendente";
      }

      result.push({
        colaboradorId: colab.id,
        colaboradorNome: colab.nome,
        setorNome: colab.setor_titular?.nome || "—",
        setorId: colab.setor_titular?.id || "",
        dataAdmissao: colab.data_admissao,
        periodoInicio: periodoInicioStr,
        periodoFim: periodoFimStr,
        concessivoInicio: format(concessivoInicio, "yyyy-MM-dd"),
        concessivoFim: format(concessivoFim, "yyyy-MM-dd"),
        diasDireito: 30,
        diasGozados: Math.min(diasGozados, 30),
        diasProgramados: Math.min(diasProgramados, 30),
        diasVendidos: Math.min(diasVendidos, 30),
        diasQuitados,
        diasAntecipados,
        diasReservados,
        saldo: Math.max(saldo, 0),
        status,
        quitacaoManualId: quitacao?.id,
      });
    }
  }

  return result;
}

const statusConfig: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  quitado: { label: "Quitado", color: "bg-green-500/10 text-green-600 border-green-500/20", icon: <CheckCircle2 className="h-3 w-3" /> },
  programado: { label: "Programado", color: "bg-purple-500/10 text-purple-600 border-purple-500/20", icon: <CalendarClock className="h-3 w-3" /> },
  parcial: { label: "Parcial", color: "bg-blue-500/10 text-blue-600 border-blue-500/20", icon: <Clock className="h-3 w-3" /> },
  pendente: { label: "Pendente", color: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20", icon: <AlertTriangle className="h-3 w-3" /> },
  a_vencer: { label: "A Vencer", color: "bg-orange-500/10 text-orange-600 border-orange-500/20", icon: <Timer className="h-3 w-3" /> },
  vencido: { label: "Vencido", color: "bg-destructive/10 text-destructive border-destructive/20", icon: <XCircle className="h-3 w-3" /> },
};

// ========== Component ==========

export function PeriodosAquisitivosTab() {
  const { data: antecipacoes = [] } = useFeriasAntecipacoes();
  const { data: retornos = [] } = useFeriasRetornos();
  const today = new Date();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [setorFilter, setSetorFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [perPage, setPerPage] = useState(25);
  const [sortField, setSortField] = useState<"nome" | "periodo" | "saldo" | "status">("nome");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [quitarDialogOpen, setQuitarDialogOpen] = useState(false);
  const [quitarTarget, setQuitarTarget] = useState<PeriodoAquisitivo[]>([]);
  const [subTab, setSubTab] = useState<"pendentes" | "quitados">("pendentes");

  const { data: colaboradores = [], isLoading: loadingColabs } = useQuery({
    queryKey: ["periodos-aquisitivos-colabs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_colaboradores")
        .select("id, nome, data_admissao, setor_titular:ferias_setores!setor_titular_id (id, nome)")
        .eq("status", "ativo")
        .order("nome");
      if (error) throw error;
      return data || [];
    },
  });

  const { data: feriasRecords = [], isLoading: loadingFerias } = useQuery({
    queryKey: ["periodos-aquisitivos-ferias"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_ferias")
        .select("id, colaborador_id, quinzena1_inicio, quinzena1_fim, quinzena2_inicio, quinzena2_fim, dias_vendidos, dias_vendidos_q1, dias_vendidos_q2, vender_dias, q2_cancelado, periodo_unico, status, periodo_aquisitivo_inicio, periodo_aquisitivo_fim, gozo_diferente, gozo_quinzena1_inicio, gozo_quinzena1_fim, gozo_quinzena2_inicio, gozo_quinzena2_fim")
        .neq("status", "cancelada")
        .range(0, 5000);
      if (error) throw error;
      return data || [];
    },
  });

  const feriasIds = useMemo(() => feriasRecords.map(f => f.id), [feriasRecords]);

  const { data: gozoPeriodos = [] } = useQuery({
    queryKey: ["periodos-aquisitivos-gozo", feriasIds],
    queryFn: async () => {
      if (feriasIds.length === 0) return [];
      const { data, error } = await supabase
        .from("ferias_gozo_periodos" as any)
        .select("id, ferias_id, tipo, numero, dias, data_inicio, data_fim, referencia_periodo")
        .in("ferias_id", feriasIds);
      if (error) throw error;
      return (data as any[]) || [];
    },
    enabled: feriasIds.length > 0,
  });

  const { data: quitacoes = [] } = useQuery({
    queryKey: ["periodos-aquisitivos-quitacoes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_periodos_quitados" as any)
        .select("id, colaborador_id, periodo_inicio, periodo_fim, dias_quitados, observacoes");
      if (error) throw error;
      return (data as any[]) || [];
    },
  });

  const { data: setores = [] } = useQuery({
    queryKey: ["periodos-aquisitivos-setores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ferias_setores").select("id, nome").eq("is_active", true).order("nome");
      if (error) throw error;
      return data || [];
    },
  });

  const periodos = useMemo(() => {
    if (colaboradores.length === 0) return [];
    return buildPeriodosAquisitivos(colaboradores, feriasRecords, gozoPeriodos, quitacoes, today, antecipacoes, retornos);
  }, [colaboradores, feriasRecords, gozoPeriodos, quitacoes, antecipacoes, retornos]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    periodos.forEach(p => years.add(parseInt(p.periodoInicio.substring(0, 4))));
    return Array.from(years).sort((a, b) => b - a);
  }, [periodos]);

  const filtered = useMemo(() => {
    return periodos
      .filter(p => {
        const matchSearch = normalizeText(p.colaboradorNome).includes(normalizeText(searchTerm));
        const matchSetor = setorFilter === "all" || p.setorId === setorFilter;
        const matchStatus = statusFilter === "all" || p.status === statusFilter;
        const matchYear = yearFilter === "all" || p.periodoInicio.startsWith(yearFilter);
        const matchSubTab = subTab === "quitados"
          ? p.status === "quitado"
          : p.status !== "quitado";
        return matchSearch && matchSetor && matchStatus && matchYear && matchSubTab;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === "nome") cmp = a.colaboradorNome.localeCompare(b.colaboradorNome);
        else if (sortField === "periodo") cmp = a.periodoInicio.localeCompare(b.periodoInicio);
        else if (sortField === "saldo") cmp = a.saldo - b.saldo;
        else if (sortField === "status") {
          const order = { vencido: 0, a_vencer: 1, pendente: 2, parcial: 3, programado: 4, quitado: 5 };
          cmp = (order[a.status] || 0) - (order[b.status] || 0);
        }
        return sortDir === "asc" ? cmp : -cmp;
      });
  }, [periodos, searchTerm, setorFilter, statusFilter, yearFilter, sortField, sortDir, subTab]);

  // Group by year for collapsible sections
  const groupedByYear = useMemo(() => {
    if (yearFilter !== "all") return null; // No grouping when year filter is active
    const groups: Record<number, PeriodoAquisitivo[]> = {};
    filtered.forEach(p => {
      const year = parseInt(p.periodoInicio.substring(0, 4));
      if (!groups[year]) groups[year] = [];
      groups[year].push(p);
    });
    return Object.entries(groups)
      .map(([year, items]) => ({ year: parseInt(year), items }))
      .sort((a, b) => b.year - a.year);
  }, [filtered, yearFilter]);

  const pagination = usePagination(filtered, perPage);

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const formatDate = (d: string) => {
    try { return format(parseISO(d), "dd/MM/yyyy", { locale: ptBR }); } catch { return d; }
  };

  // Stats globais (independem da sub-aba) para que os cards reflitam o universo todo
  // após aplicar busca/setor/ano. Ignoram statusFilter para servir como atalhos.
  const globalScope = useMemo(() => {
    return periodos.filter(p => {
      const matchSearch = normalizeText(p.colaboradorNome).includes(normalizeText(searchTerm));
      const matchSetor = setorFilter === "all" || p.setorId === setorFilter;
      const matchYear = yearFilter === "all" || p.periodoInicio.startsWith(yearFilter);
      return matchSearch && matchSetor && matchYear;
    });
  }, [periodos, searchTerm, setorFilter, yearFilter]);

  const stats = useMemo(() => ({
    total: globalScope.length,
    quitado: globalScope.filter(p => p.status === "quitado").length,
    programado: globalScope.filter(p => p.status === "programado").length,
    parcial: globalScope.filter(p => p.status === "parcial").length,
    pendente: globalScope.filter(p => p.status === "pendente").length,
    a_vencer: globalScope.filter(p => p.status === "a_vencer").length,
    vencido: globalScope.filter(p => p.status === "vencido").length,
  }), [globalScope]);

  const handleStatCardClick = (target: "all" | "quitado" | "programado" | "parcial" | "pendente" | "a_vencer" | "vencido") => {
    if (target === "all") {
      setStatusFilter("all");
      setSubTab("pendentes");
      return;
    }
    if (target === "quitado") {
      setSubTab("quitados");
      setStatusFilter(statusFilter === "quitado" ? "all" : "quitado");
      return;
    }
    setSubTab("pendentes");
    setStatusFilter(statusFilter === target ? "all" : target);
  };

  const isLoading = loadingColabs || loadingFerias;

  // Quitação mutations
  const invalidateQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["periodos-aquisitivos-quitacoes"] });
    queryClient.invalidateQueries({ queryKey: ["ferias-dashboard-alertas"] });
  };

  const quitarMutation = useMutation({
    mutationFn: async ({ items, dias, obs }: { items: PeriodoAquisitivo[]; dias: number; obs: string }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const rows = items.map(p => ({
        colaborador_id: p.colaboradorId,
        periodo_inicio: p.periodoInicio,
        periodo_fim: p.periodoFim,
        dias_quitados: dias,
        observacoes: obs,
        created_by: user?.id,
      }));
      const { error } = await (supabase.from("ferias_periodos_quitados" as any) as any).upsert(rows, { onConflict: "colaborador_id,periodo_inicio" });
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      invalidateQueries();
      setSelected(new Set());
      setQuitarDialogOpen(false);
      toast({ title: `${vars.items.length} período(s) quitado(s) com sucesso` });
    },
    onError: (err: any) => {
      toast({ title: "Erro ao quitar", description: err.message, variant: "destructive" });
    },
  });

  const desfazerMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.from("ferias_periodos_quitados" as any) as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateQueries();
      toast({ title: "Quitação desfeita" });
    },
    onError: (err: any) => {
      toast({ title: "Erro ao desfazer", description: err.message, variant: "destructive" });
    },
  });

  // Selection helpers
  const periodoKey = (p: PeriodoAquisitivo) => `${p.colaboradorId}-${p.periodoInicio}`;
  const selectableItems = filtered.filter(podeQuitarPeriodo);

  const toggleSelect = (p: PeriodoAquisitivo) => {
    const key = periodoKey(p);
    const next = new Set(selected);
    if (next.has(key)) next.delete(key); else next.add(key);
    setSelected(next);
  };

  const toggleSelectAll = () => {
    if (selected.size === selectableItems.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(selectableItems.map(periodoKey)));
    }
  };

  const handleQuitarSelecionados = () => {
    const items = filtered.filter(p => selected.has(periodoKey(p)));
    if (items.length === 0) return;
    setQuitarTarget(items);
    setQuitarDialogOpen(true);
  };

  const handleQuitarTodosVencidos = () => {
    const vencidos = filtered.filter(p => p.status === "vencido");
    if (vencidos.length === 0) return;
    setQuitarTarget(vencidos);
    setQuitarDialogOpen(true);
  };

  const handleQuitarIndividual = (p: PeriodoAquisitivo) => {
    setQuitarTarget([p]);
    setQuitarDialogOpen(true);
  };

  const handleConfirmQuitar = (dias: number, obs: string) => {
    quitarMutation.mutate({ items: quitarTarget, dias, obs });
  };

  // PDF Export
  const generatePDF = useCallback(() => {
    const exportData = filtered.filter(p => p.status !== "quitado");
    if (exportData.length === 0) {
      toast({ title: "Nenhum período para exportar", description: "Todos estão quitados.", variant: "destructive" });
      return;
    }

    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const margin = 10;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(14);
    pdf.setFont("helvetica", "bold");
    pdf.text("RELATORIO DE PERIODOS AQUISITIVOS", pageWidth / 2, 12, { align: "center" });

    pdf.setFontSize(8);
    pdf.setFont("helvetica", "normal");
    const filterInfo = [
      yearFilter !== "all" ? `Ano: ${yearFilter}` : "Todos os anos",
      setorFilter !== "all" ? `Setor: ${setores.find(s => s.id === setorFilter)?.nome}` : "Todos os setores",
      statusFilter !== "all" ? `Status: ${statusConfig[statusFilter]?.label}` : "Pendentes, Programados, A Vencer e Vencidos",
    ].join(" | ");
    pdf.text(filterInfo, pageWidth / 2, 17, { align: "center" });

    let yPos = 23;
    const colWidths = [50, 25, 38, 38, 12, 12, 12, 12, 14, 14, 22];
    const headers = ["Colaborador", "Setor", "Per. Aquisitivo", "Per. Concessivo", "Dir.", "Goz.", "Prog.", "Vend.", "Antec.", "Saldo", "Status"];

    const drawHeader = () => {
      pdf.setFillColor(220, 220, 220);
      pdf.rect(margin, yPos - 4, pageWidth - margin * 2, 7, "F");
      pdf.setFontSize(7);
      pdf.setFont("helvetica", "bold");
      let xPos = margin;
      headers.forEach((h, i) => { pdf.text(h, xPos + 1, yPos); xPos += colWidths[i]; });
      yPos += 5;
      pdf.setFont("helvetica", "normal");
    };

    drawHeader();

    const statusOrder = ["a_vencer", "pendente", "vencido", "parcial", "programado"];
    const sorted = [...exportData].sort((a, b) => {
      const ia = statusOrder.indexOf(a.status);
      const ib = statusOrder.indexOf(b.status);
      if (ia !== ib) return ia - ib;
      return a.colaboradorNome.localeCompare(b.colaboradorNome);
    });

    pdf.setFontSize(6.5);
    sorted.forEach((p, idx) => {
      if (yPos > 190) {
        pdf.addPage();
        yPos = 12;
        drawHeader();
        pdf.setFontSize(6.5);
      }

      if (idx % 2 === 1) {
        pdf.setFillColor(245, 245, 245);
        pdf.rect(margin, yPos - 3.5, pageWidth - margin * 2, 5, "F");
      }

      let xPos = margin;
      pdf.text(p.colaboradorNome.substring(0, 30), xPos + 1, yPos);
      xPos += colWidths[0];
      pdf.text(p.setorNome.substring(0, 15), xPos + 1, yPos);
      xPos += colWidths[1];
      pdf.text(`${formatDate(p.periodoInicio)} a ${formatDate(p.periodoFim)}`, xPos + 1, yPos);
      xPos += colWidths[2];
      pdf.text(`${formatDate(p.concessivoInicio)} a ${formatDate(p.concessivoFim)}`, xPos + 1, yPos);
      xPos += colWidths[3];
      pdf.text("30", xPos + 1, yPos);
      xPos += colWidths[4];
      pdf.text(String(p.diasGozados + p.diasQuitados), xPos + 1, yPos);
      xPos += colWidths[5];
      pdf.text(String(p.diasProgramados), xPos + 1, yPos);
      xPos += colWidths[6];
      pdf.text(String(p.diasVendidos), xPos + 1, yPos);
      xPos += colWidths[7];
      pdf.text(String(p.diasAntecipados), xPos + 1, yPos);
      xPos += colWidths[8];
      pdf.text(String(p.saldo), xPos + 1, yPos);
      xPos += colWidths[9];
      pdf.text(statusConfig[p.status]?.label || p.status, xPos + 1, yPos);

      yPos += 5;
    });

    pdf.setFontSize(6);
    pdf.setTextColor(120, 120, 120);
    pdf.text(
      `Gerado em: ${format(new Date(), "dd/MM/yyyy 'as' HH:mm")} | Total: ${sorted.length} periodos`,
      pageWidth / 2, pdf.internal.pageSize.getHeight() - 5,
      { align: "center" }
    );

    pdf.save(`periodos-aquisitivos-${yearFilter !== "all" ? yearFilter : "todos"}.pdf`);
    toast({ title: "PDF exportado com sucesso!" });
  }, [filtered, yearFilter, setorFilter, statusFilter, setores]);

  // Render table rows
  const renderTableRows = (items: PeriodoAquisitivo[]) => {
    return items.map((p, idx) => {
      const st = statusConfig[p.status];
      const key = periodoKey(p);
      const isSelectable = podeQuitarPeriodo(p);
      const hasManualQuit = !!p.quitacaoManualId;

      return (
        <TableRow key={`${key}-${idx}`}>
          <TableCell>
            {isSelectable ? (
              <Checkbox
                checked={selected.has(key)}
                onCheckedChange={() => toggleSelect(p)}
              />
            ) : null}
          </TableCell>
          <TableCell className="font-medium">{p.colaboradorNome}</TableCell>
          <TableCell className="whitespace-nowrap">
            <Badge variant="outline" className={`${st.color} gap-1`}>
              {st.icon}{st.label}
            </Badge>
            {hasManualQuit && (
              <span className="text-xs text-muted-foreground ml-1">(manual)</span>
            )}
          </TableCell>
          <TableCell>{p.setorNome}</TableCell>
          <TableCell className="text-sm">{formatDate(p.periodoInicio)} a {formatDate(p.periodoFim)}</TableCell>
          <TableCell className="text-sm">{formatDate(p.concessivoInicio)} a {formatDate(p.concessivoFim)}</TableCell>
          <TableCell className="text-center font-medium">{p.diasDireito}</TableCell>
          <TableCell className="text-center">
            {(p.diasGozados > 0 || p.diasQuitados > 0) ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    {p.diasGozados + p.diasQuitados}
                    {hasManualQuit && <span className="text-xs text-muted-foreground ml-0.5">*</span>}
                  </TooltipTrigger>
                  <TooltipContent>
                    {p.diasGozados > 0 && <div>Sistema: {p.diasGozados} dias</div>}
                    {p.diasQuitados > 0 && <div>Quitação manual: {p.diasQuitados} dias</div>}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : "—"}
          </TableCell>
          <TableCell className="text-center">{p.diasProgramados > 0 ? p.diasProgramados : "—"}</TableCell>
          <TableCell className="text-center">{p.diasVendidos > 0 ? p.diasVendidos : "—"}</TableCell>
          <TableCell className="text-center">{p.diasAntecipados || "—"}</TableCell>
          <TableCell className="text-center font-bold">{p.saldo}{p.diasReservados > 0 && <p className="text-xs font-normal text-muted-foreground">{p.diasReservados}d reservados como crédito</p>}</TableCell>
          <TableCell className="text-center">
            {hasManualQuit ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0"
                      onClick={() => desfazerMutation.mutate(p.quitacaoManualId!)}
                      disabled={desfazerMutation.isPending}
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Desfazer quitação manual</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : isSelectable ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => handleQuitarIndividual(p)}
              >
                Quitar
              </Button>
            ) : null}
          </TableCell>
        </TableRow>
      );
    });
  };

  const tableHeader = (
    <TableHeader>
      <TableRow>
        <TableHead className="w-10">
          <Checkbox
            checked={selectableItems.length > 0 && selected.size === selectableItems.length}
            onCheckedChange={toggleSelectAll}
          />
        </TableHead>
        <TableHead className="cursor-pointer select-none" onClick={() => handleSort("nome")}>
          Colaborador <ArrowUpDown className="inline h-3 w-3 ml-1" />
        </TableHead>
        <TableHead className="cursor-pointer select-none" onClick={() => handleSort("status")}>
          Status <ArrowUpDown className="inline h-3 w-3 ml-1" />
        </TableHead>
        <TableHead>Setor</TableHead>
        <TableHead className="cursor-pointer select-none" onClick={() => handleSort("periodo")}>
          Período Aquisitivo <ArrowUpDown className="inline h-3 w-3 ml-1" />
        </TableHead>
        <TableHead>Período Concessivo</TableHead>
        <TableHead className="text-center">Direito</TableHead>
        <TableHead className="text-center">Gozados</TableHead>
        <TableHead className="text-center">Programados</TableHead>
        <TableHead className="text-center">Vendidos</TableHead>
        <TableHead className="text-center">Antecipados</TableHead>
        <TableHead className="text-center cursor-pointer select-none" onClick={() => handleSort("saldo")}>
          Saldo <ArrowUpDown className="inline h-3 w-3 ml-1" />
        </TableHead>
        <TableHead className="text-center">Ações</TableHead>
      </TableRow>
    </TableHeader>
  );

  return (
    <div className="space-y-6">
      {/* Stats — clicáveis: aplicam filtro de status e mudam a sub-aba */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-4">
        <button type="button" onClick={() => handleStatCardClick("all")} className="text-left">
          <Card className={cn("transition-all hover:shadow-md hover:border-primary/40", statusFilter === "all" && "ring-2 ring-primary/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-muted-foreground">Total</div>
              <div className="text-2xl font-bold">{stats.total}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("quitado")} className="text-left">
          <Card className={cn("border-green-500/20 transition-all hover:shadow-md hover:border-green-500/60", subTab === "quitados" && "ring-2 ring-green-500/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-green-600">Quitados</div>
              <div className="text-2xl font-bold text-green-600">{stats.quitado}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("programado")} className="text-left">
          <Card className={cn("border-purple-500/20 transition-all hover:shadow-md hover:border-purple-500/60", statusFilter === "programado" && "ring-2 ring-purple-500/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-purple-600">Programados</div>
              <div className="text-2xl font-bold text-purple-600">{stats.programado}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("parcial")} className="text-left">
          <Card className={cn("border-blue-500/20 transition-all hover:shadow-md hover:border-blue-500/60", statusFilter === "parcial" && "ring-2 ring-blue-500/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-blue-600">Parciais</div>
              <div className="text-2xl font-bold text-blue-600">{stats.parcial}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("pendente")} className="text-left">
          <Card className={cn("border-yellow-500/20 transition-all hover:shadow-md hover:border-yellow-500/60", statusFilter === "pendente" && "ring-2 ring-yellow-500/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-yellow-600">Pendentes</div>
              <div className="text-2xl font-bold text-yellow-600">{stats.pendente}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("a_vencer")} className="text-left">
          <Card className={cn("border-orange-500/20 transition-all hover:shadow-md hover:border-orange-500/60", statusFilter === "a_vencer" && "ring-2 ring-orange-500/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-orange-600">A Vencer</div>
              <div className="text-2xl font-bold text-orange-600">{stats.a_vencer}</div>
            </CardContent>
          </Card>
        </button>
        <button type="button" onClick={() => handleStatCardClick("vencido")} className="text-left">
          <Card className={cn("border-destructive/20 transition-all hover:shadow-md hover:border-destructive/60", statusFilter === "vencido" && "ring-2 ring-destructive/40")}>
            <CardContent className="pt-4 pb-4">
              <div className="text-sm font-medium text-destructive">Vencidos</div>
              <div className="text-2xl font-bold text-destructive">{stats.vencido}</div>
            </CardContent>
          </Card>
        </button>
      </div>

      {/* Sub-abas: Pendentes (default) | Quitados */}
      <Tabs value={subTab} onValueChange={(v) => { setSubTab(v as "pendentes" | "quitados"); setStatusFilter("all"); setSelected(new Set()); }}>
        <TabsList className="grid w-full grid-cols-2 sm:w-[400px]">
          <TabsTrigger value="pendentes" className="gap-2">
            <Clock className="h-4 w-4" />
            Pendentes
            <Badge variant="secondary" className="ml-1">{stats.pendente + stats.a_vencer + stats.parcial + stats.vencido + stats.programado}</Badge>
          </TabsTrigger>
          <TabsTrigger value="quitados" className="gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Quitados
            <Badge variant="secondary" className="ml-1">{stats.quitado}</Badge>
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">Programado</strong>: as férias já estão agendadas e reservam o saldo, mas ainda não começaram — por isso os dias aparecem em “Programados”, não em “Gozados”. O período só passa para <strong className="text-foreground">Quitado</strong> quando as férias começam ou quando há quitação manual.
      </p>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar colaborador..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="pl-10" />
            </div>
            <Select value={setorFilter} onValueChange={setSetorFilter}>
              <SelectTrigger><SelectValue placeholder="Setor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os setores</SelectItem>
                {setores.map(s => <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                {subTab === "quitados" ? (
                  <SelectItem value="quitado">Quitado</SelectItem>
                ) : (
                  <>
                    <SelectItem value="programado">Programado</SelectItem>
                    <SelectItem value="parcial">Parcial</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                    <SelectItem value="a_vencer">A Vencer</SelectItem>
                    <SelectItem value="vencido">Vencido</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger><SelectValue placeholder="Ano" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os anos</SelectItem>
                {yearOptions.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" className="gap-2" onClick={generatePDF}>
              <Printer className="h-4 w-4" />
              Exportar PDF
            </Button>
          </div>

          {/* Batch actions */}
          <div className="flex flex-wrap gap-2 mt-4">
            {selected.size > 0 && (
              <Button size="sm" onClick={handleQuitarSelecionados}>
                <CheckCheck className="h-4 w-4 mr-1" />
                Quitar {selected.size} selecionado(s)
              </Button>
            )}
            {stats.vencido > 0 && (
              <Button size="sm" variant="outline" onClick={handleQuitarTodosVencidos}>
                <CheckCheck className="h-4 w-4 mr-1" />
                Quitar todos vencidos ({stats.vencido})
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <AlertTriangle className="h-12 w-12 mb-4 opacity-50" />
              <p>Nenhum período aquisitivo encontrado</p>
            </div>
          ) : groupedByYear ? (
            // Collapsible year sections when no year filter
            <div className="divide-y">
              {groupedByYear.map(group => (
                <Collapsible key={group.year} defaultOpen={subTab === "pendentes" && group.year >= today.getFullYear() - 1}>
                  <CollapsibleTrigger className="flex items-center justify-between w-full px-4 py-3 hover:bg-muted/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <ChevronDown className="h-4 w-4 transition-transform [&[data-state=open]]:rotate-180" />
                      <span className="font-semibold text-lg">{group.year}</span>
                      <Badge variant="secondary">{group.items.length} períodos</Badge>
                      {group.items.filter(p => p.status === "vencido").length > 0 && (
                        <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20">
                          {group.items.filter(p => p.status === "vencido").length} vencidos
                        </Badge>
                      )}
                      {group.items.filter(p => p.status === "a_vencer").length > 0 && (
                        <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/20">
                          {group.items.filter(p => p.status === "a_vencer").length} a vencer
                        </Badge>
                      )}
                    </div>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="overflow-x-auto">
                      <Table className="[&_td]:px-2 [&_th]:px-2">
                        {tableHeader}
                        <TableBody>
                          {renderTableRows(group.items)}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              ))}
            </div>
          ) : (
            // Simple paginated table when year filter is active
            <div className="overflow-x-auto">
              <Table className="[&_td]:px-2 [&_th]:px-2">
                {tableHeader}
                <TableBody>
                  {renderTableRows(pagination.paginatedItems)}
                </TableBody>
              </Table>
              <TablePagination
                currentPage={pagination.currentPage}
                totalPages={pagination.totalPages}
                itemsPerPage={perPage}
                onPageChange={pagination.setCurrentPage}
                onItemsPerPageChange={(v) => { setPerPage(v); pagination.setCurrentPage(1); }}
                totalItems={filtered.length}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quitar Dialog */}
      <QuitarPeriodoDialog
        open={quitarDialogOpen}
        onOpenChange={setQuitarDialogOpen}
        periodos={quitarTarget}
        onConfirm={handleConfirmQuitar}
        isLoading={quitarMutation.isPending}
      />
    </div>
  );
}
