import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { calcEndDate, SubPeriodosList, type GozoPeriodo } from "./ExcecaoPeriodosSection";
import { diasGozoUnico, fimPeriodoUnico, LIMITE_VENDA_UNICO, vendaUnico } from "@/lib/feriasPeriodoUnico";

interface Props {
  excecao: boolean;
  inicio: string;
  vende: boolean;
  onVendeChange: (vende: boolean) => void;
  diasVendidos: number;
  onDiasVendidosChange: (dias: number) => void;
  gozoInterno: GozoPeriodo[] | null;
  onGozoInternoChange: (periodos: GozoPeriodo[] | null) => void;
  /** Já enviado ao contador: a venda faz parte do que foi enviado */
  vendaBloqueada?: boolean;
  /** Retorno antecipado ativo: o gozo interno só muda desfazendo o retorno */
  gozoBloqueado?: boolean;
}

/** Venda e gozo das férias de 30 dias direto: só existe o 1º período. */
export function PeriodoUnicoSection({ excecao, inicio, vende, onVendeChange, diasVendidos, onDiasVendidosChange, gozoInterno, onGozoInternoChange, vendaBloqueada, gozoBloqueado }: Props) {
  const total = diasGozoUnico(vende ? diasVendidos : 0);

  /** O período interno que ocupava todos os dias acompanha a nova quantidade. */
  const acompanhar = (novoTotal: number) => {
    if (gozoInterno?.length !== 1 || gozoInterno[0].dias !== total) return;
    const g = gozoInterno[0];
    onGozoInternoChange([{ ...g, dias: novoTotal, data_fim: calcEndDate(g.data_inicio, novoTotal) }]);
  };
  const mudarVende = (sim: boolean) => {
    acompanhar(diasGozoUnico(sim ? diasVendidos : 0));
    onVendeChange(sim);
  };
  const mudarDias = (valor: string) => {
    const dias = vendaUnico(parseInt(valor));
    acompanhar(diasGozoUnico(dias));
    onDiasVendidosChange(dias);
  };
  const ligarInterno = (on: boolean) => onGozoInternoChange(on
    ? [{ id: crypto.randomUUID(), dias: total, data_inicio: inicio, data_fim: calcEndDate(inicio, total), referencia_periodo: 1, tipo: "gozo_diferente" }]
    : null);

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">Vender dias de férias</p>
      <RadioGroup value={vende ? "vender" : "nenhum"} onValueChange={(v) => mudarVende(v === "vender")} disabled={vendaBloqueada} className="flex flex-col gap-3">
        <div className="flex items-center space-x-2"><RadioGroupItem value="nenhum" id="unico-nenhum" /><Label htmlFor="unico-nenhum">Nenhum</Label></div>
        <div className="flex items-center space-x-2"><RadioGroupItem value="vender" id="unico-vender" /><Label htmlFor="unico-vender">Vender dias de férias</Label></div>
      </RadioGroup>
      {vendaBloqueada && <p className="text-xs text-muted-foreground">Período já enviado ao contador: a venda não pode ser alterada.</p>}

      {vende && (
        <div>
          <Label htmlFor="unico-dias">Quantidade de dias a vender (1 a {LIMITE_VENDA_UNICO})</Label>
          <Input id="unico-dias" type="number" min={1} max={LIMITE_VENDA_UNICO} value={diasVendidos || ""} disabled={vendaBloqueada}
            onChange={(e) => mudarDias(e.target.value)} className="mt-1 max-w-[200px]" />
        </div>
      )}

      <div className="space-y-2">
        <Label>Distribuição do gozo ({total} dias)</Label>
        <div><Button type="button" size="sm" aria-pressed>1º Período</Button></div>
        <p className="text-xs text-muted-foreground">Nos 30 dias direto existe apenas o 1º período. O término é calculado: 30 dias menos os vendidos.</p>
      </div>

      <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
        <div><Label htmlFor="unico-total" className="text-xs">Dias de gozo</Label><Input id="unico-total" readOnly value={total} className="h-9 bg-muted" /></div>
        <div><Label htmlFor="unico-inicio" className="text-xs">Início</Label><Input id="unico-inicio" type="date" readOnly value={inicio} className="h-9 bg-muted" /></div>
        <div><Label htmlFor="unico-fim" className="text-xs">Fim (automático)</Label><Input id="unico-fim" type="date" readOnly value={fimPeriodoUnico(inicio, vende ? diasVendidos : 0)} className="h-9 bg-muted" /></div>
        <p className="text-xs text-muted-foreground sm:col-span-3">Estas são as datas enviadas ao contador.</p>
      </div>

      {excecao && (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Label htmlFor="unico-interno">Gozo interno em datas diferentes</Label>
              <p className="text-xs text-muted-foreground">
                {gozoBloqueado ? "Há retorno antecipado com crédito vinculado. Desfaça-o em Créditos / Débitos para alterar o gozo interno." : "Ligue quando o colaborador for gozar em outras datas. Ficam só no sistema interno."}
              </p>
            </div>
            <Switch id="unico-interno" checked={!!gozoInterno} onCheckedChange={ligarInterno} disabled={gozoBloqueado} />
          </div>
          {gozoInterno && !gozoBloqueado && (
            <SubPeriodosList
              periodos={gozoInterno}
              onChange={(lista) => onGozoInternoChange(lista.map((g) => ({ ...g, tipo: "gozo_diferente" as const })))}
              totalDias={total}
              referenciaPeriodo={1}
              label="1º Período (gozo interno)"
            />
          )}
        </div>
      )}
    </div>
  );
}
