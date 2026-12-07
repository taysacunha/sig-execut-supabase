import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRightLeft, CalendarDays, ChevronLeft, ChevronRight, RefreshCw, UsersRound, WalletCards } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useConferenciasGantt, useEscalaTrabalhoCalendario } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { getYearOptions } from "@/lib/dateUtils";
import { formatarDia, formatarHora, formatarMinutos, MESES, mesAnterior, mesSeguinte, nomeUnidade, sabadosDoMes, selosDeSaldo, UNIDADES, type Alocacao, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import { alocacoesForaDaLotacao, montarAlertasGantt, montarLinhasGantt, resumoSaldosGantt, type ConferenciaGantt } from "@/lib/escalaTrabalhoGantt";

interface Props { ano: number; mes: number; onPeriodo: (ano: number, mes: number) => void }
const presencaNome = (valor: string) => valor === "presente" ? "Presente" : valor === "ausente" ? "Ausente" : "Pendente";

function DetalhesAlocacao({ alocacao, sabado, conferencia }: { alocacao: Alocacao; sabado?: Sabado; conferencia?: ConferenciaGantt }) {
  const selos = selosDeSaldo({ debito: alocacao.debito_snapshot_minutos, credito: alocacao.credito_snapshot_minutos, reservado: alocacao.he_reservada_snapshot_minutos });
  return <div className="space-y-2 text-xs">
    <div><p className="font-semibold text-sm">{alocacao.nome_snapshot}</p><p className="text-muted-foreground">{alocacao.unidade_cadastro_snapshot ?? "Sem unidade"} • {alocacao.setor_snapshot ?? "Sem setor"}</p></div>
    <p>{formatarDia(alocacao.dia)} • {sabado ? nomeUnidade(sabado.unidade) : "Unidade não localizada"}</p>
    <p>{alocacao.grupo_nome_snapshot ? `Grupo: ${alocacao.grupo_nome_snapshot}` : "Alocação individual"}</p>
    {sabado && <p>Horário: {formatarHora(sabado.hora_inicio)} às {formatarHora(sabado.hora_fim)} • Previsto: {formatarMinutos(alocacao.minutos_previstos_snapshot)}</p>}
    <p>Situação: <strong>{presencaNome(alocacao.presenca)}</strong>{alocacao.presenca === "presente" && alocacao.minutos_trabalhados !== null ? ` • Trabalhado: ${formatarMinutos(alocacao.minutos_trabalhados)}` : ""}</p>
    <div className="border-t pt-2"><p className="font-medium">Saldo salvo ao escalar</p><p className="text-muted-foreground">Registrado em {new Date(alocacao.snapshot_em).toLocaleString("pt-BR")}</p><p>{selos.map(s => s.texto).join(" • ")}</p></div>
    {conferencia && <div className="border-t pt-2"><p className="font-medium">Saldo acumulado até este sábado</p><p>Deve {formatarMinutos(conferencia.debito_minutos)} • Crédito {formatarMinutos(conferencia.credito_minutos)} • HE reservada {formatarMinutos(conferencia.he_reservada_minutos)}</p><p className="text-muted-foreground">Consulta atual; não altera o snapshot acima.</p></div>}
    {conferencia?.impedimento && <p className="font-medium text-destructive">Atenção: {conferencia.impedimento} nesta data.</p>}
  </div>;
}

export default function GanttTab({ ano, mes, onPeriodo }: Props) {
  const calendario = useEscalaTrabalhoCalendario(ano, mes);
  const [busca, setBusca] = useState(""); const [unidade, setUnidade] = useState("todas");
  const [grupo, setGrupo] = useState("todos"); const [setor, setSetor] = useState("todos");
  const dias = useMemo(() => sabadosDoMes(ano, mes), [ano, mes]);
  const sabados = useMemo(() => (calendario.data?.sabados ?? []).filter(s => dias.includes(s.dia)), [calendario.data, dias]);
  const alocacoes = useMemo(() => (calendario.data?.alocacoes ?? []).filter(a => a.status === "ativo" && dias.includes(a.dia)), [calendario.data, dias]);
  const conferencias = useConferenciasGantt(sabados, alocacoes, !calendario.error);
  const linhas = useMemo(() => montarLinhasGantt(alocacoes, dias, { busca, unidade, grupo, setor }, sabados), [alocacoes, dias, busca, unidade, grupo, setor, sabados]);
  const alertas = useMemo(() => montarAlertasGantt(alocacoes, sabados, dias, conferencias.data ?? []), [alocacoes, sabados, dias, conferencias.data]);
  const foraLotacao = useMemo(() => alocacoesForaDaLotacao(alocacoes, sabados, dias), [alocacoes, sabados, dias]);
  const resumo = useMemo(() => resumoSaldosGantt(linhas), [linhas]);
  const anos = useMemo(() => [...new Set([...getYearOptions(), ano])].sort((a, b) => a - b), [ano]);
  const grupos = useMemo(() => [...new Set(alocacoes.map(a => a.grupo_nome_snapshot ?? "Individual"))].sort((a, b) => a.localeCompare(b, "pt-BR")), [alocacoes]);
  const setores = useMemo(() => [...new Set(alocacoes.map(a => a.setor_snapshot ?? "Sem setor"))].sort((a, b) => a.localeCompare(b, "pt-BR")), [alocacoes]);
  const conferenciaPorAlocacao = useMemo(() => new Map((conferencias.data ?? []).map(c => [`${c.sabado_id}:${c.colaborador_id}`, c])), [conferencias.data]);
  const sabadoPorDiaEAlocacao = (alocacao: Alocacao) => sabados.find(s => s.id === alocacao.sabado_id);
  const impedimentos = alertas.filter(a => a.tipo !== "varios_sabados").length;
  const repetidos = alertas.filter(a => a.tipo === "varios_sabados").length;

  return <section className="space-y-5">
    <div><h2 className="text-xl font-semibold">Visão Gantt e alertas</h2><p className="text-sm text-muted-foreground">Acompanhe os sábados de Bessa e Tambaú por colaborador. Passe o cursor ou toque em uma alocação para ver horário, presença e saldos.</p></div>
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" aria-label="Mês anterior no Gantt" onClick={() => { const p = mesAnterior(ano, mes); onPeriodo(p.ano, p.mes); }}><ChevronLeft className="h-4 w-4" /></Button>
      <Select value={String(mes)} onValueChange={v => onPeriodo(ano, Number(v))}><SelectTrigger aria-label="Mês do Gantt" className="w-40"><SelectValue /></SelectTrigger><SelectContent>{MESES.map((nome, i) => <SelectItem key={nome} value={String(i + 1)}>{nome}</SelectItem>)}</SelectContent></Select>
      <Select value={String(ano)} onValueChange={v => onPeriodo(Number(v), mes)}><SelectTrigger aria-label="Ano do Gantt" className="w-28"><SelectValue /></SelectTrigger><SelectContent>{anos.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" size="icon" aria-label="Próximo mês no Gantt" onClick={() => { const p = mesSeguinte(ano, mes); onPeriodo(p.ano, p.mes); }}><ChevronRight className="h-4 w-4" /></Button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Input aria-label="Buscar no Gantt" placeholder="Nome, lotação, setor ou grupo..." value={busca} onChange={e => setBusca(e.target.value)} />
      <Select value={unidade} onValueChange={setUnidade}><SelectTrigger aria-label="Unidade da escala no Gantt"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todas">Bessa e Tambaú</SelectItem>{UNIDADES.map(u => <SelectItem key={u.valor} value={u.valor}>{u.nome}</SelectItem>)}</SelectContent></Select>
      <Select value={grupo} onValueChange={setGrupo}><SelectTrigger aria-label="Grupo no Gantt"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os grupos e individuais</SelectItem>{grupos.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select>
      <Select value={setor} onValueChange={setSetor}><SelectTrigger aria-label="Setor no Gantt"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os setores</SelectItem>{setores.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" onClick={() => { setBusca(""); setUnidade("todas"); setGrupo("todos"); setSetor("todos"); }}>Limpar filtros</Button>
    </div>

    {calendario.error ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar a visão: {calendario.error.message}</p><Button variant="outline" onClick={() => void calendario.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div> : calendario.isLoading ? <p className="py-8 text-center text-muted-foreground">Carregando visão Gantt...</p> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm font-medium"><UsersRound className="h-4 w-4 text-primary" />Colaboradores no filtro</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{linhas.length}</p><p className="text-xs text-muted-foreground">{linhas.reduce((total, l) => total + l.alocacoes.length, 0)} alocação(ões)</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm font-medium"><WalletCards className="h-4 w-4 text-primary" />Saldos no último sábado</CardTitle></CardHeader><CardContent><p className="text-sm"><strong>{resumo.comDebito}</strong> com débito • <strong>{resumo.comCredito}</strong> com crédito</p><p className="text-xs text-muted-foreground">{resumo.comReserva} com HE reservada; snapshots preservados</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm font-medium"><AlertTriangle className="h-4 w-4 text-primary" />Alertas do mês</CardTitle></CardHeader><CardContent><p className="text-sm"><strong>{impedimentos}</strong> impedimento(s) • <strong>{repetidos}</strong> em vários sábados</p><p className="text-xs text-muted-foreground">Férias, afastamentos, inatividade e revezamento</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm font-medium"><ArrowRightLeft className="h-4 w-4 text-primary" />Fora da lotação</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{foraLotacao.length}</p><p className="text-xs text-muted-foreground">Alocação(ões) em unidade diferente do cadastro</p></CardContent></Card>
      </div>

      {conferencias.error && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Não foi possível atualizar os alertas</AlertTitle><AlertDescription className="flex flex-wrap items-center gap-3">{conferencias.error.message}<Button size="sm" variant="outline" onClick={() => void conferencias.refetch()}>Tentar novamente</Button></AlertDescription></Alert>}
      {!conferencias.error && <Alert variant={impedimentos ? "destructive" : undefined}><AlertTriangle className="h-4 w-4" /><AlertTitle>{conferencias.isLoading ? "Conferindo férias, afastamentos e cadastros..." : impedimentos ? `${impedimentos} alocação(ões) exigem revisão` : "Nenhum impedimento encontrado nas alocações conferidas"}</AlertTitle><AlertDescription>
        {(alertas.length > 0 || foraLotacao.length > 0) ? <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
          {alertas.map(alerta => <li key={alerta.id} className="text-sm"><strong>{alerta.nome}:</strong> {alerta.detalhe}</li>)}
          {foraLotacao.length > 0 && <li className="text-sm"><strong>Lotação diferente:</strong> {foraLotacao.map(a => `${a.nome_snapshot} em ${formatarDia(a.dia)} (${nomeUnidade(sabadoPorDiaEAlocacao(a)?.unidade ?? "")})`).join("; ")}.</li>}
        </ul> : !conferencias.isLoading && <p>Não há alertas de revezamento ou lotação neste mês.</p>}
      </AlertDescription></Alert>}

      {linhas.length === 0 ? <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum colaborador escalado para os filtros selecionados.</CardContent></Card> : <TooltipProvider delayDuration={150}>
        <div className="overflow-x-auto rounded-lg border bg-card" aria-label={`Gantt de ${MESES[mes - 1]} de ${ano}`}>
          <table className="w-full border-separate border-spacing-0" style={{ minWidth: 280 + dias.length * 180 }}>
            <thead><tr className="bg-muted"><th className="sticky left-0 z-20 min-w-64 border-b border-r bg-muted p-3 text-left text-xs font-semibold">Colaborador / lotação / setor</th>{dias.map(dia => <th key={dia} className="min-w-44 border-b border-r p-3 text-center"><CalendarDays className="mx-auto mb-1 h-4 w-4 text-primary" /><span className="block text-sm font-semibold">{formatarDia(dia)}</span><span className="block text-xs font-normal text-muted-foreground">Sábado</span></th>)}</tr></thead>
            <tbody>{linhas.map((linha, indice) => <tr key={linha.colaboradorId} className={indice % 2 ? "bg-muted/20" : "bg-background"}>
              <th className={`sticky left-0 z-10 border-b border-r p-3 text-left font-normal ${indice % 2 ? "bg-muted" : "bg-background"}`}><span className="block text-sm font-medium break-words">{linha.nome}</span><span className="mt-1 block text-xs text-muted-foreground break-words">{linha.unidadeCadastro} • {linha.setor}</span></th>
              {dias.map(dia => {
                const alocacao = linha.alocacoes.find(a => a.dia === dia);
                if (!alocacao) return <td key={dia} className="border-b border-r p-3 text-center text-muted-foreground">—</td>;
                const sabado = sabadoPorDiaEAlocacao(alocacao); const conferencia = conferenciaPorAlocacao.get(`${alocacao.sabado_id}:${alocacao.colaborador_id}`);
                return <td key={dia} className="border-b border-r p-2 align-top"><Tooltip><TooltipTrigger asChild><button type="button" className="w-full rounded-md border bg-background p-2 text-left shadow-sm transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Detalhes de ${linha.nome} em ${formatarDia(dia)}`}>
                  <div className="flex flex-wrap items-center justify-between gap-1"><Badge variant="outline">{sabado ? nomeUnidade(sabado.unidade) : "—"}</Badge><span className="text-xs font-medium">{formatarMinutos(alocacao.presenca === "presente" && alocacao.minutos_trabalhados !== null ? alocacao.minutos_trabalhados : alocacao.minutos_previstos_snapshot)}</span></div>
                  <p className="mt-2 truncate text-xs font-medium" title={alocacao.grupo_nome_snapshot ?? "Individual"}>{alocacao.grupo_nome_snapshot ?? "Individual"}{alocacao.lider_snapshot ? " • Líder" : ""}</p>
                  <div className="mt-2 flex flex-wrap gap-1"><Badge variant={alocacao.presenca === "presente" ? "default" : alocacao.presenca === "ausente" ? "secondary" : "outline"}>{presencaNome(alocacao.presenca)}</Badge>{conferencia?.impedimento && <Badge variant="destructive">{conferencia.impedimento}</Badge>}</div>
                </button></TooltipTrigger><TooltipContent side="top" className="w-80 max-w-[calc(100vw-2rem)]"><DetalhesAlocacao alocacao={alocacao} sabado={sabado} conferencia={conferencia} /></TooltipContent></Tooltip></td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </TooltipProvider>}
      <p className="text-xs text-muted-foreground">Os valores exibidos nos cartões seguem os filtros. Os alertas consideram todas as alocações ativas do mês. Nenhuma consulta ou emissão desta tela lança horas.</p>
    </>}
  </section>;
}
