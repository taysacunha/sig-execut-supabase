import { useEscalaTrabalhoGrupos } from "./useEscalaTrabalhoGrupos";
export function useTarifaHe(colaborador?: string) {
  const estrutura = useEscalaTrabalhoGrupos();
  const pessoa = estrutura.data?.colaboradores.find(c => c.id === colaborador);
  return { ...estrutura, cargo: pessoa?.cargo, valor: pessoa?.valor_hora_extra ?? null };
}
