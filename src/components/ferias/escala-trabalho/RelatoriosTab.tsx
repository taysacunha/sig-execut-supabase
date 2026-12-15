import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { useEscalaTrabalhoMovimentos } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { supabase } from "@/integrations/supabase/client";
import { getYearOptions } from "@/lib/dateUtils";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { formatarDinheiro } from "@/lib/escalaTrabalhoHoras";
import {
  montarRelatorioHe, nomeArquivoRelatorioHe, nomeCompetencia, periodoDoAno, resumoAnualHe, tabelaAnualHe, tabelaDetalhadaHe,
  validarFiltrosRelatorioHe, type FiltrosRelatorioHe, type FormatoRelatorioHe, type SituacaoRelatorioHe, type TipoRelatorioHe,
} from "@/lib/escalaTrabalhoRelatorios";
import { montarSaldosMensais, tabelaSaldosMensais } from "@/lib/escalaTrabalhoSaldosMensais";
import { pdfSaldosMensais, planilhaSaldosMensais } from "@/lib/escalaTrabalhoSaldosMensaisArquivos";
import { criarPlanilhaHe, criarRelatorioHePdf, salvarPlanilhaHe } from "@/lib/escalaTrabalhoRelatoriosArquivos";

const SITUACOES: { valor: SituacaoRelatorioHe; nome: string }[] = [
  { valor: "todas", nome: "A pagar e pagas" },
  { valor: "pendente", nome: "Somente a pagar (pendentes)" },
  { valor: "pago", nome: "Somente pagas" },
];
const estiloLinha: Record<string, string> = {
  titulo: "bg-muted font-semibold",
  subtotal: "bg-muted/40 font-medium",
  mes: "bg-muted font-semibold",
  total: "bg-muted font-bold",
  item: "",
};

export default function RelatoriosTab() {
  const movimentos = useEscalaTrabalhoMovimentos();
  const estrutura = useEscalaTrabalhoGrupos();
  const agora = new Date();
  const mesAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
  const [visao, setVisao] = useState("saldos");
  const [tipo, setTipo] = useState<TipoRelatorioHe>("contador");
  const [formato, setFormato] = useState<FormatoRelatorioHe>("mensal");
  const [inicio, setInicio] = useState(mesAtual);
  const [fim, setFim] = useState(mesAtual);
  const [ano, setAno] = useState(agora.getFullYear());
  const [situacao, setSituacao] = useState<SituacaoRelatorioHe>("todas");
  const [unidade, setUnidade] = useState("todas");
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const filtros: FiltrosRelatorioHe = useMemo(() => ({
    ...(formato === "anual" ? periodoDoAno(ano) : { inicio, fim }), situacao, unidade, colaboradores: pessoas, grupos,
  }), [formato, ano, inicio, fim, situacao, unidade, pessoas, grupos]);
  const invalido = validarFiltrosRelatorioHe(filtros);
  const dados = movimentos.data && estrutura.data ? {
    quitacoes: movimentos.data.quitacoes, baixas: movimentos.data.baixas, horas: movimentos.data.horas,
    colaboradores: estrutura.data.colaboradores, membros: estrutura.data.membros,
  } : null;
  const semCpf = useMemo(() => dados && !invalido ? montarRelatorioHe(dados, filtros) : null, [dados, invalido, filtros]);
  const saldosSemCpf = useMemo(() => dados && !invalido ? montarSaldosMensais(dados, filtros) : [], [dados, invalido, filtros]);
  const ids = useMemo(() => [...new Set(visao === "saldos" ? saldosSemCpf.map(c => c.id) : (semCpf?.meses ?? []).flatMap(m => m.colaboradores.map(c => c.id)))].sort(), [semCpf, saldosSemCpf, visao]);
  const cpfs = useQuery({
    queryKey: ["escala-trabalho-relatorios-cpfs", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const mapa: Record<string, string | null> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from("ferias_colaboradores_dados_sensiveis").select("colaborador_id,cpf").in("colaborador_id", ids.slice(i, i + 200));
        if (error) throw new Error(error.message);
        (data ?? []).forEach(item => { mapa[item.colaborador_id] = item.cpf; });
      }
      return mapa;
    },
  });
  const relatorio = useMemo(() => dados && !invalido ? montarRelatorioHe({ ...dados, cpfs: cpfs.data }, filtros) : null, [dados, invalido, filtros, cpfs.data]);
  const saldos = useMemo(() => dados && !invalido ? montarSaldosMensais({ ...dados, cpfs: cpfs.data }, filtros) : [], [dados, invalido, filtros, cpfs.data]);
  const tabela = useMemo(() => visao === "saldos" ? saldos.length ? tabelaSaldosMensais(saldos, tipo) : null : !relatorio?.meses.length ? null
    : formato === "anual" ? tabelaAnualHe(resumoAnualHe(relatorio, ano), tipo) : tabelaDetalhadaHe(relatorio, tipo), [relatorio, formato, ano, tipo, visao, saldos]);

  const colaboradores = estrutura.data?.colaboradores ?? [];
  const anos = useMemo(() => [...new Set([...getYearOptions(), ano])].sort((a, b) => a - b), [ano]);
  const descricaoFiltros = [
    SITUACOES.find(s => s.valor === situacao)?.nome,
    unidade === "todas" ? "todas as unidades de lotação" : `lotação ${estrutura.data?.unidades.find(u => u.id === unidade)?.nome ?? ""}`,
    pessoas.length || grupos.length
      ? [grupos.length ? `grupo(s): ${(estrutura.data?.grupos ?? []).filter(g => grupos.includes(g.id)).map(g => g.nome).join(", ")}` : "", pessoas.length ? `${pessoas.length} colaborador(es) selecionado(s)` : ""].filter(Boolean).join("; ")
      : "todos os colaboradores",
  ].filter(Boolean).join(" • ");
  const carregando = movimentos.isLoading || estrutura.isLoading;
  const erroDados = movimentos.error ?? estrutura.error;
  const semCpfs = !!relatorio && relatorio.meses.some(m => m.colaboradores.some(c => !c.cpf));
  const bloqueado = carregando || !!erroDados || !!invalido || !tabela || cpfs.isFetching || !!cpfs.error;
  const nomeArquivo = nomeArquivoRelatorioHe(tipo, formato, filtros);

  function gerarPdf() {
    if (visao === "saldos") { if (tabela) pdfSaldosMensais(tabela, `Saldos mensais — ${tipo === "interno" ? "Imobiliária" : "Contador"}`).save(`saldos-${filtros.inicio}-${filtros.fim}-${tipo}.pdf`); return; }
    if (!relatorio) return;
    try {
      criarRelatorioHePdf(relatorio, { tipo, formato, inicio: filtros.inicio, fim: filtros.fim, filtros: descricaoFiltros }).save(`${nomeArquivo}.pdf`);
      setErro(null);
      toast.success(`Relatório ${tipo === "interno" ? "interno" : "para o contador"} gerado. Nenhuma hora ou pagamento foi alterado.`);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."); }
  }
  function gerarPlanilha() {
    if (visao === "saldos") { if (tabela) planilhaSaldosMensais(tabela, `saldos-${filtros.inicio}-${filtros.fim}-${tipo}.xlsx`); return; }
    if (!relatorio) return;
    try {
      salvarPlanilhaHe(criarPlanilhaHe(relatorio, tipo, formato === "anual" ? ano : undefined), nomeArquivo);
      setErro(null);
      toast.success("Planilha gerada. Nenhuma hora ou pagamento foi alterado.");
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível gerar a planilha."); }
  }

  return <section className="space-y-5">
    <div>
      <h2 className="text-xl font-semibold">Relatórios de horas extras</h2>
      <p className="text-sm text-muted-foreground">Saldos por colaborador e mês, previsão pela tarifa atual do cargo e pagamentos preparados/pagos por competência. Estornos não entram.</p>
    </div>
    <Alert><AlertDescription>
      <strong>Contador:</strong> nome, CPF, dias trabalhados, horas de cada dia e total de horas do mês, sem valores. <strong>Interno:</strong> inclui o valor da hora de cada dia, o total por colaborador e o total geral a pagar.
    </AlertDescription></Alert>

    <Card><CardHeader><CardTitle className="text-base">O que gerar</CardTitle></CardHeader><CardContent className="space-y-4">
      <div className="space-y-1"><Label>Conteúdo</Label><Select value={visao} onValueChange={v => { setVisao(v); if (v === "saldos") setFormato("mensal"); }}><SelectTrigger aria-label="Conteúdo do relatório"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="saldos">Saldos e previsão mensal</SelectItem><SelectItem value="pagamentos">Pagamentos preparados e pagos</SelectItem></SelectContent></Select></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1"><Label>Tipo de relatório</Label>
          <Select value={tipo} onValueChange={v => setTipo(v as TipoRelatorioHe)}><SelectTrigger aria-label="Tipo de relatório"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="contador">Para o contador (sem valores)</SelectItem>
            <SelectItem value="interno">Interno (com valores)</SelectItem>
          </SelectContent></Select></div>
        <div className="space-y-1"><Label>Formato</Label>
          <Select disabled={visao === "saldos"} value={formato} onValueChange={v => setFormato(v as FormatoRelatorioHe)}><SelectTrigger aria-label="Formato do relatório"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="mensal">Detalhado por mês (um ou vários meses)</SelectItem>
            <SelectItem value="anual">Resumo anual</SelectItem>
          </SelectContent></Select></div>
        {formato === "anual" ? <div className="space-y-1"><Label>Ano</Label>
          <Select value={String(ano)} onValueChange={v => setAno(Number(v))}><SelectTrigger aria-label="Ano do relatório"><SelectValue /></SelectTrigger><SelectContent>
            {anos.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
          </SelectContent></Select></div> : <>
          <div className="space-y-1"><Label htmlFor="relatorio-inicio">Competência inicial</Label><Input id="relatorio-inicio" type="month" value={inicio} onChange={e => { setInicio(e.target.value); if (e.target.value > fim) setFim(e.target.value); }} /></div>
          <div className="space-y-1"><Label htmlFor="relatorio-fim">Competência final</Label><Input id="relatorio-fim" type="month" min={inicio} value={fim} onChange={e => setFim(e.target.value)} /></div>
        </>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label>Situação do pagamento</Label>
          <Select disabled={visao === "saldos"} value={situacao} onValueChange={v => setSituacao(v as SituacaoRelatorioHe)}><SelectTrigger aria-label="Situação do pagamento"><SelectValue /></SelectTrigger><SelectContent>
            {SITUACOES.map(s => <SelectItem key={s.valor} value={s.valor}>{s.nome}</SelectItem>)}
          </SelectContent></Select></div>
        <div className="space-y-1"><Label>Unidade de lotação</Label>
          <Select value={unidade} onValueChange={setUnidade}><SelectTrigger aria-label="Unidade de lotação"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="todas">Todas as unidades</SelectItem>
            {(estrutura.data?.unidades ?? []).map(u => <SelectItem key={u.id} value={u.id}>{u.nome}</SelectItem>)}
          </SelectContent></Select></div>
        <div className="space-y-1"><Label>Colaboradores</Label>
          <MultiSelect options={colaboradores.map(c => ({ value: c.id, label: `${c.nome} — ${c.unidade} • ${c.setor}${c.status !== "ativo" ? " (inativo)" : ""}` }))} selected={pessoas} onChange={setPessoas} searchable searchPlaceholder="Buscar por nome, unidade ou setor..." placeholder="Todos os colaboradores" className="w-full" /></div>
        <div className="space-y-1"><Label>Grupos</Label>
          <MultiSelect options={(estrutura.data?.grupos ?? []).map(g => ({ value: g.id, label: `${g.nome}${g.ativo ? "" : " (inativo)"}` }))} selected={grupos} onChange={setGrupos} searchable searchPlaceholder="Buscar grupo..." placeholder="Todos os grupos" className="w-full" />
          <p className="text-xs text-muted-foreground">Usa a formação atual do grupo. Pessoas e grupos selecionados se somam, sem repetir nomes.</p></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => { setSituacao("todas"); setUnidade("todas"); setPessoas([]); setGrupos([]); }}>Limpar filtros</Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={bloqueado} onClick={gerarPlanilha}><FileSpreadsheet className="mr-2 h-4 w-4" />Gerar planilha</Button>
          <Button disabled={bloqueado} onClick={gerarPdf}><Download className="mr-2 h-4 w-4" />Gerar PDF</Button>
        </div>
      </div>
      {invalido && <p role="alert" className="text-sm text-destructive">{invalido}</p>}
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    </CardContent></Card>

    {erroDados ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive">
      <p>Não foi possível carregar as horas extras: {erroDados.message}</p>
      <Button variant="outline" onClick={() => { void movimentos.refetch(); void estrutura.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button>
    </div> : carregando ? <p className="py-8 text-center text-muted-foreground">Carregando horas extras...</p> : relatorio && <>
      {visao === "pagamentos" && <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Colaboradores</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{relatorio.totalColaboradores}</p><p className="text-xs text-muted-foreground">{formato === "anual" ? `Ano de ${ano}` : filtros.inicio === filtros.fim ? nomeCompetencia(filtros.inicio) : `${nomeCompetencia(filtros.inicio)} a ${nomeCompetencia(filtros.fim)}`}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Horas extras</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{formatarMinutos(relatorio.minutos)}</p><p className="text-xs text-muted-foreground">Soma do período filtrado</p></CardContent></Card>
        {tipo === "interno" && <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Pagamentos preparados e pagos</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{formatarDinheiro(relatorio.valor)}</p><p className="text-xs text-muted-foreground">Pendente {formatarDinheiro(relatorio.valorPendente)} • Pago {formatarDinheiro(relatorio.valorPago)}</p></CardContent></Card>}
      </div>
      }
      {visao === "saldos" && <p className="rounded-md border bg-muted/30 p-3 text-sm">Saldo das origens até o fim de cada mês, na situação atual — não é um fechamento histórico. Crédito disponível é acumulado e não inclui horas já reservadas ou pagas. A previsão usa a tarifa atual, caso todo esse crédito seja convertido em pagamento; não abate automaticamente débitos nem efetua pagamento. Não some saldos de meses diferentes. {tipo === "interno" && "Valores pendentes e pagos mantêm as tarifas utilizadas, inclusive exceções."}</p>}
      {cpfs.error && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os CPFs: {cpfs.error.message}. <Button variant="link" className="h-auto p-0" onClick={() => void cpfs.refetch()}>Tentar novamente</Button></p>}
      {!cpfs.isFetching && !cpfs.error && semCpfs && <p className="text-sm text-muted-foreground">Há colaborador(es) com CPF “Não informado”: o CPF aparece quando está no cadastro e é permitido pelo seu acesso.</p>}
      {!tabela ? <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum registro encontrado nos filtros selecionados.</CardContent></Card>
        : <div className="overflow-x-auto rounded-md border" aria-label="Prévia do relatório">
          <table className="w-full text-sm">
            <thead><tr className="border-b bg-muted/60">{tabela.cabecalhos.map((c, i) => <th key={c} className={`whitespace-nowrap p-2 font-medium ${i >= 3 || (formato === "anual" && i >= 2) ? "text-right" : "text-left"}`}>{c}</th>)}</tr></thead>
            <tbody>{tabela.linhas.map((linha, n) => linha.tipo === "titulo"
              ? <tr key={n} className={`border-b ${estiloLinha.titulo}`}><td colSpan={tabela.cabecalhos.length} className="p-2">{linha.celulas[0]}</td></tr>
              : <tr key={n} className={`border-b ${estiloLinha[linha.tipo]}`}>{linha.celulas.map((celula, i) => <td key={i} className={`whitespace-pre-line p-2 ${i >= 3 || (formato === "anual" && i >= 2) ? "text-right whitespace-nowrap" : ""}`}>{celula}</td>)}</tr>)}</tbody>
          </table>
        </div>}
      <p className="text-xs text-muted-foreground">Gerar relatório é só consulta: não paga, não estorna e não altera horas.</p>
    </>}
  </section>;
}
