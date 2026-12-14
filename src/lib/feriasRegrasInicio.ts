import { addDays, format, parseISO } from "date-fns";

/** Regras de início das férias, lidas de Configurações > Regras. */
export interface RegrasInicio {
  /** INICIO_SEGUNDA_FEIRA */
  segunda: boolean;
  /** BLOQUEAR_SABADO */
  sabado: boolean;
  /** BLOQUEAR_VESPERA_FERIADO */
  vespera: boolean;
}

export interface FeriadoRef {
  data: string;
  nome?: string | null;
  recorrente?: boolean | null;
}

const fmt = (d: Date) => format(d, "yyyy-MM-dd");

/** Regra ausente nas configurações conta como desligada. */
export function lerRegrasInicio(rules?: Record<string, string> | null): RegrasInicio {
  const on = (k: string) => rules?.[k] === "true";
  return { segunda: on("INICIO_SEGUNDA_FEIRA"), sabado: on("BLOQUEAR_SABADO"), vespera: on("BLOQUEAR_VESPERA_FERIADO") };
}

/** Feriado cadastrado na data; os recorrentes valem para o mesmo dia e mês de qualquer ano. */
export function feriadoNaData(data: string, feriados: FeriadoRef[]): FeriadoRef | null {
  const md = data.slice(5);
  return feriados.find((f) => f.data === data || (f.recorrente && f.data.slice(5) === md)) ?? null;
}

/** Motivo pelo qual a data não pode iniciar férias, ou null quando é permitida. */
export function motivoInicioBloqueado(data: string, regras: RegrasInicio, feriados: FeriadoRef[] = []): string | null {
  if (!data) return null;
  const d = parseISO(data);
  if (isNaN(d.getTime())) return null;
  const dia = d.getDay();
  if (dia === 6 && (regras.sabado || regras.segunda)) return "início em sábado";
  if (dia === 0 && (regras.sabado || regras.segunda)) return "início em domingo";
  if (regras.segunda && dia !== 1) return "início fora da segunda-feira";
  if (regras.vespera) {
    const noDia = feriadoNaData(data, feriados);
    if (noDia) return `início no feriado${noDia.nome ? ` ${noDia.nome}` : ""}`;
    const seguinte = feriadoNaData(fmt(addDays(d, 1)), feriados);
    if (seguinte) return `início na véspera do feriado${seguinte.nome ? ` ${seguinte.nome}` : ""}`;
  }
  return null;
}

/** A própria data quando permitida; senão, a próxima data permitida (a segunda-feira útil seguinte, com a regra ligada). */
export function proximoInicioPermitido(data: string, regras: RegrasInicio, feriados: FeriadoRef[] = []): string {
  let d = parseISO(data);
  for (let i = 0; i < 90; i++) {
    const s = fmt(d);
    if (!motivoInicioBloqueado(s, regras, feriados)) return s;
    d = addDays(d, 1);
  }
  return data;
}

/**
 * Datas de início candidatas dentro do mês. Com a regra da segunda-feira, são todas as segundas
 * permitidas do mês; sem ela, os dias 1, 8, 16 e 23 avançados para a próxima data permitida.
 */
export function iniciosDoMes(ano: number, mes: number, regras: RegrasInicio, feriados: FeriadoRef[] = []): string[] {
  const out: string[] = [];
  const noMes = (s: string) => Number(s.slice(0, 4)) === ano && Number(s.slice(5, 7)) === mes;
  if (regras.segunda) {
    for (let d = new Date(ano, mes - 1, 1); d.getMonth() === mes - 1; d = addDays(d, 1)) {
      const s = fmt(d);
      if (d.getDay() === 1 && !motivoInicioBloqueado(s, regras, feriados)) out.push(s);
    }
    return out;
  }
  for (const dia of [1, 8, 16, 23]) {
    const s = proximoInicioPermitido(fmt(new Date(ano, mes - 1, dia)), regras, feriados);
    if (noMes(s) && !out.includes(s)) out.push(s);
  }
  return out;
}
