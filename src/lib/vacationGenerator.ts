import { supabase } from "@/integrations/supabase/client";
import { addDays, parseISO, format } from "date-fns";
import { getConcessivoInfo, suggestSecondPeriod, periodsOverlap } from "@/lib/feriasConcessivo";
import { mesesSeguidos, descricaoMesesSeguidos } from "@/lib/feriasMesesSeguidos";
import { diasFeriasNovas, periodoAquisitivoDevido, usoPorColaborador, type UsoPeriodos } from "@/lib/feriasPeriodoAquisitivo";
import { iniciosDoMes, lerRegrasInicio, motivoInicioBloqueado, proximoInicioPermitido, type FeriadoRef, type RegrasInicio } from "@/lib/feriasRegrasInicio";

export interface FormularioAnual {
  id: string;
  colaborador_id: string;
  ano_referencia: number;
  periodo1_mes: number | null;
  periodo1_quinzena: string | null;
  periodo2_mes: number | null;
  periodo2_quinzena: string | null;
  periodo3_mes: number | null;
  periodo3_quinzena: string | null;
  periodo_preferencia: number | null;
  vender_dias: boolean | null;
  dias_vender: number | null;
  /** Período indicado para a venda: 1, 2 ou 3 (5 + 5). Nulo = 2º período. */
  quinzena_venda?: number | null;
  observacao: string | null;
  data_inicio_preferencia: string | null;
  /** '15_15' (padrão) ou '30' (30 dias direto) */
  modo_periodo?: string | null;
  data_inicio_q2_preferencia?: string | null;
  /** Data de início desejada para cada mês escolhido (opções 1–3) */
  periodo1_data?: string | null;
  periodo2_data?: string | null;
  periodo3_data?: string | null;
  status: string | null;
  colaborador?: {
    id: string;
    nome: string;
    familiar_id: string | null;
    setor_titular_id: string;
    data_admissao: string;
    setor_titular?: { id: string; nome: string; } | null;
  } | null;
}

export interface GeneratedVacation {
  colaborador_id: string;
  colaborador_nome: string;
  setor_nome: string;
  quinzena1_inicio: string;
  quinzena1_fim: string;
  quinzena2_inicio: string;
  quinzena2_fim: string;
  vender_dias: boolean;
  dias_vendidos: number;
  quinzena_venda: number;
  is_excecao: boolean;
  excecao_motivo: string | null;
  conflicts: ConflictInfo[];
  familiar_match: boolean;
  origem: string;
  /** 30 dias direto: período único, sem 2º período e sem venda */
  periodo_unico?: boolean;
  /** Férias já geradas pelo formulário que serão substituídas ao salvar */
  substitui_ids?: string[];
  /** Backup do 2º período/venda para restaurar ao desativar os 30 dias */
  /** Meses do formulário efetivamente usados e se o preferido foi atendido */
  meses_atendidos?: number[];
  preferencia_atendida?: boolean;
  /** Datas do formulário que o gerador avançou para cumprir as regras de início */
  ajustes_inicio?: { de: string; para: string; motivo: string }[];
  /** Períodos cujo início (alterado manualmente) descumpre as regras; salvos como exceção */
  avisos_inicio?: string[];
  q2_backup?: { inicio: string; fim: string; vender_dias: boolean; dias_vendidos: number; quinzena_venda: number };
}

export interface ConflictInfo {
  tipo: "setor" | "familiar" | "substituto" | "mes_bloqueado" | "meses_seguidos";
  descricao: string;
  colaborador_nome?: string;
  colaborador_id?: string;
  /** Período deste colaborador onde ocorre o conflito */
  periodo?: 1 | 2;
  /** Datas do período do outro colaborador que colide */
  outro_inicio?: string;
  outro_fim?: string;
  outro_periodo?: 1 | 2;
  ja_cadastrado?: boolean;
}

export interface GenerationContext {
  existingVacations: any[];
  forms: FormularioAnual[];
  substituteSectors: Record<string, string[]>;
  sectorToColabs: Record<string, string[]>;
  /** Regras do sistema (ex.: BLOQUEAR_JAN_DEZ) usadas nas sugestões de resolução */
  rules?: Record<string, string>;
  /** Feriados cadastrados, usados nas regras de início */
  feriados?: FeriadoRef[];
}

/** Períodos de uma férias da prévia cujo início descumpre as regras configuradas. */
export function avisosInicio(v: GeneratedVacation, ctx: Pick<GenerationContext, "rules" | "feriados">): string[] {
  const regras = lerRegrasInicio(ctx.rules);
  const out: string[] = [];
  const m1 = motivoInicioBloqueado(v.quinzena1_inicio, regras, ctx.feriados || []);
  if (m1) out.push(`1º período: ${m1}`);
  const m2 = v.quinzena2_inicio ? motivoInicioBloqueado(v.quinzena2_inicio, regras, ctx.feriados || []) : null;
  if (m2) out.push(`2º período: ${m2}`);
  return out;
}

/** Período da venda indicado no formulário; sem indicação válida, o 2º período. */
export function periodoVendaDoFormulario(form: Pick<FormularioAnual, "quinzena_venda" | "dias_vender" | "vender_dias">): number {
  const q = form.quinzena_venda;
  if (q === 1) return 1;
  if (q === 3 && form.vender_dias && form.dias_vender === 10) return 3;
  return 2;
}

export interface GenerationResult {
  success: GeneratedVacation[];
  conflicts: GeneratedVacation[];
  unprocessed: { colaborador_nome: string; motivo: string }[];
  context?: GenerationContext;
}

/** Alerta quando os dois períodos de 15 dias ficam no mesmo mês ou em meses seguidos. */
export function alertaMesesSeguidos(v: Pick<GeneratedVacation, "quinzena1_inicio" | "quinzena2_inicio" | "periodo_unico">): ConflictInfo[] {
  if (v.periodo_unico || !mesesSeguidos(v.quinzena1_inicio, v.quinzena2_inicio)) return [];
  return [{ tipo: "meses_seguidos", descricao: descricaoMesesSeguidos(v.quinzena1_inicio, v.quinzena2_inicio) }];
}

const tagPeriodo = (list: ConflictInfo[], periodo: 1 | 2): ConflictInfo[] => list.map((c) => ({ ...c, periodo }));

/**
 * Recalcula os conflitos de setor/substituto de uma férias gerada após edição manual de datas,
 * comparando com as demais férias da prévia e com as já cadastradas. Mantém alertas de familiar
 * e mês bloqueado já existentes.
 */
export function recheckVacationConflicts(
  vac: GeneratedVacation,
  others: GeneratedVacation[],
  ctx: GenerationContext,
): ConflictInfo[] {
  const form = ctx.forms.find((f) => f.colaborador_id === vac.colaborador_id);
  const setorId = form?.colaborador?.setor_titular_id || "";
  const subs = ctx.substituteSectors[vac.colaborador_id] || [];
  const outros = others.filter((o) => o.colaborador_id !== vac.colaborador_id);
  const q1 = checkWindowConflicts({ start: vac.quinzena1_inicio, end: vac.quinzena1_fim }, setorId, subs, vac.colaborador_id, outros, ctx.existingVacations, ctx.forms, ctx.sectorToColabs);
  const q2 = vac.quinzena2_inicio && vac.quinzena2_fim
    ? checkWindowConflicts({ start: vac.quinzena2_inicio, end: vac.quinzena2_fim }, setorId, subs, vac.colaborador_id, outros, ctx.existingVacations, ctx.forms, ctx.sectorToColabs)
    : [];
  const manter = vac.conflicts.filter((c) => c.tipo === "familiar" || c.tipo === "mes_bloqueado");
  return [...tagPeriodo(q1, 1), ...tagPeriodo(q2, 2), ...alertaMesesSeguidos(vac), ...manter];
}

interface CandidateWindow {
  start: string;
  end: string;
}

// Janelas candidatas de 15 dias do mês, só em datas de início permitidas pelas regras
function generateCandidateWindows(ano: number, mes: number, regras: RegrasInicio, feriados: FeriadoRef[]): CandidateWindow[] {
  return iniciosDoMes(ano, mes, regras, feriados).map((inicio) => generateWindowFromDate(inicio));
}

// Generate a single window from a specific date
function generateWindowFromDate(dateStr: string, dias = 15): CandidateWindow {
  const start = parseISO(dateStr);
  const end = addDays(start, dias - 1);
  return {
    start: format(start, "yyyy-MM-dd"),
    end: format(end, "yyyy-MM-dd"),
  };
}

// Fetch forms for the year
export async function fetchForms(ano: number): Promise<FormularioAnual[]> {
  const { data, error } = await supabase
    .from("ferias_formulario_anual")
    .select(`
      *,
      colaborador:ferias_colaboradores!colaborador_id (
        id, nome, familiar_id, setor_titular_id, data_admissao,
        setor_titular:ferias_setores!setor_titular_id (id, nome)
      )
    `)
    .eq("ano_referencia", ano);

  if (error) throw error;
  return data || [];
}

// Fetch existing vacations for the year
export async function fetchExistingVacations(ano: number): Promise<any[]> {
  const { data, error } = await supabase
    .from("ferias_ferias")
    .select(`*, colaborador:ferias_colaboradores!colaborador_id (id, nome, setor_titular_id)`)
    .gte("quinzena1_inicio", `${ano}-01-01`)
    .lte("quinzena1_inicio", `${ano}-12-31`)
    .in("status", ["aprovada", "em_gozo"]);

  if (error) throw error;
  return data || [];
}

// Fetch configuration rules
export async function fetchRules(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from("ferias_configuracoes").select("chave, valor");
  if (error) throw error;
  const rules: Record<string, string> = {};
  (data || []).forEach(item => { rules[item.chave] = item.valor; });
  return rules;
}

// Feriados cadastrados (os recorrentes valem para todos os anos)
export async function fetchFeriados(): Promise<FeriadoRef[]> {
  const { data, error } = await supabase.from("ferias_feriados").select("data, nome, recorrente");
  if (error) throw error;
  return (data || []) as FeriadoRef[];
}

// Fetch substitute sectors for collaborators (returns both directions)
async function fetchSubstituteSectors(): Promise<{
  colabToSectors: Record<string, string[]>;
  sectorToColabs: Record<string, string[]>;
}> {
  const { data, error } = await supabase
    .from("ferias_colaborador_setores_substitutos")
    .select("colaborador_id, setor_id");
  if (error) throw error;
  const colabToSectors: Record<string, string[]> = {};
  const sectorToColabs: Record<string, string[]> = {};
  (data || []).forEach(item => {
    if (item.colaborador_id && item.setor_id) {
      if (!colabToSectors[item.colaborador_id]) colabToSectors[item.colaborador_id] = [];
      colabToSectors[item.colaborador_id].push(item.setor_id);
      if (!sectorToColabs[item.setor_id]) sectorToColabs[item.setor_id] = [];
      sectorToColabs[item.setor_id].push(item.colaborador_id);
    }
  });
  return { colabToSectors, sectorToColabs };
}

// Check if two date ranges overlap
function datesOverlap(start1: Date, end1: Date, start2: Date, end2: Date): boolean {
  return start1 <= end2 && end1 >= start2;
}

// Get ordered month choices from form (preferred first)
function getOrderedMonths(form: FormularioAnual): number[] {
  const months: { mes: number; priority: number }[] = [];
  if (form.periodo1_mes) months.push({ mes: form.periodo1_mes, priority: form.periodo_preferencia === 1 ? 0 : 1 });
  if (form.periodo2_mes) months.push({ mes: form.periodo2_mes, priority: form.periodo_preferencia === 2 ? 0 : 2 });
  if (form.periodo3_mes) months.push({ mes: form.periodo3_mes, priority: form.periodo_preferencia === 3 ? 0 : 3 });
  months.sort((a, b) => a.priority - b.priority);
  return months.map(m => m.mes);
}

// Data de início informada para um mês específico do formulário (opções 1–3)
function dataDoMes(form: FormularioAnual, mes: number): string | null {
  const pares: [number | null, string | null | undefined][] = [
    [form.periodo1_mes, form.periodo1_data], [form.periodo2_mes, form.periodo2_data], [form.periodo3_mes, form.periodo3_data],
  ];
  return pares.find(([m, d]) => m === mes && !!d)?.[1] ?? null;
}

function temDatasPorMes(form: FormularioAnual): boolean {
  return !!(form.periodo1_data || form.periodo2_data || form.periodo3_data);
}

// Get the preferred month from the form
function getPreferredMonth(form: FormularioAnual): number | null {
  if (form.periodo_preferencia === 1) return form.periodo1_mes;
  if (form.periodo_preferencia === 2) return form.periodo2_mes;
  if (form.periodo_preferencia === 3) return form.periodo3_mes;
  return form.periodo1_mes;
}

// Check if a window conflicts with allocated/existing vacations for relevant sectors
function checkWindowConflicts(
  window: CandidateWindow,
  setorId: string,
  substituteSectorIds: string[],
  colaboradorId: string,
  allocatedVacations: GeneratedVacation[],
  existingVacations: any[],
  forms: FormularioAnual[],
  sectorToColabs: Record<string, string[]>,
): ConflictInfo[] {
  const conflicts: ConflictInfo[] = [];
  const wStart = parseISO(window.start);
  const wEnd = parseISO(window.end);
  // Symmetric rule:
  // (a) same titular sector, (b) I cover their titular sector, (c) they cover my titular sector
  const titularSectorsToMatch = new Set<string>([setorId, ...substituteSectorIds]);
  const colabsThatCoverMe = new Set<string>(sectorToColabs[setorId] || []);

  // Check allocated vacations
  for (const alloc of allocatedVacations) {
    const allocSetorId = forms.find(f => f.colaborador_id === alloc.colaborador_id)?.colaborador?.setor_titular_id;
    const matches =
      (allocSetorId && titularSectorsToMatch.has(allocSetorId)) ||
      colabsThatCoverMe.has(alloc.colaborador_id);
    if (!matches) continue;

    const aQ1S = parseISO(alloc.quinzena1_inicio), aQ1E = parseISO(alloc.quinzena1_fim);
    const aQ2S = alloc.quinzena2_inicio ? parseISO(alloc.quinzena2_inicio) : null;
    const aQ2E = alloc.quinzena2_fim ? parseISO(alloc.quinzena2_fim) : null;

    const hits: [string, string, 1 | 2][] = [];
    if (datesOverlap(wStart, wEnd, aQ1S, aQ1E)) hits.push([alloc.quinzena1_inicio, alloc.quinzena1_fim, 1]);
    if (aQ2S && aQ2E && datesOverlap(wStart, wEnd, aQ2S, aQ2E)) hits.push([alloc.quinzena2_inicio, alloc.quinzena2_fim, 2]);
    for (const [oi, of, op] of hits) {
      conflicts.push({
        tipo: allocSetorId !== setorId ? "substituto" : "setor",
        descricao: `Conflito com ${alloc.colaborador_nome}`,
        colaborador_nome: alloc.colaborador_nome,
        colaborador_id: alloc.colaborador_id,
        outro_inicio: oi, outro_fim: of, outro_periodo: op,
      });
    }
  }

  // Check existing DB vacations
  for (const existing of existingVacations) {
    if (existing.colaborador_id === colaboradorId) continue;
    const existSetorId = existing.colaborador?.setor_titular_id;
    const matches =
      (existSetorId && titularSectorsToMatch.has(existSetorId)) ||
      colabsThatCoverMe.has(existing.colaborador_id);
    if (!matches) continue;

    const eQ1S = parseISO(existing.quinzena1_inicio), eQ1E = parseISO(existing.quinzena1_fim);
    const eQ2S = existing.quinzena2_inicio ? parseISO(existing.quinzena2_inicio) : null;
    const eQ2E = existing.quinzena2_fim ? parseISO(existing.quinzena2_fim) : null;

    const hits: [string, string, 1 | 2][] = [];
    if (datesOverlap(wStart, wEnd, eQ1S, eQ1E)) hits.push([existing.quinzena1_inicio, existing.quinzena1_fim, 1]);
    if (eQ2S && eQ2E && datesOverlap(wStart, wEnd, eQ2S, eQ2E)) hits.push([existing.quinzena2_inicio, existing.quinzena2_fim, 2]);
    for (const [oi, of, op] of hits) {
      conflicts.push({
        tipo: existSetorId !== setorId ? "substituto" : "setor",
        descricao: `Conflito com ${existing.colaborador?.nome || 'colaborador'} (já cadastrado)`,
        colaborador_nome: existing.colaborador?.nome,
        colaborador_id: existing.colaborador_id,
        outro_inicio: oi, outro_fim: of, outro_periodo: op, ja_cadastrado: true,
      });
    }
  }

  return conflicts;
}

// Generate vacations from forms
export async function generateVacations(
  ano: number,
  setorFilter?: string
): Promise<GenerationResult> {
  const result: GenerationResult = { success: [], conflicts: [], unprocessed: [] };

  const [forms, allExistingVacations, rules, substituteData, feriados] = await Promise.all([
    fetchForms(ano),
    fetchExistingVacations(ano),
    fetchRules(),
    fetchSubstituteSectors(),
    fetchFeriados(),
  ]);
  const regrasInicio = lerRegrasInicio(rules);
  const inicioPermitido = (d: string) => !motivoInicioBloqueado(d, regrasInicio, feriados);
  const substituteSectors = substituteData.colabToSectors;
  const sectorToColabs = substituteData.sectorToColabs;

  // Filter by setor if provided
  const filteredForms = setorFilter && setorFilter !== "all"
    ? forms.filter(f => f.colaborador?.setor_titular_id === setorFilter)
    : forms;

  const replaceMap: Record<string, string[]> = {};
  // Férias geradas pelo formulário, ainda não iniciadas e não enviadas ao contador, podem ser regeneradas
  const todayStr = format(new Date(), "yyyy-MM-dd");
  // Só regenera quem teve o formulário atualizado (status pendente)
  const formColabs = new Set(filteredForms.filter(f => (f as any).status === "pendente").map(f => f.colaborador_id));
  const isReplaceable = (v: any) => formColabs.has(v.colaborador_id) &&
    v.origem === "formulario_anual" && v.status === "aprovada" && v.quinzena1_inicio > todayStr &&
    !v.enviado_contador && !v.enviado_contador_q1 && !v.enviado_contador_q2;
  for (const v of allExistingVacations) {
    if (isReplaceable(v)) (replaceMap[v.colaborador_id] ||= []).push(v.id);
  }
  const existingVacations = allExistingVacations.filter(v => !isReplaceable(v));
  // Track allocated vacations during generation
  const allocatedVacations: GeneratedVacation[] = [];

  // Sort: preference first, then familiars
  const sortedForms = [...filteredForms].sort((a, b) => {
    const prefA = a.periodo_preferencia ? 1 : 0;
    const prefB = b.periodo_preferencia ? 1 : 0;
    if (prefB !== prefA) return prefB - prefA;
    const famA = a.colaborador?.familiar_id ? 1 : 0;
    const famB = b.colaborador?.familiar_id ? 1 : 0;
    return famB - famA;
  });

  for (const form of sortedForms) {
    if (!form.colaborador) {
      result.unprocessed.push({ colaborador_nome: "Desconhecido", motivo: "Colaborador não encontrado" });
      continue;
    }

    // Check if already has vacation
    const existingForColab = existingVacations.filter(v => v.colaborador_id === form.colaborador_id);
    const hasComplete = existingForColab.some(v => v.quinzena2_inicio != null || v.periodo_unico || v.q2_cancelado);
    const hasPendingQ2 = existingForColab.some(v => v.quinzena2_inicio == null && !v.periodo_unico && !v.q2_cancelado);
    if (hasComplete) {
      result.unprocessed.push({ colaborador_nome: form.colaborador.nome, motivo: "Já possui férias completas cadastradas para este ano" });
      continue;
    }
    if (hasPendingQ2) {
      result.unprocessed.push({ colaborador_nome: form.colaborador.nome, motivo: "Possui férias com 2º período pendente — defina antes de gerar novas" });
      continue;
    }

    // Datas exatas informadas no formulário são soberanas: nunca são trocadas por janelas alternativas.
    // Novo modelo: cada mês tem sua própria data; o gerador escolhe a melhor combinação.
    // Se a data pedida descumpre as regras de início, avança para a próxima data permitida e registra o ajuste.
    const ajustes: { de: string; para: string; motivo: string }[] = [];
    const ajustarInicio = (d: string): string => {
      const motivo = motivoInicioBloqueado(d, regrasInicio, feriados);
      if (!motivo) return d;
      const para = proximoInicioPermitido(d, regrasInicio, feriados);
      if (para !== d && !ajustes.some((a) => a.de === d)) ajustes.push({ de: d, para, motivo });
      return para;
    };
    const porMes = temDatasPorMes(form);
    const datasFixas = porMes ? [] : (form.modo_periodo === "30"
      ? [form.data_inicio_preferencia]
      : [form.data_inicio_preferencia, form.data_inicio_q2_preferencia]
    ).filter((d): d is string => !!d).map(ajustarInicio).sort();
    const janelasDoMes = (m: number, dias = 15) => {
      const d = porMes ? dataDoMes(form, m) : null;
      return d ? [generateWindowFromDate(ajustarInicio(d), dias)] : generateCandidateWindows(ano, m, regrasInicio, feriados).map((w) => generateWindowFromDate(w.start, dias));
    };
    const orderedMonths = datasFixas.length
      ? [parseISO(datasFixas[0]).getMonth() + 1]
      : getOrderedMonths(form);
    if (orderedMonths.length === 0) {
      result.unprocessed.push({ colaborador_nome: form.colaborador.nome, motivo: "Formulário sem meses preenchidos" });
      continue;
    }

    const setorId = form.colaborador.setor_titular_id;
    const subSectors = substituteSectors[form.colaborador_id] || [];
    const preferredMonth = getPreferredMonth(form);
    let allocated = false;
    let fallback: { vacation: GeneratedVacation; n: number } | null = null;

    // Generate candidate windows for the preferred month
    for (const chosenMonth of orderedMonths) {
      let candidateWindows: CandidateWindow[];

      // If this is the preferred month and there's a specific start date, use it
      const modo30 = form.modo_periodo === "30";
      const vend30 = modo30 && form.vender_dias ? Math.min(10, Math.max(0, form.dias_vender || 0)) : 0;
      const durQ1 = modo30 ? 30 - vend30 : 15;
      const monthWindows = janelasDoMes(chosenMonth, durQ1);
      // Datas exatas valem para o mês em que caem (ordem cronológica, não prioridade)
      const fixa = datasFixas[0] || null;
      candidateWindows = fixa ? [generateWindowFromDate(fixa, durQ1)] : monthWindows;

      // Find best window for first period
      let bestQ1: CandidateWindow | null = null;
      let bestQ1Conflicts: ConflictInfo[] = [];

      for (const window of candidateWindows) {
        const windowConflicts = checkWindowConflicts(window, setorId, subSectors, form.colaborador_id, allocatedVacations, existingVacations, forms, sectorToColabs);
        if (windowConflicts.length === 0) {
          bestQ1 = window;
          bestQ1Conflicts = [];
          break;
        }
        if (!bestQ1 || windowConflicts.length < bestQ1Conflicts.length) {
          bestQ1 = window;
          bestQ1Conflicts = windowConflicts;
        }
      }

      if (!bestQ1) continue;

      // 2º período: nunca pode sobrepor o 1º. Ordem: data informada → mês alternativo →
      // sugestão livre dentro do período concessivo, sem colidir com colegas do setor.
      let bestQ2: CandidateWindow | null = null;
      let q2Conflicts: ConflictInfo[] = [];
      if (!modo30) {
        const q1i = { inicio: bestQ1.start, fim: bestQ1.end };
        // Via de regra o 2º período não fica em mês seguido ao do 1º; só entra com permitirSeguidos.
        const tryWindows = (ws: CandidateWindow[], permitirSeguidos = false) => {
          for (const w of ws) {
            if (periodsOverlap({ inicio: w.start, fim: w.end }, q1i)) continue;
            if (!permitirSeguidos && mesesSeguidos(q1i.inicio, w.start)) continue;
            const c = checkWindowConflicts(w, setorId, subSectors, form.colaborador_id, allocatedVacations, existingVacations, forms, sectorToColabs);
            if (c.length === 0) { bestQ2 = w; q2Conflicts = []; return true; }
            if (!bestQ2 || c.length < q2Conflicts.length) { bestQ2 = w; q2Conflicts = c; }
          }
          return false;
        };
        let ok = false;
        const outrasDatas = datasFixas.slice(1);
        if (outrasDatas.length) {
          tryWindows(outrasDatas.map((d) => generateWindowFromDate(d)), true);
          ok = !!bestQ2; // data informada é mantida mesmo com conflito
        }
        // Testa todos os outros meses informados, na ordem do formulário (preferido primeiro)
        for (const m of getOrderedMonths(form).filter(m => m !== chosenMonth)) {
          if (ok) break;
          ok = tryWindows(janelasDoMes(m));
        }
        // Só restam meses seguidos entre os pedidos: usa o mês pedido e a prévia alerta para confirmar ou trocar.
        for (const m of getOrderedMonths(form).filter(m => m !== chosenMonth)) {
          if (ok) break;
          ok = tryWindows(janelasDoMes(m), true);
        }
        if (!ok) {
          const info = form.colaborador.data_admissao ? getConcessivoInfo(form.colaborador.data_admissao, bestQ1.start) : null;
          const anoIni = `${ano}-02-01`, anoFim = `${ano}-11-30`;
          const limiteInicio = info && info.concessivoInicio > anoIni ? info.concessivoInicio : anoIni;
          const limiteFim = info && info.concessivoFim < anoFim ? info.concessivoFim : anoFim;
          const ocupados = [
            ...allocatedVacations.filter(v => forms.find(f => f.colaborador_id === v.colaborador_id)?.colaborador?.setor_titular_id === setorId)
              .flatMap(v => [{ inicio: v.quinzena1_inicio, fim: v.quinzena1_fim }, ...(v.quinzena2_inicio ? [{ inicio: v.quinzena2_inicio, fim: v.quinzena2_fim }] : [])]),
            ...existingVacations.filter(v => v.colaborador_id !== form.colaborador_id && v.colaborador?.setor_titular_id === setorId)
              .flatMap(v => [{ inicio: v.quinzena1_inicio, fim: v.quinzena1_fim }, ...(v.quinzena2_inicio ? [{ inicio: v.quinzena2_inicio, fim: v.quinzena2_fim }] : [])]),
          ];
          const sug = suggestSecondPeriod({ q1: q1i, limiteInicio, limiteFim, ocupados, seed: form.colaborador_id, inicioPermitido: (d) => inicioPermitido(d) && !mesesSeguidos(q1i.inicio, d) });
          if (sug) ok = tryWindows([{ start: sug.inicio, end: sug.fim }]);
        }
        if (!bestQ2) {
          // Fallback: qualquer janela sem sobreposição no ano (com conflitos, vai para "Com conflitos")
          for (let m = 2; m <= 11 && !bestQ2; m++) tryWindows(generateCandidateWindows(ano, m, regrasInicio, feriados), true);
        }
        if (!bestQ2) continue;
      }
      let q2Final = bestQ2 as CandidateWindow | null;
      let q1ConfFinal = bestQ1Conflicts;
      let q2ConfFinal = q2Conflicts;
      // Ordem cronológica: o 1º período é sempre o que começa antes no ano
      if (q2Final && q2Final.start < bestQ1.start) {
        const tmp = bestQ1;
        bestQ1 = q2Final;
        q2Final = tmp;
        q1ConfFinal = q2Conflicts;
        q2ConfFinal = bestQ1Conflicts;
      }

      const allConflicts: ConflictInfo[] = [...tagPeriodo(q1ConfFinal, 1), ...tagPeriodo(q2ConfFinal, 2)];

      // Check Jan/Dec block
      const q1Month = parseISO(bestQ1.start).getMonth() + 1;
      const q2Month = q2Final ? parseISO(q2Final.start).getMonth() + 1 : 0;
      if ((q1Month === 1 || q1Month === 12 || q2Month === 1 || q2Month === 12) && rules["BLOQUEAR_JAN_DEZ"] === "true") {
        allConflicts.push({ tipo: "mes_bloqueado", descricao: "Férias em janeiro ou dezembro requerem exceção" });
      }

      // Family alignment check
      let familiarMatch = false;
      if (form.colaborador.familiar_id) {
        const familiarVacation = allocatedVacations.find(v => v.colaborador_id === form.colaborador!.familiar_id);
        if (familiarVacation) {
          familiarMatch = datesOverlap(
            parseISO(bestQ1.start), parseISO(bestQ1.end),
            parseISO(familiarVacation.quinzena1_inicio), parseISO(familiarVacation.quinzena1_fim)
          );
          if (!familiarMatch) {
            allConflicts.push({ tipo: "familiar", descricao: `Período diferente do familiar ${familiarVacation.colaborador_nome}`, colaborador_nome: familiarVacation.colaborador_nome });
          }
        }
      }

      const hasSectorConflict = allConflicts.some(c => c.tipo === "setor" || c.tipo === "substituto");
      const seguidos = alertaMesesSeguidos({ quinzena1_inicio: bestQ1.start, quinzena2_inicio: q2Final ? q2Final.start : "", periodo_unico: modo30 });
      allConflicts.push(...seguidos);
      const precisaRevisao = hasSectorConflict || seguidos.length > 0;

      const vacation: GeneratedVacation = {
        colaborador_id: form.colaborador_id,
        colaborador_nome: form.colaborador.nome,
        setor_nome: form.colaborador.setor_titular?.nome || "",
        quinzena1_inicio: bestQ1.start,
        quinzena1_fim: bestQ1.end,
        quinzena2_inicio: q2Final ? q2Final.start : "",
        quinzena2_fim: q2Final ? q2Final.end : "",
        periodo_unico: modo30,
        vender_dias: modo30 ? vend30 > 0 : (form.vender_dias || false),
        dias_vendidos: modo30 ? vend30 : (form.dias_vender || 0),
        quinzena_venda: modo30 ? 1 : periodoVendaDoFormulario(form),
        is_excecao: modo30 || allConflicts.some(c => c.tipo === "mes_bloqueado") || (form.dias_vender != null && form.dias_vender > 10),
        excecao_motivo: modo30 ? "30 dias direto" : allConflicts.some(c => c.tipo === "mes_bloqueado") ? "mes_bloqueado" : (form.dias_vender != null && form.dias_vender > 10 ? "venda_acima_limite" : null),
        conflicts: allConflicts,
        familiar_match: familiarMatch,
        origem: "formulario_anual",
      };
      const mesesForm = [form.periodo1_mes, form.periodo2_mes, form.periodo3_mes].filter(Boolean) as number[];
      vacation.meses_atendidos = [q1Month, q2Month].filter((m) => m && mesesForm.includes(m));
      vacation.preferencia_atendida = preferredMonth != null && (q1Month === preferredMonth || q2Month === preferredMonth);
      const usados = ajustes.filter((a) => a.para === vacation.quinzena1_inicio || a.para === vacation.quinzena2_inicio);
      if (usados.length) vacation.ajustes_inicio = usados;

      // Sem datas exatas: se houver conflito, tenta os outros meses antes de aceitar
      // Conflito de setor pesa mais que meses seguidos na escolha da melhor combinação.
      if (precisaRevisao && !datasFixas.length) {
        const n = allConflicts.filter(c => c.tipo === "setor" || c.tipo === "substituto").length * 100 + seguidos.length;
        if (!fallback || n < fallback.n) fallback = { vacation, n };
        continue;
      }

      if (!precisaRevisao) {
        result.success.push(vacation);
      } else {
        result.conflicts.push(vacation);
      }
      allocatedVacations.push(vacation);
      allocated = true;
      break;
    }

    if (!allocated && fallback) {
      result.conflicts.push(fallback.vacation);
      allocatedVacations.push(fallback.vacation);
      allocated = true;
    }
    if (!allocated) {
      result.unprocessed.push({ colaborador_nome: form.colaborador.nome, motivo: "Nenhum mês disponível sem conflitos" });
    }
  }

  for (const v of [...result.success, ...result.conflicts]) {
    if (replaceMap[v.colaborador_id]) v.substitui_ids = replaceMap[v.colaborador_id];
  }
  result.context = { existingVacations, forms, substituteSectors, sectorToColabs, rules, feriados };
  return result;
}

/** Admissão e dias já usados por período dos colaboradores, para identificar o período aquisitivo ao salvar. */
async function carregarUsoPeriodos(vacations: GeneratedVacation[]): Promise<{ admissao: Record<string, string | null>; uso: Record<string, UsoPeriodos> }> {
  const ids = [...new Set(vacations.map(v => v.colaborador_id))];
  if (!ids.length) return { admissao: {}, uso: {} };
  const db = supabase as any;
  const lista = async (q: PromiseLike<{ data: any[] | null; error: any }>) => { const { data, error } = await q; if (error) throw error; return data || []; };
  const [colabs, ferias, quitados, antecipacoes] = await Promise.all([
    lista(db.from("ferias_colaboradores").select("id, data_admissao").in("id", ids)),
    lista(db.from("ferias_ferias").select("id, colaborador_id, status, quinzena1_inicio, quinzena1_fim, quinzena2_inicio, quinzena2_fim, dias_vendidos, periodo_aquisitivo_inicio, gozo_diferente, gozo_quinzena1_inicio, gozo_quinzena1_fim, gozo_quinzena2_inicio, gozo_quinzena2_fim, q2_cancelado, periodo_unico").in("colaborador_id", ids)),
    lista(db.from("ferias_periodos_quitados").select("colaborador_id, periodo_inicio, dias_quitados").in("colaborador_id", ids)),
    lista(db.from("ferias_antecipacoes").select("colaborador_id, periodo_inicio, dias, status").in("colaborador_id", ids)),
  ]);
  const feriasDoColab = ferias.filter(f => ids.includes(f.colaborador_id));
  const feriasIds = feriasDoColab.map(f => f.id).filter(Boolean);
  const [gozo, retornos] = feriasIds.length ? await Promise.all([
    lista(db.from("ferias_gozo_periodos").select("ferias_id, tipo, data_inicio, data_fim").in("ferias_id", feriasIds)),
    lista(db.from("ferias_retornos_antecipados").select("ferias_id, dias, status").in("ferias_id", feriasIds)),
  ]) : [[], []];
  const admissao: Record<string, string | null> = {};
  for (const c of colabs) if (c?.id) admissao[c.id] = c.data_admissao ?? null;
  const substituidas = vacations.flatMap(v => v.substitui_ids || []);
  return { admissao, uso: usoPorColaborador({ ferias: feriasDoColab, gozo, quitados, antecipacoes, retornos }, substituidas) };
}

// Save generated vacations to database
export async function saveGeneratedVacations(
  vacations: GeneratedVacation[],
  forceExceptions: boolean = false,
  anoReferencia?: number,
): Promise<{ saved: number; errors: string[] }> {
  const errors: string[] = [];
  let saved = 0;
  // Sem esses dados as férias são salvas sem período aquisitivo, para escolha manual depois.
  const periodos = await carregarUsoPeriodos(vacations).catch((e) => { console.warn("Período aquisitivo não identificado:", e); return { admissao: {}, uso: {} } as Awaited<ReturnType<typeof carregarUsoPeriodos>>; });

  for (const vacation of vacations) {
    try {
      const unico = !!vacation.periodo_unico;
      const usoColab = (periodos.uso[vacation.colaborador_id] ||= {});
      const diasPeriodo = diasFeriasNovas(vacation);
      const aquisitivo = periodoAquisitivoDevido(periodos.admissao[vacation.colaborador_id], vacation.quinzena1_inicio, diasPeriodo, usoColab);
      const vende = !!vacation.vender_dias && (vacation.dias_vendidos || 0) > 0;
      const avisos = vacation.avisos_inicio || [];
      const excecao = unico || vacation.is_excecao || avisos.length > 0 || (forceExceptions && vacation.conflicts.length > 0);
      // Alocação da venda no contador; a divisão 5 + 5 só vale para exatamente 10 dias.
      const periodoVenda = !vende ? null : unico ? 1
        : vacation.quinzena_venda === 3 && vacation.dias_vendidos === 10 ? 3
        : vacation.quinzena_venda === 1 ? 1 : 2;
      const dias = vacation.dias_vendidos || 0;
      const vendaPadrao = vende && !unico && !excecao && dias <= 10;
      if (vacation.substitui_ids?.length) {
        const { error: delErr } = await supabase.from("ferias_ferias").delete().in("id", vacation.substitui_ids);
        if (delErr) throw delErr;
      }
      const { error } = await supabase.from("ferias_ferias").insert({
        colaborador_id: vacation.colaborador_id,
        quinzena1_inicio: vacation.quinzena1_inicio,
        quinzena1_fim: vacation.quinzena1_fim,
        quinzena2_inicio: unico ? null : vacation.quinzena2_inicio,
        quinzena2_fim: unico ? null : vacation.quinzena2_fim,
        periodo_unico: unico,
        gozo_diferente: false,
        vender_dias: vende,
        dias_vendidos: vende ? dias : null,
        quinzena_venda: periodoVenda,
        dias_vendidos_q1: vendaPadrao ? (periodoVenda === 3 ? 5 : periodoVenda === 1 ? dias : 0) : null,
        dias_vendidos_q2: vendaPadrao ? (periodoVenda === 3 ? 5 : periodoVenda === 2 ? dias : 0) : null,
        status: "aprovada",
        is_excecao: excecao,
        excecao_motivo: unico ? (vacation.excecao_motivo || "30 dias direto") : vacation.excecao_motivo,
        excecao_justificativa: [
          unico ? "30 dias direto (período único) definido no gerador automático" : null,
          vacation.conflicts.length > 0 ? `Gerado automaticamente com conflitos: ${vacation.conflicts.map(c => c.descricao).join("; ")}` : null,
          avisos.length > 0 ? `Data alterada no gerador fora das regras de início: ${avisos.join("; ")}` : null,
        ].filter(Boolean).join(". ") || null,
        origem: vacation.origem,
        periodo_aquisitivo_inicio: aquisitivo?.inicio ?? null,
        periodo_aquisitivo_fim: aquisitivo?.fim ?? null,
      });

      if (error) throw error;
      saved++;
      if (aquisitivo) usoColab[aquisitivo.inicio] = (usoColab[aquisitivo.inicio] || 0) + diasPeriodo;
      if (anoReferencia) {
        await supabase.from("ferias_formulario_anual")
          .update({ status: "aprovado", updated_at: new Date().toISOString() })
          .eq("colaborador_id", vacation.colaborador_id)
          .eq("ano_referencia", anoReferencia);
      }
    } catch (err: any) {
      errors.push(`${vacation.colaborador_nome}: ${err.message}`);
    }
  }

  return { saved, errors };
}
