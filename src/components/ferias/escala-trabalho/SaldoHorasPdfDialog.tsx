import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { criarSaldoHorasPdf, type DadosSaldoPdf, type ModeloSaldoPdf } from "@/lib/escalaTrabalhoSaldoPdf";

const MODELOS: { valor: ModeloSaldoPdf; titulo: string; texto: string }[] = [
  { valor: "resumido", titulo: "Resumido", texto: "Só o que ainda não foi quitado: crédito, débito e se o saldo é devedor do colaborador ou a pagar pela empresa. Quem não deve nada aparece como “Quitado / Sem pendências”." },
  { valor: "detalhado", titulo: "Detalhado", texto: "Uma folha por colaborador com todos os lançamentos de crédito e débito, o status de cada um, as baixas e os saldos." },
];

export default function SaldoHorasPdfDialog({ open, onOpenChange, dados, sugeridos, de, ate }: {
  open: boolean; onOpenChange: (open: boolean) => void; dados: DadosSaldoPdf; sugeridos: string[]; de: string; ate: string;
}) {
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [modelo, setModelo] = useState<ModeloSaldoPdf>("resumido");
  const [inicio, setInicio] = useState(""); const [fim, setFim] = useState("");
  const [valores, setValores] = useState(true); const [estornados, setEstornados] = useState(false);
  const [gerando, setGerando] = useState(false);
  const opcoes = useMemo(() => {
    const comHoras = new Set(dados.horas.map(h => h.colaborador_id));
    return [...comHoras].map(id => {
      const c = dados.colaboradores.find(p => p.id === id);
      return { value: id, label: c?.nome?.trim() || "Colaborador não encontrado", description: `Unidade: ${c?.unidade || "Não informada"} • Setor: ${c?.setor || "Não informado"}` };
    }).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [dados.horas, dados.colaboradores]);
  useEffect(() => {
    if (!open) return;
    setSelecionados(sugeridos); setInicio(de); setFim(ate); setModelo("resumido"); setValores(true); setEstornados(false);
    // Reset on opening only; a background refresh must not erase the selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const periodoInvalido = !!inicio && !!fim && inicio > fim;
  const todos = opcoes.length > 0 && opcoes.every(o => selecionados.includes(o.value));
  function gerar() {
    setGerando(true);
    try {
      criarSaldoHorasPdf(dados, { selecionados, modelo, de: inicio || undefined, ate: fim || undefined, valores, estornados: modelo === "detalhado" && estornados })
        .save(`saldo-de-horas-${modelo}-${new Date().toLocaleDateString("pt-BR").split("/").reverse().join("-")}.pdf`);
      toast.success("PDF do saldo de horas gerado.");
      onOpenChange(false);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível gerar o PDF.");
    } finally { setGerando(false); }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
      <DialogHeader><DialogTitle>Gerar PDF do saldo de horas</DialogTitle><DialogDescription>Escolha um, vários ou todos os colaboradores e o modelo do relatório.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <div className="space-y-2">
          <Label id="saldo-pdf-modelo">Modelo</Label>
          <RadioGroup aria-labelledby="saldo-pdf-modelo" value={modelo} onValueChange={v => setModelo(v as ModeloSaldoPdf)} className="grid gap-2 sm:grid-cols-2">
            {MODELOS.map(m => <label key={m.valor} htmlFor={`saldo-pdf-${m.valor}`} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${modelo === m.valor ? "border-primary bg-muted/40" : ""}`}>
              <RadioGroupItem id={`saldo-pdf-${m.valor}`} value={m.valor} aria-label={m.titulo} className="mt-0.5" />
              <span><span className="block text-sm font-medium">{m.titulo}</span><span className="mt-1 block text-xs text-muted-foreground">{m.texto}</span></span>
            </label>)}
          </RadioGroup>
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Colaboradores ({selecionados.length} de {opcoes.length})</Label>
            <div className="flex gap-1"><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={todos} onClick={() => setSelecionados(opcoes.map(o => o.value))}>Selecionar todos</Button><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!selecionados.length} onClick={() => setSelecionados([])}>Desmarcar todos</Button></div>
          </div>
          <MultiSelect options={opcoes} selected={selecionados} onChange={setSelecionados} detailed showSelectAll searchable ariaLabel="Selecionar colaboradores do PDF" searchPlaceholder="Buscar por nome, unidade ou setor..." placeholder="Selecionar colaboradores" className="w-full" />
          <p className="text-xs text-muted-foreground">Aparecem aqui os colaboradores que têm lançamentos de horas. Já vêm marcados os que estão listados na tela.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="saldo-pdf-de">Lançamentos a partir de</Label><Input id="saldo-pdf-de" type="date" value={inicio} onChange={e => setInicio(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="saldo-pdf-ate">Lançamentos até</Label><Input id="saldo-pdf-ate" type="date" value={fim} onChange={e => setFim(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">Deixe as datas em branco para considerar todos os lançamentos.</p>
        </div>
        <label className="flex items-start gap-3 text-sm"><Checkbox className="mt-0.5" checked={valores} onCheckedChange={v => setValores(v === true)} />Mostrar a previsão em R$ do saldo a ser pago pela empresa (tarifa atual do cargo)</label>
        {modelo === "detalhado" && <label className="flex items-start gap-3 text-sm"><Checkbox className="mt-0.5" checked={estornados} onCheckedChange={v => setEstornados(v === true)} />Incluir lançamentos estornados (não contam no saldo)</label>}
        {periodoInvalido && <p role="alert" className="text-sm text-destructive">A data inicial não pode ser posterior à data final.</p>}
        {!selecionados.length && <p role="alert" className="text-sm text-destructive">Selecione pelo menos um colaborador.</p>}
      </div>
      <DialogFooter className="gap-2"><Button variant="outline" onClick={() => onOpenChange(false)} disabled={gerando}>Cancelar</Button><Button disabled={!selecionados.length || periodoInvalido || gerando} onClick={gerar}>{gerando ? "Gerando..." : "Gerar PDF"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
