import { useEffect, useMemo, useState } from "react";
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
import { expandirColaboradores, minutosDeCampos, MOTIVOS_CREDITO, MOTIVOS_DEBITO } from "@/lib/escalaTrabalhoHoras";
import type { ColaboradorGrupo, GrupoMembro, GrupoModelo } from "@/lib/escalaTrabalhoGrupos";
import CamposHorasMinutos from "./CamposHorasMinutos";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void;
  colaboradores: ColaboradorGrupo[]; grupos: GrupoModelo[]; membros: GrupoMembro[];
  inicial?: { colaborador?: string; dia?: string; natureza?: "debito" | "credito" } | null;
}
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function LancamentoHorasDialog({ open, onOpenChange, colaboradores, grupos, membros, inicial }: Props) {
  const salvar = useLancarHoras();
  const [natureza, setNatureza] = useState<"debito" | "credito">("debito");
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [gruposIds, setGruposIds] = useState<string[]>([]);
  const [dia, setDia] = useState(hoje);
  const [horas, setHoras] = useState("1");
  const [minutos, setMinutos] = useState("0");
  const [motivo, setMotivo] = useState("falta");
  const [justificativa, setJustificativa] = useState("");
  const [chave, setChave] = useState(novaChave);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNatureza(inicial?.natureza ?? "debito"); setPessoas(inicial?.colaborador ? [inicial.colaborador] : []); setGruposIds([]);
    setDia(inicial?.dia ?? hoje()); setHoras("1"); setMinutos("0"); setMotivo(inicial?.natureza === "credito" ? "hora_extra" : "falta");
    setJustificativa(""); setChave(novaChave()); setErro(null);
  }, [open, inicial]);

  const ativos = useMemo(() => colaboradores.filter(c => c.status === "ativo"), [colaboradores]);
  const ids = useMemo(() => expandirColaboradores(pessoas, gruposIds, membros), [pessoas, gruposIds, membros]);
  const total = minutosDeCampos(horas, minutos);
  const motivos = natureza === "debito" ? MOTIVOS_DEBITO : MOTIVOS_CREDITO;
  const nomes = ids.map(id => colaboradores.find(c => c.id === id)?.nome ?? "Colaborador indisponível");

  async function confirmar() {
    if (!ids.length || !total || !dia || !justificativa.trim()) { setErro("Selecione pessoas ou grupos, informe data, duração e justificativa."); return; }
    try {
      await salvar.mutateAsync({ chave, colaboradores: ids, dia, natureza, minutos: total, motivo, justificativa: justificativa.trim() });
      toast.success(`${formatarMinutos(total)} lançados para ${ids.length} colaborador(es), individualmente.`);
      onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível lançar as horas."); }
  }

  return <Dialog open={open} onOpenChange={v => { if (!salvar.isPending) onOpenChange(v); }}>
    <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
      <DialogHeader><DialogTitle>Novo lançamento de horas</DialogTitle><DialogDescription>Escolha pessoas e/ou grupos. Cada pessoa recebe um lançamento próprio com a mesma duração; quem aparece nos dois é incluído uma só vez.</DialogDescription></DialogHeader>
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="lancamento-natureza">Tipo</Label><Select value={natureza} onValueChange={v => { const n = v as "debito" | "credito"; setNatureza(n); setMotivo(n === "debito" ? "falta" : "hora_extra"); setErro(null); }}><SelectTrigger id="lancamento-natureza"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debito">Horas devidas (débito)</SelectItem><SelectItem value="credito">Horas extras / crédito</SelectItem></SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor="lancamento-dia">Data de referência</Label><Input id="lancamento-dia" type="date" value={dia} onChange={e => setDia(e.target.value)} /></div>
        </div>
        <div className="space-y-1"><Label>Colaboradores (um ou mais)</Label><MultiSelect options={ativos.map(c => ({ value: c.id, label: `${c.nome} — ${c.unidade} • ${c.setor}` }))} selected={pessoas} onChange={setPessoas} searchable searchPlaceholder="Buscar por nome, unidade ou setor..." placeholder="Selecionar colaboradores" className="w-full" /></div>
        <div className="space-y-1"><Label>Grupos (opcional)</Label><MultiSelect options={grupos.filter(g => g.ativo).map(g => ({ value: g.id, label: g.nome }))} selected={gruposIds} onChange={setGruposIds} searchable searchPlaceholder="Buscar grupo..." placeholder="Selecionar grupos" className="w-full" /><p className="text-xs text-muted-foreground">A formação atual do grupo é usada somente para este lançamento.</p></div>
        <CamposHorasMinutos prefixo="lancamento" horas={horas} minutos={minutos} onHoras={setHoras} onMinutos={setMinutos} />
        <div className="space-y-1"><Label htmlFor="lancamento-motivo">Motivo</Label><Select value={motivo} onValueChange={setMotivo}><SelectTrigger id="lancamento-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivos.map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1"><Label htmlFor="lancamento-justificativa">Justificativa / detalhes</Label><Textarea id="lancamento-justificativa" rows={3} value={justificativa} onChange={e => { setJustificativa(e.target.value); setErro(null); }} placeholder={motivo === "outros" ? "Descreva o motivo..." : "Acrescente os detalhes necessários..."} /></div>
        {ids.length > 0 && total && <Alert><AlertDescription><strong>{ids.length} lançamento(s) de {formatarMinutos(total)} cada, em {formatarDia(dia)}.</strong><span className="mt-1 block break-words">{nomes.join(", ")}</span></AlertDescription></Alert>}
        {erro && <p role="alert" className="text-sm text-destructive whitespace-pre-line">{erro}</p>}
      </div>
      <DialogFooter><Button variant="outline" disabled={salvar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button><Button disabled={salvar.isPending || !ids.length || !total || justificativa.trim().length < 3} onClick={confirmar}>{salvar.isPending ? "Salvando..." : `Confirmar lançamento para ${ids.length || 0} pessoa(s)`}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
