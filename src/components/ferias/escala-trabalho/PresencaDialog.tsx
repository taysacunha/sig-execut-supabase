import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConferenciaEscala } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { useConfirmarPresenca } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, nomeUnidade, novaChave, type Alocacao, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import { camposDeMinutos, minutosDeCampos, sugestaoDePresenca } from "@/lib/escalaTrabalhoHoras";
import CamposHorasMinutos from "./CamposHorasMinutos";
import DesfazerPresencaDialog from "./DesfazerPresencaDialog";

interface Linha { selecionado: boolean; presenca: "presente" | "ausente"; horas: string; minutos: string; aplicar: boolean }
interface Props { open: boolean; onOpenChange: (open: boolean) => void; sabado: Sabado | undefined; alocacoes: Alocacao[] }

export default function PresencaDialog({ open, onOpenChange, sabado, alocacoes }: Props) {
  const confirmar = useConfirmarPresenca(); const [linhas, setLinhas] = useState<Record<string, Linha>>({}); const [justificativa, setJustificativa] = useState("");
  const [chave, setChave] = useState(novaChave); const [erro, setErro] = useState<string | null>(null); const [desfazer, setDesfazer] = useState<Alocacao | null>(null);
  const pendentes = useMemo(() => alocacoes.filter(a => a.status === "ativo" && a.presenca === "pendente"), [alocacoes]);
  const confirmadas = useMemo(() => alocacoes.filter(a => a.status === "ativo" && a.presenca !== "pendente"), [alocacoes]);
  const idsConferencia = useMemo(() => alocacoes.filter(a => a.status === "ativo").map(a => a.colaborador_id), [alocacoes]);
  const conferencia = useConferenciaEscala(sabado?.id, idsConferencia, open);
  const saldosAtuais = useMemo(() => new Map((conferencia.data ?? []).map(c => [c.colaborador_id, c])), [conferencia.data]);
  const pronto = conferencia.isSuccess && !conferencia.isFetching;
  useEffect(() => {
    if (!open || !sabado) return;
    const inicial: Record<string, Linha> = {};
    alocacoes.filter(a => a.status === "ativo" && a.presenca === "pendente").forEach(a => {
      const campos = camposDeMinutos(a.minutos_previstos_snapshot);
      inicial[a.id] = { selecionado: true, presenca: "presente", horas: campos.horas, minutos: campos.minutos, aplicar: true };
    });
    setLinhas(inicial); setJustificativa(`Conferência de presença — ${nomeUnidade(sabado.unidade)} — ${formatarDia(sabado.dia)}`); setChave(novaChave()); setErro(null); setDesfazer(null);
    // A digitação não é reiniciada por atualizações em segundo plano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sabado?.id]);
  const atualizar = (id: string, dados: Partial<Linha>) => setLinhas(atual => ({ ...atual, [id]: { ...atual[id], ...dados } }));
  const selecionados = pendentes.filter(a => linhas[a.id]?.selecionado);
  const itens = selecionados.map(a => {
    const l = linhas[a.id]; const minutos = l.presenca === "presente" ? minutosDeCampos(l.horas, l.minutos) : 0;
    return { alocacao_id: a.id, presenca: l.presenca, minutos_trabalhados: minutos ?? -1, aplicar_sugestao: l.presenca === "presente" && l.aplicar, updated_at: a.updated_at };
  });
  const invalido = itens.some(i => i.presenca === "presente" && i.minutos_trabalhados <= 0);
  async function salvar() {
    if (!itens.length || invalido) { setErro("Selecione ao menos uma pessoa e informe durações válidas para quem trabalhou."); return; }
    try {
      await confirmar.mutateAsync({ chave, itens, justificativa: justificativa.trim() });
      toast.success(`Presença confirmada para ${itens.length} colaborador(es). Apenas as sugestões marcadas geraram movimentos.`); onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível confirmar a presença."); }
  }
  return <>
    <Dialog open={open} onOpenChange={v => { if (!confirmar.isPending) onOpenChange(v); }}><DialogContent className="flex max-h-[92vh] flex-col sm:max-w-4xl">
      <DialogHeader><DialogTitle>Conferir presença</DialogTitle><DialogDescription>{sabado && `${nomeUnidade(sabado.unidade)}, sábado ${formatarDia(sabado.dia)}. `}A alocação não comprova trabalho: confirme quem compareceu, ajuste as horas realizadas e decida se aplica cada sugestão.</DialogDescription></DialogHeader>
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {conferencia.isFetching && <p className="text-sm text-muted-foreground">Atualizando os saldos para calcular as sugestões...</p>}
        {conferencia.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive"><span>Não foi possível atualizar os saldos: {conferencia.error.message}</span><Button size="sm" variant="outline" onClick={() => void conferencia.refetch()}>Tentar novamente</Button></div>}
        {confirmadas.length > 0 && <section className="space-y-2"><h3 className="font-medium">Presenças já confirmadas</h3><ul className="divide-y rounded-md border">{confirmadas.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3"><div><p className="text-sm font-medium">{a.nome_snapshot}</p><p className="text-xs text-muted-foreground">{a.presenca === "presente" ? `Presente — ${formatarMinutos(a.minutos_trabalhados ?? 0)}` : "Ausente — nenhum débito automático"}</p></div><div className="flex items-center gap-2"><Badge variant={a.presenca === "presente" ? "default" : "secondary"}>{a.presenca === "presente" ? "Presente" : "Ausente"}</Badge><Button size="sm" variant="outline" onClick={() => setDesfazer(a)}>Desfazer</Button></div></li>)}</ul></section>}
        {pendentes.length ? <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Pendentes de conferência</h3><Button size="sm" variant="ghost" onClick={() => { const todos = pendentes.every(a => linhas[a.id]?.selecionado); pendentes.forEach(a => atualizar(a.id, { selecionado: !todos })); }}>{pendentes.every(a => linhas[a.id]?.selecionado) ? "Desmarcar todos" : "Selecionar todos"}</Button></div>
          <ul className="space-y-3">{pendentes.map(a => {
            const l = linhas[a.id]; if (!l) return null;
            const total = minutosDeCampos(l.horas, l.minutos) ?? 0; const saldoAtual = saldosAtuais.get(a.colaborador_id);
            const sugestao = sugestaoDePresenca(saldoAtual?.debito_minutos ?? a.debito_snapshot_minutos, total);
            return <li key={a.id} className="rounded-md border p-3 space-y-3">
              <div className="flex items-start gap-3"><Checkbox id={`presenca-selecionar-${a.id}`} aria-label={`Selecionar ${a.nome_snapshot}`} checked={l.selecionado} onCheckedChange={v => atualizar(a.id, { selecionado: v === true })} /><div className="min-w-0"><Label htmlFor={`presenca-selecionar-${a.id}`}>{a.nome_snapshot}</Label><p className="text-xs text-muted-foreground">{a.unidade_cadastro_snapshot ?? "Sem unidade"} • {a.setor_snapshot ?? "Sem setor"} {a.grupo_nome_snapshot && `• ${a.grupo_nome_snapshot}`}</p><p className="text-xs text-muted-foreground">Saldo ao escalar: deve {formatarMinutos(a.debito_snapshot_minutos)} • crédito {formatarMinutos(a.credito_snapshot_minutos)} • HE reservada {formatarMinutos(a.he_reservada_snapshot_minutos)}</p>{saldoAtual && <p className="text-xs font-medium">Saldo atual: deve {formatarMinutos(saldoAtual.debito_minutos)} • crédito {formatarMinutos(saldoAtual.credito_minutos)} • HE reservada {formatarMinutos(saldoAtual.he_reservada_minutos)}</p>}</div></div>
              <div className="grid gap-3 sm:grid-cols-3"><div className="space-y-1"><Label htmlFor={`situacao-${a.id}`}>Situação</Label><Select value={l.presenca} onValueChange={v => atualizar(a.id, { presenca: v as "presente" | "ausente", aplicar: v === "presente" })}><SelectTrigger id={`situacao-${a.id}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="presente">Trabalhou</SelectItem><SelectItem value="ausente">Não compareceu</SelectItem></SelectContent></Select></div><div className="sm:col-span-2">{l.presenca === "presente" ? <CamposHorasMinutos prefixo={`trabalhado-${a.id}`} horas={l.horas} minutos={l.minutos} onHoras={horas => atualizar(a.id, { horas })} onMinutos={minutos => atualizar(a.id, { minutos })} /> : <Alert><AlertDescription>Não compareceu não gera débito sozinho. Se necessário, depois use “Novo lançamento” com motivo Falta ou Outros.</AlertDescription></Alert>}</div></div>
              {l.presenca === "presente" && <div className="space-y-2 rounded-md bg-muted/40 p-3"><label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={l.aplicar} onCheckedChange={v => atualizar(a.id, { aplicar: v === true })} /><span>Aplicar sugestão para {a.nome_snapshot}: <strong>{sugestao.compensar ? `compensar ${formatarMinutos(sugestao.compensar)}` : "sem compensação"}{sugestao.extra ? ` e lançar ${formatarMinutos(sugestao.extra)} de crédito/hora extra` : ""}{sugestao.debitoRestante ? `; continuará devendo ${formatarMinutos(sugestao.debitoRestante)}` : ""}</strong>.</span></label>{!l.aplicar && <p className="text-xs text-muted-foreground">Somente a presença será confirmada; nenhum lançamento será criado.</p>}</div>}
            </li>;
          })}</ul></section> : <p className="text-sm text-muted-foreground">Não há presenças pendentes neste sábado.</p>}
        {pendentes.length > 0 && <div className="space-y-1"><Label htmlFor="presenca-justificativa">Justificativa / identificação da conferência</Label><Textarea id="presenca-justificativa" rows={2} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} /></div>}
        {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      </div>
      <DialogFooter><Button variant="outline" disabled={confirmar.isPending} onClick={() => onOpenChange(false)}>Fechar</Button>{pendentes.length > 0 && <Button disabled={confirmar.isPending || !pronto || !itens.length || invalido || justificativa.trim().length < 5} onClick={salvar}>{confirmar.isPending ? "Confirmando..." : `Confirmar ${itens.length} presença(s)`}</Button>}</DialogFooter>
    </DialogContent></Dialog>
    <DesfazerPresencaDialog alocacao={desfazer} onClose={() => setDesfazer(null)} />
  </>;
}
