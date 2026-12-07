import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCompensarHoras } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, novaChave } from "@/lib/escalaTrabalhoCalendario";
import { camposDeMinutos, minutosDeCampos, motivosBaixaPara, nomeMotivo, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import CamposHorasMinutos from "./CamposHorasMinutos";

const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function CompensacaoDialog({ origem, restante, nome, onClose }: { origem: HoraLancada | null; restante: number; nome: string; onClose: () => void }) {
  const salvar = useCompensarHoras();
  const [dia, setDia] = useState(""); const [horas, setHoras] = useState("0"); const [minutos, setMinutos] = useState("0");
  const [motivo, setMotivo] = useState(""); const [justificativa, setJustificativa] = useState(""); const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!origem) return;
    const campos = camposDeMinutos(restante);
    setDia(hoje() >= origem.dia ? hoje() : origem.dia); setHoras(campos.horas); setMinutos(campos.minutos);
    setMotivo(origem.natureza === "debito" ? "trabalho_sabado" : "folga"); setJustificativa(""); setChave(novaChave()); setErro(null);
  }, [origem, restante]);
  const total = minutosDeCampos(horas, minutos);
  const invalido = !total || !origem || total > restante || (!!origem && dia < origem.dia);
  async function confirmar() {
    if (!origem || !total || invalido) { setErro(`Informe uma duração de até ${formatarMinutos(restante)} e uma data que não anteceda a origem.`); return; }
    try {
      await salvar.mutateAsync({ chave, origem: origem.id, dia, minutos: total, motivo, justificativa: justificativa.trim() });
      toast.success(`Baixa de ${formatarMinutos(total)} registrada. Restam ${formatarMinutos(restante - total)} nesta origem.`); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível dar baixa."); }
  }
  return <Dialog open={!!origem} onOpenChange={v => { if (!v && !salvar.isPending) onClose(); }}>
    <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>Dar baixa em horas</DialogTitle><DialogDescription>{nome}. Origem de {origem && formatarDia(origem.dia)}: {origem && nomeMotivo(origem.motivo)}. Disponível: {formatarMinutos(restante)}.</DialogDescription></DialogHeader>
      <div className="space-y-1"><Label htmlFor="baixa-dia">Data da baixa</Label><Input id="baixa-dia" type="date" min={origem?.dia} value={dia} onChange={e => setDia(e.target.value)} /></div>
      <CamposHorasMinutos prefixo="baixa" horas={horas} minutos={minutos} maximoMinutos={restante} onHoras={setHoras} onMinutos={setMinutos} />
      <div className="space-y-1"><Label htmlFor="baixa-motivo">Motivo da baixa</Label><Select value={motivo} onValueChange={setMotivo}><SelectTrigger id="baixa-motivo"><SelectValue /></SelectTrigger><SelectContent>{origem && motivosBaixaPara(origem.natureza).map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><Label htmlFor="baixa-justificativa">Justificativa / detalhes</Label><Textarea id="baixa-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>
      {origem && total && !invalido && <Alert><AlertDescription>Serão consumidos <strong>{formatarMinutos(total)}</strong>; restarão <strong>{formatarMinutos(restante - total)}</strong>. Esta baixa poderá ser desfeita com justificativa, mas nunca reutilizada.</AlertDescription></Alert>}
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <DialogFooter><Button variant="outline" disabled={salvar.isPending} onClick={onClose}>Cancelar</Button><Button disabled={salvar.isPending || invalido || justificativa.trim().length < 3} onClick={confirmar}>{salvar.isPending ? "Salvando..." : "Confirmar baixa"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
