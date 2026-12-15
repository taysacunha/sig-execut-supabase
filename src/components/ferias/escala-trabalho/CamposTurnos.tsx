import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TurnoRealizado } from "@/lib/escalaTrabalhoPresenca";

export interface TurnosDigitados { manha: boolean; tarde: boolean; entradaManha: string; saidaManha: string; entradaTarde: string; saidaTarde: string }
export const turnosVazios = (): TurnosDigitados => ({ manha: true, tarde: false, entradaManha: "", saidaManha: "", entradaTarde: "", saidaTarde: "" });
export const turnosDe = (t: TurnosDigitados): TurnoRealizado[] => [
  ...(t.manha ? [{ turno: "manha" as const, entrada: t.entradaManha, saida: t.saidaManha }] : []),
  ...(t.tarde ? [{ turno: "tarde" as const, entrada: t.entradaTarde, saida: t.saidaTarde }] : []),
];

/** Manhã e/ou tarde com entrada e saída, sem comparação com o previsto. */
export default function CamposTurnos({ prefixo, valor, onChange }: { prefixo: string; valor: TurnosDigitados; onChange: (valor: TurnosDigitados) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2">{(["manha", "tarde"] as const).map(t => {
    const manha = t === "manha"; const nome = manha ? "Manhã" : "Tarde";
    return <div key={t} className="space-y-2 rounded-md border bg-muted/20 p-3">
      <label className="flex items-center gap-2 font-medium"><Checkbox checked={valor[t]} onCheckedChange={v => onChange({ ...valor, [t]: v === true })} />{nome}</label>
      {valor[t] && <div className="grid grid-cols-2 gap-2">
        <div><Label htmlFor={`${prefixo}-${t}-entrada`}>Entrada — {nome}</Label><Input id={`${prefixo}-${t}-entrada`} type="time" value={manha ? valor.entradaManha : valor.entradaTarde} onChange={e => onChange({ ...valor, [manha ? "entradaManha" : "entradaTarde"]: e.target.value })} /></div>
        <div><Label htmlFor={`${prefixo}-${t}-saida`}>Saída — {nome}</Label><Input id={`${prefixo}-${t}-saida`} type="time" value={manha ? valor.saidaManha : valor.saidaTarde} onChange={e => onChange({ ...valor, [manha ? "saidaManha" : "saidaTarde"]: e.target.value })} /></div>
      </div>}
    </div>;
  })}</div>;
}
