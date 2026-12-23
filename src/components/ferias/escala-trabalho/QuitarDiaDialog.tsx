import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useBaixarTotal } from "@/hooks/ferias/useEscalaTrabalhoMovimentos";
import { diasComPendencia, gruposPorQuantidade, pendenciasDoDia } from "@/lib/escalaTrabalhoBaixas";
import { formatarDia, formatarMinutos, novaChave } from "@/lib/escalaTrabalhoCalendario";
import { motivosBaixaPara, nomeMotivo, type BaixaHoras, type HoraLancada } from "@/lib/escalaTrabalhoHoras";

type Pessoa = { id: string; nome: string; unidade?: string | null; setor?: string | null };

/** Quita, de uma vez, as horas devidas lançadas em um dia para os colaboradores escolhidos. Cada pessoa recebe sua própria baixa, desfeita em separado. */
export default function QuitarDiaDialog({ open, onOpenChange, horas, baixas, colaboradores }: {
  open: boolean; onOpenChange: (open: boolean) => void; horas: HoraLancada[]; baixas: BaixaHoras[]; colaboradores: Pessoa[];
}) {
  const salvar = useBaixarTotal();
  const [dia, setDia] = useState(""); const [dataBaixa, setDataBaixa] = useState(""); const [motivo, setMotivo] = useState("trabalho_sabado");
  const [justificativa, setJustificativa] = useState(""); const [selecionados, setSelecionados] = useState<string[]>([]);
  const [conferir, setConferir] = useState(false); const [executando, setExecutando] = useState(false);
  const [falhas, setFalhas] = useState<{ nome: string; erro: string }[]>([]);
  // A mesma chave é reenviada se o usuário tentar de novo, para o banco não registrar a baixa em dobro.
  const chaves = useRef(new Map<string, string>());
  const dias = useMemo(() => diasComPendencia(horas, baixas), [horas, baixas]);
  const nome = (id: string) => colaboradores.find(c => c.id === id)?.nome?.trim() || "Colaborador não encontrado";
  const lista = useMemo(() => pendenciasDoDia(horas, baixas, dia).map(p => {
    const c = colaboradores.find(x => x.id === p.colaborador);
    return { ...p, nome: c?.nome?.trim() || "Colaborador não encontrado", local: `${c?.unidade || "Unidade não informada"} • ${c?.setor || "Setor não informado"}` };
  }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [horas, baixas, dia, colaboradores]);
  useEffect(() => {
    if (!open) return;
    setDia(""); setDataBaixa(""); setMotivo("trabalho_sabado"); setJustificativa(""); setSelecionados([]); setFalhas([]); setConferir(false); chaves.current.clear();
  }, [open]);
  const marcados = lista.filter(p => selecionados.includes(p.colaborador));
  const grupos = gruposPorQuantidade(marcados);
  const diferentes = grupos.length > 1;
  const total = marcados.reduce((s, p) => s + p.minutos, 0);
  const pendencias = [
    !dia && "Escolha o dia dos lançamentos.",
    !!dia && !marcados.length && "Selecione pelo menos um colaborador.",
    !!dia && !dataBaixa && "Informe a data da quitação.",
    !!dia && !!dataBaixa && dataBaixa < dia && `A data da quitação não pode ser anterior ao dia do lançamento (${formatarDia(dia)}).`,
    justificativa.trim().length < 3 && "Escreva a justificativa (mínimo de 3 letras).",
  ].filter(Boolean) as string[];
  function escolherDia(d: string) { setDia(d); setDataBaixa(d); setSelecionados([]); setFalhas([]); chaves.current.clear(); }
  function alternar(id: string, marcar: boolean) { setSelecionados(a => marcar ? [...new Set([...a, id])] : a.filter(x => x !== id)); }
  async function quitar() {
    setConferir(false); setExecutando(true);
    const erros: { nome: string; erro: string }[] = []; const feitos: string[] = [];
    for (const p of marcados) {
      const chave = chaves.current.get(p.colaborador) ?? novaChave(); chaves.current.set(p.colaborador, chave);
      try {
        await salvar.mutateAsync({ chave, colaborador: p.colaborador, modo: "debito", origem: null, origens: p.origens.map(o => o.origem.id), dia: dataBaixa, minutos: p.minutos, motivo, justificativa: justificativa.trim() });
        feitos.push(p.colaborador);
      } catch (e) { erros.push({ nome: p.nome, erro: e instanceof Error ? e.message : "Não foi possível registrar a baixa." }); }
    }
    setExecutando(false); setFalhas(erros); setSelecionados(a => a.filter(id => !feitos.includes(id)));
    if (feitos.length) toast.success(`${feitos.length} colaborador(es) com as horas devidas de ${formatarDia(dia)} quitadas.`);
    if (!erros.length) onOpenChange(false);
    else toast.error(`${erros.length} colaborador(es) não foram quitados. Veja o motivo no aviso.`);
  }
  return <>
    <Dialog open={open} onOpenChange={v => { if (!executando) onOpenChange(v); }}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-3 overflow-hidden sm:max-w-2xl">
        <DialogHeader><DialogTitle>Quitar débitos do dia</DialogTitle><DialogDescription>Quita de uma vez as horas devidas lançadas em um dia. Só entram os lançamentos daquele dia que ainda estão em aberto; dias anteriores não são alterados. Créditos e pagamentos continuam sendo tratados um a um.</DialogDescription></DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="quitar-dia">Dia dos lançamentos</Label>
              <Select value={dia} onValueChange={escolherDia} disabled={!dias.length || executando}><SelectTrigger id="quitar-dia"><SelectValue placeholder={dias.length ? "Escolha o dia" : "Nenhum dia com horas devidas em aberto"} /></SelectTrigger>
                <SelectContent>{dias.map(d => <SelectItem key={d.dia} value={d.dia}>{formatarDia(d.dia)} — {d.colaboradores} colaborador(es)</SelectItem>)}</SelectContent></Select>
              <p className="text-xs text-muted-foreground">Aparecem só os dias que ainda têm horas devidas em aberto.</p></div>
            <div className="space-y-1.5"><Label>Tipo</Label><p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">Horas devidas (débitos)</p></div>
          </div>
          {!!dia && <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><Label>Colaboradores com horas devidas em {formatarDia(dia)} ({marcados.length} de {lista.length})</Label>
              <div className="flex gap-1"><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={executando || !lista.length || marcados.length === lista.length} onClick={() => setSelecionados(lista.map(p => p.colaborador))}>Selecionar todos</Button><Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={executando || !marcados.length} onClick={() => setSelecionados([])}>Desmarcar todos</Button></div></div>
            {!lista.length ? <p className="rounded-md border py-4 text-center text-sm text-muted-foreground">Não há mais horas devidas em aberto neste dia.</p> : <ul className="divide-y rounded-md border">{lista.map(p => {
              const id = `quitar-dia-${p.colaborador}`;
              return <li key={p.colaborador} className="flex items-start gap-3 p-3">
                <Checkbox id={id} className="mt-0.5" disabled={executando} checked={selecionados.includes(p.colaborador)} onCheckedChange={v => alternar(p.colaborador, v === true)} />
                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm"><span className="block font-medium">{p.nome}</span><span className="block text-xs text-muted-foreground">{p.local}</span>
                  {p.origens.length > 1 && <span className="mt-1 block text-xs text-muted-foreground">{p.origens.length} lançamentos neste dia: {p.origens.map(o => `${nomeMotivo(o.origem.motivo)} ${formatarMinutos(o.minutos)}`).join(" + ")}</span>}
                  {p.origens.some(o => o.minutos < o.origem.minutos) && <span className="mt-1 block text-xs text-muted-foreground">Parte já foi baixada antes; só o restante entra aqui.</span>}</label>
                <strong className="shrink-0 text-sm text-destructive">{formatarMinutos(p.minutos)}</strong>
              </li>;
            })}</ul>}
          </div>}
          {diferentes && <Alert className="border-warning/60 bg-warning/10" role="alert"><AlertCircle className="h-4 w-4 text-warning" /><AlertTitle>As horas são diferentes entre os colaboradores selecionados</AlertTitle><AlertDescription><ul className="mt-1 list-disc space-y-1 pl-5">{grupos.map(g => <li key={g.minutos}><strong>{formatarMinutos(g.minutos)}</strong>: {g.colaboradores.map(nome).join(", ")}</li>)}</ul><p className="mt-2">Cada um terá quitada a sua própria quantidade. Você confirmará isso antes de gravar.</p></AlertDescription></Alert>}
          {!!dia && <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="quitar-data">Data da quitação</Label><Input id="quitar-data" type="date" min={dia} value={dataBaixa} disabled={executando} onChange={e => setDataBaixa(e.target.value)} /><p className="text-xs text-muted-foreground">Dia em que as horas foram compensadas ou descontadas.</p></div>
            <div className="space-y-1.5"><Label htmlFor="quitar-motivo">Forma da quitação</Label><Select value={motivo} onValueChange={setMotivo} disabled={executando}><SelectTrigger id="quitar-motivo"><SelectValue /></SelectTrigger><SelectContent>{motivosBaixaPara("debito").map(m => <SelectItem key={m.valor} value={m.valor}>{m.nome}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="quitar-justificativa">Justificativa / detalhes</Label><Textarea id="quitar-justificativa" rows={2} value={justificativa} disabled={executando} onChange={e => setJustificativa(e.target.value)} /><p className="text-xs text-muted-foreground">O mesmo texto fica registrado na baixa de cada colaborador.</p></div>
          </div>}
          {falhas.length > 0 && <Alert variant="destructive" role="alert"><AlertCircle className="h-4 w-4" /><AlertTitle>{falhas.length} colaborador(es) não foram quitados</AlertTitle><AlertDescription><ul className="mt-1 list-disc space-y-1 pl-5">{falhas.map(f => <li key={f.nome}><strong>{f.nome}</strong>: {f.erro}</li>)}</ul><p className="mt-2">Os demais já foram quitados. Estes continuam selecionados para você tentar de novo.</p></AlertDescription></Alert>}
          {pendencias.length > 0 ? <Alert className="border-warning/60 bg-warning/10" role="status" aria-live="polite"><AlertCircle className="h-4 w-4 text-warning" /><AlertTitle>Falta para quitar</AlertTitle><AlertDescription><ul className="mt-1 list-disc space-y-1 pl-5">{pendencias.map(t => <li key={t}>{t}</li>)}</ul></AlertDescription></Alert>
            : <Alert role="status" aria-live="polite"><CheckCircle2 className="h-4 w-4 text-primary" /><AlertTitle>Tudo pronto</AlertTitle><AlertDescription>{marcados.length} colaborador(es), {formatarMinutos(total)} de horas devidas de {formatarDia(dia)}, quitadas em {formatarDia(dataBaixa)} por {nomeMotivo(motivo).toLowerCase()}.</AlertDescription></Alert>}
        </div>
        <DialogFooter className="shrink-0 gap-2 border-t pt-3"><Button variant="outline" disabled={executando} onClick={() => onOpenChange(false)}>Cancelar</Button><Button disabled={executando || pendencias.length > 0} onClick={() => setConferir(true)}>{executando ? "Quitando..." : `Quitar ${marcados.length || ""} selecionado(s)`.replace("  ", " ")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={conferir} onOpenChange={setConferir}><AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
      <AlertDialogHeader><AlertDialogTitle>{diferentes ? "As horas são diferentes. É isso mesmo?" : "Confirmar a quitação?"}</AlertDialogTitle><AlertDialogDescription asChild><div className="space-y-3 text-sm text-muted-foreground">
        <p>Horas devidas lançadas em <strong className="text-foreground">{formatarDia(dia)}</strong>, quitadas em <strong className="text-foreground">{formatarDia(dataBaixa)}</strong> por <strong className="text-foreground">{nomeMotivo(motivo).toLowerCase()}</strong>.</p>
        {diferentes && <p className="font-medium text-foreground">Os colaboradores selecionados não devem a mesma quantidade neste dia:</p>}
        <ul className="list-disc space-y-1 pl-5 text-left">{grupos.map(g => <li key={g.minutos}><strong className="text-foreground">{formatarMinutos(g.minutos)}</strong> — {g.colaboradores.map(nome).join(", ")}</li>)}</ul>
        <p>Total: <strong className="text-foreground">{formatarMinutos(total)}</strong> para {marcados.length} colaborador(es). Cada baixa pode ser desfeita depois, uma a uma, no lançamento do colaborador.</p>
      </div></AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Voltar e conferir</AlertDialogCancel><Button onClick={quitar}>{diferentes ? "Sim, quitar cada um com suas horas" : "Confirmar quitação"}</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </>;
}
