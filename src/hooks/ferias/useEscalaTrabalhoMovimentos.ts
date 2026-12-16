import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import type { BaixaHoras, HoraLancada, ItemConfirmacaoPresenca, QuitacaoHe } from "@/lib/escalaTrabalhoHoras";
import type { Alocacao } from "@/lib/escalaTrabalhoCalendario";

const MOVIMENTOS = "escala-trabalho-movimentos";
const CALENDARIO = "escala-trabalho-calendario";
type VinculoPresenca = Database["public"]["Tables"]["escala_trabalho_presenca_vinculos"]["Row"];
export type AuditoriaEscala = Database["public"]["Tables"]["escala_trabalho_auditoria"]["Row"];

async function paginas<T>(buscar: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const itens: T[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await buscar(inicio, inicio + 999);
    if (error) throw new Error(error.message);
    itens.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return itens;
  }
}

export function useEscalaTrabalhoMovimentos(ativo = true) {
  return useQuery({
    queryKey: [MOVIMENTOS], enabled: ativo,
    queryFn: async () => {
      const [horas, baixas, quitacoes, vinculos] = await Promise.all([
        paginas<HoraLancada>((a, b) => supabase.from("escala_trabalho_horas").select("*").order("dia", { ascending: false }).order("id").range(a, b)),
        paginas<BaixaHoras>((a, b) => supabase.from("escala_trabalho_baixas").select("*").order("dia", { ascending: false }).order("id").range(a, b)),
        paginas<QuitacaoHe>((a, b) => supabase.from("escala_trabalho_quitacoes_he").select("*").order("competencia", { ascending: false }).order("id").range(a, b)),
        paginas<VinculoPresenca>((a, b) => supabase.from("escala_trabalho_presenca_vinculos").select("*").order("id").range(a, b)),
      ]);
      return { horas, baixas, quitacoes, vinculos };
    },
  });
}

export function usePresencasColaborador(colaborador: string, ativo = true) {
  return useQuery({
    queryKey: [MOVIMENTOS, "presencas", colaborador], enabled: ativo && !!colaborador,
    queryFn: () => paginas<Alocacao>((a, b) => supabase.from("escala_trabalho_alocacoes").select("*")
      .eq("colaborador_id", colaborador).order("dia").order("id").range(a, b)),
  });
}

export function useAuditoriaExtrato(registroIds: string[], ativo = true) {
  const ids = [...new Set(registroIds)].sort();
  const chave = ids.join(",");
  return useQuery({
    queryKey: [MOVIMENTOS, "auditoria", chave], enabled: ativo && ids.length > 0,
    queryFn: async () => {
      const resultado: AuditoriaEscala[] = [];
      for (let inicio = 0; inicio < ids.length; inicio += 100) {
        const parte = ids.slice(inicio, inicio + 100);
        resultado.push(...await paginas<AuditoriaEscala>((a, b) => supabase.from("escala_trabalho_auditoria").select("*")
          .in("registro_id", parte).order("created_at").order("id").range(a, b)));
      }
      return resultado;
    },
  });
}

function useAcao<T, R = unknown>(executar: (dados: T) => PromiseLike<{ data: R | null; error: { message: string } | null }>) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (dados: T) => {
      const { data, error } = await executar(dados);
      if (error) throw new Error(error.message);
      return data;
    },
    onSettled: async () => {
      await Promise.all([
        cliente.invalidateQueries({ queryKey: [MOVIMENTOS] }),
        cliente.invalidateQueries({ queryKey: [CALENDARIO] }),
        cliente.invalidateQueries({ queryKey: ["escala-trabalho-estrutura"] }),
      ]);
    },
  });
}

export interface NovoLoteHoras { chave: string; colaboradores: string[]; dia: string; natureza: "debito" | "credito"; minutos: number; motivo: string; justificativa: string }
export const useLancarHoras = () => useAcao<NovoLoteHoras, string>(d => supabase.rpc("escala_trabalho_lancar_lote", {
  p_chave: d.chave, p_colaboradores: d.colaboradores, p_dia: d.dia, p_natureza: d.natureza,
  p_minutos: d.minutos, p_motivo: d.motivo, p_justificativa: d.justificativa,
}));

export interface NovaCompensacao { chave: string; origem: string; dia: string; minutos: number; motivo: string; justificativa: string }
export const useCompensarHoras = () => useAcao<NovaCompensacao, string>(d => supabase.rpc("escala_trabalho_compensar", {
  p_chave: d.chave, p_origem: d.origem, p_dia: d.dia, p_minutos: d.minutos, p_motivo: d.motivo, p_justificativa: d.justificativa,
}));

export const useEstornarHoras = () => useAcao<{ origens: string[]; justificativa: string }>(d =>
  supabase.rpc("escala_trabalho_estornar_horas", { p_origens: d.origens, p_justificativa: d.justificativa }));
export const useEstornarBaixas = () => useAcao<{ baixas: string[]; justificativa: string }>(d =>
  supabase.rpc("escala_trabalho_estornar_baixas", { p_baixas: d.baixas, p_justificativa: d.justificativa }));

export interface EdicaoHoras { origem: string; esperado: string; dia: string; natureza: "debito" | "credito"; minutos: number; motivo: string; justificativa: string }
/** Altera o próprio lançamento (erro de data, horário, tipo ou motivo), sem estorno; a auditoria guarda o antes e o depois. */
export const useEditarHoras = () => useAcao<EdicaoHoras, string>(d => supabase.rpc("escala_trabalho_editar_horas", {
  p_origem: d.origem, p_esperado: d.esperado, p_dia: d.dia, p_natureza: d.natureza, p_minutos: d.minutos,
  p_motivo: d.motivo, p_justificativa: d.justificativa,
}));

export interface CorrigirHoras { origem: string; esperado: string; dia: string; natureza: "debito" | "credito"; minutos: number; motivo: string; justificativa: string; motivoEdicao: string }
export const useSubstituirHoras = () => useAcao<CorrigirHoras, string>(d => supabase.rpc("escala_trabalho_substituir_horas", {
  p_origem: d.origem, p_esperado: d.esperado, p_dia: d.dia, p_natureza: d.natureza, p_minutos: d.minutos,
  p_motivo: d.motivo, p_justificativa: d.justificativa, p_motivo_edicao: d.motivoEdicao,
}));
export interface CorrigirBaixa { baixa: string; esperado: string; dia: string; minutos: number; motivo: string; justificativa: string; motivoEdicao: string }
export const useSubstituirBaixa = () => useAcao<CorrigirBaixa, string>(d => supabase.rpc("escala_trabalho_substituir_baixa", {
  p_baixa: d.baixa, p_esperado: d.esperado, p_dia: d.dia, p_minutos: d.minutos,
  p_motivo: d.motivo, p_justificativa: d.justificativa, p_motivo_edicao: d.motivoEdicao,
}));

export interface NovoPagamentoHe { excepcional?: boolean; motivoTarifa?: string; chave: string; colaborador: string; competencia: string; dia: string; itens: { origem_id: string; minutos: number; valor_hora: number }[]; justificativa: string }
export const usePrepararHe = () => useAcao<NovoPagamentoHe, string>(d => supabase.rpc("escala_trabalho_preparar_he", {
  p_chave: d.chave, p_colaborador: d.colaborador, p_competencia: d.competencia, p_dia: d.dia, p_itens: d.itens.map(i => ({ ...i, tarifa_excepcional: d.excepcional ?? false, justificativa_tarifa: d.motivoTarifa?.trim() || null })), p_justificativa: d.justificativa,
}));

export interface AlterarPagamento { quitacao: string; esperado: string; status: "pendente" | "pago" | "estornado"; data: string | null; justificativa: string }
export const useAtualizarPagamento = () => useAcao<AlterarPagamento>(d => supabase.rpc("escala_trabalho_atualizar_pagamento", {
  p_quitacao: d.quitacao, p_esperado: d.esperado, p_status: d.status, p_data: d.data, p_justificativa: d.justificativa,
}));

export interface ConfirmarPresenca { chave: string; itens: ItemConfirmacaoPresenca[]; justificativa: string }
export const useConfirmarPresenca = () => useAcao<ConfirmarPresenca, number>(d => supabase.rpc("escala_trabalho_confirmar_presenca", {
  p_chave: d.chave, p_itens: d.itens as unknown as Json, p_justificativa: d.justificativa,
}));
export const useDesfazerPresenca = () => useAcao<{ alocacoes: string[]; justificativa: string }, number>(d =>
  supabase.rpc("escala_trabalho_desfazer_presenca", { p_alocacoes: d.alocacoes, p_justificativa: d.justificativa }));

export interface BaixarTotal { chave: string; colaborador: string; modo: string; origem: string | null; dia: string; minutos: number; motivo: string; justificativa: string; origens: string[] }
export const useBaixarTotal = () => useAcao<BaixarTotal, number>(d => supabase.rpc("escala_trabalho_baixar_total", {
  p_chave: d.chave, p_colaborador: d.colaborador, p_modo: d.modo, p_origem: d.origem,
  p_dia: d.dia, p_minutos: d.minutos, p_motivo: d.motivo, p_justificativa: d.justificativa, p_origens: d.origens,
}));
export const useExcluirDefinitivo = () => useAcao<{ colaborador: string; justificativa: string }>(d => supabase.rpc("escala_trabalho_excluir_definitivo", {
  p_colaborador: d.colaborador, p_justificativa: d.justificativa,
}));
