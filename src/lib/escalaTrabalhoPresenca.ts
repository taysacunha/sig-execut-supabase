export interface TurnoRealizado { turno: "manha" | "tarde"; entrada: string; saida: string }
const minutosRelogio = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) : NaN;
export function calcularTurnos(turnos: TurnoRealizado[]) {
  if (!turnos.length || turnos.length > 2 || new Set(turnos.map(t => t.turno)).size !== turnos.length) return null;
  let anterior = -1, total = 0;
  for (const t of [...turnos].sort((a, b) => (a.entrada ?? "").localeCompare(b.entrada ?? ""))) {
    const i = minutosRelogio(t.entrada), f = minutosRelogio(t.saida);
    if (!Number.isFinite(i) || !Number.isFinite(f) || f <= i || i < anterior) return null;
    total += f - i; anterior = f;
  }
  return total;
}
export function descreverTurnos(turnos: unknown) {
  return Array.isArray(turnos) ? (turnos as TurnoRealizado[]).map(t => `${t.turno === "manha" ? "Manhã" : "Tarde"}: ${t.entrada}–${t.saida}`).join(" • ") : "Horários não informados no registro antigo";
}

/** Um turno do lançamento: entrada e saída, como constam no ponto. */
export interface TurnoPonto { ativo: boolean; entrada: string; saida: string }
export interface PontoDia { manha: TurnoPonto; tarde: TurnoPonto }
export const pontoVazio = (): PontoDia => ({ manha: { ativo: true, entrada: "", saida: "" }, tarde: { ativo: false, entrada: "", saida: "" } });
const TURNOS_PONTO = ["manha", "tarde"] as const;
const turnosDoPonto = (ponto: PontoDia): TurnoRealizado[] => TURNOS_PONTO.filter(t => ponto[t].ativo).map(turno => ({ turno, entrada: ponto[turno].entrada, saida: ponto[turno].saida }));

/**
 * Soma, em minutos e sem arredondar, os horários informados para manhã e/ou tarde.
 * A comparação com o horário combinado existe somente na conferência de presença do sábado.
 */
export function calcularPonto(ponto: PontoDia): number | null {
  return calcularTurnos(turnosDoPonto(ponto));
}

/** Texto gravado junto do lançamento, para conferir depois de onde veio cada hora. */
export function descreverPonto(ponto: PontoDia) {
  return turnosDoPonto(ponto).map(t => `${t.turno === "manha" ? "Manhã" : "Tarde"}: ${t.entrada}–${t.saida}`).join(" • ");
}

/** Motivos de baixa que acontecem em um dia de trabalho e, por isso, são informados por horário. */
export const MOTIVOS_BAIXA_PELO_PONTO = ["folga", "saida_antecipada", "trabalho_sabado"];
const MARCA_PONTO = "Ponto — ";
export const juntarPonto = (justificativa: string, detalhe: string) => {
  const base = justificativa.split("\n").filter(l => !l.startsWith(MARCA_PONTO)).join("\n").trim();
  return detalhe ? `${base}\n${MARCA_PONTO}${detalhe}` : base;
};

/**
 * Lê de volta os horários gravados na justificativa, para a edição abrir com o que foi informado.
 * Registros antigos ou em outro formato devolvem `ponto: null` e o texto intacto.
 */
export function lerPonto(justificativa: string): { texto: string; ponto: PontoDia | null } {
  const linhas = (justificativa ?? "").split("\n");
  const marcada = linhas.find(l => l.startsWith(MARCA_PONTO));
  if (!marcada) return { texto: justificativa ?? "", ponto: null };
  const ponto: PontoDia = { manha: { ativo: false, entrada: "", saida: "" }, tarde: { ativo: false, entrada: "", saida: "" } };
  for (const trecho of marcada.slice(MARCA_PONTO.length).split(" • ")) {
    const m = /^(Manhã|Tarde): (\d{2}:\d{2})–(\d{2}:\d{2})$/.exec(trecho.trim());
    if (!m) return { texto: justificativa, ponto: null };
    ponto[m[1] === "Manhã" ? "manha" : "tarde"] = { ativo: true, entrada: m[2], saida: m[3] };
  }
  if (calcularPonto(ponto) === null) return { texto: justificativa, ponto: null };
  return { texto: linhas.filter(l => !l.startsWith(MARCA_PONTO)).join("\n").trim(), ponto };
}
