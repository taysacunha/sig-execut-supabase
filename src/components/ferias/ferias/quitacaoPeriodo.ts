export type StatusPeriodo = "quitado" | "programado" | "parcial" | "pendente" | "a_vencer" | "vencido";

export function podeQuitarPeriodo(p: { status: StatusPeriodo; saldo: number }) {
  return p.status !== "quitado" && p.saldo > 0;
}

export function limiteQuitacao(periodos: Array<{ saldo: number }>) {
  return periodos.length ? Math.min(30, ...periodos.map(p => p.saldo)) : 0;
}

export function diasQuitacaoValidos(dias: number, limite: number) {
  return Number.isInteger(dias) && dias >= 1 && dias <= limite;
}