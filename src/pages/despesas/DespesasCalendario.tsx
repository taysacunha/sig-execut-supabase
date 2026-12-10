import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ComboboxSelect } from "@/components/ui/combobox-select";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus, Pencil, Trash2, ShieldAlert, DollarSign, AlertTriangle,
  CheckCircle2, XCircle, Download, Ban, Repeat, RotateCcw, ShieldCheck, FileText, FilterX,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDespesasPermissions } from "@/hooks/useDespesasPermissions";
import {
  Lancamento, LancamentoFiltros, LancamentoStatus, LancamentoTipo,
  useCancelLancamento, useDeleteLancamento, useDespesasLookups, useLancamentos,
  useSetLancamentoStatus, useEstornarLancamento,
} from "@/hooks/useDespesasLancamentos";
import { LancamentoDialog } from "@/components/despesas/LancamentoDialog";
import { PagamentoDialog } from "@/components/despesas/PagamentoDialog";
import { Textarea } from "@/components/ui/textarea";
import { useDespesasValues } from "@/contexts/DespesasValuesContext";
import { COLUNAS_RELATORIO, gerarRelatorioPdf, linhasRelatorio } from "@/lib/despesasRelatorioPdf";
import {
  chaveParDuplicidade, useDuplicidadesRevisoes, useMarcarNaoDuplicidade,
} from "@/hooks/useDespesasDuplicidadesRevisoes";
import { neutralizarFormulaCsv } from "@/lib/csvSeguro";

const STATUS_META: Record<LancamentoStatus, { label: string; variant: any; icon: any }> = {
  a_vencer: { label: "A vencer", variant: "secondary", icon: DollarSign },
  vencido: { label: "Vencido", variant: "destructive", icon: AlertTriangle },
  pago_parcial: { label: "Pago parcial", variant: "outline", icon: DollarSign },
  pago: { label: "Pago", variant: "default", icon: CheckCircle2 },
  cancelado: { label: "Cancelado", variant: "outline", icon: XCircle },
  quitado: { label: "Quitado", variant: "default", icon: CheckCircle2 },
  gimob: { label: "GIMOB", variant: "secondary", icon: CheckCircle2 },
};

function fmtBRLRaw(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function useFmtBRL() {
  const { showValues } = useDespesasValues();
  return (v: number | string | null | undefined) => {
    if (v === null || v === undefined || v === "") return "—";
    const n = typeof v === "string" ? Number(v) : v;
    if (!Number.isFinite(n)) return "—";
    return showValues ? fmtBRLRaw(v) : "R$ ******";
  };
}
function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function exportarCsv(rows: Lancamento[]) {
  const header = [
    "Tipo", "Descrição", "Documento", "Pessoa", "Centro de custo", "Categoria",
    "Competência", "Vencimento", "Valor total", "Valor pago", "Status",
  ];
  const linhas = rows.map((r) => [
    r.tipo === "a_pagar" ? "A pagar" : "A receber",
    r.descricao,
    r.documento_numero ?? "",
    r.pessoa?.nome ?? "",
    r.centro_custo?.nome ?? "",
    r.categoria?.nome ?? "",
    fmtDate(r.data_competencia),
    fmtDate(r.data_vencimento),
    Number(r.valor_total).toFixed(2).replace(".", ","),
    Number(r.valor_pago).toFixed(2).replace(".", ","),
    STATUS_META[r.status].label,
  ]);
  const csv = [header, ...linhas]
    .map((row) => row.map((c) => `"${neutralizarFormulaCsv(c).replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `despesas-calendario-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DespesasCalendario() {
  const { podeVer, podeEditar, podeExcluir } = useDespesasPermissions();
  const fmtBRL = useFmtBRL();
  const canEdit = podeEditar("calendario");
  const canDelete = podeExcluir("calendario");

  const [searchParams, setSearchParams] = useSearchParams();
  const serieParam = searchParams.get("serie") ?? undefined;

  const hoje = new Date();
  const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
    .toISOString().slice(0, 10);
  const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)
    .toISOString().slice(0, 10);

  const [filtros, setFiltros] = useState<LancamentoFiltros>({
    tipo: "todos",
    status: "todos",
    dataInicio: serieParam ? undefined : primeiroDia,
    dataFim: serieParam ? undefined : ultimoDia,
    serieId: serieParam,
    imovelId: undefined,
    referenciaNumeroPasta: undefined,
    referenciaNumeroVenda: undefined,
  });

  useEffect(() => {
    setFiltros((f) => ({ ...f, serieId: serieParam }));
  }, [serieParam]);

  function limparSerie() {
    const next = new URLSearchParams(searchParams);
    next.delete("serie");
    setSearchParams(next, { replace: true });
  }

  const buscaAtiva = !!filtros.busca?.trim();
  const filtrosEfetivos = useMemo<LancamentoFiltros>(
    () =>
      buscaAtiva ? { ...filtros, dataInicio: undefined, dataFim: undefined } : filtros,
    [filtros, buscaAtiva]
  );
  const { data: rows = [], isLoading } = useLancamentos(filtrosEfetivos);
  const lookups = useDespesasLookups();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Lancamento | null>(null);
  const [pagando, setPagando] = useState<Lancamento | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Lancamento | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<Lancamento | null>(null);
  const [estornando, setEstornando] = useState<Lancamento | null>(null);
  const [estornoMotivo, setEstornoMotivo] = useState("");
  const [tipoDefault, setTipoDefault] = useState<LancamentoTipo>("a_pagar");
  const [aba, setAba] = useState<"ativos" | "cancelados">("ativos");
  const [soDuplicados, setSoDuplicados] = useState(false);
  const [revisando, setRevisando] = useState<{ a: Lancamento; b: Lancamento } | null>(null);
  const [justificativaDuplicidade, setJustificativaDuplicidade] = useState("");
  const { data: revisoes = [] } = useDuplicidadesRevisoes();
  const revisarMut = useMarcarNaoDuplicidade();

  const rowsAtivos = useMemo(() => rows.filter((r) => r.status !== "cancelado"), [rows]);
  const rowsCancelados = useMemo(() => rows.filter((r) => r.status === "cancelado"), [rows]);
  const revisados = useMemo(
    () => new Set(revisoes.map((r) => chaveParDuplicidade(r.lancamento_a_id, r.lancamento_b_id))),
    [revisoes],
  );

  const deleteMut = useDeleteLancamento();
  const cancelMut = useCancelLancamento();
  const setStatusMut = useSetLancamentoStatus();
  const estornarMut = useEstornarLancamento();

  const kpis = useMemo(() => {
    let aPagar = 0, aReceber = 0, pago = 0, vencido = 0;
    for (const r of rows) {
      const restante = Number(r.valor_total) - Number(r.valor_pago);
      if (r.status === "cancelado") continue;
      if (r.status === "pago") pago += Number(r.valor_total);
      if (r.status === "vencido") vencido += restante;
      if (r.tipo === "a_pagar" && r.status !== "pago") aPagar += restante;
      if (r.tipo === "a_receber" && r.status !== "pago") aReceber += restante;
    }
    return { aPagar, aReceber, pago, vencido };
  }, [rows]);

  // Duplicidade ±3 dias (mesmo valor, mesmo tipo, mesma pessoa) — client only.
  const { duplicados, gruposDuplicados, paresDuplicados } = useMemo(() => {
    const candidatos = rows.filter(
      (r) => r.status !== "cancelado" && r.status !== "gimob"
    );
    const grupos: string[][] = [];
    const grupoDe = new Map<string, number>();
    const pares: { a: Lancamento; b: Lancamento }[] = [];

    const mesmoContexto = (a: Lancamento, b: Lancamento) =>
      a.tipo === b.tipo &&
      Number(a.valor_total) === Number(b.valor_total) &&
      (a.pessoa_id ?? "") === (b.pessoa_id ?? "") &&
      (a.centro_custo_id ?? "") === (b.centro_custo_id ?? "") &&
      (a.imovel_id ?? "") === (b.imovel_id ?? "") &&
      (a.referencia_numero_pasta ?? "") === (b.referencia_numero_pasta ?? "") &&
      (a.referencia_numero_venda ?? "") === (b.referencia_numero_venda ?? "") &&
      // parcelas da mesma série de recorrência não são duplicidade
      !(
        (a as any).serie_recorrencia_id &&
        (a as any).serie_recorrencia_id === (b as any).serie_recorrencia_id
      );

    for (let i = 0; i < candidatos.length; i++) {
      for (let j = i + 1; j < candidatos.length; j++) {
        const a = candidatos[i], b = candidatos[j];
        if (!mesmoContexto(a, b)) continue;
        if (revisados.has(chaveParDuplicidade(a.id, b.id))) continue;
        const diff = Math.abs(
          (new Date(a.data_vencimento).getTime() - new Date(b.data_vencimento).getTime()) /
            (1000 * 60 * 60 * 24)
        );
        if (diff > 3) continue;
        pares.push({ a, b });

        const gi = grupoDe.get(a.id) ?? grupoDe.get(b.id);
        if (gi === undefined) {
          grupoDe.set(a.id, grupos.length);
          grupoDe.set(b.id, grupos.length);
          grupos.push([a.id, b.id]);
        } else {
          if (!grupoDe.has(a.id)) { grupoDe.set(a.id, gi); grupos[gi].push(a.id); }
          if (!grupoDe.has(b.id)) { grupoDe.set(b.id, gi); grupos[gi].push(b.id); }
        }
      }
    }
    return { duplicados: new Set(grupoDe.keys()), gruposDuplicados: grupos.length, paresDuplicados: pares };
  }, [rows, revisados]);
  const baseRowsVisiveis = aba === "cancelados" ? rowsCancelados : rowsAtivos;
  const rowsVisiveis = soDuplicados
    ? baseRowsVisiveis.filter((r) => duplicados.has(r.id))
    : baseRowsVisiveis;

  if (!podeVer("calendario")) {
    return (
      <Card className="max-w-md mx-auto mt-8">
        <CardHeader className="text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-destructive" />
          <CardTitle>Sem acesso</CardTitle>
          <CardDescription>Você não tem permissão para visualizar esta aba.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  function limparFiltros() {
    setFiltros({ tipo: "todos", status: "todos" });
    setSoDuplicados(false);
    setAba("ativos");
    if (serieParam) limparSerie();
  }

  async function gerarPdf() {
    const contas = Object.fromEntries((lookups.contas.data ?? []).map((c) => [c.id, c.banco ? `${c.nome} (${c.banco})` : c.nome]));
    const planos = Object.fromEntries((lookups.planos.data ?? []).map((p) => [p.id, p.nome]));
    const desc: string[] = [aba === "cancelados" ? "Cancelados" : "Ativos"];
    if (filtros.dataInicio || filtros.dataFim) desc.push(`Vencimento ${filtros.dataInicio ? fmtDate(filtros.dataInicio) : "…"} a ${filtros.dataFim ? fmtDate(filtros.dataFim) : "…"}`);
    if (filtros.tipo && filtros.tipo !== "todos") desc.push(filtros.tipo === "a_pagar" ? "A pagar" : "A receber");
    if (filtros.status && filtros.status !== "todos") desc.push(STATUS_META[filtros.status].label);
    if (filtros.busca?.trim()) desc.push(`Busca: "${filtros.busca.trim()}"`);
    if (soDuplicados) desc.push("Somente duplicidades");
    try {
      await gerarRelatorioPdf({
        titulo: "Relatório — Calendário de Despesas",
        filtros: desc.join(" • "),
        colunas: COLUNAS_RELATORIO,
        linhas: linhasRelatorio(rowsVisiveis, { contas, planos }),
        arquivo: `despesas-calendario-${new Date().toISOString().slice(0, 10)}.pdf`,
      });
    } catch (e: any) {
      toast.error("Erro ao gerar PDF: " + (e?.message ?? e));
    }
  }

  function openNew(tipo: LancamentoTipo) {
    setEditing(null);
    setDialogOpen(true);
    // repasse tipo default via state auxiliar
    setTipoDefault(tipo);
  }

  function openEdit(r: Lancamento) {
    setEditing(r);
    setTipoDefault(r.tipo);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Calendário de Despesas</h1>
          <p className="text-muted-foreground">
            Contas a pagar e receber, com múltiplas formas de pagamento.
          </p>
          {serieParam && (
            <Badge variant="secondary" className="mt-2 gap-2">
              <Repeat className="h-3 w-3" />
              Filtrando por série
              <button
                type="button"
                onClick={limparSerie}
                className="ml-1 text-xs underline hover:no-underline"
              >
                limpar
              </button>
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => exportarCsv(rows)} disabled={!rows.length}>
            <Download className="h-4 w-4 mr-2" />Exportar CSV
          </Button>
          <Button variant="outline" size="sm" onClick={gerarPdf} disabled={!rowsVisiveis.length}>
            <FileText className="h-4 w-4 mr-2" />Gerar PDF ({rowsVisiveis.length})
          </Button>
          {canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={() => openNew("a_receber")}>
                <Plus className="h-4 w-4 mr-2" />A receber
              </Button>
              <Button size="sm" onClick={() => openNew("a_pagar")}>
                <Plus className="h-4 w-4 mr-2" />A pagar
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">A pagar (aberto)</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold">{fmtBRL(kpis.aPagar)}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">A receber (aberto)</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold">{fmtBRL(kpis.aReceber)}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Vencido</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold text-destructive">{fmtBRL(kpis.vencido)}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Pago no período</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold">{fmtBRL(kpis.pago)}</p></CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Filtros</CardTitle>
          <Button variant="ghost" size="sm" onClick={limparFiltros}>
            <FilterX className="h-4 w-4 mr-2" />Limpar filtros
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <div className="space-y-1">
            <Label>Tipo</Label>
            <Select
              value={filtros.tipo ?? "todos"}
              onValueChange={(v) => setFiltros({ ...filtros, tipo: v as any })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="a_pagar">A pagar</SelectItem>
                <SelectItem value="a_receber">A receber</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select
              value={filtros.status ?? "todos"}
              onValueChange={(v) => setFiltros({ ...filtros, status: v as any })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="a_vencer">A vencer</SelectItem>
                <SelectItem value="vencido">Vencido</SelectItem>
                <SelectItem value="pago_parcial">Pago parcial</SelectItem>
                <SelectItem value="pago">Pago</SelectItem>
                <SelectItem value="cancelado">Cancelado</SelectItem>
                <SelectItem value="quitado">Quitado</SelectItem>
                <SelectItem value="gimob">GIMOB</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Centro de custo</Label>
            <ComboboxSelect
              value={filtros.centroCustoId ?? null}
              onChange={(v) => setFiltros({ ...filtros, centroCustoId: v ?? undefined })}
              options={(lookups.centros.data ?? []).map((c) => ({ value: c.id, label: c.nome }))}
              placeholder="Todos"
              searchPlaceholder="Buscar centro de custo…"
              allowClear
            />
          </div>
          <div className="space-y-1">
            <Label>Pessoa</Label>
            <ComboboxSelect
              value={filtros.pessoaId ?? null}
              onChange={(v) => setFiltros({ ...filtros, pessoaId: v ?? undefined })}
              options={(lookups.pessoas.data ?? []).map((p) => ({ value: p.id, label: p.nome }))}
              placeholder="Todas"
              searchPlaceholder="Buscar pessoa…"
              allowClear
            />
          </div>
          <div className="space-y-1">
            <Label>Imóvel</Label>
            <ComboboxSelect
              value={filtros.imovelId ?? null}
              onChange={(v) => setFiltros({ ...filtros, imovelId: v ?? undefined })}
              options={(lookups.imoveis.data ?? []).map((i) => ({
                value: i.id,
                label: i.codigo ? `${i.codigo} — ${i.descricao}` : i.descricao,
              }))}
              placeholder="Todos"
              searchPlaceholder="Buscar por código ou descrição…"
              allowClear
            />
          </div>
          <div className="space-y-1">
            <Label>Nº da pasta</Label>
            <Input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="Somente números"
              value={filtros.referenciaNumeroPasta ?? ""}
              onChange={(e) => {
                const only = e.target.value.replace(/\D+/g, "");
                setFiltros({ ...filtros, referenciaNumeroPasta: only || undefined });
              }}
              maxLength={20}
            />
          </div>
          <div className="space-y-1">
            <Label>Cód. venda</Label>
            <Input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="Somente números"
              value={filtros.referenciaNumeroVenda ?? ""}
              onChange={(e) => {
                const only = e.target.value.replace(/\D+/g, "");
                setFiltros({ ...filtros, referenciaNumeroVenda: only || undefined });
              }}
              maxLength={20}
            />
          </div>
          <div className="space-y-1">
            <Label>Vencimento — de</Label>
            <Input
              type="date"
              value={filtros.dataInicio ?? ""}
              onChange={(e) => setFiltros({ ...filtros, dataInicio: e.target.value || undefined })}
            />
          </div>
          <div className="space-y-1">
            <Label>Vencimento — até</Label>
            <Input
              type="date"
              value={filtros.dataFim ?? ""}
              onChange={(e) => setFiltros({ ...filtros, dataFim: e.target.value || undefined })}
            />
          </div>
          <div className="space-y-1 md:col-span-2">
            <Label>Buscar (descrição, documento, pasta, venda, pessoa, imóvel)</Label>
            <Input
              placeholder="Digite para filtrar…"
              value={filtros.busca ?? ""}
              onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })}
            />
            {buscaAtiva && (
              <p className="text-xs text-muted-foreground">
                Busca aplicada a todos os períodos (filtros de vencimento ignorados).
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabela */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            Lançamentos {isLoading ? "" : `(${rowsVisiveis.length})`}
          </CardTitle>
          {gruposDuplicados > 0 && (
             <Button variant={soDuplicados ? "destructive" : "outline"} size="sm" onClick={() => setSoDuplicados((v) => !v)}>
              <AlertTriangle className="h-3 w-3" />
              {gruposDuplicados} possível(is) duplicidade(s)
               {soDuplicados ? " · limpar filtro" : ""}
             </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 mb-3">
            <Button
              size="sm"
              variant={aba === "ativos" ? "default" : "outline"}
              onClick={() => setAba("ativos")}
            >
              Ativos ({rowsAtivos.length})
            </Button>
            <Button
              size="sm"
              variant={aba === "cancelados" ? "default" : "outline"}
              onClick={() => setAba("cancelados")}
            >
              Cancelados ({rowsCancelados.length})
            </Button>
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : rowsVisiveis.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {aba === "cancelados"
                ? "Nenhum lançamento cancelado no filtro atual."
                : "Nenhum lançamento no filtro atual."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vencimento</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Pessoa</TableHead>
                    <TableHead>Centro de custo</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="text-right">Pago</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right w-48">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rowsVisiveis.map((r) => {
                    const meta = STATUS_META[r.status];
                    const Icon = meta.icon;
                    const dup = duplicados.has(r.id);
                    const restante = Number(r.valor_total) - Number(r.valor_pago);
                    const podeRegistrar = canEdit
                      && !["cancelado","pago","quitado","gimob"].includes(r.status)
                      && restante > 0;
                    return (
                      <TableRow key={r.id} className={dup ? "bg-destructive/5" : ""}>
                        <TableCell className="whitespace-nowrap">{fmtDate(r.data_vencimento)}</TableCell>
                        <TableCell>
                          <Badge variant={r.tipo === "a_pagar" ? "outline" : "secondary"}>
                            {r.tipo === "a_pagar" ? "A pagar" : "A receber"}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[280px]">
                          <div className="font-medium truncate">{r.descricao}</div>
                          {r.serie_recorrencia_id && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Link
                                  to="/despesas/recorrencias"
                                  className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-0.5"
                                >
                                  <Repeat className="h-3 w-3" />
                                  {r.is_manual ? "Série (editado)" : "Gerado por série"}
                                </Link>
                              </TooltipTrigger>
                              <TooltipContent>
                                {r.is_manual
                                  ? "Este lançamento veio de uma série, mas foi editado manualmente."
                                  : "Lançamento gerado automaticamente por uma recorrência."}
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {r.documento_numero && (
                            <div className="text-xs text-muted-foreground">Doc: {r.documento_numero}</div>
                          )}
                          {dup && (
                            <div className="text-xs text-destructive flex items-center gap-1 mt-1">
                              <AlertTriangle className="h-3 w-3" /> possível duplicidade
                            </div>
                          )}
                        </TableCell>
                        <TableCell>{r.pessoa?.nome ?? "—"}</TableCell>
                        <TableCell>{r.centro_custo?.nome ?? "—"}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{fmtBRL(r.valor_total)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{fmtBRL(r.valor_pago)}</TableCell>
                        <TableCell>
                          <Badge variant={meta.variant} className="gap-1">
                            <Icon className="h-3 w-3" />{meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {podeRegistrar && (
                            <Button size="sm" variant="outline" onClick={() => setPagando(r)}>
                              <DollarSign className="h-3 w-3 mr-1" />Pagar
                            </Button>
                          )}
                          {canEdit && r.status !== "cancelado" && (
                            <Button size="icon" variant="ghost" onClick={() => openEdit(r)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          {canEdit && dup && (() => {
                            const par = paresDuplicados.find((p) => p.a.id === r.id || p.b.id === r.id);
                            return par ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                title="Marcar como não duplicidade"
                                onClick={() => { setJustificativaDuplicidade(""); setRevisando(par); }}
                              >
                                <ShieldCheck className="h-4 w-4" />
                              </Button>
                            ) : null;
                          })()}
                          {canEdit && r.status !== "cancelado" && r.status !== "pago" && (
                            <Button size="icon" variant="ghost" onClick={() => setConfirmCancel(r)} title="Cancelar">
                              <Ban className="h-4 w-4" />
                            </Button>
                          )}
                          {canEdit && !["cancelado","pago","quitado","gimob"].includes(r.status) && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Marcar como quitado (baixa manual)"
                              onClick={() =>
                                setStatusMut.mutate(
                                  { id: r.id, status: "quitado" },
                                  { onSuccess: () => toast.success("Lançamento quitado") }
                                )
                              }
                            >
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            </Button>
                          )}
                          {canEdit && !["cancelado","pago","quitado","gimob"].includes(r.status) && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Marcar como tratado pelo GIMOB"
                              onClick={() =>
                                setStatusMut.mutate(
                                  { id: r.id, status: "gimob" },
                                  { onSuccess: () => toast.success("Marcado como GIMOB") }
                                )
                              }
                            >
                              <Repeat className="h-4 w-4" />
                            </Button>
                          )}
                          {canDelete && (
                            <Button size="icon" variant="ghost" onClick={() => setConfirmDelete(r)}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                          {canEdit && ["pago","quitado","gimob"].includes(r.status) && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Estornar (voltar status anterior)"
                              onClick={() => { setEstornoMotivo(""); setEstornando(r); }}
                            >
                              <RotateCcw className="h-4 w-4 text-amber-600" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <LancamentoDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        tipoDefault={tipoDefault}
      />
      <PagamentoDialog
        open={!!pagando}
        onOpenChange={(o) => !o && setPagando(null)}
        lancamento={pagando}
      />

      <AlertDialog open={!!revisando} onOpenChange={(o) => !o && setRevisando(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar que não é duplicidade?</AlertDialogTitle>
            <AlertDialogDescription>
              A justificativa ficará registrada e este par deixará de aparecer nos avisos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <div className="rounded-md border p-3 text-sm">
              <div>{revisando?.a.descricao}</div>
              <div>{revisando?.b.descricao}</div>
            </div>
            <Label>Justificativa (mín. 10 caracteres) *</Label>
            <Textarea value={justificativaDuplicidade} onChange={(e) => setJustificativaDuplicidade(e.target.value)} rows={3} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={justificativaDuplicidade.trim().length < 10 || revisarMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!revisando) return;
                revisarMut.mutate(
                  { a: revisando.a.id, b: revisando.b.id, justificativa: justificativaDuplicidade },
                  {
                    onSuccess: () => { toast.success("Revisão registrada"); setRevisando(null); },
                    onError: (err: any) => toast.error(err?.message ?? "Erro ao registrar revisão"),
                  },
                );
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento <b>{confirmDelete?.descricao}</b> e todos os pagamentos vinculados
              serão excluídos permanentemente. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (!confirmDelete) return;
                deleteMut.mutate(confirmDelete.id, {
                  onSuccess: () => { toast.success("Lançamento excluído"); setConfirmDelete(null); },
                  onError: (err: any) => toast.error(err?.message ?? "Erro ao excluir"),
                });
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmCancel} onOpenChange={(o) => !o && setConfirmCancel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento <b>{confirmCancel?.descricao}</b> será marcado como cancelado e deixa
              de compor os totais. O registro fica preservado no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (!confirmCancel) return;
                cancelMut.mutate(confirmCancel.id, {
                  onSuccess: () => { toast.success("Lançamento cancelado"); setConfirmCancel(null); },
                  onError: (err: any) => toast.error(err?.message ?? "Erro ao cancelar"),
                });
              }}
            >
              Cancelar lançamento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!estornando} onOpenChange={(o) => { if (!o) { setEstornando(null); setEstornoMotivo(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Estornar lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento <b>{estornando?.descricao}</b> (status atual:{" "}
              <b>{estornando ? STATUS_META[estornando.status].label : ""}</b>) voltará para
              <b> A vencer</b>. Todos os pagamentos registrados serão removidos. Informe uma
              justificativa — a ação fica registrada nos logs de auditoria.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label>Justificativa (mín. 10 caracteres) *</Label>
            <Textarea
              value={estornoMotivo}
              onChange={(e) => setEstornoMotivo(e.target.value)}
              rows={3}
              placeholder="Descreva o motivo do estorno…"
              maxLength={500}
            />
            <p className="text-[11px] text-muted-foreground">
              {estornoMotivo.trim().length}/10 caracteres mínimos
            </p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={estornoMotivo.trim().length < 10 || estornarMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!estornando) return;
                estornarMut.mutate(
                  { id: estornando.id, justificativa: estornoMotivo.trim() },
                  {
                    onSuccess: () => {
                      toast.success("Lançamento estornado");
                      setEstornando(null);
                      setEstornoMotivo("");
                    },
                    onError: (err: any) => toast.error(err?.message ?? "Erro ao estornar"),
                  }
                );
              }}
            >
              Confirmar estorno
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}