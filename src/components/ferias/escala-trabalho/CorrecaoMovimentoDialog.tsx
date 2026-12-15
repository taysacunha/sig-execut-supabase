import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSubstituirBaixa, useSubstituirHoras } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { minutosRestantes, motivosBaixaPara, MOTIVOS_CREDITO, MOTIVOS_DEBITO, nomeMotivo, type BaixaHoras, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import { calcularPonto, descreverPonto, juntarPonto, MOTIVOS_BAIXA_PELO_PONTO, pontoVazio } from "@/lib/escalaTrabalhoPresenca";
import CamposPonto from "./CamposPonto";
import QuantidadeBaixa from "./QuantidadeBaixa";

export type AlvoCorrecao =
  | { tipo: "origem"; origem: HoraLancada; nome: string; vinculadoPresenca: boolean; dependentesAtivos: number }
  | { tipo: "baixa"; baixa: BaixaHoras; origem: HoraLancada; nome: string; vinculadoPresenca: boolean }
  | null;

export default function CorrecaoMovimentoDialog({ alvo, baixas, onClose }: { alvo: AlvoCorrecao; baixas: BaixaHoras[]; onClose: () => void }) {
  const substituirHoras = useSubstituirHoras(); const substituirBaixa = useSubstituirBaixa();
  const [natureza, setNatureza] = useState<"debito" | "credito">("debito");
  const [dia, setDia] = useState(""); const [manter, setManter] = useState(true); const [ponto, setPonto] = useState(pontoVazio);
  const [baixaMinutos, setBaixaMinutos] = useState<number | null>(null); const [baixaDetalhe, setBaixaDetalhe] = useState("");
  const [motivo, setMotivo] = useState(""); const [justificativa, setJustificativa] = useState(""); const [motivoEdicao, setMotivoEdicao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const pendente = substituirHoras.isPending || substituirBaixa.isPending;

  useEffect(() => {
    if (!alvo) return;
    const registro = alvo.tipo === "origem" ? alvo.origem : alvo.baixa;
    setNatureza(alvo.tipo === "origem" ? alvo.origem.natureza as "debito" | "credito" : alvo.origem.natureza as "debito" | "credito");
    setDia(registro.dia); setManter(true); setPonto(pontoVazio()); setBaixaMinutos(null); setBaixaDetalhe(""); setMotivo(registro.motivo);
    setJustificativa(registro.justificativa); setMotivoEdicao(""); setErro(null);
  }, [alvo]);

  const origem = alvo?.origem;
  const maximo = alvo?.tipo === "baixa" ? minutosRestantes(alvo.origem, baixas) + alvo.baixa.minutos : undefined;
  // A quantidade nunca é digitada no lançamento: ou se mantém a original, ou se recalcula pelo ponto.
  const original = alvo ? (alvo.tipo === "origem" ? alvo.origem.minutos : alvo.baixa.minutos) : 0;
  const resultado = calcularPonto(ponto);
  const recalculaOrigem = alvo?.tipo === "origem" && !manter;
  const naturezaFinal: "debito" | "credito" = recalculaOrigem && resultado ? (resultado.diferenca > 0 ? "credito" : "debito") : natureza;
  const total = manter ? original || null : alvo?.tipo === "origem" ? (resultado && resultado.diferenca !== 0 ? Math.abs(resultado.diferenca) : null) : baixaMinutos;
  const detalhe = manter ? null : alvo?.tipo === "origem" ? descreverPonto(ponto) : baixaDetalhe;
  const motivos: readonly { valor: string; nome: string }[] = useMemo(() => alvo?.tipo === "baixa" && origem ? motivosBaixaPara(origem.natureza) : naturezaFinal === "debito" ? MOTIVOS_DEBITO : MOTIVOS_CREDITO, [alvo?.tipo, naturezaFinal, origem]);
  const motivoValido = motivos.some(m => m.valor === motivo) ? motivo : motivos[0]?.valor ?? motivo;
  const textoFinal = detalhe === null ? justificativa.trim() : juntarPonto(justificativa, detalhe);
  const bloqueio = alvo?.vinculadoPresenca
    ? "Este movimento foi criado pela confirmação de presença. Desfaça a presença para corrigir os lançamentos vinculados."
    : alvo?.tipo === "origem" && alvo.dependentesAtivos > 0
      ? `Este lançamento possui ${alvo.dependentesAtivos} baixa(s) ou pagamento(s) ativo(s). Desfaça essas dependências antes de corrigi-lo.`
      : null;
  const invalido = !alvo || !!bloqueio || !total || !dia || (alvo.tipo === "baixa" && (!origem || dia < origem.dia || total > (maximo ?? 0)));

  async function confirmar() {
    if (!alvo || !total || invalido) { setErro("Revise os campos e as dependências antes de salvar a correção."); return; }
    try {
      if (alvo.tipo === "origem") {
        await substituirHoras.mutateAsync({ origem: alvo.origem.id, esperado: alvo.origem.updated_at, dia, natureza: naturezaFinal, minutos: total, motivo: motivoValido, justificativa: textoFinal, motivoEdicao: motivoEdicao.trim() });
      } else {
        await substituirBaixa.mutateAsync({ baixa: alvo.baixa.id, esperado: alvo.baixa.updated_at, dia, minutos: total, motivo: motivoValido, justificativa: textoFinal, motivoEdicao: motivoEdicao.trim() });
      }
      toast.success("Correção registrada. O original foi estornado e o novo movimento entrou na linha do tempo."); onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a correção."); }
  }

  return <Dialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}>
    <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
      <DialogHeader><DialogTitle>{alvo?.tipo === "origem" ? "Corrigir lançamento" : "Corrigir baixa"}</DialogTitle><DialogDescription>{alvo?.nome}. A correção não apaga nem altera o original: ele será estornado e um novo registro será criado.</DialogDescription></DialogHeader>
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {alvo && <Alert><AlertDescription>Original: {formatarDia(alvo.tipo === "origem" ? alvo.origem.dia : alvo.baixa.dia)} • {formatarMinutos(alvo.tipo === "origem" ? alvo.origem.minutos : alvo.baixa.minutos)} • {nomeMotivo(alvo.tipo === "origem" ? alvo.origem.motivo : alvo.baixa.motivo)}.</AlertDescription></Alert>}
        {bloqueio && <Alert variant="destructive"><AlertDescription>{bloqueio}</AlertDescription></Alert>}
        {alvo?.tipo === "origem" && <div className="space-y-1"><Label htmlFor="correcao-natureza">Tipo</Label><Select value={naturezaFinal} disabled={!!bloqueio || recalculaOrigem} onValueChange={v => { const n = v as "debito" | "credito"; setNatureza(n); setMotivo(n === "debito" ? "falta" : "hora_extra"); }}><SelectTrigger id="correcao-natureza"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debito">Horas devidas (débito)</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select></div>}
        <div className="space-y-1"><Label htmlFor="correcao-dia">Data de referência</Label><Input id="correcao-dia" type="date" min={alvo?.tipo === "baixa" ? origem?.dia : undefined} value={dia} disabled={!!bloqueio} onChange={e => { setDia(e.target.value); setErro(null); }} /></div>
        <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={manter} disabled={!!bloqueio} onCheckedChange={v => { setManter(v === true); setErro(null); }} />Manter a quantidade original ({formatarMinutos(original)})</label>
        {!manter && alvo?.tipo === "origem" && <><CamposPonto prefixo="correcao" valor={ponto} desabilitado={!!bloqueio} onChange={setPonto} /><p className="text-xs text-muted-foreground">O tipo (crédito ou débito) acompanha a diferença entre o previsto e o ponto.</p></>}
        {!manter && alvo?.tipo === "baixa" && origem && <QuantidadeBaixa key={`${alvo.baixa.id}-${motivoValido}`} prefixo="correcao" natureza={origem.natureza === "debito" ? "debito" : "credito"} peloPonto={MOTIVOS_BAIXA_PELO_PONTO.includes(motivoValido)} maximo={maximo} inicial={alvo.baixa.minutos} desabilitado={!!bloqueio} onChange={(m, d) => { setBaixaMinutos(m); setBaixaDetalhe(d); }} />}
        {alvo?.tipo === "baixa" && maximo !== undefined && <p className="text-xs text-muted-foreground">Máximo após desfazer a baixa original: {formatarMinutos(maximo)}.</p>}
        <div className="space-y-1"><Label htmlFor="correcao-motivo">Motivo</Label><Select value={motivoValido} disabled={!!bloqueio} onValueChange={setMotivo}><SelectTrigger id="correcao-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivos.map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label htmlFor="correcao-justificativa">Justificativa / detalhes do novo registro</Label><Textarea id="correcao-justificativa" rows={3} value={justificativa} disabled={!!bloqueio} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>
        <div className="space-y-1"><Label htmlFor="correcao-motivo-edicao">Motivo da correção (obrigatório)</Label><Textarea id="correcao-motivo-edicao" rows={2} value={motivoEdicao} disabled={!!bloqueio} onChange={e => { setMotivoEdicao(e.target.value); setErro(null); }} placeholder="Explique por que o registro está sendo substituído..." /></div>
        {alvo && total && !invalido && <Alert><AlertDescription>O original será estornado e o novo registro terá <strong>{formatarMinutos(total)}</strong>. Os snapshots dos sábados anteriores permanecerão inalterados.</AlertDescription></Alert>}
        {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      </div>
      <DialogFooter><Button variant="outline" disabled={pendente} onClick={onClose}>Cancelar</Button><Button disabled={pendente || invalido || justificativa.trim().length < 3 || motivoEdicao.trim().length < 5} onClick={confirmar}>{pendente ? "Salvando..." : "Confirmar correção"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
