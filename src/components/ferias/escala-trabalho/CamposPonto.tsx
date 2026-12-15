import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { calcularPonto, type PontoDia, type TurnoPonto } from "@/lib/escalaTrabalhoPresenca";

interface Props { prefixo: string; valor: PontoDia; desabilitado?: boolean; onChange: (valor: PontoDia) => void }
const LINHAS = [
  { titulo: "Horário previsto", entrada: "previstoEntrada", saida: "previstoSaida" },
  { titulo: "Registrado no ponto", entrada: "pontoEntrada", saida: "pontoSaida" },
] as const;

/** Manhã e/ou tarde: horário previsto e horário do ponto. O total é sempre calculado, nunca digitado. */
export default function CamposPonto({ prefixo, valor, desabilitado, onChange }: Props) {
  const resultado = calcularPonto(valor);
  const mudar = (turno: "manha" | "tarde", d: Partial<TurnoPonto>) => onChange({ ...valor, [turno]: { ...valor[turno], ...d } });
  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-2">{(["manha", "tarde"] as const).map(turno => {
      const t = valor[turno]; const nome = turno === "manha" ? "Manhã" : "Tarde";
      return <div key={turno} className="space-y-2 rounded-md border bg-muted/20 p-3">
        <label className="flex items-center gap-2 font-medium"><Checkbox checked={t.ativo} disabled={desabilitado} onCheckedChange={v => mudar(turno, { ativo: v === true })} />{nome}</label>
        {t.ativo && LINHAS.map(l => <div key={l.titulo} className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{l.titulo}</p>
          <div className="grid grid-cols-2 gap-2">
            <div><Label className="text-xs" htmlFor={`${prefixo}-${turno}-${l.entrada}`}>Entrada</Label><Input id={`${prefixo}-${turno}-${l.entrada}`} aria-label={`${l.titulo} — entrada da ${nome.toLowerCase()}`} type="time" disabled={desabilitado} value={t[l.entrada]} onChange={e => mudar(turno, { [l.entrada]: e.target.value })} /></div>
            <div><Label className="text-xs" htmlFor={`${prefixo}-${turno}-${l.saida}`}>Saída</Label><Input id={`${prefixo}-${turno}-${l.saida}`} aria-label={`${l.titulo} — saída da ${nome.toLowerCase()}`} type="time" disabled={desabilitado} value={t[l.saida]} onChange={e => mudar(turno, { [l.saida]: e.target.value })} /></div>
          </div>
        </div>)}
      </div>;
    })}</div>
    <p className="text-xs text-muted-foreground">Deixe o ponto em branco se a pessoa não veio no turno; deixe o previsto em branco se não havia expediente (ex.: sábado ou feriado).</p>
    <p className="rounded-md bg-muted/40 p-3 text-sm" aria-live="polite">{!resultado ? "Preencha entrada e saída de ao menos um turno, com saída após a entrada e sem sobrepor manhã e tarde." : <>Previsto: <strong>{formatarMinutos(resultado.previsto)}</strong> • Ponto: <strong>{formatarMinutos(resultado.registrado)}</strong> • Diferença: <strong>{resultado.diferenca === 0 ? "nenhuma" : `${formatarMinutos(Math.abs(resultado.diferenca))} ${resultado.diferenca < 0 ? "a menos" : "a mais"}`}</strong></>}</p>
  </div>;
}
