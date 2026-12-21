import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLancarHoras } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { formatarDia, formatarMinutos, novaChave } from "@/lib/escalaTrabalhoCalendario";
import { expandirColaboradores, MOTIVOS_CREDITO, MOTIVOS_DEBITO } from "@/lib/escalaTrabalhoHoras";
import { avisoTipoApuracao, calcularApuracao, justificarApuracao, novaApuracao, pendenciasLancamentoHoras } from "@/lib/escalaTrabalhoApuracao";
import type { ColaboradorGrupo, GrupoMembro, GrupoModelo } from "@/lib/escalaTrabalhoGrupos";
import CamposApuracaoHoras from "./CamposApuracaoHoras";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void;
  colaboradores: ColaboradorGrupo[]; grupos: GrupoModelo[]; membros: GrupoMembro[];
  inicial?: { colaborador?: string; dia?: string; natureza?: "debito" | "credito" } | null;
}
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function LancamentoHorasDialog({ open, onOpenChange, colaboradores, grupos, membros, inicial }: Props) {
  const salvar = useLancarHoras();
  const [tipoDireto, setNatureza] = useState<"debito" | "credito">("debito");
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [gruposIds, setGruposIds] = useState<string[]>([]);
  const [dia, setDia] = useState(hoje);
  const [apuracao, setApuracao] = useState(novaApuracao);
  const [motivo, setMotivo] = useState("falta");
  const [justificativa, setJustificativa] = useState("");
  const [chave, setChave] = useState(novaChave);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNatureza(inicial?.natureza ?? "debito"); setPessoas(inicial?.colaborador ? [inicial.colaborador] : []); setGruposIds([]);
    setDia(inicial?.dia ?? hoje()); setApuracao(novaApuracao()); setMotivo(inicial?.natureza === "credito" ? "hora_extra" : "falta");
    setJustificativa(""); setChave(novaChave()); setErro(null);
  }, [open, inicial]);

  const ativos = useMemo(() => colaboradores.filter(c => c.status === "ativo"), [colaboradores]);
  const gruposAtivos = useMemo(() => grupos.filter(g => g.ativo), [grupos]);
  const ids = useMemo(() => expandirColaboradores(pessoas, gruposIds, membros), [pessoas, gruposIds, membros]);
  // No ponto, lança apenas a diferença; no modo direto, usa a quantidade informada.
  const { total, natureza } = calcularApuracao(apuracao, tipoDireto);
  const avisoTipo = avisoTipoApuracao(apuracao, tipoDireto);
  const pendencias = pendenciasLancamentoHoras({ ids, dia, apuracao, tipoDireto, justificativa });
  const motivos: readonly { valor: string; nome: string }[] = tipoDireto === "debito" ? MOTIVOS_DEBITO : MOTIVOS_CREDITO;
  const motivoValido = motivos.some(m => m.valor === motivo) ? motivo : tipoDireto === "debito" ? "falta" : "hora_extra";
  const nomes = ids.map(id => colaboradores.find(c => c.id === id)?.nome ?? "Colaborador indisponível");

  async function confirmar() {
    if (avisoTipo) { setErro(avisoTipo); return; }
    if (pendencias.length > 0 || !total) { setErro(pendencias.join("\n")); return; }
    try {
      await salvar.mutateAsync({ chave, colaboradores: ids, dia, natureza, minutos: total, motivo: motivoValido, justificativa: justificarApuracao(justificativa, apuracao) });
      toast.success(`${formatarMinutos(total)} de ${natureza === "debito" ? "horas devidas" : "crédito"} lançados para ${ids.length} colaborador(es), individualmente.`);
      onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível lançar as horas."); }
  }

  return <Dialog open={open} onOpenChange={v => { if (!salvar.isPending) onOpenChange(v); }}>
    <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
      <DialogHeader><DialogTitle>Novo lançamento de horas</DialogTitle><DialogDescription>Escolha calcular a diferença pelo ponto ou informar a quantidade diretamente. Cada pessoa recebe um lançamento próprio; quem aparece em pessoas e grupos é incluído uma só vez.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="lancamento-natureza">Tipo</Label><Select value={tipoDireto} onValueChange={v => { const n = v as "debito" | "credito"; setNatureza(n); setMotivo(n === "debito" ? "falta" : "hora_extra"); setErro(null); }}><SelectTrigger id="lancamento-natureza"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debito">Horas devidas (débito)</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="lancamento-dia">Data</Label><Input id="lancamento-dia" type="date" value={dia} onChange={e => setDia(e.target.value)} /></div>
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Colaboradores (um ou mais)</Label>
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={ativos.length === 0 || pessoas.length === ativos.length} onClick={() => setPessoas(ativos.map(c => c.id))}>Selecionar todos ({ativos.length})</Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={pessoas.length === 0} onClick={() => setPessoas([])}>Desmarcar todos</Button>
            </div>
          </div>
          <MultiSelect options={ativos.map(c => ({ value: c.id, label: c.nome, description: `Unidade: ${c.unidade || "Não informada"} • Setor: ${c.setor || "Não informado"}` }))} selected={pessoas} onChange={setPessoas} detailed showSelectAll ariaLabel="Selecionar colaboradores" searchable searchPlaceholder="Buscar por nome, unidade ou setor..." placeholder="Selecionar colaboradores" className="w-full" />
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Grupos (opcional)</Label>
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={gruposAtivos.length === 0 || gruposIds.length === gruposAtivos.length} onClick={() => setGruposIds(gruposAtivos.map(g => g.id))}>Selecionar todos ({gruposAtivos.length})</Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={gruposIds.length === 0} onClick={() => setGruposIds([])}>Desmarcar todos</Button>
            </div>
          </div>
          <MultiSelect options={gruposAtivos.map(g => ({ value: g.id, label: g.nome }))} selected={gruposIds} onChange={setGruposIds} detailed showSelectAll ariaLabel="Selecionar grupos" searchable searchPlaceholder="Buscar grupo..." placeholder="Selecionar grupos" className="w-full" />
          <p className="text-xs text-muted-foreground">A formação atual do grupo é usada somente para este lançamento.</p>
        </div>
        <CamposApuracaoHoras prefixo="lancamento" valor={apuracao} natureza={tipoDireto} onChange={v => { setApuracao(v); setErro(null); }} />
        <div className="space-y-1"><Label htmlFor="lancamento-motivo">Motivo</Label><Select value={motivoValido} onValueChange={setMotivo}><SelectTrigger id="lancamento-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivos.map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label htmlFor="lancamento-justificativa">Justificativa / detalhes</Label><Textarea id="lancamento-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} placeholder={motivoValido === "outros" ? "Descreva o motivo..." : "Acrescente os detalhes necessários..."} /></div>
        {pendencias.length > 0 ? (
          <Alert className="border-warning/60 bg-warning/10" role="status" aria-live="polite">
            <AlertCircle className="h-4 w-4 text-warning" />
            <AlertDescription>
              <strong className="block">Para confirmar o lançamento, falta preencher:</strong>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">
                {pendencias.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </AlertDescription>
          </Alert>
        ) : total && (
          <Alert className="border-primary/40 bg-primary/5" role="status" aria-live="polite">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            <AlertDescription>
              <strong>Tudo pronto: {ids.length} lançamento(s) de {formatarMinutos(total)} cada ({natureza === "debito" ? "débito" : "crédito"}), em {formatarDia(dia)}.</strong>
              <span className="mt-1 block max-h-20 overflow-y-auto break-words text-xs text-muted-foreground">{nomes.join(", ")}</span>
            </AlertDescription>
          </Alert>
        )}
        {erro && <p role="alert" className="text-sm text-destructive whitespace-pre-line">{erro}</p>}
      </div>
      <DialogFooter><Button variant="outline" disabled={salvar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button><Button disabled={salvar.isPending || pendencias.length > 0} onClick={confirmar}>{salvar.isPending ? "Salvando..." : `Confirmar lançamento para ${ids.length || 0} pessoa(s)`}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
