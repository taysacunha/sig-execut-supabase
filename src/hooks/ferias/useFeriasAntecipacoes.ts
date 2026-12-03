import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export function useFeriasAntecipacoes() {
  return useQuery({ queryKey: ['ferias-antecipacoes'], queryFn: async () => {
    const { data, error } = await supabase.from('ferias_antecipacoes').select('*, colaborador:ferias_colaboradores(nome, nome_exibicao, data_admissao)').order('data_inicio', { ascending: false }).range(0, 4999);
    if (error) throw error;
    return data ?? [];
  }});
}
export type Antecipacao = NonNullable<ReturnType<typeof useFeriasAntecipacoes>['data']>[number];
export function useInvalidateFeriasMovimentos() {
  const client = useQueryClient();
  return async () => { await Promise.all(['ferias-antecipacoes', 'ferias-retornos', 'ferias-creditos', 'ferias-ferias', 'ferias-reterno-previa', 'periodos-aquisitivos', 'periodos-aquisitivos-ferias', 'ferias-colab-periodos', 'periodos-aquisitivos-gozo', 'ferias-creditos-dialog', 'ferias-calendario', 'ferias-gozo-periodos-table', 'ferias-gozo-periodos', 'ferias-dashboard-alertas', 'ferias-colab-quitacoes'].map(key => client.invalidateQueries({ queryKey: [key] }))); };
}

export function useFeriasRetornos() {
  return useQuery({queryKey:['ferias-retornos'],queryFn:async()=>{
    const {data,error}=await supabase.from('ferias_retornos_antecipados').select('*, ferias:ferias_ferias(colaborador_id, periodo_aquisitivo_inicio, colaborador:ferias_colaboradores(nome,nome_exibicao))').order('created_at',{ascending:false}).range(0,4999);
    if(error)throw error;
    return data ?? [];
  }});
}
