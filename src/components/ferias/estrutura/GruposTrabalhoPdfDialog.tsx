import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { criarGruposTrabalhoPdf, type DadosGruposPdf } from "@/lib/gruposTrabalhoPdf";

export default function GruposTrabalhoPdfDialog({ open, onOpenChange, dados }: {
  open: boolean; onOpenChange: (open: boolean) => void; dados: DadosGruposPdf;
}) {
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [gerando, setGerando] = useState(false);
  useEffect(() => {
    if (open) setSelecionados(dados.grupos.filter(g => g.ativo).map(g => g.id));
    // Reset on opening, never erase a selection during a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const todos = dados.grupos.length > 0 && dados.grupos.every(g => selecionados.includes(g.id));
  async function gerar() {
    setGerando(true);
    try {
      criarGruposTrabalhoPdf(dados, selecionados).save("grupos-de-trabalho.pdf");
      toast.success("PDF dos grupos gerado.");
      onOpenChange(false);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível gerar o PDF.");
    } finally { setGerando(false); }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogHeader><DialogTitle>Gerar PDF dos grupos</DialogTitle><DialogDescription>Selecione um, vários ou todos os grupos. Cada grupo começa em uma nova folha A4, com líderes identificados por escrito, unidade e setor. Pronto para impressão em preto e branco.</DialogDescription></DialogHeader>
      <div className="space-y-3 overflow-y-auto">
        <label className="flex items-center gap-3 rounded-md border p-3 font-medium"><Checkbox checked={todos ? true : selecionados.length ? "indeterminate" : false} onCheckedChange={v => setSelecionados(v === true ? dados.grupos.map(g => g.id) : [])} />Todos os grupos</label>
        <p className="text-sm text-muted-foreground">Os grupos ativos vêm selecionados. Os inativos só serão incluídos se você os marcar.</p>
        {dados.grupos.map(g => <label key={g.id} className="flex items-center gap-3 rounded-md border p-3"><Checkbox checked={selecionados.includes(g.id)} onCheckedChange={v => setSelecionados(ids => v === true ? [...ids, g.id] : ids.filter(id => id !== g.id))} /><span className="break-words">{g.nome}{!g.ativo && " (Inativo)"}</span></label>)}
        {!dados.grupos.length && <p>Nenhum grupo cadastrado.</p>}
      </div>
      <DialogFooter className="gap-2"><Button variant="outline" onClick={() => onOpenChange(false)} disabled={gerando}>Cancelar</Button><Button disabled={!selecionados.length || gerando} onClick={gerar}>{gerando ? "Gerando..." : "Gerar PDF"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}