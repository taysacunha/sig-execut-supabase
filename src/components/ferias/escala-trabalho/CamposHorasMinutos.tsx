import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  prefixo: string; horas: string; minutos: string; maximoMinutos?: number; desabilitado?: boolean;
  onHoras: (valor: string) => void; onMinutos: (valor: string) => void;
}
export default function CamposHorasMinutos({ prefixo, horas, minutos, maximoMinutos, desabilitado, onHoras, onMinutos }: Props) {
  const maxHoras = maximoMinutos === undefined ? undefined : Math.floor(maximoMinutos / 60);
  return <div className="grid grid-cols-2 gap-3">
    <div className="space-y-1"><Label htmlFor={`${prefixo}-horas`}>Horas</Label><Input id={`${prefixo}-horas`} type="number" min={0} max={maxHoras} step={1} inputMode="numeric" value={horas} disabled={desabilitado} onChange={e => onHoras(e.target.value)} /></div>
    <div className="space-y-1"><Label htmlFor={`${prefixo}-minutos`}>Minutos</Label><Input id={`${prefixo}-minutos`} type="number" min={0} max={59} step={1} inputMode="numeric" value={minutos} disabled={desabilitado} onChange={e => onMinutos(e.target.value)} /></div>
  </div>;
}
