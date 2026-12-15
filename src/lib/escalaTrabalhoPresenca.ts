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
