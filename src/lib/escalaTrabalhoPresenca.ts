export interface TurnoRealizado { turno: "manha" | "tarde"; entrada: string; saida: string }
const minutosRelogio = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) : NaN;
export function calcularTurnos(turnos: TurnoRealizado[]) {
  if (!turnos.length || turnos.length > 2 || new Set(turnos.map(t => t.turno)).size !== turnos.length) return null;
  let anterior = -1, total = 0;
  for (const t of [...turnos].sort((a, b) => a.entrada.localeCompare(b.entrada))) {
    const i = minutosRelogio(t.entrada), f = minutosRelogio(t.saida);
    if (!Number.isFinite(i) || !Number.isFinite(f) || f <= i || i < anterior) return null;
    total += f - i; anterior = f;
  }
  return total;
}
export function descreverTurnos(turnos: unknown) {
  return Array.isArray(turnos) ? (turnos as TurnoRealizado[]).map(t => `${t.turno === "manha" ? "Manhã" : "Tarde"}: ${t.entrada}–${t.saida}`).join(" • ") : "Horários não informados no registro antigo";
}

/** Um turno conferido no ponto: horário definido para a pessoa e o que o ponto registrou. */
export interface TurnoPonto { ativo: boolean; previstoEntrada: string; previstoSaida: string; pontoEntrada: string; pontoSaida: string }
export interface PontoDia { manha: TurnoPonto; tarde: TurnoPonto }
export interface ResultadoPonto { previsto: number; registrado: number; diferenca: number }
const turnoVazio = (ativo: boolean): TurnoPonto => ({ ativo, previstoEntrada: "", previstoSaida: "", pontoEntrada: "", pontoSaida: "" });
export const pontoVazio = (): PontoDia => ({ manha: turnoVazio(true), tarde: turnoVazio(false) });
const TURNOS_PONTO = ["manha", "tarde"] as const;

/**
 * Compara o horário previsto com o registrado no ponto, em minutos e sem arredondar.
 * Diferença negativa: trabalhou menos que o previsto (horas devidas). Positiva: trabalhou a mais (crédito).
 * Um par em branco conta como zero: sem ponto = não veio; sem previsto = não havia expediente.
 */
export function calcularPonto(ponto: PontoDia): ResultadoPonto | null {
  const previstos: TurnoRealizado[] = [], registrados: TurnoRealizado[] = [];
  for (const turno of TURNOS_PONTO) {
    const t = ponto[turno];
    if (!t.ativo) continue;
    const temPrevisto = !!(t.previstoEntrada || t.previstoSaida), temPonto = !!(t.pontoEntrada || t.pontoSaida);
    if (!temPrevisto && !temPonto) return null;
    if (temPrevisto) previstos.push({ turno, entrada: t.previstoEntrada, saida: t.previstoSaida });
    if (temPonto) registrados.push({ turno, entrada: t.pontoEntrada, saida: t.pontoSaida });
  }
  if (!previstos.length && !registrados.length) return null;
  const previsto = previstos.length ? calcularTurnos(previstos) : 0;
  const registrado = registrados.length ? calcularTurnos(registrados) : 0;
  if (previsto === null || registrado === null) return null;
  return { previsto, registrado, diferenca: registrado - previsto };
}

/** Texto gravado junto do lançamento, para conferir depois de onde veio cada hora. */
export function descreverPonto(ponto: PontoDia) {
  return TURNOS_PONTO.filter(t => ponto[t].ativo).map(turno => {
    const t = ponto[turno];
    const previsto = t.previstoEntrada && t.previstoSaida ? `previsto ${t.previstoEntrada}–${t.previstoSaida}` : "sem horário previsto";
    const registrado = t.pontoEntrada && t.pontoSaida ? `ponto ${t.pontoEntrada}–${t.pontoSaida}` : "sem registro no ponto";
    return `${turno === "manha" ? "Manhã" : "Tarde"}: ${previsto}, ${registrado}`;
  }).join(" • ");
}

/** Motivos de baixa que acontecem em um dia de trabalho e, por isso, são conferidos pelo ponto. */
export const MOTIVOS_BAIXA_PELO_PONTO = ["folga", "saida_antecipada", "trabalho_sabado"];
const MARCA_PONTO = "Ponto — ";
export const juntarPonto = (justificativa: string, detalhe: string) => {
  const base = justificativa.split("\n").filter(l => !l.startsWith(MARCA_PONTO)).join("\n").trim();
  return detalhe ? `${base}\n${MARCA_PONTO}${detalhe}` : base;
};
