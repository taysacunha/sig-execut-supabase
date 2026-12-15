import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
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
import { formatarDinheiro, nomeStatus, totaisQuitacao } from "@/lib/escalaTrabalhoHoras";
import PagamentoStatusDialog, { type AcaoPagamento, type AlvoPagamento } from "./PagamentoStatusDialog";

export default function PagamentosTab({ editar }: { editar: boolean }) {
  const movimentos = useEscalaTrabalhoMovimentos(); const estrutura = useEscalaTrabalhoGrupos();
  const [situacao, setSituacao] = useState("todos"); const [competencia, setCompetencia] = useState(""); const [alvo, setAlvo] = useState<AlvoPagamento>(null);
  const linhas = useMemo(() => {
    const quitacoes = movimentos.data?.quitacoes ?? []; const baixas = movimentos.data?.baixas ?? []; const pessoas = estrutura.data?.colaboradores ?? [];
    return quitacoes.map(q => {
      const nome = pessoas.find(c => c.id === q.colaborador_id)?.nome ?? "Colaborador não encontrado"; const totais = totaisQuitacao(q.id, baixas);
      const itens = baixas.filter(b => b.quitacao_id === q.id).sort((a, b) => a.dia.localeCompare(b.dia));
      return { ...q, nome, busca: `${nome} ${q.justificativa}`, ...totais, itens };
    }).filter(q => (situacao === "todos" || q.status === situacao) && (!competencia || q.competencia.startsWith(competencia)))
      .sort((a, b) => b.competencia.localeCompare(a.competencia) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [movimentos.data, estrutura.data, situacao, competencia]);
  const tabela = useTableControls({ data: linhas, searchField: "busca" }); const pagina = Math.min(tabela.currentPage, Math.max(1, tabela.totalPages)); const visiveis = tabela.filteredData.slice((pagina - 1) * tabela.itemsPerPage, pagina * tabela.itemsPerPage);
  const resumo = tabela.filteredData.reduce((r, q) => ({ minutos: r.minutos + q.minutos, valor: Math.round((r.valor + q.valor) * 100) / 100 }), { minutos: 0, valor: 0 });
  const abrir = (q: (typeof linhas)[number], acao: AcaoPagamento) => setAlvo({ quitacao: q, acao, nome: q.nome, minutos: q.minutos, valor: q.valor });
  const erro = movimentos.error ?? estrutura.error;
  return <section className="space-y-4">
    <div><h2 className="text-xl font-semibold">Pagamentos de horas extras</h2><p className="text-sm text-muted-foreground">Preparações feitas na aba Horas e baixas. Tarifa do cargo ou valor excepcional justificado, preservado na preparação.</p></div>
    <Alert><AlertDescription>Pendente já reserva as horas. Desfazer “pago” mantém a reserva; estornar a quitação libera as horas. Nenhum registro estornado pode ser reutilizado.</AlertDescription></Alert>
    <div className="grid gap-3 sm:grid-cols-3"><Input aria-label="Buscar pagamentos" placeholder="Colaborador ou justificativa..." value={tabela.searchTerm} onChange={e => tabela.setSearchTerm(e.target.value)} /><Input aria-label="Filtrar competência" type="month" value={competencia} onChange={e => { setCompetencia(e.target.value); tabela.setCurrentPage(1); }} /><Select value={situacao} onValueChange={v => { setSituacao(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Filtrar situação dos pagamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todas as situações</SelectItem><SelectItem value="pendente">Pendentes</SelectItem><SelectItem value="pago">Pagos</SelectItem><SelectItem value="estornado">Estornados</SelectItem></SelectContent></Select></div>
    <div className="flex flex-wrap gap-5 rounded-md border p-3 text-sm"><span>Filtrado: <strong>{formatarMinutos(resumo.minutos)}</strong></span><span>Total: <strong>{formatarDinheiro(resumo.valor)}</strong></span></div>
    {erro ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar os pagamentos: {erro.message}</p><Button variant="outline" onClick={() => { void movimentos.refetch(); void estrutura.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div> : <div className="rounded-md border overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Competência / quitação</TableHead><TableHead>Horas</TableHead><TableHead>Valor</TableHead><TableHead>Situação / pagamento</TableHead><TableHead>Ações</TableHead></TableRow></TableHeader><TableBody>
      {movimentos.isLoading || estrutura.isLoading ? <TableRow><TableCell colSpan={6} className="py-8 text-center">Carregando pagamentos...</TableCell></TableRow> : !visiveis.length ? <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum pagamento encontrado.</TableCell></TableRow> : visiveis.map(q => <TableRow key={q.id}><TableCell className="min-w-40"><p className="font-medium">{q.nome}</p><p className="text-xs text-muted-foreground">{q.cargo_nome_snapshot ?? "Cargo não registrado no pagamento antigo"}{q.tarifa_excepcional ? ` • Valor excepcional: ${q.justificativa_tarifa}` : " • Tarifa padrão"}</p><p className="text-xs text-muted-foreground">{q.justificativa}</p><ul className="mt-1 text-xs text-muted-foreground">{q.itens.map(b => <li key={b.id}>{formatarDia(b.dia)}: {formatarMinutos(b.minutos)} × {formatarDinheiro(Number(b.valor_hora))} = {formatarDinheiro(Number(b.valor_total))}{b.status === "estornado" ? " (estornado)" : ""}</li>)}</ul></TableCell><TableCell><p>{q.competencia.slice(0, 7).split("-").reverse().join("/")}</p><p className="text-xs text-muted-foreground">Quitação: {formatarDia(q.dia)}</p></TableCell><TableCell>{formatarMinutos(q.minutos)}</TableCell><TableCell className="font-medium">{formatarDinheiro(q.valor)}</TableCell><TableCell><Badge variant={q.status === "pago" ? "default" : q.status === "estornado" ? "secondary" : "outline"}>{nomeStatus(q.status)}</Badge>{q.data_pagamento && <p className="mt-1 text-xs">{formatarDia(q.data_pagamento)}</p>}{q.status === "estornado" && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{q.estorno_justificativa}</p>}</TableCell><TableCell><div className="flex min-w-44 flex-col gap-1">{editar && q.status === "pendente" && <><Button size="sm" onClick={() => abrir(q, "pagar")}>Informar pagamento</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => abrir(q, "estornar")}>Estornar quitação</Button></>}{editar && q.status === "pago" && <><Button size="sm" variant="outline" onClick={() => abrir(q, "editar")}>Editar data</Button><Button size="sm" variant="outline" onClick={() => abrir(q, "desfazer")}>Desfazer pago</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => abrir(q, "estornar")}>Estornar quitação</Button></>}</div></TableCell></TableRow>)}
    </TableBody></Table></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">{tabela.filteredData.length} quitação(ões)</span><div className="flex items-center gap-2"><Select value={String(tabela.itemsPerPage)} onValueChange={v => tabela.setItemsPerPage(Number(v))}><SelectTrigger aria-label="Pagamentos por página" className="w-24"><SelectValue /></SelectTrigger><SelectContent>{[25, 50, 100].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Página anterior de pagamentos" disabled={pagina <= 1} onClick={() => tabela.setCurrentPage(pagina - 1)}><ChevronLeft className="h-4 w-4" /></Button><span>{pagina} / {Math.max(1, tabela.totalPages)}</span><Button variant="outline" size="icon" aria-label="Próxima página de pagamentos" disabled={pagina >= tabela.totalPages} onClick={() => tabela.setCurrentPage(pagina + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    <PagamentoStatusDialog alvo={alvo} onClose={() => setAlvo(null)} />
  </section>;
}
