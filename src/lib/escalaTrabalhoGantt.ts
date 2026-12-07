import { normalizeText } from "@/lib/textUtils";
import { colaboradoresEmVariosSabados, foraDaLotacao, formatarDia, nomeUnidade, type Alocacao, type Conferencia, type Sabado } from "@/lib/escalaTrabalhoCalendario";

export interface ConferenciaGantt extends Conferencia { sabado_id: string }
export type AlertaGanttTipo = "impedimento" | "inativo" | "varios_sabados";
export interface AlertaGantt {
  id: string;
  tipo: AlertaGanttTipo;
  nome: string;
  detalhe: string;
}

export interface FiltrosGantt {
  busca: string;
  unidade: string;
  grupo: string;
  setor: string;
}

export interface LinhaGantt {
  colaboradorId: string;
  nome: string;
  unidadeCadastro: string;
  setor: string;
  alocacoes: Alocacao[];
}

export function montarLinhasGantt(
  alocacoes: Alocacao[],
  dias: string[],
  filtros: FiltrosGantt = { busca: "", unidade: "todas", grupo: "todos", setor: "todos" },
  sabados: Sabado[] = [],
): LinhaGantt[] {
  const unidadePorSabado = new Map(sabados.map(s => [s.id, s.unidade]));
  const mapa = new Map<string, LinhaGantt>();
  const termo = normalizeText(filtros.busca.trim());
  alocacoes.filter(a => a.status === "ativo" && dias.includes(a.dia)).forEach(alocacao => {
    const unidadeEscala = unidadePorSabado.get(alocacao.sabado_id) ?? "";
    const setor = alocacao.setor_snapshot ?? "Sem setor";
    const grupo = alocacao.grupo_nome_snapshot ?? "Individual";
    if (filtros.unidade !== "todas" && unidadeEscala !== filtros.unidade) return;
    if (filtros.grupo !== "todos" && grupo !== filtros.grupo) return;
    if (filtros.setor !== "todos" && setor !== filtros.setor) return;
    if (termo && !normalizeText(`${alocacao.nome_snapshot} ${alocacao.unidade_cadastro_snapshot ?? ""} ${setor} ${grupo}`).includes(termo)) return;
    const linha = mapa.get(alocacao.colaborador_id) ?? {
      colaboradorId: alocacao.colaborador_id,
      nome: alocacao.nome_snapshot,
      unidadeCadastro: alocacao.unidade_cadastro_snapshot ?? "Sem unidade",
      setor,
      alocacoes: [],
    };
    linha.alocacoes.push(alocacao);
    mapa.set(alocacao.colaborador_id, linha);
  });
  return [...mapa.values()].map(linha => ({ ...linha, alocacoes: [...linha.alocacoes].sort((a, b) => a.dia.localeCompare(b.dia)) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function montarAlertasGantt(alocacoes: Alocacao[], sabados: Sabado[], dias: string[], conferencias: ConferenciaGantt[]): AlertaGantt[] {
  const alertas: AlertaGantt[] = [];
  colaboradoresEmVariosSabados(alocacoes, sabados, dias).forEach(pessoa => alertas.push({
    id: `repetido-${pessoa.colaborador_id}`,
    tipo: "varios_sabados",
    nome: pessoa.nome,
    detalhe: `Escalado em ${pessoa.ocorrencias.length} sábados: ${pessoa.ocorrencias.map(o => `${formatarDia(o.dia)} (${nomeUnidade(o.unidade)})`).join(", ")}.`,
  }));
  const ativas = alocacoes.filter(a => a.status === "ativo" && dias.includes(a.dia));
  const unidadePorSabado = new Map(sabados.map(s => [s.id, s.unidade]));
  conferencias.forEach(conferencia => {
    const alocacao = ativas.find(a => a.sabado_id === conferencia.sabado_id && a.colaborador_id === conferencia.colaborador_id);
    if (!alocacao) return;
    const local = `${formatarDia(alocacao.dia)} (${nomeUnidade(unidadePorSabado.get(alocacao.sabado_id) ?? "")})`;
    if (conferencia.impedimento) alertas.push({
      id: `impedimento-${alocacao.id}`,
      tipo: "impedimento",
      nome: alocacao.nome_snapshot,
      detalhe: `Está em ${conferencia.impedimento} em ${local}. Remova, transfira ou substitua a alocação, conforme o caso.`,
    });
    if (!conferencia.ativo) alertas.push({
      id: `inativo-${alocacao.id}`,
      tipo: "inativo",
      nome: alocacao.nome_snapshot,
      detalhe: `O cadastro está inativo, mas a alocação de ${local} continua ativa.`,
    });
  });
  const ordem: Record<AlertaGanttTipo, number> = { impedimento: 0, inativo: 1, varios_sabados: 2 };
  return alertas.sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function resumoSaldosGantt(linhas: LinhaGantt[]) {
  return linhas.reduce((resumo, linha) => {
    const maisRecente = linha.alocacoes[linha.alocacoes.length - 1];
    if (!maisRecente) return resumo;
    if (maisRecente.debito_snapshot_minutos > 0) resumo.comDebito++;
    if (maisRecente.credito_snapshot_minutos > 0) resumo.comCredito++;
    if (maisRecente.he_reservada_snapshot_minutos > 0) resumo.comReserva++;
    return resumo;
  }, { comDebito: 0, comCredito: 0, comReserva: 0 });
}

export function alocacoesForaDaLotacao(alocacoes: Alocacao[], sabados: Sabado[], dias: string[]) {
  const unidadePorSabado = new Map(sabados.map(s => [s.id, s.unidade]));
  return alocacoes.filter(a => a.status === "ativo" && dias.includes(a.dia) && foraDaLotacao(a.unidade_cadastro_snapshot, unidadePorSabado.get(a.sabado_id) ?? ""));
}
