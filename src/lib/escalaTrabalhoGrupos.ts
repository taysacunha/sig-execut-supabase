import { normalizeText } from "@/lib/textUtils";
import type { Database } from "@/integrations/supabase/types";

export type GrupoModelo = Database["public"]["Tables"]["escala_trabalho_grupos"]["Row"];
export type GrupoMembro = Database["public"]["Tables"]["escala_trabalho_grupo_membros"]["Row"];
export interface IntegranteModelo { colaborador_id: string; is_lider: boolean }
export interface ColaboradorGrupo {
  id: string; nome: string; status: string; unidade_id: string | null;
  setor_titular_id: string | null; unidade: string; setor: string;
  cargo_id?: string | null; cargo?: string; valor_hora_extra?: number | null;
}

export function filtrarColaboradoresGrupo(colaboradores: ColaboradorGrupo[], busca: string, unidades: string[], setores: string[]) {
  const termo = normalizeText(busca);
  return colaboradores.filter(c => c.status === "ativo"
    && normalizeText(c.nome).includes(termo)
    && (!unidades.length || unidades.includes(c.unidade_id ?? ""))
    && (!setores.length || setores.includes(c.setor_titular_id ?? "")));
}

export function selecionarIntegrantes(atuais: IntegranteModelo[], ids: string[]) {
  const mapa = new Map(atuais.map(m => [m.colaborador_id, m]));
  ids.forEach(id => { if (!mapa.has(id)) mapa.set(id, { colaborador_id: id, is_lider: false }); });
  return [...mapa.values()];
}

export function validarGrupoModelo(nome: string, membros: IntegranteModelo[]) {
  if (!nome.trim()) return "Informe o nome do grupo.";
  if (new Set(membros.map(m => m.colaborador_id)).size !== membros.length)
    return "Um colaborador não pode aparecer duas vezes no mesmo grupo.";
  return null;
}