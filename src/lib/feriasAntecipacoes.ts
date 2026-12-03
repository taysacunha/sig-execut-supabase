import { addYears, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';

export function diasAntecipados(inicio: string, fim: string): number {
  const a = parseISO(inicio), b = parseISO(fim);
  return isValid(a) && isValid(b) && b >= a ? differenceInCalendarDays(b, a) + 1 : 0;
}

/** Fim exclusivo: mesma convenção usada pelos períodos aquisitivos cadastrados. */
export function periodoEmFormacao(admissao: string, referencia: string) {
  const adm = parseISO(admissao), ref = parseISO(referencia);
  if (!isValid(adm) || !isValid(ref) || ref < adm) return null;
  for (let i = 0; i < 100; i++) {
    const inicio = addYears(adm, i), fim = addYears(adm, i + 1);
    if (ref >= inicio && ref < fim) return { inicio: format(inicio, 'yyyy-MM-dd'), fim: format(fim, 'yyyy-MM-dd') };
  }
  return null;
}

export function saldoComAntecipacoes(direito: number, gozados: number, vendidos: number, quitados: number, antecipados: number) {
  return Math.max(0, direito - gozados - vendidos - quitados - antecipados);
}

export function totalAntecipado(rows: Array<{ colaborador_id: string; periodo_inicio: string; dias: number; status: string }>, colaborador: string, inicio: string) {
  return rows.filter(a => a.colaborador_id === colaborador && a.periodo_inicio === inicio && a.status === 'ativo').reduce((s, a) => s + a.dias, 0);
}

interface GozoInternoInput {
  quinzena1_inicio?: string | null; quinzena1_fim?: string | null;
  quinzena2_inicio?: string | null; quinzena2_fim?: string | null;
  gozo_quinzena1_inicio?: string | null; gozo_quinzena1_fim?: string | null;
  gozo_quinzena2_inicio?: string | null; gozo_quinzena2_fim?: string | null;
  gozo_diferente?: boolean; q2_cancelado?: boolean; periodo_unico?: boolean; dias_vendidos?: number | null;
}
export function diasGozoInterno(f: GozoInternoInput, periodos: Array<{tipo: string; data_inicio: string; data_fim: string}> = []) {
  const reais = periodos.filter(p => p.tipo === 'gozo_diferente');
  if (reais.length) return reais.reduce((s,p)=>s+diasAntecipados(p.data_inicio,p.data_fim),0);
  const q1 = diasAntecipados((f.gozo_diferente ? f.gozo_quinzena1_inicio : null) || f.quinzena1_inicio || '', (f.gozo_diferente ? f.gozo_quinzena1_fim : null) || f.quinzena1_fim || '');
  const q2 = f.q2_cancelado || f.periodo_unico ? 0 : diasAntecipados((f.gozo_diferente ? f.gozo_quinzena2_inicio : null) || f.quinzena2_inicio || '', (f.gozo_diferente ? f.gozo_quinzena2_fim : null) || f.quinzena2_fim || '');
  return Math.max(0, q1 + q2 - (f.gozo_diferente || f.periodo_unico ? 0 : f.dias_vendidos || 0));
}
