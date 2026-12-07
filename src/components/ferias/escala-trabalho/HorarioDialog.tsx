import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSalvarHorarioSabado } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { duracaoMinutos, formatarDia, formatarHora, formatarMinutos, nomeUnidade, type Sabado, type Unidade } from "@/lib/escalaTrabalhoCalendario";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void;
  dia: string; unidade: Unidade; sabado?: Sabado; sugestao?: Sabado; outrosDias: string[];
}

export default function HorarioDialog({ open, onOpenChange, dia, unidade, sabado, sugestao, outrosDias }: Props) {
  const salvar = useSalvarHorarioSabado();
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [todos, setTodos] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = sabado ?? sugestao;
    setInicio(base ? formatarHora(base.hora_inicio) : "");
    setFim(base ? formatarHora(base.hora_fim) : "");
    setObservacoes(sabado?.observacoes ?? "");
    setTodos(false);
    setErro(null);
    // Reinicia só ao abrir: uma atualização da lista em segundo plano não pode apagar o que foi digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const duracao = inicio && fim ? duracaoMinutos(inicio, fim) : null;
  async function confirmar() {
    if (!duracao) { setErro("Informe o início e o fim; o fim precisa ser depois do início."); return; }
    try {
      await salvar.mutateAsync({ dias: todos ? [dia, ...outrosDias] : [dia], unidade, inicio, fim, observacoes });
      toast.success(todos ? `Horário aplicado a ${outrosDias.length + 1} sábados em ${nomeUnidade(unidade)}.` : `Horário de ${formatarDia(dia)} salvo.`);
      onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar o horário."); }
  }

  return <Dialog open={open} onOpenChange={v => { if (!salvar.isPending) onOpenChange(v); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Horário de funcionamento</DialogTitle>
        <DialogDescription>{nomeUnidade(unidade)}, sábado {formatarDia(dia)}. A duração é usada na Escala de Trabalho deste dia.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label htmlFor="horario-inicio">Início</Label><Input id="horario-inicio" type="time" value={inicio} onChange={e => { setInicio(e.target.value); setErro(null); }} /></div>
        <div className="space-y-1"><Label htmlFor="horario-fim">Fim</Label><Input id="horario-fim" type="time" value={fim} onChange={e => { setFim(e.target.value); setErro(null); }} /></div>
      </div>
      <p className="text-sm text-muted-foreground">{duracao ? `Duração: ${formatarMinutos(duracao)}.` : "Informe início e fim para ver a duração."}{!sabado && sugestao ? " Sugestão copiada do último horário desta unidade." : ""}</p>
      <div className="space-y-1"><Label htmlFor="horario-obs">Observações (opcional)</Label><Textarea id="horario-obs" value={observacoes} onChange={e => setObservacoes(e.target.value)} rows={2} /></div>
      {outrosDias.length > 0 && <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={todos} onCheckedChange={v => setTodos(v === true)} className="mt-0.5" />
        <span>Aplicar também aos outros {outrosDias.length} sábado(s) deste mês em {nomeUnidade(unidade)}, substituindo o horário e as observações que já tiverem.</span>
      </label>}
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={salvar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button disabled={salvar.isPending} onClick={confirmar}>{salvar.isPending ? "Salvando..." : "Salvar horário"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
