import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDesfazerPresenca } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, type Alocacao } from "@/lib/escalaTrabalhoCalendario";

export default function DesfazerPresencaDialog({ alocacao, onClose }: { alocacao: Alocacao | null; onClose: () => void }) {
  const desfazer = useDesfazerPresenca(); const [justificativa, setJustificativa] = useState(""); const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (alocacao) { setJustificativa(""); setErro(null); } }, [alocacao]);
  async function confirmar() {
    if (!alocacao) return;
    try {
      await desfazer.mutateAsync({ alocacoes: [alocacao.id], justificativa: justificativa.trim() });
      toast.success(`Presença de ${alocacao.nome_snapshot} desfeita. Os lançamentos vinculados foram estornados.`); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível desfazer a presença."); }
  }
  return <AlertDialog open={!!alocacao} onOpenChange={v => { if (!v && !desfazer.isPending) onClose(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>Desfazer presença de {alocacao?.nome_snapshot}?</AlertDialogTitle><AlertDialogDescription>{alocacao && `${formatarDia(alocacao.dia)}. `}As compensações e os créditos criados por esta confirmação serão estornados antes de ela voltar para pendente. Se algum crédito já tiver outra baixa ou pagamento, o sistema bloqueará a operação e explicará o que precisa ser desfeito primeiro.</AlertDialogDescription></AlertDialogHeader>
    <div className="space-y-1"><Label htmlFor="desfazer-presenca-justificativa">Justificativa (obrigatória)</Label><Textarea id="desfazer-presenca-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>
    {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={desfazer.isPending}>Cancelar</AlertDialogCancel><Button variant="destructive" disabled={desfazer.isPending || justificativa.trim().length < 5} onClick={confirmar}>{desfazer.isPending ? "Desfazendo..." : "Desfazer presença e lançamentos"}</Button></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}
