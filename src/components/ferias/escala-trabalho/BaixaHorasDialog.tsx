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
import { camposDeMinutos, formatarDinheiro, minutosDeCampos, minutosRestantes, motivosBaixaPara, nomeMotivo, primeiroDiaMes, valorHoraExtra, type BaixaHoras, type HoraLancada } from "@/lib/escalaTrabalhoHoras";
import CamposHorasMinutos from "./CamposHorasMinutos";

export type AlvoBaixa = { colaborador: string; nome: string; horas: HoraLancada[]; origem?: HoraLancada } | null;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function BaixaHorasDialog({ alvo, baixas, onClose }: { alvo: AlvoBaixa; baixas: BaixaHoras[]; onClose: () => void }) {
  const salvar = useBaixarTotal(); const preparar = usePrepararHe(); const pendente = salvar.isPending || preparar.isPending;
  const [modo, setModo] = useState("credito"); const [dia, setDia] = useState(""); const [motivo, setMotivo] = useState("folga");
  const [horas, setHoras] = useState("0"); const [minutos, setMinutos] = useState("0"); const [competencia, setCompetencia] = useState("");
  const [valorHora, setValorHora] = useState(""); const [justificativa, setJustificativa] = useState(""); const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState("");
  const itens = alvo?.horas ?? []; const resumo = resumoHoras(itens, baixas);
  function limite(m: string) {
    const r = alvo?.origem ? minutosRestantes(alvo.origem, baixas) : null;
    if (m === "abatimento") return Math.min(r ?? resumo.credito, r ?? resumo.debito, resumo.credito, resumo.debito);
    return r ?? (m === "debito" ? resumo.debito : resumo.credito);
  }
  function trocar(m: string) {
    setModo(m); setMotivo(m === "debito" ? "trabalho_sabado" : "folga");
    const c = camposDeMinutos(limite(m)); setHoras(c.horas); setMinutos(c.minutos); setErro("");
  }
  useEffect(() => {
    if (!alvo) return;
    const m = alvo.origem?.natureza ?? (resumo.credito > 0 ? "credito" : "debito");
    const d = itens.reduce((a, h) => h.dia > a ? h.dia : a, hoje());
    trocar(m); setDia(d); setCompetencia(primeiroDiaMes(d)); setValorHora(""); setJustificativa(""); setChave(novaChave()); setErro("");
  }, [alvo]);
  const total = minutosDeCampos(horas, minutos); const valor = Number(valorHora.replace(",", ".")); const financeiro = modo === "pagamento";
  const credito = distribuirBaixa(itens, baixas, "credito", dia, total ?? 0, alvo?.origem);
  const debito = distribuirBaixa(itens, baixas, "debito", dia, total ?? 0, alvo?.origem);
  const partes = modo === "abatimento" ? [...credito.partes, ...debito.partes] : modo === "debito" ? debito.partes : credito.partes;
  const falta = modo === "abatimento" ? credito.falta + debito.falta : modo === "debito" ? debito.falta : credito.falta;
  const invalido = !alvo || !total || total > limite(modo) || !dia || falta > 0 || (financeiro && (!competencia || !Number.isFinite(valor) || valor <= 0));
  async function confirmar() {
    if (!alvo || !total || invalido || justificativa.trim().length < 3) return;
    try {
      if (financeiro) {
        await preparar.mutateAsync({ chave, colaborador: alvo.colaborador, dia, competencia, justificativa: justificativa.trim(),
          itens: credito.partes.map(p => ({ origem_id: p.origem.id, minutos: p.minutos, valor_hora: valor })) });
        toast.success(`Pagamento de ${formatarDinheiro(valorHoraExtra(total, valor))} preparado. Horas reservadas; informe o pagamento na própria lista de baixas.`);
      } else {
        await salvar.mutateAsync({ chave, colaborador: alvo.colaborador, modo, origem: alvo.origem?.id ?? null, origens: itens.map(h => h.id), dia, minutos: total, motivo: modo === "abatimento" ? "abatimento" : motivo, justificativa: justificativa.trim() });
        toast.success(modo === "abatimento" ? `${formatarMinutos(total)} abatidas dos créditos e dos débitos, sem pagamento financeiro.` : `Baixa de ${formatarMinutos(total)} registrada nas origens indicadas.`);
      }
      onClose();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a baixa."); }
  }
  return <Dialog open={!!alvo} onOpenChange={v => { if (!v && !pendente) onClose(); }}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle>Dar baixa / Quitar</DialogTitle><DialogDescription>{alvo?.nome}. {alvo?.origem ? `Lançamento de ${formatarDia(alvo.origem.dia)} — ${nomeMotivo(alvo.origem.motivo)}.` : "Total dos lançamentos incluídos nos filtros da lista."} Crédito disponível: {formatarMinutos(resumo.credito)}. Horas devidas: {formatarMinutos(resumo.debito)}.</DialogDescription></DialogHeader>
    <div className="space-y-1"><Label htmlFor="baixa-forma">Forma de resolução</Label><Select value={modo} onValueChange={trocar}><SelectTrigger id="baixa-forma"><SelectValue /></SelectTrigger><SelectContent>
      {(!alvo?.origem || alvo.origem.natureza === "credito") && <><SelectItem value="credito">Usar crédito: folga, saída antecipada ou outro motivo</SelectItem><SelectItem value="pagamento">Pagamento financeiro de hora extra</SelectItem></>}
      {(!alvo?.origem || alvo.origem.natureza === "debito") && <SelectItem value="debito">Quitar horas devidas: trabalho, desconto em folha ou outro motivo</SelectItem>}
      <SelectItem value="abatimento">Abater créditos contra horas devidas</SelectItem>
    </SelectContent></Select></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="baixa-dia">Data da baixa</Label><Input id="baixa-dia" type="date" value={dia} onChange={e => { setDia(e.target.value); setErro(""); }} /></div>{financeiro && <div className="space-y-1"><Label htmlFor="baixa-competencia">Competência</Label><Input id="baixa-competencia" type="month" value={competencia.slice(0, 7)} onChange={e => setCompetencia(e.target.value ? `${e.target.value}-01` : "")} /></div>}</div>
    <CamposHorasMinutos prefixo="baixa" horas={horas} minutos={minutos} maximoMinutos={limite(modo)} onHoras={setHoras} onMinutos={setMinutos} />
    {financeiro ? <div className="space-y-1"><Label htmlFor="baixa-valor">Valor de cada hora extra (R$)</Label><Input id="baixa-valor" type="number" min="0.01" step="0.01" value={valorHora} onChange={e => setValorHora(e.target.value)} /></div> : modo !== "abatimento" && <div className="space-y-1"><Label htmlFor="baixa-motivo">Motivo da baixa</Label><Select value={motivo} onValueChange={setMotivo}><SelectTrigger id="baixa-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivosBaixaPara(modo).map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>}
    <div className="space-y-1"><Label htmlFor="baixa-justificativa">Justificativa / detalhes</Label><Textarea id="baixa-justificativa" rows={2} value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>
    <Alert><AlertDescription>{modo === "abatimento" ? "O abatimento consome a mesma quantidade dos dois lados. O saldo líquido não é uma baixa automática nem autoriza desconto ou pagamento sem sua confirmação." : financeiro ? "Preparar o pagamento reserva as horas. Informe depois que foi pago, com a data; é possível editar ou desfazer na lista de baixas ou na aba Pagamentos." : "A baixa é manual. Desconto em folha é apenas um registro interno, não envia dados nem efetua desconto financeiro."} As origens são usadas da mais antiga para a mais nova. Desfazer uma baixa em conjunto devolve todos os seus minutos às respectivas origens.</AlertDescription></Alert>
    {total && !invalido && <div className="rounded-md border p-3 text-sm"><p className="font-medium mb-2">Conferência por origem — {formatarMinutos(total)}{financeiro && ` × ${formatarDinheiro(valor)} = ${formatarDinheiro(valorHoraExtra(total, valor))}`}</p><ul className="space-y-1">{partes.map(p => <li key={p.origem.id}>{formatarDia(p.origem.dia)} — {nomeMotivo(p.origem.motivo)} ({p.origem.natureza === "debito" ? "débito" : "crédito"}): <strong>{formatarMinutos(p.minutos)}</strong>; restará {formatarMinutos(minutosRestantes(p.origem, baixas) - p.minutos)}.</li>)}</ul></div>}
    {total && falta > 0 && <p role="alert" className="text-sm text-destructive">Saldo insuficiente para a data informada. Nenhuma baixa será feita parcialmente.</p>}
    {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
    <DialogFooter><Button variant="outline" disabled={pendente} onClick={onClose}>Cancelar</Button><Button disabled={pendente || invalido || justificativa.trim().length < 3} onClick={confirmar}>{pendente ? "Salvando..." : financeiro ? "Preparar pagamento" : "Confirmar baixa"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
