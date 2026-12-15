import { useEffect, useState } from "react";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { camposDeMinutos, minutosDeCampos } from "@/lib/escalaTrabalhoHoras";
import { calcularPonto, descreverPonto, pontoVazio } from "@/lib/escalaTrabalhoPresenca";
import CamposHorasMinutos from "./CamposHorasMinutos";
import CamposPonto from "./CamposPonto";

interface Props {
  prefixo: string; natureza: "credito" | "debito"; peloPonto: boolean; maximo?: number; inicial: number; desabilitado?: boolean;
  onChange: (minutos: number | null, detalhe: string) => void;
}

/**
 * Quantidade de uma baixa. Folga, saída antecipada e trabalho vêm do ponto (previsto × registrado);
 * pagamento, abatimento e desconto em folha não têm ponto e consomem uma parte do saldo.
 */
export default function QuantidadeBaixa({ prefixo, natureza, peloPonto, maximo, inicial, desabilitado, onChange }: Props) {
  const [ponto, setPonto] = useState(pontoVazio);
  const campos = camposDeMinutos(inicial);
  const [horas, setHoras] = useState(campos.horas); const [minutos, setMinutos] = useState(campos.minutos);
  const resultado = calcularPonto(ponto);
  // Usar crédito = trabalhou menos que o previsto; quitar dívida = trabalhou a mais.
  const sentidoCerto = !!resultado && (natureza === "credito" ? resultado.diferenca < 0 : resultado.diferenca > 0);
  const total = peloPonto ? (sentidoCerto ? Math.abs(resultado.diferenca) : null) : minutosDeCampos(horas, minutos);
  const detalhe = peloPonto && total ? descreverPonto(ponto) : "";
  useEffect(() => { onChange(total, detalhe); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [total, detalhe]);
  if (!peloPonto) return <div className="space-y-1"><p className="text-sm font-medium">Quantidade a quitar do saldo</p><CamposHorasMinutos prefixo={prefixo} horas={horas} minutos={minutos} maximoMinutos={maximo} desabilitado={desabilitado} onHoras={setHoras} onMinutos={setMinutos} /><p className="text-xs text-muted-foreground">Esta forma não depende do ponto: já vem com todo o saldo disponível; reduza apenas se for quitar uma parte.</p></div>;
  return <div className="space-y-2">
    <p className="text-sm font-medium">Horários do dia da baixa, conforme o ponto</p>
    <CamposPonto prefixo={prefixo} valor={ponto} desabilitado={desabilitado} onChange={setPonto} />
    {resultado && !sentidoCerto && <p role="alert" className="text-sm text-destructive">{resultado.diferenca === 0 ? "O ponto é igual ao previsto: não há horas para dar baixa." : natureza === "credito" ? "O ponto mostra horas a mais que o previsto. Para usar crédito, a pessoa precisa ter trabalhado menos que o previsto." : "O ponto mostra horas a menos que o previsto. Para quitar horas devidas, a pessoa precisa ter trabalhado a mais."}</p>}
    {total !== null && <p className="text-sm">Baixa calculada: <strong>{formatarMinutos(total)}</strong>{maximo !== undefined && total > maximo ? <span className="text-destructive"> — maior que o saldo disponível ({formatarMinutos(maximo)}).</span> : null}</p>}
  </div>;
}
