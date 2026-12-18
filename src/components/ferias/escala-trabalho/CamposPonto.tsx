import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { calcularPonto, type PontoDia, type TurnoPonto } from "@/lib/escalaTrabalhoPresenca";

interface Props { prefixo: string; valor: PontoDia; desabilitado?: boolean; mostrarTotal?: boolean; onChange: (valor: PontoDia) => void }

/** Manhã e/ou tarde, com entrada e saída. O total é sempre calculado, nunca digitado. */
export default function CamposPonto({ prefixo, valor, desabilitado, mostrarTotal = true, onChange }: Props) {
  const total = calcularPonto(valor);
  const mudar = (turno: "manha" | "tarde", d: Partial<TurnoPonto>) => onChange({ ...valor, [turno]: { ...valor[turno], ...d } });
  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-2">{(["manha", "tarde"] as const).map(turno => {
      const t = valor[turno]; const nome = turno === "manha" ? "Manhã" : "Tarde";
      return <div key={turno} className="space-y-2 rounded-md border bg-muted/20 p-3">
        <label className="flex items-center gap-2 font-medium"><Checkbox checked={t.ativo} disabled={desabilitado} onCheckedChange={v => mudar(turno, { ativo: v === true })} />{nome}</label>
        {t.ativo && <div className="grid grid-cols-2 gap-2">
          <div><Label className="text-xs" htmlFor={`${prefixo}-${turno}-entrada`}>Entrada</Label><Input id={`${prefixo}-${turno}-entrada`} aria-label={`Entrada da ${nome.toLowerCase()}`} type="time" disabled={desabilitado} value={t.entrada} onChange={e => mudar(turno, { entrada: e.target.value })} /></div>
          <div><Label className="text-xs" htmlFor={`${prefixo}-${turno}-saida`}>Saída</Label><Input id={`${prefixo}-${turno}-saida`} aria-label={`Saída da ${nome.toLowerCase()}`} type="time" disabled={desabilitado} value={t.saida} onChange={e => mudar(turno, { saida: e.target.value })} /></div>
        </div>}
      </div>;
    })}</div>
    {mostrarTotal && <p className="rounded-md bg-muted/40 p-3 text-sm" aria-live="polite">{total === null ? "Informe entrada e saída de ao menos um turno." : <>Total: <strong>{formatarMinutos(total)}</strong></>}</p>}
  </div>;
}
