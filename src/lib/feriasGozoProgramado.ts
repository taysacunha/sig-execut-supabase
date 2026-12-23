import { diasAntecipados, diasGozoInterno } from "./feriasAntecipacoes";

type Ferias = Parameters<typeof diasGozoInterno>[0] & { dias_vendidos_q1?: number | null; dias_vendidos_q2?: number | null };
type PeriodoGozo = { tipo: string; dias?: number | null; data_inicio: string; data_fim: string };

/**
 * Separa os dias de férias que já começaram (gozados) dos que só estão agendados (programados).
 * Um intervalo conta como gozado a partir do dia em que começa; antes disso é apenas programado.
 * Os dois juntos continuam reservando o saldo do período aquisitivo.
 */
export function diasGozoSeparados(f: Ferias, periodos: PeriodoGozo[], hoje: string) {
  const reais = periodos.filter(p => p.tipo === "gozo_diferente");
  if (reais.length) {
    const dias = (p: PeriodoGozo) => p.dias || 0;
    const programados = reais.filter(p => p.data_inicio > hoje).reduce((s, p) => s + dias(p), 0);
    return { gozados: reais.reduce((s, p) => s + dias(p), 0) - programados, programados };
  }
  const total = diasGozoInterno(f);
  const real = !!f.gozo_diferente;
  const q1Inicio = (real ? f.gozo_quinzena1_inicio : null) || f.quinzena1_inicio || "";
  const q1Fim = (real ? f.gozo_quinzena1_fim : null) || f.quinzena1_fim || "";
  const semQ2 = f.q2_cancelado || f.periodo_unico;
  const q2Inicio = semQ2 ? "" : (real ? f.gozo_quinzena2_inicio : null) || f.quinzena2_inicio || "";
  const q2Fim = semQ2 ? "" : (real ? f.gozo_quinzena2_fim : null) || f.quinzena2_fim || "";
  const vendidos = real || f.periodo_unico ? 0 : f.dias_vendidos || 0;
  const v1 = f.dias_vendidos_q1 || 0, v2 = f.dias_vendidos_q2 || 0;
  // Sem a divisão da venda por período, não se desconta a venda dos dias futuros (fica o cenário mais prudente).
  const divisaoConhecida = v1 + v2 === vendidos;
  const parte = (inicio: string, fim: string, venda: number) =>
    inicio > hoje ? Math.max(0, diasAntecipados(inicio, fim) - (divisaoConhecida ? venda : 0)) : 0;
  const programados = Math.min(total, parte(q1Inicio, q1Fim, v1) + parte(q2Inicio, q2Fim, v2));
  return { gozados: total - programados, programados };
}

/** Saldo zerado só é "quitado" quando nada depende de férias que ainda vão começar. */
export const statusSaldoZerado = (programados: number) => (programados > 0 ? "programado" : "quitado") as "programado" | "quitado";
