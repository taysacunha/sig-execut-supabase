import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

/** Dias livres exigidos entre o fim de um período e o início do outro. */
export const INTERVALO_MINIMO_DIAS = 30;

const indiceMes = (data: string) => Number(data.slice(0, 4)) * 12 + Number(data.slice(5, 7));
const nomeMes = (data: string) => format(parseISO(data), "MMMM", { locale: ptBR });

/**
 * Dois períodos de 15 dias que começam no mesmo mês ou em meses seguidos viram, na prática,
 * férias de 30 dias. Via de regra não é permitido: exige confirmação ou outra data.
 */
export function mesesSeguidos(inicioA?: string | null, inicioB?: string | null): boolean {
  if (!inicioA || !inicioB) return false;
  if (Math.abs(indiceMes(inicioA) - indiceMes(inicioB)) <= 1) return true;
  // Um período que começa no fim do mês anterior também emenda: menos de 30 dias entre os dois de 15 dias.
  return Math.abs(differenceInCalendarDays(parseISO(inicioA), parseISO(inicioB))) < INTERVALO_MINIMO_DIAS + 15;
}

/** Texto do alerta, ex.: "1º e 2º períodos em meses seguidos (outubro e novembro)". */
export function descricaoMesesSeguidos(inicioA: string, inicioB: string): string {
  const [a, b] = [inicioA, inicioB].sort();
  const dif = indiceMes(b) - indiceMes(a);
  if (dif === 0) return `1º e 2º períodos no mesmo mês (${nomeMes(a)})`;
  if (dif === 1) return `1º e 2º períodos em meses seguidos (${nomeMes(a)} e ${nomeMes(b)})`;
  return `1º e 2º períodos com menos de ${INTERVALO_MINIMO_DIAS} dias de intervalo (${nomeMes(a)} e ${nomeMes(b)})`;
}

/** Meses escolhidos no formulário (1–12) em que qualquer par cairia em meses seguidos. */
export function semParEspacado(meses: number[]): boolean {
  const ms = [...new Set(meses)];
  if (ms.length < 2) return false;
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) if (Math.abs(ms[i] - ms[j]) > 1) return false;
  return true;
}
