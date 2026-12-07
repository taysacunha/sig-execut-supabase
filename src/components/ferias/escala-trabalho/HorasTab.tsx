import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, RotateCcw, WalletCards } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { useEscalaTrabalhoMovimentos } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { useTableControls } from "@/hooks/useTableControls";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { minutosRestantes, nomeMotivo, nomeNatureza, nomeStatus, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import CompensacaoDialog from "./CompensacaoDialog";
import EstornoMovimentoDialog, { type AlvoEstorno } from "./EstornoMovimentoDialog";
import LancamentoHorasDialog from "./LancamentoHorasDialog";
import PagamentoHeDialog from "./PagamentoHeDialog";

export default function HorasTab({ editar }: { editar: boolean }) {
  const movimentos = useEscalaTrabalhoMovimentos(); const estrutura = useEscalaTrabalhoGrupos();
  const [novo, setNovo] = useState(false); const [natureza, setNatureza] = useState("todos"); const [situacao, setSituacao] = useState("ativo"); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [compensar, setCompensar] = useState<HoraLancada | null>(null); const [pagar, setPagar] = useState<HoraLancada | null>(null); const [estornar, setEstornar] = useState<AlvoEstorno>(null);
  const linhas = useMemo(() => {
    const horas = movimentos.data?.horas ?? []; const baixas = movimentos.data?.baixas ?? []; const pessoas = estrutura.data?.colaboradores ?? [];
    return horas.map(h => {
      const pessoa = pessoas.find(c => c.id === h.colaborador_id); const nome = pessoa?.nome ?? "Colaborador não encontrado";
      return { ...h, nome, busca: `${nome} ${pessoa?.unidade ?? ""} ${pessoa?.setor ?? ""} ${h.justificativa}`, restante: minutosRestantes(h, baixas), baixas: baixas.filter(b => b.origem_id === h.id) };
    }).filter(h => (natureza === "todos" || h.natureza === natureza) && (situacao === "todos" || h.status === situacao) && (!de || h.dia >= de) && (!ate || h.dia <= ate))
      .sort((a, b) => b.dia.localeCompare(a.dia) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [movimentos.data, estrutura.data, natureza, situacao, de, ate]);
  const tabela = useTableControls({ data: linhas, searchField: "busca" }); const pagina = Math.min(tabela.currentPage, Math.max(1, tabela.totalPages));
  const visiveis = tabela.filteredData.slice((pagina - 1) * tabela.itemsPerPage, pagina * tabela.itemsPerPage);
  const nomeDe = (h: HoraLancada | null) => h ? estrutura.data?.colaboradores.find(c => c.id === h.colaborador_id)?.nome ?? "Colaborador" : "";
  const erro = movimentos.error ?? estrutura.error;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Horas e baixas</h2><p className="text-sm text-muted-foreground">Lançamentos manuais em minutos inteiros, com consumo parcial e histórico preservado.</p></div>{editar && <Button onClick={() => setNovo(true)} disabled={!!erro}><Plus className="mr-2 h-4 w-4" />Novo lançamento</Button>}</div>
    <Alert><AlertDescription>Para corrigir quantidade, data ou motivo, estorne o lançamento e cadastre outro. Origens com baixas ativas exigem que essas baixas sejam desfeitas primeiro.</AlertDescription></Alert>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Input aria-label="Buscar lançamentos" placeholder="Nome, unidade, setor ou justificativa..." value={tabela.searchTerm} onChange={e => tabela.setSearchTerm(e.target.value)} /><Select value={natureza} onValueChange={v => { setNatureza(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Filtrar tipo de horas"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Débitos e créditos</SelectItem><SelectItem value="debito">Horas devidas</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select><Select value={situacao} onValueChange={v => { setSituacao(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Filtrar situação dos lançamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ativo">Ativos</SelectItem><SelectItem value="estornado">Estornados</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent></Select><div><Input aria-label="Data inicial dos lançamentos" type="date" value={de} onChange={e => { setDe(e.target.value); tabela.setCurrentPage(1); }} /></div><Input aria-label="Data final dos lançamentos" type="date" value={ate} onChange={e => { setAte(e.target.value); tabela.setCurrentPage(1); }} /></div>
    {erro ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar as horas: {erro.message}</p><Button variant="outline" onClick={() => { void movimentos.refetch(); void estrutura.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div> : <div className="rounded-md border overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Data / tipo</TableHead><TableHead>Lançado</TableHead><TableHead>Disponível</TableHead><TableHead>Baixas e situação</TableHead><TableHead>Ações</TableHead></TableRow></TableHeader><TableBody>
      {movimentos.isLoading || estrutura.isLoading ? <TableRow><TableCell colSpan={6} className="py-8 text-center">Carregando horas...</TableCell></TableRow> : !visiveis.length ? <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum lançamento encontrado.</TableCell></TableRow> : visiveis.map(h => <TableRow key={h.id}>
        <TableCell className="min-w-40"><p className="font-medium">{h.nome}</p><p className="text-xs text-muted-foreground">{h.justificativa}</p></TableCell>
        <TableCell className="min-w-40"><p>{formatarDia(h.dia)}</p><p className="text-xs">{nomeNatureza(h.natureza)}</p><p className="text-xs text-muted-foreground">{nomeMotivo(h.motivo)}</p></TableCell>
        <TableCell>{formatarMinutos(h.minutos)}</TableCell><TableCell><Badge variant={h.restante > 0 ? "outline" : "secondary"}>{formatarMinutos(h.restante)}</Badge></TableCell>
        <TableCell className="min-w-64"><Badge variant={h.status === "ativo" ? "default" : "secondary"}>{nomeStatus(h.status)}</Badge>{h.status === "estornado" && <p className="mt-1 text-xs text-muted-foreground">{h.estorno_justificativa}</p>}<ul className="mt-2 space-y-2">{h.baixas.map(b => <li key={b.id} className="text-xs"><span className={b.status === "estornado" ? "line-through text-muted-foreground" : ""}>{formatarDia(b.dia)}: {formatarMinutos(b.minutos)} — {nomeMotivo(b.motivo)} ({nomeStatus(b.status)})</span>{editar && b.status === "ativo" && b.tipo === "compensacao" && <Button variant="ghost" size="sm" className="ml-1 h-6 px-2" aria-label={`Desfazer baixa de ${formatarDia(b.dia)}`} onClick={() => setEstornar({ tipo: "baixa", id: b.id, titulo: `${h.nome}, ${formatarMinutos(b.minutos)}`, detalhe: "Os minutos voltarão à origem." })}><RotateCcw className="h-3 w-3 text-primary" /></Button>}</li>)}</ul></TableCell>
        <TableCell><div className="flex min-w-32 flex-col gap-1">{editar && h.status === "ativo" && <><Button size="sm" variant="outline" disabled={!h.restante} onClick={() => setCompensar(h)}>Dar baixa</Button>{h.natureza === "credito" && <Button size="sm" variant="outline" disabled={!h.restante} onClick={() => setPagar(h)}><WalletCards className="mr-1 h-3 w-3" />Preparar HE</Button>}<Button size="sm" variant="ghost" className="text-destructive" onClick={() => setEstornar({ tipo: "origem", id: h.id, titulo: `${h.nome}, ${formatarMinutos(h.minutos)}`, detalhe: h.baixas.some(b => b.status === "ativo") ? "Há baixas ativas: desfaça-as antes; o banco impedirá o estorno enquanto existirem dependências." : "O saldo deixará de contar." })}>Estornar</Button></>}</div></TableCell>
      </TableRow>)}</TableBody></Table></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">{tabela.filteredData.length} lançamento(s)</span><div className="flex items-center gap-2"><Select value={String(tabela.itemsPerPage)} onValueChange={v => tabela.setItemsPerPage(Number(v))}><SelectTrigger aria-label="Lançamentos por página" className="w-24"><SelectValue /></SelectTrigger><SelectContent>{[25, 50, 100].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Página anterior de lançamentos" disabled={pagina <= 1} onClick={() => tabela.setCurrentPage(pagina - 1)}><ChevronLeft className="h-4 w-4" /></Button><span>{pagina} / {Math.max(1, tabela.totalPages)}</span><Button variant="outline" size="icon" aria-label="Próxima página de lançamentos" disabled={pagina >= tabela.totalPages} onClick={() => tabela.setCurrentPage(pagina + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    <LancamentoHorasDialog open={novo} onOpenChange={setNovo} colaboradores={estrutura.data?.colaboradores ?? []} grupos={estrutura.data?.grupos ?? []} membros={estrutura.data?.membros ?? []} />
    <CompensacaoDialog origem={compensar} restante={compensar ? minutosRestantes(compensar, movimentos.data?.baixas ?? []) : 0} nome={nomeDe(compensar)} onClose={() => setCompensar(null)} />
    <PagamentoHeDialog origem={pagar} restante={pagar ? minutosRestantes(pagar, movimentos.data?.baixas ?? []) : 0} nome={nomeDe(pagar)} onClose={() => setPagar(null)} />
    <EstornoMovimentoDialog alvo={estornar} onClose={() => setEstornar(null)} />
  </section>;
}
