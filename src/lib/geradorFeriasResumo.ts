import type { GeneratedVacation, GenerationResult } from "@/lib/vacationGenerator";

export interface PendenciaGerador {
  colaborador_nome: string;
  setor_nome?: string;
  /** Por que o formulário continuará pendente */
  motivo: string;
  comConflito: boolean;
}

export interface ResumoSalvamento {
  salvar: GeneratedVacation[];
  /** Selecionadas que serão gravadas como exceção (conflito ou data fora da regra) */
  excecoes: GeneratedVacation[];
  /** Formulários que continuarão pendentes depois de salvar */
  pendentes: PendenciaGerador[];
}

const JA_POSSUI = "Já possui férias completas";

/** O que será gravado e o que ficará pendente ao salvar a prévia com a seleção atual. */
export function resumoSalvamento(result: GenerationResult, selecionados: Set<string>): ResumoSalvamento {
  const todas = [...result.success, ...result.conflicts];
  const salvar = todas.filter((v) => selecionados.has(v.colaborador_id));
  const excecoes = salvar.filter((v) => v.conflicts.length > 0 || (v.avisos_inicio?.length ?? 0) > 0);
  const pendentes: PendenciaGerador[] = [
    ...todas.filter((v) => !selecionados.has(v.colaborador_id)).map((v) => {
      const comConflito = v.conflicts.length > 0;
      return {
        colaborador_nome: v.colaborador_nome,
        setor_nome: v.setor_nome,
        comConflito,
        motivo: !comConflito ? "não marcado para salvar"
          : v.conflicts.every((c) => c.tipo === "meses_seguidos") ? "períodos em meses seguidos, sem confirmação nem troca de data"
          : "conflito não resolvido e não marcado para salvar",
      };
    }),
    // Quem já tem férias completas não fica pendente; os demais não processados ficam.
    ...result.unprocessed.filter((u) => !u.motivo.startsWith(JA_POSSUI)).map((u) => ({
      colaborador_nome: u.colaborador_nome, comConflito: false, motivo: u.motivo.charAt(0).toLowerCase() + u.motivo.slice(1),
    })),
  ];
  return { salvar, excecoes, pendentes };
}
