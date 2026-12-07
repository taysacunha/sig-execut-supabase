import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { BaixaHoras, HoraLancada, ItemConfirmacaoPresenca, QuitacaoHe } from "@/lib/escalaTrabalhoHoras";

const MOVIMENTOS = "escala-trabalho-movimentos";
const CALENDARIO = "escala-trabalho-calendario";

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
      const [horas, baixas, quitacoes] = await Promise.all([
        paginas<HoraLancada>((a, b) => supabase.from("escala_trabalho_horas").select("*").order("dia", { ascending: false }).order("id").range(a, b)),
        paginas<BaixaHoras>((a, b) => supabase.from("escala_trabalho_baixas").select("*").order("dia", { ascending: false }).order("id").range(a, b)),
        paginas<QuitacaoHe>((a, b) => supabase.from("escala_trabalho_quitacoes_he").select("*").order("competencia", { ascending: false }).order("id").range(a, b)),
      ]);
      return { horas, baixas, quitacoes };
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

export interface NovoPagamentoHe { chave: string; colaborador: string; competencia: string; dia: string; itens: { origem_id: string; minutos: number; valor_hora: number }[]; justificativa: string }
export const usePrepararHe = () => useAcao<NovoPagamentoHe, string>(d => supabase.rpc("escala_trabalho_preparar_he", {
  p_chave: d.chave, p_colaborador: d.colaborador, p_competencia: d.competencia, p_dia: d.dia, p_itens: d.itens, p_justificativa: d.justificativa,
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
