import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useBaixarTotal, usePrepararHe } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { distribuirBaixa, resumoHoras } from "@/lib/escalaTrabalhoBaixas";
import { formatarDia, formatarMinutos, novaChave } from "@/lib/escalaTrabalhoCalendario";
import { formatarDinheiro, minutosRestantes, motivosBaixaPara, nomeMotivo, primeiroDiaMes, valorHoraExtra, type BaixaHoras, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import { useTarifaHe } from "@/hooks/ferias/useTarifaHe";
import TarifaHeCampo from "./TarifaHeCampo";
import { juntarPonto, MOTIVOS_BAIXA_PELO_PONTO } from "@/lib/escalaTrabalhoPresenca";
import QuantidadeBaixa from "./QuantidadeBaixa";

export type AlvoBaixa = { colaborador: string; nome: string; horas: HoraLancada[]; origem?: HoraLancada } | null;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function BaixaHorasDialog({ alvo, baixas, onClose }: { alvo: AlvoBaixa; baixas: BaixaHoras[]; onClose: () => void }) {
  const [excepcional, setExcepcional] = useState(false); const [motivoTarifa, setMotivoTarifa] = useState("");
  const tarifa = useTarifaHe(alvo?.colaborador);
  const salvar = useBaixarTotal(); const preparar = usePrepararHe(); const pendente = salvar.isPending || preparar.isPending;
  const [modo, setModo] = useState("credito"); const [dia, setDia] = useState(""); const [motivo, setMotivo] = useState("folga");
  const [total, setTotal] = useState<number | null>(null); const [detalhe, setDetalhe] = useState(""); const [competencia, setCompetencia] = useState("");
  const [valorHora, setValorHora] = useState(""); const [justificativa, setJustificativa] = useState(""); const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState("");
  const itens = alvo?.horas ?? []; const resumo = resumoHoras(itens, baixas);
  function limite(m: string) {
    const r = alvo?.origem ? minutosRestantes(alvo.origem, baixas) : null;
    if (m === "abatimento") return Math.min(r ?? resumo.credito, r ?? resumo.debito, resumo.credito, resumo.debito);
    return r ?? (m === "debito" ? resumo.debito : resumo.credito);
  }
  function trocar(m: string) {
    setModo(m); setMotivo(m === "debito" ? "trabalho_sabado" : "folga");
    setErro("");
  }
  useEffect(() => {
    if (!alvo) return;
    const m = alvo.origem?.natureza ?? (resumo.credito > 0 ? "credito" : "debito");
    const d = itens.reduce((a, h) => h.dia > a ? h.dia : a, hoje());
    trocar(m); setDia(d); setCompetencia(primeiroDiaMes(d)); setExcepcional(false); setMotivoTarifa(""); setValorHora(""); setJustificativa(""); setChave(novaChave()); setErro("");
  }, [alvo]);
  const peloPonto = (modo === "credito" || modo === "debito") && MOTIVOS_BAIXA_PELO_PONTO.includes(motivo);
  const valor = excepcional ? Number(valorHora.replace(",", ".")) : tarifa.valor ?? 0; const financeiro = modo === "pagamento";
  const credito = distribuirBaixa(itens, baixas, "credito", dia, total ?? 0, alvo?.origem);
  const totalFinanceiro = Math.round(credito.partes.reduce((s, p) => s + valorHoraExtra(p.minutos, valor), 0) * 100) / 100;
  const debito = distribuirBaixa(itens, baixas, "debito", dia, total ?? 0, alvo?.origem);
  const partes = modo === "abatimento" ? [...credito.partes, ...debito.partes] : modo === "debito" ? debito.partes : credito.partes;
  const falta = modo === "abatimento" ? credito.falta + debito.falta : modo === "debito" ? debito.falta : credito.falta;
  const invalido = (financeiro && excepcional && motivoTarifa.trim().length < 5) || !alvo || !total || total > limite(modo) || !dia || falta > 0 || (financeiro && (!tarifa.isSuccess || tarifa.isFetching || !competencia || !Number.isFinite(valor) || valor <= 0));
  async function confirmar() {
    if (!alvo || !total || invalido || justificativa.trim().length < (financeiro && excepcional ? 5 : 3)) return;
    try {
      if (financeiro) {
        await preparar.mutateAsync({ excepcional, motivoTarifa, chave, colaborador: alvo.colaborador, dia, competencia, justificativa: justificativa.trim(),
          itens: credito.partes.map(p => ({ origem_id: p.origem.id, minutos: p.minutos, valor_hora: valor })) });
        toast.success(`Pagamento de ${formatarDinheiro(totalFinanceiro)} preparado. Horas reservadas; informe o pagamento na própria lista de baixas.`);
      } else {
        await salvar.mutateAsync({ chave, colaborador: alvo.colaborador, modo, origem: alvo.origem?.id ?? null, origens: itens.map(h => h.id), dia, minutos: total, motivo: modo === "abatimento" ? "abatimento" : motivo, justificativa: juntarPonto(justificativa, detalhe) });
        toast.success(modo === "abatimento" ? `${formatarMinutos(total)} abatidas dos créditos e dos débitos, sem pagamento financeiro.` : `Baixa de ${formatarMinutos(total)} registrada nas origens indicadas.`);
      }
      onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a baixa."); }
  }
  return <Dialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}><DialogContent className="flex max-h-[90dvh] flex-col gap-3 overflow-hidden sm:max-w-3xl">
    <DialogHeader><DialogTitle>Dar baixa / Quitar</DialogTitle><DialogDescription>{alvo?.nome}. {alvo?.origem ? `Lançamento de ${formatarDia(alvo.origem.dia)} — ${nomeMotivo(alvo.origem.motivo)}.` : "Total dos lançamentos incluídos nos filtros da lista."} Crédito disponível: {formatarMinutos(resumo.credito)}. Horas devidas: {formatarMinutos(resumo.debito)}.</DialogDescription></DialogHeader>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2">
    <div className="space-y-1"><Label htmlFor="baixa-forma">Forma de resolução</Label><Select value={modo} onValueChange={trocar}><SelectTrigger id="baixa-forma"><SelectValue /></SelectTrigger><SelectContent>
      {(!alvo?.origem || alvo.origem.natureza === "credito") && <><SelectItem value="credito">Usar crédito: folga, saída antecipada ou outro motivo</SelectItem><SelectItem value="pagamento">Pagamento financeiro de hora extra</SelectItem></>}
      {(!alvo?.origem || alvo.origem.natureza === "debito") && <SelectItem value="debito">Quitar horas devidas: trabalho, desconto em folha ou outro motivo</SelectItem>}
      <SelectItem value="abatimento">Abater créditos contra horas devidas</SelectItem>
    </SelectContent></Select></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="baixa-dia">Data da baixa</Label><Input id="baixa-dia" type="date" value={dia} onChange={e => { setDia(e.target.value); setErro(""); }} /></div>{financeiro && <div className="space-y-1"><Label htmlFor="baixa-competencia">Competência</Label><Input id="baixa-competencia" type="month" value={competencia.slice(0, 7)} onChange={e => setCompetencia(e.target.value ? `${e.target.value}-01` : "")} /></div>}</div>
    {financeiro ? <TarifaHeCampo id="baixa-valor" cargo={tarifa.cargo} tarifa={tarifa.valor} valor={valorHora} onChange={setValorHora} excepcional={excepcional} onExcepcional={setExcepcional} motivo={motivoTarifa} onMotivo={setMotivoTarifa} /> : modo !== "abatimento" && <div className="space-y-1"><Label htmlFor="baixa-motivo">Motivo da baixa</Label><Select value={motivo} onValueChange={setMotivo}><SelectTrigger id="baixa-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivosBaixaPara(modo).map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>}
    <QuantidadeBaixa key={`${chave}-${modo}-${peloPonto}`} prefixo="baixa" natureza={modo === "debito" ? "debito" : "credito"} peloPonto={peloPonto} maximo={limite(modo)} inicial={limite(modo)} onChange={(m, d) => { setTotal(m); setDetalhe(d); setErro(""); }} />
    <div className="space-y-1"><Label htmlFor="baixa-justificativa">Justificativa / detalhes</Label><Textarea id="baixa-justificativa" rows={2} value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>
    <details className="rounded-md border p-2 text-xs"><summary className="cursor-pointer font-medium">Como funciona e como desfazer</summary><Alert className="mt-2"><AlertDescription>{modo === "abatimento" ? "O abatimento consome a mesma quantidade dos dois lados. O saldo líquido não é uma baixa automática nem autoriza desconto ou pagamento sem sua confirmação." : financeiro ? "Preparar o pagamento reserva as horas. Informe depois que foi pago, com a data; é possível editar ou desfazer na lista de baixas ou na aba Pagamentos." : "A baixa é manual. Desconto em folha é apenas um registro interno, não envia dados nem efetua desconto financeiro."} As origens são usadas da mais antiga para a mais nova. Desfazer uma baixa em conjunto devolve todos os seus minutos às respectivas origens.</AlertDescription></Alert></details>
    {total && !invalido && <div className="rounded-md border p-3 text-sm"><p className="font-medium mb-2">Conferência por origem — {formatarMinutos(total)}{financeiro && ` × ${formatarDinheiro(valor)} = ${formatarDinheiro(totalFinanceiro)}`}</p><ul className="space-y-1">{partes.map(p => <li key={p.origem.id}>{formatarDia(p.origem.dia)} — {nomeMotivo(p.origem.motivo)} ({p.origem.natureza === "debito" ? "débito" : "crédito"}): <strong>{formatarMinutos(p.minutos)}</strong>; restará {formatarMinutos(minutosRestantes(p.origem, baixas) - p.minutos)}.</li>)}</ul></div>}
    {total && falta > 0 && <p role="alert" className="text-sm text-destructive">Saldo insuficiente para a data informada. Nenhuma baixa será feita parcialmente.</p>}
    {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
    {financeiro && tarifa.error && <p role="alert" className="text-sm text-destructive">Não foi possível consultar a tarifa: {tarifa.error.message}</p>}
    </div>
    <DialogFooter className="shrink-0 border-t pt-3"><Button variant="outline" disabled={pendente} onClick={onClose}>Cancelar</Button><Button disabled={pendente || invalido || justificativa.trim().length < (financeiro && excepcional ? 5 : 3)} onClick={confirmar}>{pendente ? "Salvando..." : financeiro ? "Preparar pagamento" : "Confirmar baixa"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
