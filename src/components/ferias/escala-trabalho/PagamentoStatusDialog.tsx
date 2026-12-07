import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAtualizarPagamento } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { formatarDinheiro, type QuitacaoHe } from "@/lib/escalaTrabalhoHoras";

export type AcaoPagamento = "pagar" | "editar" | "desfazer" | "estornar";
export type AlvoPagamento = { quitacao: QuitacaoHe; acao: AcaoPagamento; nome: string; minutos: number; valor: number } | null;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const TITULOS: Record<AcaoPagamento, string> = { pagar: "Confirmar pagamento", editar: "Corrigir data do pagamento", desfazer: "Desfazer marcação de pago", estornar: "Estornar quitação de horas extras" };

export default function PagamentoStatusDialog({ alvo, onClose }: { alvo: AlvoPagamento; onClose: () => void }) {
  const salvar = useAtualizarPagamento(); const [data, setData] = useState(""); const [justificativa, setJustificativa] = useState(""); const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!alvo) return;
    setData(alvo.quitacao.data_pagamento ?? (hoje() >= alvo.quitacao.dia ? hoje() : alvo.quitacao.dia)); setJustificativa(""); setErro(null);
  }, [alvo]);
  async function confirmar() {
    if (!alvo) return;
    const { quitacao: q, acao } = alvo; const status = acao === "desfazer" ? "pendente" : acao === "estornar" ? "estornado" : "pago";
    try {
      await salvar.mutateAsync({ quitacao: q.id, esperado: q.status, status, data: status === "pago" ? data : null, justificativa: justificativa.trim() });
      toast.success(acao === "pagar" ? "Pagamento confirmado." : acao === "editar" ? "Data do pagamento corrigida." : acao === "desfazer" ? "Marcação de pago desfeita; as horas continuam reservadas como pendentes." : "Quitação estornada; as horas voltaram ao saldo disponível."); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível alterar o pagamento."); }
  }
  const precisaData = alvo?.acao === "pagar" || alvo?.acao === "editar";
  return <AlertDialog open={!!alvo} onOpenChange={v => { if (!v && !salvar.isPending) onClose(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{alvo && TITULOS[alvo.acao]}</AlertDialogTitle><AlertDialogDescription>{alvo && <>{alvo.nome}: {formatarMinutos(alvo.minutos)}, {formatarDinheiro(alvo.valor)}. Quitação de {formatarDia(alvo.quitacao.dia)}. {alvo.acao === "desfazer" ? "As horas não serão liberadas: a quitação continuará pendente." : alvo.acao === "estornar" ? "Todos os itens serão estornados e as horas voltarão ao saldo. A quitação não poderá ser reutilizada." : "A alteração ficará no histórico."}</>}</AlertDialogDescription></AlertDialogHeader>
    {precisaData && <div className="space-y-1"><Label htmlFor="pagamento-data">Data do pagamento</Label><Input id="pagamento-data" type="date" min={alvo?.quitacao.dia} value={data} onChange={e => setData(e.target.value)} /></div>}
    <div className="space-y-1"><Label htmlFor="pagamento-justificativa">Justificativa (obrigatória)</Label><Textarea id="pagamento-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>
    {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
    <AlertDialogFooter><AlertDialogCancel disabled={salvar.isPending}>Cancelar</AlertDialogCancel><Button variant={alvo?.acao === "estornar" ? "destructive" : "default"} disabled={salvar.isPending || justificativa.trim().length < 5 || (precisaData && (!data || !alvo || data < alvo.quitacao.dia))} onClick={confirmar}>{salvar.isPending ? "Salvando..." : "Confirmar"}</Button></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}
