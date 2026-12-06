import { useEffect, useState } from "react";
import { UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { MultiSelect } from "@/components/ui/multi-select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { filtrarColaboradoresGrupo, selecionarIntegrantes, validarGrupoModelo } from "@/lib/escalaTrabalhoGrupos";
import type { GrupoModelo, IntegranteModelo } from "@/lib/escalaTrabalhoGrupos";
import { useEscalaTrabalhoGrupos, useSalvarGrupoModelo } from "@/hooks/ferias/useEscalaTrabalhoGrupos";

interface Props { open: boolean; onOpenChange: (open: boolean) => void; grupo: GrupoModelo | null; leitura: boolean }

export default function GrupoTrabalhoDialog({ open, onOpenChange, grupo, leitura }: Props) {
  const { data, isLoading, error } = useEscalaTrabalhoGrupos();
  const salvar = useSalvarGrupoModelo();
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [membros, setMembros] = useState<IntegranteModelo[]>([]);
  const [busca, setBusca] = useState("");
  const [unidades, setUnidades] = useState<string[]>([]);
  const [setores, setSetores] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  // Reset only on opening or switching groups; a background refetch must not erase unsaved edits.
  useEffect(() => {
    if (!open) return;
    setNome(grupo?.nome ?? ""); setDescricao(grupo?.descricao ?? "");
    setMembros(data?.membros.filter(m => m.grupo_id === grupo?.id).map(m => ({ colaborador_id: m.colaborador_id, is_lider: m.is_lider })) ?? []);
    setBusca(""); setUnidades([]); setSetores([]); setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grupo]);

  const candidatos = filtrarColaboradoresGrupo(data?.colaboradores ?? [], busca, unidades, setores);
  const selecionados = new Set(membros.map(m => m.colaborador_id));
  const setoresDisponiveis = (data?.setores ?? []).filter(s => !unidades.length || unidades.includes(s.unidade_id ?? ""));

  async function enviar() {
    const invalid = validarGrupoModelo(nome, membros);
    if (invalid) { setErro(invalid); return; }
    setErro(null);
    try {
      await salvar.mutateAsync({ grupo, nome, descricao, ativo: grupo?.ativo ?? true, membros });
      toast.success(grupo ? "Grupo-modelo atualizado." : "Grupo-modelo criado.");
      onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar o grupo."); }
  }

  return <Dialog open={open} onOpenChange={value => { if (!salvar.isPending) onOpenChange(value); }}>
    <DialogContent className="max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden p-0">
      <DialogHeader className="px-6 pt-6 pr-12">
        <DialogTitle>{leitura ? "Consultar Grupo de Trabalho" : grupo ? "Editar Grupo de Trabalho" : "Novo Grupo de Trabalho"}</DialogTitle>
        <DialogDescription>Grupo-modelo · {grupo?.ativo === false ? "Inativo" : "Ativo"}</DialogDescription>
      </DialogHeader>
      <div className="overflow-y-auto px-6 py-4 space-y-5">
        <div className="space-y-2"><Label htmlFor="grupo-nome">Nome do grupo *</Label><Input id="grupo-nome" value={nome} onChange={e => setNome(e.target.value)} disabled={leitura || salvar.isPending} /></div>
        <div className="space-y-2"><Label htmlFor="grupo-descricao">Observações</Label><Textarea id="grupo-descricao" value={descricao} onChange={e => setDescricao(e.target.value)} disabled={leitura || salvar.isPending} /></div>
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold flex items-center gap-2"><UsersRound className="h-4 w-4 text-primary" />Integrantes</h3><Badge variant="secondary">{membros.length} integrante(s) · {membros.filter(m => m.is_lider).length} líder(es)</Badge></div>
        {!leitura && <fieldset disabled={salvar.isPending} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input aria-label="Buscar colaborador" placeholder="Buscar colaborador..." value={busca} onChange={e => setBusca(e.target.value)} />
            <MultiSelect options={(data?.unidades ?? []).map(u => ({ value: u.id, label: u.nome }))} selected={unidades} onChange={ids => { setUnidades(ids); setSetores([]); }} searchable placeholder="Todas as unidades" />
            <MultiSelect options={setoresDisponiveis.map(s => ({ value: s.id, label: s.nome }))} selected={setores} onChange={setSetores} searchable placeholder="Todos os setores" />
          </div>
          <div className="flex flex-wrap justify-between gap-2 items-center"><span className="text-sm text-muted-foreground">{candidatos.length} colaborador(es) encontrado(s)</span><Button type="button" variant="outline" size="sm" disabled={!candidatos.length} onClick={() => setMembros(atual => selecionarIntegrantes(atual, candidatos.map(c => c.id)))}>Adicionar todos os filtrados</Button></div>
          <div className="max-h-52 overflow-y-auto border rounded-md divide-y">
            {isLoading ? <p className="p-4 text-muted-foreground">Carregando colaboradores...</p> : candidatos.length === 0 ? <p className="p-4 text-muted-foreground">Nenhum colaborador ativo encontrado.</p> : candidatos.map(c => <label key={c.id} className="flex gap-3 items-start p-3 cursor-pointer hover:bg-muted/50">
              <Checkbox aria-label={`Selecionar ${c.nome}`} checked={selecionados.has(c.id)} onCheckedChange={checked => setMembros(atual => checked ? selecionarIntegrantes(atual, [c.id]) : atual.filter(m => m.colaborador_id !== c.id))} />
              <span className="min-w-0 text-sm"><span className="block font-medium break-words">{c.nome}</span><span className="text-muted-foreground">{c.unidade} · {c.setor}</span></span>
            </label>)}
          </div>
        </fieldset>}
        <div className="rounded-md border overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Colaborador</TableHead><TableHead>Unidade / Setor</TableHead><TableHead>Líder</TableHead>{!leitura && <TableHead className="w-12"><span className="sr-only">Remover</span></TableHead>}</TableRow></TableHeader>
          <TableBody>{membros.length === 0 ? <TableRow><TableCell colSpan={leitura ? 3 : 4} className="text-center text-muted-foreground py-6">Nenhum integrante selecionado.</TableCell></TableRow> : membros.map(m => {
            const c = data?.colaboradores.find(p => p.id === m.colaborador_id);
            return <TableRow key={m.colaborador_id}>
              <TableCell className="min-w-40"><span className="break-words">{c?.nome ?? "Colaborador indisponível"}</span>{c?.status !== "ativo" && <Badge variant="secondary" className="ml-2">Inativo</Badge>}</TableCell>
              <TableCell className="text-sm min-w-36">{c?.unidade ?? "—"}<span className="block text-muted-foreground">{c?.setor ?? "—"}</span></TableCell>
              <TableCell><Checkbox aria-label={`Líder ${c?.nome ?? "colaborador"}`} disabled={leitura || salvar.isPending} checked={m.is_lider} onCheckedChange={checked => setMembros(atual => atual.map(item => item.colaborador_id === m.colaborador_id ? { ...item, is_lider: checked === true } : item))} /></TableCell>
              {!leitura && <TableCell><Button type="button" variant="ghost" size="icon" title={`Remover ${c?.nome ?? "integrante"}`} aria-label={`Remover ${c?.nome ?? "integrante"}`} disabled={salvar.isPending} onClick={() => setMembros(atual => atual.filter(item => item.colaborador_id !== m.colaborador_id))}><X className="h-4 w-4 text-destructive" /></Button></TableCell>}
            </TableRow>;
          })}</TableBody>
        </Table></div>
        {(erro || error) && <p role="alert" className="text-sm text-destructive">{erro ?? error?.message}</p>}
      </div>
      <DialogFooter className="border-t px-6 py-4 shrink-0"><Button variant="outline" disabled={salvar.isPending} onClick={() => onOpenChange(false)}>{leitura ? "Fechar" : "Cancelar"}</Button>{!leitura && <Button disabled={salvar.isPending || isLoading || !!error} onClick={enviar}>{salvar.isPending ? "Salvando..." : "Salvar grupo"}</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>;
}