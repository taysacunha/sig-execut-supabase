import { addYears, format, isValid, parseISO, subDays } from "date-fns";
import { diasAntecipados, diasGozoInterno } from "@/lib/feriasAntecipacoes";

/** Fim exclusivo, como nos períodos aquisitivos gravados pelo cadastro manual. */
export interface PeriodoAquisitivoRef { inicio: string; fim: string }
/** Dias já usados em cada período aquisitivo, pela data de início do período. */
export type UsoPeriodos = Record<string, number>;

const DIREITO = 30;
const fmt = (d: Date) => format(d, "yyyy-MM-dd");

/**
 * Período aquisitivo de onde saem as férias que começam em `inicioFerias`.
 * Parte do período cujo prazo de concessão ainda não venceu, pula os já esgotados e só responde
 * quando o período tem saldo para todos os dias; saldo parcial fica para escolha manual (null).
 */
export function periodoAquisitivoDevido(admissao: string | null | undefined, inicioFerias: string, dias: number, uso: UsoPeriodos = {}): PeriodoAquisitivoRef | null {
  if (!admissao || !inicioFerias) return null;
  const adm = parseISO(admissao), ref = parseISO(inicioFerias);
  if (!isValid(adm) || !isValid(ref)) return null;
  for (let n = 0; n < 80; n++) {
    const inicio = addYears(adm, n), fim = addYears(adm, n + 1);
    if (fim > ref) return null; // cadastro comum nunca antecipa o período em formação
    if (subDays(addYears(fim, 1), 1) < ref) continue; // concessão vencida
    const usados = uso[fmt(inicio)] || 0;
    if (usados >= DIREITO) continue; // período já quitado
    return DIREITO - usados >= dias ? { inicio: fmt(inicio), fim: fmt(fim) } : null;
  }
  return null;
}

/** Dias que as férias consomem do período: gozo interno mais venda. */
export function diasConsumidos(f: Parameters<typeof diasGozoInterno>[0], gozo: Array<{ tipo: string; data_inicio: string; data_fim: string }> = []) {
  return diasGozoInterno(f, gozo) + (f.dias_vendidos || 0);
}

/** Dias que férias novas, ainda sem gozo interno, vão consumir. */
export function diasFeriasNovas(v: { quinzena1_inicio: string; quinzena1_fim: string; quinzena2_inicio?: string | null; quinzena2_fim?: string | null; periodo_unico?: boolean }) {
  return diasAntecipados(v.quinzena1_inicio, v.quinzena1_fim) + (v.periodo_unico ? 0 : diasAntecipados(v.quinzena2_inicio || "", v.quinzena2_fim || ""));
}

export interface DadosUsoPeriodos {
  ferias: Array<Parameters<typeof diasGozoInterno>[0] & { id: string; colaborador_id: string; status?: string | null; periodo_aquisitivo_inicio?: string | null }>;
  gozo?: Array<{ ferias_id: string; tipo: string; data_inicio: string; data_fim: string }>;
  quitados?: Array<{ colaborador_id: string; periodo_inicio: string; dias_quitados: number | null }>;
  antecipacoes?: Array<{ colaborador_id: string; periodo_inicio: string; dias: number; status: string }>;
  retornos?: Array<{ ferias_id: string; dias: number; status: string }>;
}

/** Soma, por colaborador e período, férias com período identificado, quitações, antecipações e créditos reservados. */
export function usoPorColaborador(d: DadosUsoPeriodos, ignorarFeriasIds: string[] = []): Record<string, UsoPeriodos> {
  const uso: Record<string, UsoPeriodos> = {};
  const somar = (colab: string, periodo: string | null | undefined, dias: number) => {
    if (!colab || !periodo || !dias) return;
    (uso[colab] ||= {})[periodo] = ((uso[colab] || {})[periodo] || 0) + dias;
  };
  const validas = d.ferias.filter(f => f.status !== "cancelada" && !ignorarFeriasIds.includes(f.id));
  const porId = new Map(validas.map(f => [f.id, f]));
  for (const f of validas) somar(f.colaborador_id, f.periodo_aquisitivo_inicio, diasConsumidos(f, (d.gozo || []).filter(g => g.ferias_id === f.id)));
  for (const q of d.quitados || []) somar(q.colaborador_id, q.periodo_inicio, q.dias_quitados || 0);
  for (const a of d.antecipacoes || []) if (a.status === "ativo") somar(a.colaborador_id, a.periodo_inicio, a.dias);
  for (const r of d.retornos || []) {
    const f = r.status === "ativo" ? porId.get(r.ferias_id) : undefined;
    if (f) somar(f.colaborador_id, f.periodo_aquisitivo_inicio, r.dias);
  }
  return uso;
}

/** O fim aquisitivo gravado é exclusivo: ele já é o início da concessão. */
export function concessivoDoPeriodo(periodo: PeriodoAquisitivoRef) {
  return { inicio: periodo.fim, fim: fmt(subDays(addYears(parseISO(periodo.fim), 1), 1)) };
}

export function podeVincularPeriodo(periodo: PeriodoAquisitivoRef, inicioFerias: string) {
  return !!inicioFerias && isValid(parseISO(inicioFerias)) && isValid(parseISO(periodo.fim)) && inicioFerias >= periodo.fim;
}

/** Mais antigo com saldo e já concluído; os vencidos continuam passíveis de regularização. */
export function selecionarPeriodoConcluido<T extends PeriodoAquisitivoRef & { saldo: number }>(periodos: T[], inicioFerias: string): T | null {
  return [...periodos].sort((a, b) => a.inicio.localeCompare(b.inicio)).find(p => p.saldo > 0 && podeVincularPeriodo(p, inicioFerias)) || null;
}
