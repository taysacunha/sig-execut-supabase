import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { mesSeguinte, type Alocacao, type GrupoDia, type Sabado, type Unidade } from "@/lib/escalaTrabalhoCalendario";

const CHAVE = "escala-trabalho-calendario";
const dois = (n: number) => String(n).padStart(2, "0");

async function paginas<T>(buscar: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const itens: T[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await buscar(inicio, inicio + 999);
    if (error) throw new Error(error.message);
    itens.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return itens;
  }
}

/** Sábados, grupos do dia e alocações ativas do mês escolhido e do mês seguinte (destinos de transferência). */
export function useEscalaTrabalhoCalendario(ano: number, mes: number) {
  return useQuery({
    queryKey: [CHAVE, ano, mes],
    queryFn: async () => {
      const proximo = mesSeguinte(ano, mes);
      const inicio = `${ano}-${dois(mes)}-01`;
      const fim = `${proximo.ano}-${dois(proximo.mes)}-${dois(new Date(proximo.ano, proximo.mes, 0).getDate())}`;
      const [sabados, gruposDia, alocacoes] = await Promise.all([
        paginas<Sabado>((a, b) => supabase.from("escala_trabalho_sabados").select("*").gte("dia", inicio).lte("dia", fim).order("dia").order("id").range(a, b)),
        paginas<GrupoDia>((a, b) => supabase.from("escala_trabalho_grupos_dia").select("*").eq("status", "ativo").gte("dia", inicio).lte("dia", fim).order("id").range(a, b)),
        paginas<Alocacao>((a, b) => supabase.from("escala_trabalho_alocacoes").select("*").eq("status", "ativo").gte("dia", inicio).lte("dia", fim).order("id").range(a, b)),
      ]);
      return { sabados, gruposDia, alocacoes };
    },
  });
}

/** Situação de cada colaborador para um sábado: férias, afastamento, alocação existente e saldo. */
export function useConferenciaEscala(sabadoId: string | undefined, colaboradores: string[], ativo: boolean) {
  return useQuery({
    queryKey: [CHAVE, "conferencia", sabadoId, [...colaboradores].sort()],
    enabled: ativo && !!sabadoId && colaboradores.length > 0,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("escala_trabalho_conferir", { p_sabado: sabadoId!, p_colaboradores: colaboradores });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

function useAcao<T>(executar: (dados: T) => PromiseLike<{ error: { message: string } | null }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dados: T) => {
      const { error } = await executar(dados);
      if (error) throw new Error(error.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [CHAVE] }),
  });
}

/** Confere os participantes já escalados para o Gantt, sem tratar a própria alocação como duplicidade. */
export function useConferenciasGantt(sabados: Sabado[], alocacoes: Alocacao[], ativo: boolean) {
  const alvo = sabados.filter(sabado => alocacoes.some(a => a.sabado_id === sabado.id && a.status === "ativo"))
    .map(sabado => ({ sabado, ids: [...new Set(alocacoes.filter(a => a.sabado_id === sabado.id && a.status === "ativo").map(a => a.colaborador_id))].sort() }))
    .sort((a, b) => a.sabado.id.localeCompare(b.sabado.id));
  const chave = alvo.map(item => `${item.sabado.id}:${item.ids.join(",")}`).join("|");
  return useQuery({
    queryKey: [CHAVE, "gantt-conferencias", chave],
    enabled: ativo,
    staleTime: 0,
    queryFn: async () => {
      const resultado = await Promise.all(alvo.map(async ({ sabado, ids }) => {
        const { data, error } = await supabase.rpc("escala_trabalho_conferir", { p_sabado: sabado.id, p_colaboradores: ids });
        if (error) throw new Error(error.message);
        return (data ?? []).map(item => ({ ...item, sabado_id: sabado.id }));
      }));
      return resultado.flat();
    },
  });
}

export interface HorarioSabado { dias: string[]; unidade: Unidade; inicio: string; fim: string; observacoes: string }
export const useSalvarHorarioSabado = () => useAcao<HorarioSabado>(d =>
  supabase.from("escala_trabalho_sabados").upsert(
    d.dias.map(dia => ({ dia, unidade: d.unidade, hora_inicio: d.inicio, hora_fim: d.fim, observacoes: d.observacoes.trim() || null })),
    { onConflict: "dia,unidade" },
  ));

export const useAlocarGrupo = () => useAcao<{ chave: string; sabado: string; grupo: string; excluir: string[]; substitutos: string[] }>(d =>
  supabase.rpc("escala_trabalho_alocar_grupo", { p_chave: d.chave, p_sabado: d.sabado, p_grupo: d.grupo, p_excluir: d.excluir, p_substitutos: d.substitutos }));

export const useAlocarPessoas = () => useAcao<{ chave: string; sabado: string; colaboradores: string[]; grupoDia: string | null }>(d =>
  supabase.rpc("escala_trabalho_alocar_pessoas", { p_chave: d.chave, p_sabado: d.sabado, p_colaboradores: d.colaboradores, p_grupo_dia: d.grupoDia }));

export const useRemoverAlocacoes = () => useAcao<{ alocacoes: string[]; justificativa: string }>(d =>
  supabase.rpc("escala_trabalho_cancelar_alocacoes", { p_alocacoes: d.alocacoes, p_justificativa: d.justificativa }));

export const useRemoverGrupoDia = () => useAcao<{ grupoDia: string; justificativa: string }>(d =>
  supabase.rpc("escala_trabalho_cancelar_grupo_dia", { p_grupo_dia: d.grupoDia, p_justificativa: d.justificativa }));

export const useTransferirAlocacoes = () => useAcao<{ chave: string; alocacoes: string[]; destino: string; observacao: string }>(d =>
  supabase.rpc("escala_trabalho_transferir_alocacoes", { p_chave: d.chave, p_alocacoes: d.alocacoes, p_sabado_destino: d.destino, p_observacao: d.observacao }));

export const useTransferirGrupoDia = () => useAcao<{ chave: string; grupoDia: string; destino: string; observacao: string }>(d =>
  supabase.rpc("escala_trabalho_transferir_grupo_dia", { p_chave: d.chave, p_grupo_dia: d.grupoDia, p_sabado_destino: d.destino, p_observacao: d.observacao }));
