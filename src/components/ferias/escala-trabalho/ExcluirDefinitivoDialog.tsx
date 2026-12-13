import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useExcluirDefinitivo } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";

export type AlvoExclusao = { id: string; nome: string } | null;
export default function ExcluirDefinitivoDialog({ alvo, onClose }: { alvo: AlvoExclusao; onClose: () => void }) {
  const salvar = useExcluirDefinitivo();
  const [confirmacao, setConfirmacao] = useState(""); const [justificativa, setJustificativa] = useState(""); const [erro, setErro] = useState("");
  useEffect(() => { if (alvo) { setConfirmacao(""); setJustificativa(""); setErro(""); } }, [alvo]);
  async function confirmar() {
    if (!alvo || confirmacao !== "EXCLUIR" || justificativa.trim().length < 5) return;
    try {
      await salvar.mutateAsync({ colaborador: alvo.id, justificativa: justificativa.trim() });
      toast.success("Registros da Escala de Trabalho excluídos definitivamente. O cadastro do colaborador foi mantido."); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível excluir."); }
  }
  return <AlertDialog open={!!alvo} onOpenChange={v => { if (!v && !salvar.isPending) onClose(); }}><AlertDialogContent className="max-h-[92vh] overflow-y-auto">
    <AlertDialogHeader><AlertDialogTitle className="text-destructive">Excluir registros definitivamente?</AlertDialogTitle><AlertDialogDescription>
      Serão apagados TODOS os registros de {alvo?.nome} na Escala de Trabalho, inclusive fora do período filtrado: lançamentos, baixas, pagamentos, alocações e presenças. Esta ação não pode ser desfeita.
      O cadastro, os grupos-modelo e os registros de Férias/Folgas não serão apagados. Registros dos demais colaboradores e seus snapshots ficam preservados. Apenas um resumo da exclusão será mantido para auditoria.
    </AlertDialogDescription></AlertDialogHeader>
    <div className="space-y-1"><Label htmlFor="exclusao-motivo">Justificativa da exclusão</Label><Textarea id="exclusao-motivo" value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>
    <div className="space-y-1"><Label htmlFor="exclusao-confirmacao">Digite EXCLUIR para confirmar</Label><Input id="exclusao-confirmacao" autoComplete="off" value={confirmacao} onChange={e => setConfirmacao(e.target.value)} /></div>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={salvar.isPending}>Cancelar</AlertDialogCancel><Button variant="destructive" disabled={salvar.isPending || confirmacao !== "EXCLUIR" || justificativa.trim().length < 5} onClick={confirmar}>{salvar.isPending ? "Excluindo..." : "Excluir definitivamente"}</Button></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}
