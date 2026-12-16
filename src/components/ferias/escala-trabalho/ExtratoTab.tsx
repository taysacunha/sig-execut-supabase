import { useEffect, useMemo, useState } from "react";
import { CalendarCheck2, ChevronDown, MinusCircle, Plus, PlusCircle, RefreshCw, RotateCcw, WalletCards } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { useAuditoriaExtrato, useEscalaTrabalhoMovimentos, usePresencasColaborador } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, type Alocacao } from "@/lib/escalaTrabalhoCalendario";
import { filtrarExtrato, montarExtrato, saldoTotal, type CategoriaExtrato, type EventoExtrato } from "@/lib/escalaTrabalhoExtrato";
import { formatarDinheiro, minutosRestantes, nomeStatus, totaisQuitacao, type BaixaHoras, type HoraLancada, type QuitacaoHe } from "@/lib/escalaTrabalhoHoras";
import BaixaHorasDialog from "./BaixaHorasDialog";
import ExcluirDefinitivoDialog, { type AlvoExclusao } from "./ExcluirDefinitivoDialog";
import { useUserRole } from "@/hooks/useUserRole";
import CorrecaoMovimentoDialog, { type AlvoCorrecao } from "./CorrecaoMovimentoDialog";
import EditarLancamentoDialog, { type AlvoEdicao } from "./EditarLancamentoDialog";
import DesfazerPresencaDialog from "./DesfazerPresencaDialog";
import EstornoMovimentoDialog, { type AlvoEstorno } from "./EstornoMovimentoDialog";
import LancamentoHorasDialog from "./LancamentoHorasDialog";
import PagamentoStatusDialog, { type AcaoPagamento, type AlvoPagamento } from "./PagamentoStatusDialog";

const ROTULOS: Record<CategoriaExtrato, string> = {
  lancamento: "Lançamento", baixa: "Baixa", preparacao_he: "HE preparada",
  pagamento_he: "HE paga", estorno: "Estorno", presenca: "Presença",
};
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const formatarSaldo = (valor: number) => `${valor < 0 ? "-" : ""}${formatarMinutos(valor)}`;

function IconeEvento({ categoria }: { categoria: CategoriaExtrato }) {
  const classe = "h-4 w-4 text-primary";
  if (categoria === "lancamento") return <PlusCircle className={classe} />;
  if (categoria === "baixa") return <MinusCircle className={classe} />;
  if (categoria === "preparacao_he" || categoria === "pagamento_he") return <WalletCards className={classe} />;
  if (categoria === "estorno") return <RotateCcw className={classe} />;
  return <CalendarCheck2 className={classe} />;
}

export default function ExtratoTab({ editar }: { editar: boolean }) {
  const { isSuperAdmin } = useUserRole();
  const [excluir, setExcluir] = useState<AlvoExclusao>(null);
  const movimentos = useEscalaTrabalhoMovimentos(); const estrutura = useEscalaTrabalhoGrupos();
  const [colaborador, setColaborador] = useState(""); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [categoria, setCategoria] = useState("todos"); const [busca, setBusca] = useState(""); const [ordem, setOrdem] = useState("recentes");
  const [limite, setLimite] = useState(25); const [novo, setNovo] = useState(false);
  const [corrigir, setCorrigir] = useState<AlvoCorrecao>(null); const [editarAlvo, setEditarAlvo] = useState<AlvoEdicao>(null); const [compensar, setCompensar] = useState<HoraLancada | null>(null);
  const [estornar, setEstornar] = useState<AlvoEstorno>(null);
  const [pagamento, setPagamento] = useState<AlvoPagamento>(null); const [desfazerPresenca, setDesfazerPresenca] = useState<Alocacao | null>(null);
  const presencas = usePresencasColaborador(colaborador, !!colaborador);
  const pessoas = useMemo(() => [...(estrutura.data?.colaboradores ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [estrutura.data]);
  const pessoa = pessoas.find(c => c.id === colaborador);
  const horas = movimentos.data?.horas ?? []; const baixas = movimentos.data?.baixas ?? [];
  const quitacoes = movimentos.data?.quitacoes ?? []; const vinculos = movimentos.data?.vinculos ?? [];
  const idsAuditoria = useMemo(() => [
    ...quitacoes.filter(q => q.colaborador_id === colaborador).map(q => q.id),
    ...(presencas.data ?? []).map(a => a.id),
  ], [quitacoes, presencas.data, colaborador]);
  const auditoria = useAuditoriaExtrato(idsAuditoria, !!colaborador);
  const extrato = useMemo(() => colaborador ? montarExtrato({
    colaboradorId: colaborador, horas, baixas, quitacoes, alocacoes: presencas.data ?? [], auditoria: auditoria.data,
  }) : null, [colaborador, horas, baixas, quitacoes, presencas.data, auditoria.data]);
  const filtrados = useMemo(() => {
    const itens = filtrarExtrato(extrato?.eventos ?? [], { de, ate, categoria, busca });
    return ordem === "recentes" ? [...itens].reverse() : itens;
  }, [extrato, de, ate, categoria, busca, ordem]);
  useEffect(() => setLimite(25), [colaborador, de, ate, categoria, busca, ordem]);

  const origemVinculada = (h: HoraLancada) => vinculos.some(v => v.status === "ativo" && v.tipo === "lote" && v.registro_id === h.lote_id);
  const baixaVinculada = (b: BaixaHoras) => vinculos.some(v => v.status === "ativo" && v.tipo === "baixa" && v.registro_id === b.id);
  const abrirPagamento = (q: QuitacaoHe, acao: AcaoPagamento) => {
    const totais = totaisQuitacao(q.id, baixas);
    setPagamento({ quitacao: q, acao, nome: pessoa?.nome ?? "Colaborador", minutos: totais.minutos, valor: totais.valor });
  };
  const erro = movimentos.error ?? estrutura.error ?? presencas.error ?? auditoria.error;

  function acoes(evento: EventoExtrato) {
    if (!editar) return null;
    const h = evento.origem; const b = evento.baixa; const q = evento.quitacao; const a = evento.alocacao;
    if (evento.categoria === "lancamento" && h?.status === "ativo") return <>
      <Button size="sm" variant="outline" onClick={() => setEditarAlvo({ origem: h, nome: pessoa?.nome ?? "Colaborador", vinculadoPresenca: origemVinculada(h) })}>Editar</Button>
      <Button size="sm" variant="outline" disabled={!minutosRestantes(h, baixas)} onClick={() => setCompensar(h)}>Dar baixa / Quitar</Button>
      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setEstornar({ tipo: "origem", id: h.id, titulo: `${pessoa?.nome ?? "Colaborador"}, ${formatarMinutos(h.minutos)}`, detalhe: origemVinculada(h) ? "Este lançamento está vinculado à presença; desfaça a presença para estornar os movimentos juntos." : "O saldo deixará de contar." })}>Estornar</Button>
    </>;
    if (evento.categoria === "baixa" && b?.status === "ativo" && h) return <>
      <Button size="sm" variant="outline" disabled={!!b.grupo_baixa_id} onClick={() => setCorrigir({ tipo: "baixa", baixa: b, origem: h, nome: pessoa?.nome ?? "Colaborador", vinculadoPresenca: baixaVinculada(b) })}>Corrigir</Button>
      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setEstornar({ tipo: "baixa", id: b.id, titulo: `${pessoa?.nome ?? "Colaborador"}, ${formatarMinutos(b.minutos)}`, detalhe: baixaVinculada(b) ? "Esta baixa pertence a uma presença; desfaça a presença para estornar os movimentos juntos." : b.grupo_baixa_id ? "Toda a operação em conjunto, inclusive o outro lado do abatimento, será desfeita e os minutos voltarão às origens." : "Os minutos voltarão à origem." })}>Desfazer</Button>
    </>;
    if (evento.categoria === "preparacao_he" && q && q.status !== "estornado") return <>
      {q.status === "pendente" ? <Button size="sm" onClick={() => abrirPagamento(q, "pagar")}>Informar pagamento</Button> : <><Button size="sm" variant="outline" onClick={() => abrirPagamento(q, "editar")}>Editar data</Button><Button size="sm" variant="outline" onClick={() => abrirPagamento(q, "desfazer")}>Desfazer pago</Button></>}
      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => abrirPagamento(q, "estornar")}>Estornar quitação</Button>
    </>;
    if (evento.categoria === "presenca" && a?.status === "ativo" && a.presenca !== "pendente") return <Button size="sm" variant="outline" onClick={() => setDesfazerPresenca(a)}>Desfazer presença</Button>;
    return null;
  }

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Extrato individual e linha do tempo</h2><p className="text-sm text-muted-foreground">Consulte cada movimento, seu saldo resultante e as correções ou dependências.</p></div>{editar && <Button disabled={!colaborador || !!erro} onClick={() => setNovo(true)}><Plus className="mr-2 h-4 w-4" />Novo lançamento</Button>}</div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Select value={colaborador} onValueChange={setColaborador}><SelectTrigger aria-label="Colaborador do extrato" className="lg:col-span-2"><SelectValue placeholder="Selecione o colaborador" /></SelectTrigger><SelectContent>{pessoas.map(c => <SelectItem key={c.id} value={c.id}>{c.nome} — {c.unidade} • {c.setor}{c.status !== "ativo" ? " (inativo)" : ""}</SelectItem>)}</SelectContent></Select>
      <Input aria-label="Data inicial do extrato" type="date" value={de} onChange={e => setDe(e.target.value)} />
      <Input aria-label="Data final do extrato" type="date" value={ate} onChange={e => setAte(e.target.value)} />
      <Select value={categoria} onValueChange={setCategoria}><SelectTrigger aria-label="Filtrar movimentos do extrato"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os movimentos</SelectItem><SelectItem value="lancamento">Lançamentos</SelectItem><SelectItem value="baixa">Baixas</SelectItem><SelectItem value="preparacao_he">HE preparadas</SelectItem><SelectItem value="pagamento_he">HE pagas</SelectItem><SelectItem value="estorno">Estornos</SelectItem><SelectItem value="presenca">Presenças</SelectItem></SelectContent></Select>
    </div>
    {colaborador && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Input aria-label="Buscar no extrato" placeholder="Buscar motivo ou justificativa..." value={busca} onChange={e => setBusca(e.target.value)} /><Select value={ordem} onValueChange={setOrdem}><SelectTrigger aria-label="Ordem da linha do tempo"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="recentes">Mais recentes primeiro</SelectItem><SelectItem value="antigas">Mais antigas primeiro</SelectItem></SelectContent></Select><Button variant="outline" onClick={() => { setDe(""); setAte(""); setCategoria("todos"); setBusca(""); }}>Limpar filtros</Button></div>}

    {erro ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar o extrato: {erro.message}</p><Button variant="outline" onClick={() => { void movimentos.refetch(); void estrutura.refetch(); void presencas.refetch(); void auditoria.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div>
      : !colaborador ? <Card><CardContent className="py-10 text-center text-muted-foreground">Selecione um colaborador para visualizar o extrato.</CardContent></Card>
      : movimentos.isLoading || estrutura.isLoading || presencas.isLoading || (idsAuditoria.length > 0 && auditoria.isLoading) ? <p className="py-8 text-center text-muted-foreground">Carregando linha do tempo...</p>
      : extrato && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Horas devidas</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-destructive">{formatarMinutos(extrato.saldoFinal.debito)}</p><p className="text-xs text-muted-foreground">Ao fim do histórico</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Crédito disponível</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold text-primary">{formatarMinutos(extrato.saldoFinal.disponivel)}</p><p className="text-xs text-muted-foreground">Pode ser compensado ou pago</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">HE pendente</CardTitle></CardHeader><CardContent><p className="text-2xl font-bold">{formatarMinutos(extrato.saldoFinal.pendente)}</p><p className="text-xs text-muted-foreground">Reservada, sem poder ser usada</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Valores de HE</CardTitle></CardHeader><CardContent><p className="text-sm"><strong>{formatarDinheiro(extrato.valorPendente)}</strong> pendentes</p><p className="text-sm"><strong>{formatarDinheiro(extrato.valorPago)}</strong> pagos</p><p className="mt-1 text-xs text-muted-foreground">Saldo líquido: {formatarSaldo(saldoTotal(extrato.saldoFinal))}</p></CardContent></Card>
        </div>
        <Alert><AlertDescription>O saldo de cada item considera toda a cadeia de operações, inclusive as ocultas pelos filtros. Estornos criam novos eventos e preservam o histórico; somente o superadmin pode excluir definitivamente registros de teste. Os saldos salvos nos sábados anteriores não mudam.</AlertDescription></Alert>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{filtrados.length} evento(s) no filtro</h3><Badge variant="outline">{pessoa?.nome}</Badge></div>
        {!filtrados.length ? <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum movimento encontrado para os filtros selecionados.</CardContent></Card> : <ol className="relative ml-2 space-y-4 border-l pl-5">
          {filtrados.slice(0, limite).map(evento => <li key={evento.id} className="relative">
            <span className="absolute -left-[31px] top-5 rounded-full border bg-background p-1"><IconeEvento categoria={evento.categoria} /></span>
            <Card><CardHeader className="space-y-2 pb-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><div className="flex flex-wrap items-center gap-2"><Badge variant={evento.categoria === "estorno" ? "secondary" : "outline"}>{ROTULOS[evento.categoria]}</Badge><span className="text-sm text-muted-foreground">Referência: {formatarDia(evento.dia)}</span></div><CardTitle className="mt-2 text-base">{evento.titulo}</CardTitle></div><div className="text-right"><p className="font-semibold">{evento.minutos ? formatarMinutos(evento.minutos) : "Sem impacto"}</p>{evento.valor !== null && <p className="text-sm font-medium">{formatarDinheiro(evento.valor)}</p>}</div></div></CardHeader>
              <CardContent className="space-y-3"><p className="text-sm">{evento.descricao}</p>{evento.justificativa && <p className="text-sm text-muted-foreground break-words"><span className="font-medium text-foreground">Justificativa:</span> {evento.justificativa}</p>}
                {evento.quitacao && <Badge variant={evento.quitacao.status === "pago" ? "default" : evento.quitacao.status === "estornado" ? "secondary" : "outline"}>{nomeStatus(evento.quitacao.status)}</Badge>}
                <div className="rounded-md bg-muted/50 p-3 text-xs"><p className="mb-1 font-medium">Saldo após este evento</p><div className="flex flex-wrap gap-x-4 gap-y-1"><span>Deve: <strong>{formatarMinutos(evento.saldo.debito)}</strong></span><span>Disponível: <strong>{formatarMinutos(evento.saldo.disponivel)}</strong></span><span>HE pendente: <strong>{formatarMinutos(evento.saldo.pendente)}</strong></span></div></div>
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Registrado em {dataHora(evento.registradoEm)}</p><div className="flex flex-wrap gap-2">{acoes(evento)}</div></div>
              </CardContent></Card>
          </li>)}
        </ol>}
        {filtrados.length > limite && <div className="text-center"><Button variant="outline" onClick={() => setLimite(n => n + 25)}>Mostrar mais 25 eventos<ChevronDown className="ml-2 h-4 w-4" /></Button></div>}
      </>}

    {isSuperAdmin && colaborador && <Button variant="destructive" onClick={() => setExcluir({ id: colaborador, nome: pessoa?.nome ?? "Colaborador" })}>Excluir registros definitivamente (Superadmin)</Button>}
    <LancamentoHorasDialog open={novo} onOpenChange={setNovo} colaboradores={estrutura.data?.colaboradores ?? []} grupos={estrutura.data?.grupos ?? []} membros={estrutura.data?.membros ?? []} inicial={{ colaborador }} />
    <CorrecaoMovimentoDialog alvo={corrigir} baixas={baixas} onClose={() => setCorrigir(null)} />
    <EditarLancamentoDialog alvo={editarAlvo} baixas={baixas} onClose={() => setEditarAlvo(null)} />
    <BaixaHorasDialog alvo={compensar ? { colaborador, nome: pessoa?.nome ?? "Colaborador", horas: horas.filter(h => h.colaborador_id === colaborador), origem: compensar } : null} baixas={baixas} onClose={() => setCompensar(null)} />
    <ExcluirDefinitivoDialog alvo={excluir} onClose={() => setExcluir(null)} />
    <EstornoMovimentoDialog alvo={estornar} onClose={() => setEstornar(null)} />
    <PagamentoStatusDialog alvo={pagamento} onClose={() => setPagamento(null)} />
    <DesfazerPresencaDialog alocacao={desfazerPresenca} onClose={() => setDesfazerPresenca(null)} />
  </section>;
}
