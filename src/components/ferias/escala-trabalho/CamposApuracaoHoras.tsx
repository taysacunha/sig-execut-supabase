import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { calcularApuracao, type ApuracaoHoras } from "@/lib/escalaTrabalhoApuracao";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import CamposPonto from "./CamposPonto";
import CamposHorasMinutos from "./CamposHorasMinutos";

export default function CamposApuracaoHoras({ prefixo, valor, natureza, desabilitado, onChange }: {
  prefixo: string; valor: ApuracaoHoras; natureza: "debito" | "credito"; desabilitado?: boolean; onChange: (valor: ApuracaoHoras) => void;
}) {
  const mudar = (d: Partial<ApuracaoHoras>) => onChange({ ...valor, ...d });
  const resultado = calcularApuracao(valor, natureza);
  return <div className="space-y-3">
    <div className="space-y-2">
      <Label id={`${prefixo}-modo`}>Forma de preenchimento</Label>
      <RadioGroup aria-labelledby={`${prefixo}-modo`} value={valor.modo} disabled={desabilitado} onValueChange={modo => mudar({ modo: modo as ApuracaoHoras["modo"] })} className="grid gap-2 sm:grid-cols-2">
        {([{ modo: "ponto", titulo: "Calcular pelo ponto", detalhe: "Entrada e saída dos turnos" }, { modo: "direto", titulo: "Informar horas e minutos", detalhe: "Quantidade já calculada" }] as const).map(opcao => <Label key={opcao.modo} htmlFor={`${prefixo}-modo-${opcao.modo}`} className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border p-3 ${valor.modo === opcao.modo ? "border-primary bg-primary/5" : "bg-background"} ${desabilitado ? "cursor-not-allowed opacity-50" : ""}`}>
          <RadioGroupItem id={`${prefixo}-modo-${opcao.modo}`} value={opcao.modo} aria-label={opcao.titulo} />
          <span className="min-w-0"><span className="block text-sm font-medium leading-5">{opcao.titulo}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{opcao.detalhe}</span></span>
        </Label>)}
      </RadioGroup>
    </div>
    {valor.modo === "ponto" ? <>
      <fieldset className="space-y-1 rounded-md border p-3"><legend className="px-1 text-sm font-medium">Jornada do dia</legend><CamposHorasMinutos prefixo={`${prefixo}-jornada`} horas={valor.jornadaHoras} minutos={valor.jornadaMinutos} desabilitado={desabilitado} onHoras={jornadaHoras => mudar({ jornadaHoras })} onMinutos={jornadaMinutos => mudar({ jornadaMinutos })} /><p className="text-xs text-muted-foreground">Sugestão: 8h. Ajuste à jornada deste dia; use zero se não havia expediente.</p></fieldset>
      <CamposPonto prefixo={prefixo} valor={valor.ponto} mostrarTotal={false} desabilitado={desabilitado} onChange={ponto => mudar({ ponto })} />
      <div className="rounded-md border bg-muted/30 p-3 text-sm" aria-live="polite">
        {resultado.trabalhado !== null && <p>Trabalhado no ponto: <strong>{formatarMinutos(resultado.trabalhado)}</strong></p>}
        {resultado.jornada !== null && <p>Jornada do dia: <strong>{formatarMinutos(resultado.jornada)}</strong></p>}
        <p>{resultado.total === null ? "Complete os horários e a jornada para calcular a diferença." : resultado.total === 0 ? "Jornada cumprida: não há horas a lançar." : <>Resultado a lançar: <strong>{formatarMinutos(resultado.total)} de {resultado.natureza === "debito" ? "horas devidas (débito)" : "horas extras / crédito"}</strong></>}</p>
      </div>
    </> : <><CamposHorasMinutos prefixo={prefixo} horas={valor.horas} minutos={valor.minutos} desabilitado={desabilitado} onHoras={horas => mudar({ horas })} onMinutos={minutos => mudar({ minutos })} /><p className="text-xs text-muted-foreground">Informe somente a quantidade devida ou extra, já calculada, e escolha o tipo do lançamento.</p></>}
  </div>;
}