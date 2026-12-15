import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ColaboradorGrupo, GrupoModelo, IntegranteModelo } from "@/lib/escalaTrabalhoGrupos";

async function todasPaginas<T>(buscar: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const itens: T[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await buscar(inicio, inicio + 999);
    if (error) throw new Error(error.message);
    itens.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return itens;
  }
}

export function useEscalaTrabalhoGrupos() {
  return useQuery({
    queryKey: ["escala-trabalho-estrutura"],
    queryFn: async () => {
      const [grupos, membros, pessoas, unidades, setores, cargos] = await Promise.all([
        todasPaginas((a, b) => supabase.from("escala_trabalho_grupos").select("*").order("nome").order("id").range(a, b)),
        todasPaginas((a, b) => supabase.from("escala_trabalho_grupo_membros").select("*").order("id").range(a, b)),
        todasPaginas((a, b) => supabase.from("ferias_colaboradores").select("id,nome,status,unidade_id,setor_titular_id,cargo_id").order("nome").order("id").range(a, b)),
        todasPaginas((a, b) => supabase.from("ferias_unidades").select("id,nome").order("id").range(a, b)),
        todasPaginas((a, b) => supabase.from("ferias_setores").select("id,nome,unidade_id").order("id").range(a, b)),
        todasPaginas((a, b) => supabase.from("ferias_cargos").select("id,nome,valor_hora_extra").order("id").range(a, b)),
      ]);
      const colaboradores: ColaboradorGrupo[] = pessoas.map(c => ({ ...c,
        unidade: unidades.find(u => u.id === c.unidade_id)?.nome ?? "Sem unidade",
        setor: setores.find(s => s.id === c.setor_titular_id)?.nome ?? "Sem setor",
        cargo: cargos.find(cargo => cargo.id === c.cargo_id)?.nome ?? "Não informado",
        valor_hora_extra: cargos.find(cargo => cargo.id === c.cargo_id)?.valor_hora_extra ?? null,
      }));
      return { grupos, membros, colaboradores, unidades, setores };
    },
  });
}

export interface SalvarGrupoModelo {
  grupo: GrupoModelo | null; nome: string; descricao: string; ativo: boolean; membros: IntegranteModelo[];
}

export function useSalvarGrupoModelo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dados: SalvarGrupoModelo) => {
      const { data, error } = await supabase.rpc("escala_trabalho_salvar_grupo", {
        p_id: dados.grupo?.id ?? null, p_nome: dados.nome, p_descricao: dados.descricao,
        p_ativo: dados.ativo, p_membros: dados.membros.map(m => ({ ...m })),
        p_updated_at: dados.grupo?.updated_at ?? null,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["escala-trabalho-estrutura"] }); },
    onError: () => { void queryClient.invalidateQueries({ queryKey: ["escala-trabalho-estrutura"] }); },
  });
}