import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRemoverAlocacoes, useRemoverGrupoDia } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { formatarDia, nomeUnidade, type Alocacao, type GrupoDia } from "@/lib/escalaTrabalhoCalendario";

export type AlvoEscala =
  | { tipo: "pessoa"; alocacao: Alocacao; unidade: string }
  | { tipo: "grupo"; grupoDia: GrupoDia; membros: Alocacao[]; unidade: string };

export default function RemoverDialog({ alvo, onClose }: { alvo: AlvoEscala | null; onClose: () => void }) {
  const removerPessoas = useRemoverAlocacoes();
  const removerGrupo = useRemoverGrupoDia();
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const pendente = removerPessoas.isPending || removerGrupo.isPending;
  useEffect(() => { if (alvo) { setJustificativa(""); setErro(null); } }, [alvo]);

  const nome = alvo?.tipo === "grupo" ? `o grupo ${alvo.grupoDia.nome_snapshot}` : alvo?.alocacao.nome_snapshot;
  const dia = alvo ? formatarDia(alvo.tipo === "grupo" ? alvo.grupoDia.dia : alvo.alocacao.dia) : "";
  async function confirmar() {
    if (!alvo) return;
    try {
      if (alvo.tipo === "grupo") await removerGrupo.mutateAsync({ grupoDia: alvo.grupoDia.id, justificativa });
      else await removerPessoas.mutateAsync({ alocacoes: [alvo.alocacao.id], justificativa });
      toast.success(alvo.tipo === "grupo" ? `Grupo removido de ${dia}.` : `${alvo.alocacao.nome_snapshot} removido(a) de ${dia}.`);
      onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível remover."); }
  }

  return <AlertDialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Remover {nome} da escala?</AlertDialogTitle>
        <AlertDialogDescription>
          {alvo && `${nomeUnidade(alvo.unidade)}, sábado ${dia}. `}
          {alvo?.tipo === "grupo"
            ? `Os ${alvo.membros.length} integrante(s) deste sábado saem da escala. O grupo cadastrado em Estrutura não muda.`
            : alvo?.alocacao.grupo_dia_id ? "A pessoa sai apenas deste sábado; o grupo cadastrado em Estrutura não muda." : "A pessoa sai apenas deste sábado."}
          {" "}Nenhuma hora é lançada ou apagada. O registro fica no histórico e a pessoa pode ser escalada de novo.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div className="space-y-1">
        <Label htmlFor="remover-justificativa">Justificativa (obrigatória)</Label>
        <Textarea id="remover-justificativa" value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} rows={3} />
      </div>
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pendente}>Cancelar</AlertDialogCancel>
        <Button variant="destructive" disabled={pendente || justificativa.trim().length < 5} onClick={confirmar}>{pendente ? "Removendo..." : "Remover da escala"}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
