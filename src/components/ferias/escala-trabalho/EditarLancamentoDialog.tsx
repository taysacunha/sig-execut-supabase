import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useEditarHoras } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { MOTIVOS_CREDITO, MOTIVOS_DEBITO, type BaixaHoras, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import { avisoTipoApuracao, calcularApuracao, justificarApuracao, lerApuracao, novaApuracao } from "@/lib/escalaTrabalhoApuracao";
import CamposApuracaoHoras from "./CamposApuracaoHoras";

export type AlvoEdicao = { origem: HoraLancada; nome: string; vinculadoPresenca: boolean } | null;

/** Edita o próprio lançamento (data, horários, tipo, motivo, justificativa). Não estorna nem cria outro registro. */
export default function EditarLancamentoDialog({ alvo, baixas, onClose }: { alvo: AlvoEdicao; baixas: BaixaHoras[]; onClose: () => void }) {
  const salvar = useEditarHoras();
  const [tipoDireto, setNatureza] = useState<"debito" | "credito">("debito");
  const [dia, setDia] = useState(""); const [apuracao, setApuracao] = useState(novaApuracao);
  const [motivo, setMotivo] = useState(""); const [texto, setTexto] = useState(""); const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!alvo) return;
    const lido = lerApuracao(alvo.origem.justificativa, alvo.origem.minutos);
    setNatureza(alvo.origem.natureza === "credito" ? "credito" : "debito"); setDia(alvo.origem.dia);
    setApuracao(lido.valor);
    setMotivo(alvo.origem.motivo); setTexto(lido.texto); setErro(null);
  }, [alvo]);

  const origem = alvo?.origem;
  const ativas = useMemo(() => origem ? baixas.filter(b => b.origem_id === origem.id && b.status === "ativo") : [], [baixas, origem]);
  const baixado = ativas.reduce((s, b) => s + b.minutos, 0);
  const primeiraBaixa = ativas.map(b => b.dia).sort()[0];
  const { total, natureza } = calcularApuracao(apuracao, tipoDireto);
  const avisoTipo = avisoTipoApuracao(apuracao, tipoDireto);
  const motivos: readonly { valor: string; nome: string }[] = tipoDireto === "debito" ? MOTIVOS_DEBITO : MOTIVOS_CREDITO;
  const motivoValido = motivos.some(m => m.valor === motivo) ? motivo : tipoDireto === "debito" ? "falta" : "hora_extra";
  // Preserva a apuração antiga quando só data, motivo ou texto mudam.
  const apuracaoOriginal = origem ? lerApuracao(origem.justificativa, origem.minutos) : null;
  const semMudarApuracao = apuracaoOriginal && JSON.stringify(apuracao) === JSON.stringify(apuracaoOriginal.valor);
  const detalheOriginal = origem?.justificativa.split("\n").filter(l => l.startsWith("Ponto — ") || l.startsWith("Apuração — ")).join("\n");
  const justificativa = semMudarApuracao ? [texto.trim(), detalheOriginal].filter(Boolean).join("\n") : justificarApuracao(texto, apuracao);
  const bloqueio = alvo?.vinculadoPresenca ? "Este lançamento foi criado pela confirmação de presença do sábado. Para corrigir os horários, desfaça a presença e confirme novamente." : null;
  const aviso = !origem || bloqueio ? null
    : baixado > 0 && natureza !== origem.natureza ? "O tipo não pode mudar porque já existem baixas. Desfaça as baixas antes."
    : total !== null && total < baixado ? `Este lançamento já teve ${formatarMinutos(baixado)} baixadas; o total não pode ficar menor do que isso. Desfaça a baixa antes.`
    : primeiraBaixa && dia > primeiraBaixa ? `A data não pode ser posterior à primeira baixa deste lançamento (${formatarDia(primeiraBaixa)}). Desfaça a baixa antes.`
    : null;
  const igual = !!origem && dia === origem.dia && natureza === origem.natureza && total === origem.minutos && motivoValido === origem.motivo && justificativa === origem.justificativa;
  const invalido = !origem || !!bloqueio || !!aviso || !!avisoTipo || !total || !dia || texto.trim().length < 3 || igual;

  async function confirmar() {
    if (!origem || !total || invalido) return;
    try {
      await salvar.mutateAsync({ origem: origem.id, esperado: origem.updated_at, dia, natureza, minutos: total, motivo: motivoValido, justificativa });
      toast.success("Lançamento atualizado. A alteração ficou registrada no histórico."); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar a alteração."); }
  }

  return <Dialog open={!!alvo} onOpenChange={v => { if (!v && !salvar.isPending) onClose(); }}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
      <DialogHeader><DialogTitle>Editar lançamento</DialogTitle><DialogDescription>{alvo?.nome}. Corrija a data, os horários, o tipo ou o motivo: o próprio lançamento é alterado, sem estorno.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        {bloqueio && <Alert variant="destructive"><AlertDescription>{bloqueio}</AlertDescription></Alert>}
        {baixado > 0 && !bloqueio && <Alert><AlertDescription>Este lançamento já tem {formatarMinutos(baixado)} baixadas. O tipo fica travado e o total não pode ficar abaixo desse valor.</AlertDescription></Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="edicao-natureza">Tipo</Label><Select value={tipoDireto} disabled={!!bloqueio || baixado > 0} onValueChange={v => { const n = v as "debito" | "credito"; setNatureza(n); setMotivo(n === "debito" ? "falta" : "hora_extra"); setErro(null); }}><SelectTrigger id="edicao-natureza"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debito">Horas devidas (débito)</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="edicao-dia">Data</Label><Input id="edicao-dia" type="date" max={primeiraBaixa} value={dia} disabled={!!bloqueio} onChange={e => { setDia(e.target.value); setErro(null); }} /></div>
        </div>
        {origem && !origem.justificativa.includes("Apuração — ") && <p className="text-sm text-muted-foreground">O lançamento anterior abre com a quantidade atual preservada. Se escolher calcular pelo ponto, confira a jornada e a nova diferença antes de salvar.</p>}
        <CamposApuracaoHoras prefixo="edicao" valor={apuracao} natureza={tipoDireto} desabilitado={!!bloqueio} onChange={v => { setApuracao(v); setErro(null); }} />
        <div className="space-y-1"><Label htmlFor="edicao-motivo">Motivo</Label><Select value={motivoValido} disabled={!!bloqueio} onValueChange={v => { setMotivo(v); setErro(null); }}><SelectTrigger id="edicao-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivos.map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label htmlFor="edicao-justificativa">Justificativa / detalhes</Label><Textarea id="edicao-justificativa" rows={3} value={texto} disabled={!!bloqueio} onChange={e => { setTexto(e.target.value); setErro(null); }} /></div>
        {avisoTipo && <Alert variant="destructive"><AlertDescription>{avisoTipo}</AlertDescription></Alert>}
        {aviso && <p role="alert" className="text-sm text-destructive">{aviso}</p>}
        {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      </div>
      <DialogFooter><Button variant="outline" disabled={salvar.isPending} onClick={onClose}>Cancelar</Button><Button disabled={salvar.isPending || invalido} onClick={confirmar}>{salvar.isPending ? "Salvando..." : "Salvar alteração"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
