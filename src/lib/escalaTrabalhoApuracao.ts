import { camposDeMinutos, minutosDeCampos } from "./escalaTrabalhoHoras";
import { calcularPonto, descreverPonto, juntarPonto, lerPonto, pontoVazio, type PontoDia } from "./escalaTrabalhoPresenca";

export interface ApuracaoHoras {
  modo: "ponto" | "direto";
  ponto: PontoDia;
  jornadaHoras: string;
  jornadaMinutos: string;
  horas: string;
  minutos: string;
}
export const novaApuracao = (): ApuracaoHoras => ({ modo: "ponto", ponto: pontoVazio(), jornadaHoras: "8", jornadaMinutos: "0", horas: "0", minutos: "0" });
const MARCA = "Apuração — ";
export const textoSemApuracao = (texto: string) => (texto ?? "").split("\n").filter(l => !l.startsWith(MARCA)).join("\n").trim();

export function calcularApuracao(valor: ApuracaoHoras, tipoDireto: "debito" | "credito") {
  if (valor.modo === "direto") {
    const total = valor.horas.trim() && valor.minutos.trim() ? minutosDeCampos(valor.horas, valor.minutos) : null;
    return { total: total || null, natureza: tipoDireto, trabalhado: null, jornada: null };
  }
  const h = Number(valor.jornadaHoras), m = Number(valor.jornadaMinutos);
  const jornada = valor.jornadaHoras.trim() && valor.jornadaMinutos.trim() && Number.isInteger(h) && Number.isInteger(m) && h >= 0 && m >= 0 && m <= 59 && h * 60 + m <= 1440 ? h * 60 + m : null;
  const trabalhado = calcularPonto(valor.ponto);
  const diferenca = jornada === null || trabalhado === null ? null : trabalhado - jornada;
  return { total: diferenca === null ? null : Math.abs(diferenca), natureza: diferenca !== null && diferenca > 0 ? "credito" as const : "debito" as const, trabalhado, jornada };
}

export function avisoTipoApuracao(valor: ApuracaoHoras, tipo: "debito" | "credito") {
  const resultado = calcularApuracao(valor, tipo);
  if (valor.modo !== "ponto" || !resultado.total || resultado.natureza === tipo) return null;
  return resultado.natureza === "debito"
    ? "O ponto indica horas devidas (débito), mas o tipo escolhido é crédito. Confira os horários e a jornada ou selecione Horas devidas (débito)."
    : "O ponto indica horas extras / crédito, mas o tipo escolhido é débito. Confira os horários e a jornada ou selecione Horas extras / crédito.";
}

export function pendenciasLancamentoHoras({ ids, dia, apuracao, tipoDireto, justificativa }: {
  ids: string[]; dia: string; apuracao: ApuracaoHoras; tipoDireto: "debito" | "credito"; justificativa: string;
}): string[] {
  const pendencias: string[] = [];
  if (!ids.length) pendencias.push("Selecione ao menos um colaborador ou grupo.");
  if (!dia) pendencias.push("Informe a data do lançamento.");
  const resultado = calcularApuracao(apuracao, tipoDireto);
  if (apuracao.modo === "direto") {
    const hVazio = !apuracao.horas.trim(), mVazio = !apuracao.minutos.trim();
    if (hVazio && mVazio) pendencias.push("Preencha os campos de Horas e Minutos (informe 0 quando não houver valor).");
    else if (hVazio) pendencias.push("Preencha o campo de Horas (informe 0 se for apenas minutos).");
    else if (mVazio) pendencias.push("Preencha o campo de Minutos (informe 0 se forem apenas horas cheias).");
    else if (!resultado.total) pendencias.push("Informe horas e minutos válidos (minutos de 0 a 59) com total maior que zero.");
  } else {
    if (resultado.jornada === null) pendencias.push("Preencha a jornada do dia com horas e minutos válidos.");
    if (resultado.trabalhado === null) pendencias.push("Complete os horários de entrada e saída nos turnos marcados.");
    else if (resultado.total === 0) pendencias.push("A jornada foi cumprida exatamente (diferença zero): não há horas a lançar.");
    else {
      const aviso = avisoTipoApuracao(apuracao, tipoDireto);
      if (aviso) pendencias.push(aviso);
    }
  }
  if (justificativa.trim().length < 3) pendencias.push("Preencha a justificativa / detalhes (mínimo de 3 caracteres).");
  return pendencias;
}

export function justificarApuracao(texto: string, valor: ApuracaoHoras) {
  const limpo = textoSemApuracao(texto);
  if (valor.modo === "direto") return `${juntarPonto(limpo, "")}\n${MARCA}quantidade direta`;
  const resultado = calcularApuracao(valor, "debito");
  return `${juntarPonto(limpo, descreverPonto(valor.ponto))}\n${MARCA}jornada ${resultado.jornada} min; trabalhado ${resultado.trabalhado} min; diferença ${resultado.total} min (${resultado.natureza})`;
}

/** Sem apuração registrada, mantém o total antigo: não transforma horas históricas em diferença automaticamente. */
export function lerApuracao(texto: string, total: number): { valor: ApuracaoHoras; texto: string } {
  const lido = lerPonto(textoSemApuracao(texto));
  const marca = (texto ?? "").split("\n").find(l => l.startsWith(MARCA));
  const jornada = marca && /^Apuração — jornada (\d+) min;/.exec(marca);
  const valor = novaApuracao();
  valor.ponto = lido.ponto ?? pontoVazio();
  Object.assign(valor, camposDeMinutos(total));
  if (jornada && lido.ponto) {
    const campos = camposDeMinutos(Number(jornada[1]));
    valor.jornadaHoras = campos.horas; valor.jornadaMinutos = campos.minutos;
  } else valor.modo = "direto";
  return { valor, texto: lido.texto };
}