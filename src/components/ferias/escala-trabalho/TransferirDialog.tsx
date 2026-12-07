import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTransferirAlocacoes, useTransferirGrupoDia } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { efeitoDaTransferencia, formatarDia, nomeUnidade, novaChave, UNIDADES, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import type { AlvoEscala } from "./RemoverDialog";

interface Props { alvo: AlvoEscala | null; onClose: () => void; sabados: Sabado[]; dias: string[] }

export default function TransferirDialog({ alvo, onClose, sabados, dias }: Props) {
  const transferirPessoas = useTransferirAlocacoes();
  const transferirGrupo = useTransferirGrupoDia();
  const [destino, setDestino] = useState("");
  const [observacao, setObservacao] = useState("");
  const [chave, setChave] = useState(novaChave);
  const [erro, setErro] = useState<string | null>(null);
  const pendente = transferirPessoas.isPending || transferirGrupo.isPending;
  useEffect(() => { if (alvo) { setDestino(""); setObservacao(""); setChave(novaChave()); setErro(null); } }, [alvo]);

  const origemId = alvo?.tipo === "grupo" ? alvo.grupoDia.sabado_id : alvo?.alocacao.sabado_id;
  const origem = sabados.find(s => s.id === origemId);
  const opcoes = useMemo(() => dias.flatMap(dia => UNIDADES.map(u => {
    const sabado = sabados.find(s => s.dia === dia && s.unidade === u.valor);
    return { chave: `${dia}|${u.valor}`, rotulo: `${formatarDia(dia)} — ${u.nome}`, sabado };
  })).filter(o => o.sabado?.id !== origemId), [dias, sabados, origemId]);
  const semHorario = opcoes.some(o => !o.sabado);
  const escolhido = sabados.find(s => s.id === destino);
  const nome = alvo?.tipo === "grupo" ? `grupo ${alvo.grupoDia.nome_snapshot}` : alvo?.alocacao.nome_snapshot;

  async function confirmar() {
    if (!alvo || !escolhido) return;
    try {
      if (alvo.tipo === "grupo") await transferirGrupo.mutateAsync({ chave, grupoDia: alvo.grupoDia.id, destino, observacao });
      else await transferirPessoas.mutateAsync({ chave, alocacoes: [alvo.alocacao.id], destino, observacao });
      toast.success(`Transferência para ${nomeUnidade(escolhido.unidade)} em ${formatarDia(escolhido.dia)} concluída.`);
      onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível transferir."); }
  }

  return <Dialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Transferir {nome}</DialogTitle>
        <DialogDescription>
          {origem && `Hoje em ${nomeUnidade(origem.unidade)}, sábado ${formatarDia(origem.dia)}. `}
          {alvo?.tipo === "grupo"
            ? `Vão juntos os ${alvo.membros.length} integrante(s) escalados neste sábado.`
            : alvo?.alocacao.grupo_dia_id ? `Deixa de constar no grupo ${alvo.alocacao.grupo_nome_snapshot} neste sábado; o grupo cadastrado em Estrutura não muda.` : ""}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        <Label htmlFor="transferir-destino">Destino</Label>
        <Select value={destino} onValueChange={v => { setDestino(v); setErro(null); }}>
          <SelectTrigger id="transferir-destino" aria-label="Destino da transferência"><SelectValue placeholder="Escolha a unidade e o sábado" /></SelectTrigger>
          <SelectContent>{opcoes.map(o => <SelectItem key={o.chave} value={o.sabado?.id ?? o.chave} disabled={!o.sabado}>{o.rotulo}{!o.sabado && " (sem horário definido)"}</SelectItem>)}</SelectContent>
        </Select>
        {semHorario && <p className="text-xs text-muted-foreground">Sábados sem horário de funcionamento não podem receber pessoas. Defina o horário na aba da unidade para liberá-los.</p>}
      </div>
      {origem && escolhido && <p className="rounded-md border p-3 text-sm">{efeitoDaTransferencia(origem, escolhido, alvo?.tipo === "grupo")} Nenhuma hora é lançada.</p>}
      <div className="space-y-1">
        <Label htmlFor="transferir-observacao">Observação (opcional)</Label>
        <Textarea id="transferir-observacao" value={observacao} onChange={e => setObservacao(e.target.value)} rows={2} />
      </div>
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={pendente} onClick={onClose}>Cancelar</Button>
        <Button disabled={pendente || !escolhido} onClick={confirmar}>{pendente ? "Transferindo..." : "Confirmar transferência"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
