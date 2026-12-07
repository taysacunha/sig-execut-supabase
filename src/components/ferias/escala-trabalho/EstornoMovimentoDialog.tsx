import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEstornarBaixas, useEstornarHoras } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";

export type AlvoEstorno = { tipo: "origem" | "baixa"; id: string; titulo: string; detalhe: string } | null;
export default function EstornoMovimentoDialog({ alvo, onClose }: { alvo: AlvoEstorno; onClose: () => void }) {
  const horas = useEstornarHoras(); const baixas = useEstornarBaixas();
  const [justificativa, setJustificativa] = useState(""); const [erro, setErro] = useState<string | null>(null);
  const pendente = horas.isPending || baixas.isPending;
  useEffect(() => { if (alvo) { setJustificativa(""); setErro(null); } }, [alvo]);
  async function confirmar() {
    if (!alvo) return;
    try {
      if (alvo.tipo === "origem") await horas.mutateAsync({ origens: [alvo.id], justificativa: justificativa.trim() });
      else await baixas.mutateAsync({ baixas: [alvo.id], justificativa: justificativa.trim() });
      toast.success(alvo.tipo === "origem" ? "Lançamento estornado; o histórico foi preservado." : "Baixa desfeita; os minutos voltaram ao saldo disponível."); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível estornar."); }
  }
  return <AlertDialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{alvo?.tipo === "origem" ? "Estornar lançamento?" : "Desfazer baixa?"}</AlertDialogTitle><AlertDialogDescription>{alvo?.titulo}. {alvo?.detalhe} O registro não será apagado nem poderá ser reutilizado.</AlertDialogDescription></AlertDialogHeader>
    <div className="space-y-1"><Label htmlFor="estorno-movimento-justificativa">Justificativa (obrigatória)</Label><Textarea id="estorno-movimento-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>
    {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={pendente}>Cancelar</AlertDialogCancel><Button variant="destructive" disabled={pendente || justificativa.trim().length < 5} onClick={confirmar}>{pendente ? "Processando..." : "Confirmar estorno"}</Button></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}
