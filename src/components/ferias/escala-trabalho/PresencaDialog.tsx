import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConferenciaEscala } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { useConfirmarPresenca } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, nomeUnidade, novaChave, type Alocacao, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import { sugestaoDePresenca } from "@/lib/escalaTrabalhoHoras";
import { calcularTurnos, descreverTurnos, type TurnoRealizado } from "@/lib/escalaTrabalhoPresenca";
import DesfazerPresencaDialog from "./DesfazerPresencaDialog";
interface Linha { selecionado: boolean; presenca: "presente" | "ausente"; manha: boolean; tarde: boolean; entradaManha: string; saidaManha: string; entradaTarde: string; saidaTarde: string }
interface Props { open: boolean; onOpenChange: (v: boolean) => void; sabado: Sabado | undefined; alocacoes: Alocacao[] }
function turnos(l: Linha): TurnoRealizado[] { return [...(l.manha ? [{ turno: "manha" as const, entrada: l.entradaManha, saida: l.saidaManha }] : []), ...(l.tarde ? [{ turno: "tarde" as const, entrada: l.entradaTarde, saida: l.saidaTarde }] : [])]; }
export default function PresencaDialog({ open, onOpenChange, sabado, alocacoes }: Props) {
  const confirmar = useConfirmarPresenca(); const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [justificativa, setJustificativa] = useState(""); const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState(""); const [desfazer, setDesfazer] = useState<Alocacao | null>(null);
  const pendentes = alocacoes.filter(a => a.status === "ativo" && a.presenca === "pendente"); const confirmadas = alocacoes.filter(a => a.status === "ativo" && a.presenca !== "pendente");
  const ids = useMemo(() => alocacoes.filter(a => a.status === "ativo").map(a => a.colaborador_id), [alocacoes]);
  const conferencia = useConferenciaEscala(sabado?.id, ids, open); const saldos = new Map((conferencia.data ?? []).map(c => [c.colaborador_id, c]));
  useEffect(() => {
    if (!open || !sabado) return;
    const inicial: Record<string, Linha> = {};
    alocacoes.filter(a => a.status === "ativo" && a.presenca === "pendente").forEach(a => { inicial[a.id] = { selecionado: true, presenca: "presente", manha: true, tarde: false, entradaManha: "", saidaManha: "", entradaTarde: "", saidaTarde: "" }; });
    setLinhas(inicial); setJustificativa(`Conferência de presença — ${nomeUnidade(sabado.unidade)} — ${formatarDia(sabado.dia)}`); setChave(novaChave()); setErro(""); setDesfazer(null);
    // Não reiniciar horários digitados em atualizações de saldo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sabado?.id]);
  const atualizar = (id: string, d: Partial<Linha>) => setLinhas(v => ({ ...v, [id]: { ...v[id], ...d } }));
  const itens = pendentes.filter(a => linhas[a.id]?.selecionado).map(a => { const l = linhas[a.id]; const horarios = l.presenca === "presente" ? turnos(l) : []; return { alocacao_id: a.id, presenca: l.presenca, horarios, minutos_trabalhados: l.presenca === "presente" ? calcularTurnos(horarios) ?? -1 : 0, aplicar_sugestao: l.presenca === "presente", updated_at: a.updated_at }; });
  const invalido = !itens.length || itens.some(i => i.presenca === "presente" && i.minutos_trabalhados <= 0);
  async function salvar() { try { await confirmar.mutateAsync({ chave, itens, justificativa: justificativa.trim() }); toast.success("Presença confirmada. Débitos compensados e sobra lançada como crédito."); onOpenChange(false); } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível confirmar."); } }
  return <><Dialog open={open} onOpenChange={v => { if (!confirmar.isPending) onOpenChange(v); }}><DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-4xl">
    <DialogHeader><DialogTitle>Conferir presença</DialogTitle><DialogDescription>{sabado && `${nomeUnidade(sabado.unidade)} • ${formatarDia(sabado.dia)} • Planejado: ${sabado.hora_inicio.slice(0, 5)}–${sabado.hora_fim.slice(0, 5)}.`} Informe os horários reais. Confirmar abate débitos e gera crédito somente da sobra; não efetua pagamento.</DialogDescription></DialogHeader>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
      {conferencia.error && <p role="alert" className="text-destructive">Não foi possível consultar saldos. <Button variant="outline" onClick={() => void conferencia.refetch()}>Tentar novamente</Button></p>}
      {confirmadas.length > 0 && <section><h3 className="mb-2 font-semibold">Presenças já confirmadas</h3><ul className="divide-y rounded-md border">{confirmadas.map(a => <li key={a.id} className="flex items-center justify-between gap-3 p-3"><div><p className="font-medium">{a.nome_snapshot}</p><p className="text-sm">{a.presenca === "presente" ? `Presente • ${formatarMinutos(a.minutos_trabalhados ?? 0)}` : "Ausente • sem débito automático"}</p>{a.presenca === "presente" && <p className="text-xs text-muted-foreground">{descreverTurnos(a.horarios_realizados)}</p>}</div><Button variant="outline" size="sm" onClick={() => setDesfazer(a)}>Desfazer</Button></li>)}</ul></section>}
      <ul className="space-y-4">{pendentes.map(a => {
        const l = linhas[a.id]; if (!l) return null; const total = calcularTurnos(turnos(l)); const saldo = saldos.get(a.colaborador_id); const s = sugestaoDePresenca(saldo?.debito_minutos ?? 0, total ?? 0);
        return <li key={a.id} className="space-y-3 rounded-lg border-2 p-4"><div className="flex items-center gap-3"><Checkbox aria-label={`Selecionar ${a.nome_snapshot}`} checked={l.selecionado} onCheckedChange={v => atualizar(a.id, { selecionado: v === true })} /><div className="flex-1"><p className="font-semibold">{a.nome_snapshot}</p><p className="text-xs text-muted-foreground">{a.unidade_cadastro_snapshot} • {a.setor_snapshot}</p></div><Select value={l.presenca} onValueChange={v => atualizar(a.id, { presenca: v as Linha["presenca"] })}><SelectTrigger className="w-44" aria-label={`Situação de ${a.nome_snapshot}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="presente">Trabalhou</SelectItem><SelectItem value="ausente">Não compareceu</SelectItem></SelectContent></Select></div>
          {l.presenca === "presente" ? <><div className="grid gap-3 sm:grid-cols-2">{(["manha", "tarde"] as const).map(t => { const manha = t === "manha"; const titulo = manha ? "Manhã" : "Tarde"; return <div key={t} className="space-y-2 rounded-md border bg-muted/20 p-3"><label className="flex items-center gap-2 font-medium"><Checkbox checked={l[t]} onCheckedChange={v => atualizar(a.id, { [t]: v === true })} />{titulo}</label>{l[t] && <div className="grid grid-cols-2 gap-2"><div><Label htmlFor={`${a.id}-${t}-entrada`}>Entrada — {titulo}</Label><Input id={`${a.id}-${t}-entrada`} type="time" value={manha ? l.entradaManha : l.entradaTarde} onChange={e => atualizar(a.id, { [manha ? "entradaManha" : "entradaTarde"]: e.target.value })} /></div><div><Label htmlFor={`${a.id}-${t}-saida`}>Saída — {titulo}</Label><Input id={`${a.id}-${t}-saida`} type="time" value={manha ? l.saidaManha : l.saidaTarde} onChange={e => atualizar(a.id, { [manha ? "saidaManha" : "saidaTarde"]: e.target.value })} /></div></div>}</div>; })}</div><p className="rounded-md bg-muted/40 p-3 text-sm">{total === null ? "Preencha ao menos um turno, com saída após entrada e sem sobreposição." : <><strong>Total real: {formatarMinutos(total)}</strong> • Compensar: {formatarMinutos(s.compensar)} • Gerar crédito/HE: {formatarMinutos(s.extra)} • Continuará devendo: {formatarMinutos(s.debitoRestante)}</>}</p>{total !== null && total !== a.minutos_previstos_snapshot && <p className="text-xs text-muted-foreground">Diferente do previsto ({formatarMinutos(a.minutos_previstos_snapshot)}). Será considerado somente o tempo real informado, sem arredondamento.</p>}</> : <p className="text-sm text-muted-foreground">Ausência não gera débito automaticamente. Registre falta separadamente, se necessário.</p>}
        </li>;
      })}</ul>
      {pendentes.length > 0 && <div><Label htmlFor="presenca-justificativa">Justificativa / identificação da conferência</Label><Textarea id="presenca-justificativa" rows={2} value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>}{erro && <p role="alert" className="text-destructive">{erro}</p>}
    </div><DialogFooter className="shrink-0 border-t pt-3"><Button variant="outline" disabled={confirmar.isPending} onClick={() => onOpenChange(false)}>Fechar</Button>{pendentes.length > 0 && <Button disabled={confirmar.isPending || !conferencia.isSuccess || conferencia.isFetching || invalido || justificativa.trim().length < 5} onClick={salvar}>Confirmar {itens.length} presença(s)</Button>}</DialogFooter>
  </DialogContent></Dialog><DesfazerPresencaDialog alocacao={desfazer} onClose={() => setDesfazer(null)} /></>;
}
