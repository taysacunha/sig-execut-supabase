import { addDays, format, parseISO } from "date-fns";

/** Regras das férias de 30 dias direto (período único), em Padrão e em Exceção. */
export const LIMITE_VENDA_UNICO = 10;

export interface GozoUnico {
  id: string;
  dias: number;
  data_inicio: string;
  data_fim: string;
  referencia_periodo: number;
  tipo?: "vender" | "gozo_diferente";
}

/** Dias vendidos dentro do limite do período único. */
export const vendaUnico = (dias?: number | null) => Math.min(LIMITE_VENDA_UNICO, Math.max(0, Math.trunc(Number(dias) || 0)));

/** 30 dias menos os vendidos: é o tamanho do período enviado ao contador. */
export const diasGozoUnico = (vendidos?: number | null) => 30 - vendaUnico(vendidos);

export function fimPeriodoUnico(inicio: string, vendidos?: number | null): string {
  const d = parseISO(inicio || "");
  return isNaN(d.getTime()) ? "" : format(addDays(d, diasGozoUnico(vendidos) - 1), "yyyy-MM-dd");
}

/**
 * Dias vendidos a descontar das datas oficiais ao exibir ou somar o gozo.
 * No período único o término oficial já exclui os vendidos; descontar de novo encurtaria as férias.
 */
export const vendaADescontar = (f: { periodo_unico?: boolean | null }, dias: number) => (f.periodo_unico ? 0 : dias);

interface EntradaPeriodoUnico {
  inicio: string;
  excecao: boolean;
  justificativa?: string | null;
  vende: boolean;
  diasVendidos?: number | null;
  /** Gozo interno em datas diferentes das oficiais; só existe em Exceção. Null = mesmas datas do contador. */
  gozoInterno: GozoUnico[] | null;
}

/** Mensagem do que falta ou está errado, ou null quando pode salvar. */
export function validarPeriodoUnico(p: EntradaPeriodoUnico & { diasInternosSalvos?: number }): string | null {
  if (p.excecao && (p.justificativa || "").trim().length < 10) return "Informe a justificativa (mín. 10 caracteres) para os 30 dias direto como exceção.";
  if (p.vende && vendaUnico(p.diasVendidos) < 1) return `Informe quantos dias serão vendidos (de 1 a ${LIMITE_VENDA_UNICO}).`;
  if (!p.excecao || !p.gozoInterno) return null;
  if (p.gozoInterno.length === 0 || p.gozoInterno.some((g) => !g.data_inicio || !g.data_fim || g.dias < 1)) return "Preencha a data de início de todos os períodos do gozo interno.";
  // Crédito aplicado depois do cadastro pode ter estendido o gozo salvo além do limite.
  const limite = Math.max(diasGozoUnico(p.vende ? p.diasVendidos : 0), p.diasInternosSalvos || 0);
  const total = p.gozoInterno.reduce((s, g) => s + g.dias, 0);
  if (total > limite) return `O gozo interno soma ${total} dias, mas o limite é ${limite}.`;
  const ordenados = [...p.gozoInterno].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
  if (ordenados.some((g, i) => i > 0 && g.data_inicio <= ordenados[i - 1].data_fim)) return "Os períodos do gozo interno se sobrepõem. Ajuste as datas.";
  return null;
}

/** Campos gravados no registro de férias quando os 30 dias direto estão ligados. */
export function camposPeriodoUnico(p: EntradaPeriodoUnico) {
  const vendidos = p.vende ? vendaUnico(p.diasVendidos) : 0;
  const interno = p.excecao && p.gozoInterno?.length ? [...p.gozoInterno].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)) : [];
  return {
    periodo_unico: true,
    quinzena1_inicio: p.inicio,
    quinzena1_fim: fimPeriodoUnico(p.inicio, vendidos),
    quinzena2_inicio: null, quinzena2_fim: null,
    q2_cancelado: false, q2_cancelamento_motivo: null, q2_cancelamento_justificativa: null, q2_cancelado_em: null, q2_cancelado_por: null,
    vender_dias: vendidos > 0,
    dias_vendidos: vendidos || null,
    quinzena_venda: vendidos ? 1 : null,
    dias_vendidos_q1: vendidos || null,
    dias_vendidos_q2: vendidos ? 0 : null,
    is_excecao: p.excecao,
    excecao_motivo: p.excecao ? "periodo_unico_30" : null,
    excecao_justificativa: p.excecao ? (p.justificativa || "").trim() : null,
    gozo_diferente: interno.length > 0,
    gozo_flexivel: interno.length > 0,
    distribuicao_tipo: interno.length > 0 ? "1" : null,
    gozo_quinzena1_inicio: interno[0]?.data_inicio ?? null,
    gozo_quinzena1_fim: interno[interno.length - 1]?.data_fim ?? null,
    gozo_quinzena2_inicio: null, gozo_quinzena2_fim: null,
  };
}
