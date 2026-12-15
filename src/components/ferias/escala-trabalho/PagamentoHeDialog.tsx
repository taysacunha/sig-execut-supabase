import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePrepararHe } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, novaChave } from "@/lib/escalaTrabalhoCalendario";
import { camposDeMinutos, formatarDinheiro, minutosDeCampos, primeiroDiaMes, valorHoraExtra, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import { useTarifaHe } from "@/hooks/ferias/useTarifaHe";
import TarifaHeCampo from "./TarifaHeCampo";
import CamposHorasMinutos from "./CamposHorasMinutos";

const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function PagamentoHeDialog({ origem, restante, nome, onClose }: { origem: HoraLancada | null; restante: number; nome: string; onClose: () => void }) {
  const [excepcional, setExcepcional] = useState(false); const [motivoTarifa, setMotivoTarifa] = useState("");
  const tarifa = useTarifaHe(origem?.colaborador_id);
  const salvar = usePrepararHe();
  const [dia, setDia] = useState(""); const [competencia, setCompetencia] = useState(""); const [horas, setHoras] = useState("0"); const [minutos, setMinutos] = useState("0");
  const [valorHora, setValorHora] = useState(""); const [justificativa, setJustificativa] = useState(""); const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!origem) return;
    const campos = camposDeMinutos(restante); const referencia = hoje() >= origem.dia ? hoje() : origem.dia;
    setDia(referencia); setCompetencia(primeiroDiaMes(referencia)); setHoras(campos.horas); setMinutos(campos.minutos);
    setExcepcional(false); setMotivoTarifa(""); setValorHora(""); setJustificativa(""); setChave(novaChave()); setErro(null);
  }, [origem, restante]);
  const total = minutosDeCampos(horas, minutos); const valor = excepcional ? Number(valorHora.replace(",", ".")) : tarifa.valor ?? 0;
  const invalido = (excepcional && motivoTarifa.trim().length < 5) || !tarifa.isSuccess || tarifa.isFetching || !origem || !total || total > restante || !dia || !competencia || !Number.isFinite(valor) || valor <= 0 || (!!origem && dia < origem.dia);
  async function confirmar() {
    if (!origem || !total || invalido) { setErro("Confira a data, a duração disponível e o valor por hora."); return; }
    try {
      await salvar.mutateAsync({ excepcional, motivoTarifa, chave, colaborador: origem.colaborador_id, competencia, dia, justificativa: justificativa.trim(), itens: [{ origem_id: origem.id, minutos: total, valor_hora: valor }] });
      toast.success(`Pagamento de ${formatarDinheiro(valorHoraExtra(total, valor))} preparado como pendente. As horas ficam reservadas.`); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível preparar o pagamento."); }
  }
  return <Dialog open={!!origem} onOpenChange={v => { if (!v && !salvar.isPending) onClose(); }}>
    <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader><DialogTitle>Preparar pagamento de hora extra</DialogTitle><DialogDescription>{nome}. Crédito de {origem && formatarDia(origem.dia)}; até {formatarMinutos(restante)} disponíveis. A tarifa vem do cargo, sem VB ou premiação.</DialogDescription></DialogHeader>
      <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label htmlFor="he-competencia">Competência</Label><Input id="he-competencia" type="date" value={competencia} onChange={e => setCompetencia(primeiroDiaMes(e.target.value))} /></div><div className="space-y-1"><Label htmlFor="he-dia">Data da quitação</Label><Input id="he-dia" type="date" min={origem?.dia} value={dia} onChange={e => setDia(e.target.value)} /></div></div>
      <CamposHorasMinutos prefixo="he" horas={horas} minutos={minutos} maximoMinutos={restante} onHoras={setHoras} onMinutos={setMinutos} />
      <TarifaHeCampo id="he-valor" cargo={tarifa.cargo} tarifa={tarifa.valor} valor={valorHora} onChange={setValorHora} excepcional={excepcional} onExcepcional={setExcepcional} motivo={motivoTarifa} onMotivo={setMotivoTarifa} />
      <div className="space-y-1"><Label htmlFor="he-justificativa">Justificativa / detalhes</Label><Textarea id="he-justificativa" rows={3} value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>
      {total && valor > 0 && !invalido && <Alert><AlertDescription><strong>{formatarMinutos(total)} × {formatarDinheiro(valor)} = {formatarDinheiro(valorHoraExtra(total, valor))}</strong>. O pagamento nasce pendente e essas horas ficam reservadas, sem poder ser usadas em outra baixa.</AlertDescription></Alert>}
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <DialogFooter><Button variant="outline" disabled={salvar.isPending} onClick={onClose}>Cancelar</Button><Button disabled={salvar.isPending || invalido || justificativa.trim().length < (excepcional ? 5 : 3)} onClick={confirmar}>{salvar.isPending ? "Salvando..." : "Preparar pagamento"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
