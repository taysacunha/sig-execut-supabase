import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, Power, ChevronLeft, ChevronRight, RefreshCw, FileDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { MultiSelect } from "@/components/ui/multi-select";
import { useSystemAccess } from "@/hooks/useSystemAccess";
import { useTableControls } from "@/hooks/useTableControls";
import { useEscalaTrabalhoGrupos, useSalvarGrupoModelo } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import type { GrupoModelo } from "@/lib/escalaTrabalhoGrupos";
import GrupoTrabalhoDialog from "./GrupoTrabalhoDialog";
import GruposTrabalhoPdfDialog from "./GruposTrabalhoPdfDialog";

export default function GruposTrabalhoTab() {
  const { data, isLoading, error, refetch } = useEscalaTrabalhoGrupos();
  const { canEdit } = useSystemAccess();
  const editar = canEdit("ferias");
  const salvar = useSalvarGrupoModelo();
  const [open, setOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [grupo, setGrupo] = useState<GrupoModelo | null>(null);
  const [leitura, setLeitura] = useState(false);
  const [situacao, setSituacao] = useState("ativos");
  const [unidades, setUnidades] = useState<string[]>([]);
  const [setores, setSetores] = useState<string[]>([]);
  const [alterar, setAlterar] = useState<GrupoModelo | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const linhas = useMemo(() => (data?.grupos ?? []).filter(g => situacao === "todos" || g.ativo === (situacao === "ativos")).map(g => {
    const integrantes = (data?.membros ?? []).filter(m => m.grupo_id === g.id).map(m => ({ ...m, pessoa: data?.colaboradores.find(c => c.id === m.colaborador_id) }));
    const lideres = integrantes.filter(m => m.is_lider).map(m => m.pessoa?.nome ?? "Indisponível").join(", ");
    return { ...g, integrantes, lideres, busca: [g.nome, g.descricao, ...integrantes.map(m => `${m.pessoa?.nome} ${m.pessoa?.unidade} ${m.pessoa?.setor}`)].join(" ") };
  }).filter(g => (!unidades.length || g.integrantes.some(m => unidades.includes(m.pessoa?.unidade_id ?? ""))) && (!setores.length || g.integrantes.some(m => setores.includes(m.pessoa?.setor_titular_id ?? "")))), [data, situacao, unidades, setores]);
  const tabela = useTableControls({ data: linhas, searchField: "busca" });
  const pagina = Math.min(tabela.currentPage, Math.max(1, tabela.totalPages));
  const visiveis = tabela.filteredData.slice((pagina - 1) * tabela.itemsPerPage, pagina * tabela.itemsPerPage);

  async function confirmarSituacao() {
    if (!alterar) return;
    try {
      await salvar.mutateAsync({ grupo: alterar, nome: alterar.nome, descricao: alterar.descricao ?? "", ativo: !alterar.ativo,
        membros: (data?.membros ?? []).filter(m => m.grupo_id === alterar.id).map(m => ({ colaborador_id: m.colaborador_id, is_lider: m.is_lider })),
      });
      toast.success(alterar.ativo ? "Grupo desativado. Histórico preservado." : "Grupo reativado.");
      setAlterar(null);
    } catch (e) { setErroAcao(e instanceof Error ? e.message : "Não foi possível alterar o grupo."); }
  }

  function abrir(g: GrupoModelo | null, consulta: boolean) { setGrupo(g); setLeitura(consulta); setOpen(true); }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Grupos de Trabalho</h2><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPdfOpen(true)} disabled={isLoading || !!error || !data?.grupos.length}><FileDown className="h-4 w-4 mr-2" />Gerar PDF</Button>{editar && <Button onClick={() => abrir(null, false)} disabled={isLoading || !!error}><Plus className="h-4 w-4 mr-2" />Novo Grupo de Trabalho</Button>}</div></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Input aria-label="Buscar grupos e integrantes" placeholder="Buscar grupo, líder ou integrante..." value={tabela.searchTerm} onChange={e => tabela.setSearchTerm(e.target.value)} />
      <MultiSelect options={(data?.unidades ?? []).map(u => ({ value: u.id, label: u.nome }))} selected={unidades} onChange={ids => { setUnidades(ids); tabela.setCurrentPage(1); }} searchable placeholder="Todas as unidades" />
      <MultiSelect options={(data?.setores ?? []).map(s => ({ value: s.id, label: s.nome }))} selected={setores} onChange={ids => { setSetores(ids); tabela.setCurrentPage(1); }} searchable placeholder="Todos os setores" />
      <Select value={situacao} onValueChange={v => { setSituacao(v); tabela.setCurrentPage(1); }}><SelectTrigger aria-label="Situação dos grupos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ativos">Ativos</SelectItem><SelectItem value="inativos">Inativos</SelectItem><SelectItem value="todos">Todos</SelectItem></SelectContent></Select>
    </div>
    {error ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar os grupos: {error.message}</p><Button variant="outline" onClick={() => void refetch()}><RefreshCw className="h-4 w-4 mr-2" />Tentar novamente</Button></div> : <div className="rounded-md border overflow-x-auto"><Table>
      <TableHeader><TableRow><TableHead><Button variant="ghost" onClick={() => tabela.setSorting("nome")}>Grupo</Button></TableHead><TableHead>Líder(es)</TableHead><TableHead>Integrantes</TableHead><TableHead>Unidade(s) / Setor(es)</TableHead><TableHead>Situação</TableHead><TableHead>Ações</TableHead></TableRow></TableHeader>
      <TableBody>{isLoading ? <TableRow><TableCell colSpan={6} className="py-8 text-center">Carregando grupos...</TableCell></TableRow> : !visiveis.length ? <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum grupo encontrado.</TableCell></TableRow> : visiveis.map(g => <TableRow key={g.id}>
        <TableCell className="font-medium min-w-36 max-w-64 break-words">{g.nome}</TableCell><TableCell className="min-w-36 max-w-64 break-words">{g.lideres || "Sem líder definido"}</TableCell>
        <TableCell>{g.integrantes.length}{g.integrantes.some(m => m.pessoa?.status !== "ativo") && <Badge variant="secondary" className="block mt-1">Há inativos</Badge>}</TableCell>
        <TableCell className="min-w-44 max-w-72 text-sm break-words">{[...new Set(g.integrantes.map(m => m.pessoa?.unidade ?? "Sem unidade"))].join(", ") || "—"}<span className="block text-muted-foreground">{[...new Set(g.integrantes.map(m => m.pessoa?.setor ?? "Sem setor"))].join(", ")}</span></TableCell>
        <TableCell><Badge variant={g.ativo ? "default" : "secondary"}>{g.ativo ? "Ativo" : "Inativo"}</Badge></TableCell>
        <TableCell><div className="flex gap-1"><Button variant="ghost" size="icon" title="Consultar grupo" aria-label={`Consultar ${g.nome}`} onClick={() => abrir(g, true)}><Eye className="h-4 w-4 text-primary" /></Button>{editar && <><Button variant="ghost" size="icon" title="Editar grupo" aria-label={`Editar ${g.nome}`} onClick={() => abrir(g, false)}><Pencil className="h-4 w-4 text-primary" /></Button><Button variant="ghost" size="icon" title={g.ativo ? "Desativar grupo" : "Reativar grupo"} aria-label={`${g.ativo ? "Desativar" : "Reativar"} ${g.nome}`} onClick={() => { setAlterar(g); setErroAcao(null); }}><Power className="h-4 w-4 text-primary" /></Button></>}</div></TableCell>
      </TableRow>)}</TableBody>
    </Table></div>}
    <div className="flex flex-wrap justify-between items-center gap-3 text-sm"><span className="text-muted-foreground">{tabela.filteredData.length} grupo(s)</span><div className="flex items-center gap-2"><Select value={String(tabela.itemsPerPage)} onValueChange={v => tabela.setItemsPerPage(Number(v))}><SelectTrigger aria-label="Grupos por página" className="w-24"><SelectValue /></SelectTrigger><SelectContent>{[25, 50, 100].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => tabela.setCurrentPage(pagina - 1)}><ChevronLeft className="h-4 w-4" /></Button><span>{pagina} / {Math.max(1, tabela.totalPages)}</span><Button variant="outline" size="icon" aria-label="Próxima página" disabled={pagina >= tabela.totalPages} onClick={() => tabela.setCurrentPage(pagina + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    <GrupoTrabalhoDialog open={open} onOpenChange={setOpen} grupo={grupo} leitura={leitura || !editar} />
    {data && <GruposTrabalhoPdfDialog open={pdfOpen} onOpenChange={setPdfOpen} dados={data} />}
    <AlertDialog open={!!alterar} onOpenChange={value => { if (!value && !salvar.isPending) setAlterar(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{alterar?.ativo ? "Desativar" : "Reativar"} grupo?</AlertDialogTitle><AlertDialogDescription>{alterar?.nome}. {alterar?.ativo ? "O grupo deixará de estar disponível para novas alocações. Integrantes e escalas já registradas serão preservados. Você poderá reativá-lo depois." : "O grupo voltará a estar disponível para novas alocações."}</AlertDialogDescription></AlertDialogHeader>{erroAcao && <p role="alert" className="text-destructive text-sm">{erroAcao}</p>}<AlertDialogFooter><AlertDialogCancel disabled={salvar.isPending}>Cancelar</AlertDialogCancel><Button disabled={salvar.isPending || !!erroAcao} onClick={confirmarSituacao}>{salvar.isPending ? "Salvando..." : "Confirmar"}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}