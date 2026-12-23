import { useMemo, useState } from "react";
import { CheckCheck, ChevronDown, ChevronLeft, ChevronRight, FileText, Pencil, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { useEscalaTrabalhoMovimentos } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { useTableControls } from "@/hooks/useTableControls";
import { useUserRole } from "@/hooks/useUserRole";
import { resumoHoras, saldosAbertos } from "@/lib/escalaTrabalhoBaixas";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { formatarDinheiro, minutosRestantes, nomeMotivo, nomeNatureza, nomeStatus, totaisQuitacao, valorHoraExtra } from "@/lib/escalaTrabalhoHoras";
import BaixaHorasDialog, { type AlvoBaixa } from "./BaixaHorasDialog";
import EditarLancamentoDialog, { type AlvoEdicao } from "./EditarLancamentoDialog";
import EstornoMovimentoDialog, { type AlvoEstorno } from "./EstornoMovimentoDialog";
import ExcluirDefinitivoDialog, { type AlvoExclusao } from "./ExcluirDefinitivoDialog";
import LancamentoHorasDialog from "./LancamentoHorasDialog";
import SaldoHorasPdfDialog from "./SaldoHorasPdfDialog";
import QuitarDiaDialog from "./QuitarDiaDialog";
import PagamentoStatusDialog, { type AcaoPagamento, type AlvoPagamento } from "./PagamentoStatusDialog";

export default function HorasTab({ editar }: { editar: boolean }) {
  const movimentos = useEscalaTrabalhoMovimentos(); const estrutura = useEscalaTrabalhoGrupos(); const { isSuperAdmin } = useUserRole();
  const [novo, setNovo] = useState(false); const [pdf, setPdf] = useState(false); const [quitarDia, setQuitarDia] = useState(false); const [natureza, setNatureza] = useState("todos"); const [situacao, setSituacao] = useState("ativo"); const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [expandido, setExpandido] = useState<Set<string>>(new Set()); const [baixar, setBaixar] = useState<AlvoBaixa>(null); const [editarAlvo, setEditarAlvo] = useState<AlvoEdicao>(null);
  const [estornar, setEstornar] = useState<AlvoEstorno>(null); const [excluir, setExcluir] = useState<AlvoExclusao>(null); const [pagamento, setPagamento] = useState<AlvoPagamento>(null);
  const baixas = movimentos.data?.baixas ?? []; const quitacoes = movimentos.data?.quitacoes ?? []; const vinculos = movimentos.data?.vinculos ?? [];
  const linhas = useMemo(() => {
    const pessoas = estrutura.data?.colaboradores ?? [];
    const filtradas = (movimentos.data?.horas ?? []).filter(h => (natureza === "todos" || h.natureza === natureza) && (situacao === "todos" || h.status === situacao) && (!de || h.dia >= de) && (!ate || h.dia <= ate));
    const ids = [...new Set(filtradas.map(h => h.colaborador_id))];
    return ids.map(id => {
      const pessoa = pessoas.find(c => c.id === id); const nome = pessoa?.nome ?? "Colaborador não encontrado";
      const horas = filtradas.filter(h => h.colaborador_id === id).sort((a, b) => a.dia.localeCompare(b.dia) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      return { id, nome, tarifa: pessoa?.valor_hora_extra ?? null, cargo: pessoa?.cargo, unidade: pessoa?.unidade, setor: pessoa?.setor, horas, resumo: resumoHoras(horas, movimentos.data?.baixas ?? [], movimentos.data?.quitacoes ?? []), busca: `${nome} ${pessoa?.unidade ?? ""} ${pessoa?.setor ?? ""} ${horas.map(h => h.justificativa).join(" ")}` };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [movimentos.data, estrutura.data, natureza, situacao, de, ate]);
  const tabela = useTableControls({ data: linhas, searchField: "busca" }); const pagina = Math.min(tabela.currentPage, Math.max(1, tabela.totalPages));
  const visiveis = tabela.filteredData.slice((pagina - 1) * tabela.itemsPerPage, pagina * tabela.itemsPerPage);
  const erro = movimentos.error ?? estrutura.error;
  const alternar = (id: string) => setExpandido(anterior => { const n = new Set(anterior); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const abrirPagamento = (id: string, acao: AcaoPagamento, nome: string) => {
    const q = quitacoes.find(q => q.id === id); if (!q) return;
    const totais = totaisQuitacao(q.id, baixas); setPagamento({ quitacao: q, acao, nome, minutos: totais.minutos, valor: totais.valor });
  };
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Horas e baixas</h2><p className="text-sm text-muted-foreground">Um colaborador por linha. Clique no nome para conferir as origens de cada dia e suas baixas.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPdf(true)} disabled={!!erro || !movimentos.data?.horas.length}><FileText className="mr-2 h-4 w-4 text-primary" />Gerar PDF</Button>{editar && <Button variant="outline" onClick={() => setQuitarDia(true)} disabled={!!erro || !movimentos.data?.horas.length}><CheckCheck className="mr-2 h-4 w-4 text-primary" />Quitar débitos do dia</Button>}{editar && <Button onClick={() => setNovo(true)} disabled={!!erro}><Plus className="mr-2 h-4 w-4" />Novo lançamento</Button>}</div></div>
    <Alert><AlertDescription>Os totais correspondem aos lançamentos incluídos nos filtros. Crédito disponível e horas devidas continuam separados; os saldos “a ser compensado pelo colaborador” e “a ser pago pela empresa” mostram a diferença entre o que continua em aberto e são informativos, sem abatimento automático. Horas reservadas para pagamento não podem ser usadas em outra baixa. Previsão usa a tarifa atual do cargo, se o crédito filtrado for convertido em pagamento; não é uma quitação.</AlertDescription></Alert>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Input aria-label="Buscar lançamentos" placeholder="Nome, unidade, setor ou justificativa..." value={tabela.searchTerm} onChange={e => tabela.setSearchTerm(e.target.value)} /><Select value={natureza} onValueChange={v => { setNatureza(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Filtrar tipo de horas"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Débitos e créditos</SelectItem><SelectItem value="debito">Horas devidas</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select><Select value={situacao} onValueChange={v => { setSituacao(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Filtrar situação dos lançamentos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ativo">Ativos</SelectItem><SelectItem value="estornado">Estornados</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent></Select><Input aria-label="Data inicial dos lançamentos" type="date" value={de} onChange={e => { setDe(e.target.value); tabela.setCurrentPage(1); }} /><Input aria-label="Data final dos lançamentos" type="date" value={ate} onChange={e => { setAte(e.target.value); tabela.setCurrentPage(1); }} /></div>
    {erro ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar as horas: {erro.message}</p><Button variant="outline" onClick={() => { void movimentos.refetch(); void estrutura.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div> : movimentos.isLoading || estrutura.isLoading ? <p className="py-8 text-center">Carregando horas...</p> : !visiveis.length ? <p className="rounded-md border py-8 text-center text-muted-foreground">Nenhum lançamento encontrado.</p> : <div className="space-y-3">{visiveis.map(c => {
      const aberto = expandido.has(c.id); const r = c.resumo; const s = saldosAbertos(r);
      return <article key={c.id} className="overflow-hidden rounded-lg border-2 border-border shadow-sm" aria-label={`Horas de ${c.nome}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/40 p-4">
          <Button variant="ghost" className="h-auto justify-start gap-2 p-1 text-left hover:bg-muted hover:text-foreground" aria-expanded={aberto} aria-controls={`horas-${c.id}`} onClick={() => alternar(c.id)}><ChevronDown className={`h-4 w-4 shrink-0 text-primary transition-transform ${aberto ? "rotate-180" : ""}`} /><span><span className="block text-base font-semibold">{c.nome}</span><span className="block text-xs font-normal text-muted-foreground">{c.unidade} • {c.setor} — {c.horas.length} lançamento(s)</span></span></Button>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm"><span>Créditos lançados: <strong>{formatarMinutos(r.creditoLancado)}</strong></span><span>Débitos lançados: <strong>{formatarMinutos(r.debitoLancado)}</strong></span></div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t bg-muted/30 px-4 py-3 text-sm">
          <span>Crédito disponível: <strong className="text-primary">{formatarMinutos(r.credito)}</strong></span><span>Deve: <strong className="text-destructive">{formatarMinutos(r.debito)}</strong></span><span>HE pendente: <strong>{formatarMinutos(r.reservado)}</strong></span><span>HE paga: <strong>{formatarMinutos(r.pago)}</strong></span><span>Previsão do crédito disponível: <strong>{c.tarifa === null ? "Cargo sem tarifa" : formatarDinheiro(c.horas.filter(h => h.natureza === "credito").reduce((s, h) => s + valorHoraExtra(minutosRestantes(h, baixas), c.tarifa), 0))}</strong></span></div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-4 py-3 text-sm">
          <Badge variant="outline" className="whitespace-normal text-sm font-normal">Saldo devedor a ser compensado pelo colaborador: <strong className="ml-1 text-destructive">{formatarMinutos(s.colaboradorDeve)}</strong></Badge><Badge variant="outline" className="whitespace-normal text-sm font-normal">Saldo a ser pago pela empresa: <strong className="ml-1 text-primary">{formatarMinutos(s.empresaDeve)}</strong>{s.empresaDeve > 0 && c.tarifa !== null && <span className="ml-1 text-muted-foreground">({formatarDinheiro(valorHoraExtra(s.empresaDeve, c.tarifa))})</span>}</Badge>{!r.credito && !r.debito && <Badge variant="secondary">{r.reservado ? "Sem saldo em aberto" : "Quitado / Sem pendências"}</Badge>}
          {editar && <Button size="sm" variant="outline" className="sm:ml-auto" disabled={!r.credito && !r.debito} onClick={() => setBaixar({ colaborador: c.id, nome: c.nome, horas: c.horas })}>Dar baixa / Quitar total</Button>}
        </div>
        {aberto && <div id={`horas-${c.id}`} className="space-y-3 border-t p-4"><p className="text-xs text-muted-foreground">Cada origem mantém sua própria quantidade, saldo e histórico. Baixas em conjunto são desfeitas integralmente; pagamentos são desfeitos pela quitação.</p><div className="grid gap-4 lg:grid-cols-2">{(["credito", "debito"] as const).map(tipo => <section key={tipo} aria-label={tipo === "credito" ? `Créditos de ${c.nome}` : `Débitos de ${c.nome}`} className="min-w-0 space-y-3 rounded-lg border bg-muted/10 p-3"><h3 className={`border-b pb-2 font-semibold ${tipo === "credito" ? "text-primary" : "text-destructive"}`}>{tipo === "credito" ? "Imobiliária deve — Créditos" : "Colaborador deve — Débitos"} • {formatarMinutos(tipo === "credito" ? r.credito : r.debito)}</h3>{!c.horas.some(h => h.natureza === tipo) && <p className="text-sm text-muted-foreground">Nenhum lançamento deste tipo.</p>}{c.horas.filter(h => h.natureza === tipo).map(h => {
          const restante = minutosRestantes(h, baixas); const consumos = baixas.filter(b => b.origem_id === h.id);
          return <div key={h.id} className="rounded-md border p-3 space-y-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{formatarDia(h.dia)} — {nomeMotivo(h.motivo)}</p><p className="text-xs text-muted-foreground">{nomeNatureza(h.natureza)} • {h.justificativa}</p></div><Badge variant={h.status === "ativo" ? "outline" : "secondary"}>{nomeStatus(h.status)}</Badge></div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm"><span>Lançado: <strong>{formatarMinutos(h.minutos)}</strong></span><span>Disponível nesta origem: <strong>{formatarMinutos(restante)}</strong></span></div>
            {h.status === "estornado" && <p className="text-xs text-muted-foreground">{h.estorno_justificativa}</p>}
            {h.status === "ativo" && h.updated_at !== h.created_at && <p className="text-xs text-muted-foreground">Editado em {new Date(h.updated_at).toLocaleDateString("pt-BR")}</p>}
            {consumos.length > 0 && <ul className="space-y-2 border-l pl-3">{consumos.map(b => {
              const q = b.quitacao_id ? quitacoes.find(q => q.id === b.quitacao_id) : null;
              return <li key={b.id} className="text-xs space-y-1"><p className={b.status === "estornado" ? "line-through text-muted-foreground" : ""}>{formatarDia(b.dia)}: <strong>{formatarMinutos(b.minutos)}</strong> — {nomeMotivo(b.motivo)} ({nomeStatus(b.status)}){b.grupo_baixa_id ? " • operação em conjunto" : ""}{q?.tarifa_excepcional && <span className="font-medium"> • Tarifa excepcional: {q.justificativa_tarifa}</span>}{q ? ` • ${nomeStatus(q.status)}${q.data_pagamento ? ` em ${formatarDia(q.data_pagamento)}` : ""} • ${formatarDinheiro(Number(b.valor_hora))}/h = ${formatarDinheiro(Number(b.valor_total))}` : ""}</p><p className="text-muted-foreground">{b.justificativa}</p>
                {editar && b.status === "ativo" && b.tipo === "compensacao" && <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEstornar({ tipo: "baixa", id: b.id, titulo: `${c.nome}, ${formatarMinutos(b.minutos)}`, detalhe: b.grupo_baixa_id ? "Toda esta operação em conjunto será desfeita, inclusive o outro lado do abatimento, devolvendo os minutos às respectivas origens." : "Os minutos voltarão à origem." })}><RotateCcw className="mr-1 h-3 w-3 text-primary" />{b.grupo_baixa_id ? "Desfazer operação" : "Desfazer baixa"}</Button>}
                {editar && q && q.status !== "estornado" && <div className="flex flex-wrap gap-1">{q.status === "pendente" ? <Button size="sm" variant="outline" onClick={() => abrirPagamento(q.id, "pagar", c.nome)}>Informar pagamento</Button> : <><Button size="sm" variant="outline" onClick={() => abrirPagamento(q.id, "editar", c.nome)}>Editar data</Button><Button size="sm" variant="outline" onClick={() => abrirPagamento(q.id, "desfazer", c.nome)}>Desfazer pago</Button></>}<Button size="sm" variant="ghost" className="text-destructive" onClick={() => abrirPagamento(q.id, "estornar", c.nome)}>Estornar quitação</Button></div>}
              </li>;
            })}</ul>}
            {editar && h.status === "ativo" && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!restante} onClick={() => setBaixar({ colaborador: c.id, nome: c.nome, horas: c.horas, origem: h })}>Dar baixa / Quitar</Button><Button size="sm" variant="outline" onClick={() => setEditarAlvo({ origem: h, nome: c.nome, vinculadoPresenca: vinculos.some(v => v.status === "ativo" && v.tipo === "lote" && v.registro_id === h.lote_id) })}><Pencil className="mr-1 h-3 w-3" />Editar</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => setEstornar({ tipo: "origem", id: h.id, titulo: `${c.nome}, ${formatarMinutos(h.minutos)} de ${formatarDia(h.dia)}`, detalhe: "Desfaça primeiro as baixas ou a presença vinculada. A origem deixará de contar no saldo, sem apagar o histórico." })}>Estornar lançamento</Button></div>}
          </div>;
        })}</section>)}</div>{isSuperAdmin && <div className="border-t pt-3"><Button size="sm" variant="destructive" onClick={() => setExcluir({ id: c.id, nome: c.nome })}>Excluir registros definitivamente (Superadmin)</Button><p className="mt-1 text-xs text-muted-foreground">Apaga todos os registros deste colaborador no módulo, não apenas os filtrados. Não pode ser desfeito.</p></div>}</div>}
      </article>;
    })}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">{tabela.filteredData.length} colaborador(es)</span><div className="flex items-center gap-2"><Select value={String(tabela.itemsPerPage)} onValueChange={v => tabela.setItemsPerPage(Number(v))}><SelectTrigger aria-label="Colaboradores por página" className="w-24"><SelectValue /></SelectTrigger><SelectContent>{[25, 50, 100].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Página anterior de lançamentos" disabled={pagina <= 1} onClick={() => tabela.setCurrentPage(pagina - 1)}><ChevronLeft className="h-4 w-4" /></Button><span>{pagina} / {Math.max(1, tabela.totalPages)}</span><Button variant="outline" size="icon" aria-label="Próxima página de lançamentos" disabled={pagina >= tabela.totalPages} onClick={() => tabela.setCurrentPage(pagina + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    <LancamentoHorasDialog open={novo} onOpenChange={setNovo} colaboradores={estrutura.data?.colaboradores ?? []} grupos={estrutura.data?.grupos ?? []} membros={estrutura.data?.membros ?? []} />
    <BaixaHorasDialog alvo={baixar} baixas={baixas} onClose={() => setBaixar(null)} />
    <EditarLancamentoDialog alvo={editarAlvo} baixas={baixas} onClose={() => setEditarAlvo(null)} />
    <EstornoMovimentoDialog alvo={estornar} onClose={() => setEstornar(null)} />
    <PagamentoStatusDialog alvo={pagamento} onClose={() => setPagamento(null)} />
    <SaldoHorasPdfDialog open={pdf} onOpenChange={setPdf} dados={{ horas: movimentos.data?.horas ?? [], baixas, quitacoes, colaboradores: estrutura.data?.colaboradores ?? [] }} sugeridos={tabela.filteredData.map(c => c.id)} de={de} ate={ate} />
    <QuitarDiaDialog open={quitarDia} onOpenChange={setQuitarDia} horas={movimentos.data?.horas ?? []} baixas={baixas} colaboradores={estrutura.data?.colaboradores ?? []} />
    <ExcluirDefinitivoDialog alvo={excluir} onClose={() => setExcluir(null)} />
  </section>;
}
