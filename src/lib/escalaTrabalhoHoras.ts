import type { Database } from "@/integrations/supabase/types";
import type { GrupoMembro } from "@/lib/escalaTrabalhoGrupos";

export type HoraLancada = Database["public"]["Tables"]["escala_trabalho_horas"]["Row"];
export type BaixaHoras = Database["public"]["Tables"]["escala_trabalho_baixas"]["Row"];
export type QuitacaoHe = Database["public"]["Tables"]["escala_trabalho_quitacoes_he"]["Row"];

export const MOTIVOS_DEBITO = [
  { valor: "atestado_medico", nome: "Atestado médico" },
  { valor: "consulta_medica", nome: "Consulta médica" },
  { valor: "falta", nome: "Falta" },
  { valor: "outros", nome: "Outros" },
] as const;
export const MOTIVOS_CREDITO = [
  { valor: "hora_extra", nome: "Hora extra" },
  { valor: "trabalho_sabado", nome: "Trabalho no sábado" },
  { valor: "outros", nome: "Outros" },
] as const;
export const MOTIVOS_BAIXA = [
  { valor: "trabalho_sabado", nome: "Trabalho no sábado" },
  { valor: "folga", nome: "Folga" },
  { valor: "saida_antecipada", nome: "Saída antecipada" },
  { valor: "desconto_folha", nome: "Desconto em folha" },
  { valor: "outros", nome: "Outros" },
] as const;

const ROTULOS: Record<string, string> = { ...Object.fromEntries([...MOTIVOS_DEBITO, ...MOTIVOS_CREDITO, ...MOTIVOS_BAIXA].map(m => [m.valor, m.nome])), abatimento: "Abatimento de créditos e débitos", pagamento_he: "Pagamento de HE" };
export const nomeMotivo = (motivo: string) => ROTULOS[motivo] ?? motivo;
export const nomeNatureza = (natureza: string) => natureza === "debito" ? "Horas devidas" : "Horas extras / crédito";
const STATUS: Record<string, string> = { ativo: "Ativo", estornado: "Estornado", pendente: "Pendente", pago: "Pago" };
export const nomeStatus = (status: string) => STATUS[status] ?? status;

export function minutosDeCampos(horas: string | number, minutos: string | number): number | null {
  const h = Number(horas);
  const m = Number(minutos);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0 || m > 59 || h + m === 0) return null;
  return h * 60 + m;
}

export function camposDeMinutos(total: number) {
  const seguro = Math.max(0, Math.round(total));
  return { horas: String(Math.floor(seguro / 60)), minutos: String(seguro % 60) };
}

/** Expande grupos e pessoas em uma lista única, sem lançar duas vezes para a mesma pessoa. */
export function expandirColaboradores(colaboradores: string[], grupos: string[], membros: GrupoMembro[]) {
  return [...new Set([
    ...colaboradores,
    ...membros.filter(m => grupos.includes(m.grupo_id)).map(m => m.colaborador_id),
  ])].sort();
}

export interface SugestaoPresenca {
  compensar: number;
  extra: number;
  debitoRestante: number;
  descricao: string;
}

/** Sugestão explícita: primeiro abate a dívida; somente a sobra vira crédito/hora extra. */
export function sugestaoDePresenca(debito: number, trabalhado: number): SugestaoPresenca {
  const devido = Math.max(0, Math.round(debito));
  const feito = Math.max(0, Math.round(trabalhado));
  const compensar = Math.min(devido, feito);
  const extra = Math.max(0, feito - compensar);
  const debitoRestante = Math.max(0, devido - compensar);
  const partes: string[] = [];
  if (compensar) partes.push(`abater ${compensar} min da dívida`);
  if (extra) partes.push(`lançar ${extra} min como crédito/hora extra`);
  if (debitoRestante) partes.push(`restarão ${debitoRestante} min devidos`);
  return { compensar, extra, debitoRestante, descricao: partes.length ? partes.join("; ") : "Nenhum lançamento sugerido" };
}

/** Minutos ainda não consumidos nem reservados por pagamento pendente/pago. */
export function minutosRestantes(origem: HoraLancada, baixas: BaixaHoras[]) {
  if (origem.status !== "ativo") return 0;
  const consumido = baixas.filter(b => b.origem_id === origem.id && b.status === "ativo").reduce((soma, b) => soma + b.minutos, 0);
  return Math.max(0, origem.minutos - consumido);
}

export function valorHoraExtra(minutos: number, valorHora: number) {
  if (minutos <= 0 || valorHora <= 0) return 0;
  return Math.round((minutos / 60 * valorHora) * 100) / 100;
}

export function totaisQuitacao(quitacaoId: string, baixas: BaixaHoras[]) {
  return baixas.filter(b => b.quitacao_id === quitacaoId && b.status === "ativo").reduce((total, b) => ({
    minutos: total.minutos + b.minutos,
    valor: Math.round((total.valor + Number(b.valor_total ?? 0)) * 100) / 100,
  }), { minutos: 0, valor: 0 });
}

export function motivosBaixaPara(natureza: string) {
  const permitidos = natureza === "debito" ? ["trabalho_sabado", "desconto_folha", "outros"] : ["folga", "saida_antecipada", "outros"];
  return MOTIVOS_BAIXA.filter(m => permitidos.includes(m.valor));
}

export const formatarDinheiro = (valor: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
export const primeiroDiaMes = (dia: string) => /^\d{4}-\d{2}-\d{2}$/.test(dia) ? `${dia.slice(0, 7)}-01` : "";

export interface ItemConfirmacaoPresenca {
  alocacao_id: string;
  presenca: "presente" | "ausente";
  minutos_trabalhados: number;
  aplicar_sugestao: boolean;
  updated_at: string;
  horarios?: import("./escalaTrabalhoPresenca").TurnoRealizado[];
}
