import { formatarDia, formatarMinutos, MESES } from "@/lib/escalaTrabalhoCalendario";
import type { ColaboradorGrupo, GrupoMembro } from "@/lib/escalaTrabalhoGrupos";
import { expandirColaboradores, formatarDinheiro, type BaixaHoras, type HoraLancada, type QuitacaoHe } from "@/lib/escalaTrabalhoHoras";

export type TipoRelatorioHe = "contador" | "interno";
export type FormatoRelatorioHe = "mensal" | "anual";
export type SituacaoRelatorioHe = "todas" | "pendente" | "pago";

export interface FiltrosRelatorioHe {
  /** Competência inicial e final, no formato AAAA-MM. */
  inicio: string;
  fim: string;
  situacao: SituacaoRelatorioHe;
  /** Id da unidade de lotação ou "todas". */
  unidade: string;
  /** Vazios = todos os colaboradores. */
  colaboradores: string[];
  grupos: string[];
}

export interface DadosRelatorioHe {
  quitacoes: QuitacaoHe[];
  baixas: BaixaHoras[];
  horas: HoraLancada[];
  colaboradores: ColaboradorGrupo[];
  membros: GrupoMembro[];
  cpfs?: Record<string, string | null>;
}

export interface DiaRelatorioHe {
  /** Dia em que a hora extra foi trabalhada (data do crédito de origem). */
  dia: string;
  minutos: number;
  valorHora: number;
  valor: number;
  situacao: "pendente" | "pago";
  dataPagamento: string | null;
}
export interface ColaboradorRelatorioHe {
  id: string; nome: string; cpf: string | null; unidade: string; setor: string;
  dias: DiaRelatorioHe[]; minutos: number; valor: number;
}
export interface MesRelatorioHe { competencia: string; colaboradores: ColaboradorRelatorioHe[]; minutos: number; valor: number }
export interface RelatorioHe {
  meses: MesRelatorioHe[];
  minutos: number; valor: number; valorPendente: number; valorPago: number;
  totalColaboradores: number;
}

export interface LinhaTabelaHe { tipo: "titulo" | "item" | "subtotal" | "mes" | "total"; celulas: string[] }
export interface TabelaHe { cabecalhos: string[]; linhas: LinhaTabelaHe[] }
export interface PlanilhaHe { nome: string; linhas: (string | number)[][] }

const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;
const centavos = (valor: number) => Math.round(valor * 100) / 100;
export const horasDecimais = (minutos: number) => Math.round(minutos / 60 * 100) / 100;
export const nomeCompetencia = (competencia: string) => `${MESES[Number(competencia.slice(5, 7)) - 1] ?? competencia}/${competencia.slice(0, 4)}`;
export const periodoDoAno = (ano: number) => ({ inicio: `${ano}-01`, fim: `${ano}-12` });

export function formatarCpfRelatorio(valor: string | null | undefined) {
  if (!valor?.trim()) return "Não informado";
  const numeros = valor.replace(/\D/g, "");
  return numeros.length === 11 ? numeros.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : valor.trim();
}

export function validarFiltrosRelatorioHe(filtros: FiltrosRelatorioHe) {
  if (!COMPETENCIA.test(filtros.inicio) || !COMPETENCIA.test(filtros.fim)) return "Informe a competência inicial e a final.";
  if (filtros.inicio > filtros.fim) return "A competência final não pode ser anterior à inicial.";
  return null;
}

/**
 * Horas extras preparadas para pagamento, por competência. Quitações e itens estornados nunca entram;
 * o dia exibido é o dia trabalhado (crédito de origem), não a data da quitação.
 */
export function montarRelatorioHe(dados: DadosRelatorioHe, filtros: FiltrosRelatorioHe): RelatorioHe {
  const erro = validarFiltrosRelatorioHe(filtros);
  if (erro) throw new Error(erro);
  const pessoas = new Map(dados.colaboradores.map(c => [c.id, c]));
  const origens = new Map(dados.horas.map(h => [h.id, h]));
  const selecionados = filtros.colaboradores.length || filtros.grupos.length
    ? new Set(expandirColaboradores(filtros.colaboradores, filtros.grupos, dados.membros)) : null;
  const meses = new Map<string, Map<string, ColaboradorRelatorioHe>>();

  dados.quitacoes.forEach(quitacao => {
    if (quitacao.status !== "pendente" && quitacao.status !== "pago") return;
    if (filtros.situacao !== "todas" && quitacao.status !== filtros.situacao) return;
    const competencia = quitacao.competencia.slice(0, 7);
    if (competencia < filtros.inicio || competencia > filtros.fim) return;
    if (selecionados && !selecionados.has(quitacao.colaborador_id)) return;
    const pessoa = pessoas.get(quitacao.colaborador_id);
    if (filtros.unidade !== "todas" && pessoa?.unidade_id !== filtros.unidade) return;
    const itens = dados.baixas.filter(b => b.quitacao_id === quitacao.id && b.tipo === "pagamento_he" && b.status === "ativo");
    if (!itens.length) return;

    const mes = meses.get(competencia) ?? new Map<string, ColaboradorRelatorioHe>();
    const linha = mes.get(quitacao.colaborador_id) ?? {
      id: quitacao.colaborador_id,
      nome: pessoa?.nome ?? "Colaborador não encontrado",
      cpf: dados.cpfs?.[quitacao.colaborador_id] ?? null,
      unidade: pessoa?.unidade ?? "Sem unidade",
      setor: pessoa?.setor ?? "Sem setor",
      dias: [], minutos: 0, valor: 0,
    };
    itens.forEach(item => {
      const dia = origens.get(item.origem_id)?.dia ?? item.dia;
      const valorHora = Number(item.valor_hora ?? 0);
      const valor = Number(item.valor_total ?? 0);
      const situacao = quitacao.status as "pendente" | "pago";
      const igual = linha.dias.find(d => d.dia === dia && d.valorHora === valorHora && d.situacao === situacao && d.dataPagamento === quitacao.data_pagamento);
      if (igual) { igual.minutos += item.minutos; igual.valor = centavos(igual.valor + valor); }
      else linha.dias.push({ dia, minutos: item.minutos, valorHora, valor, situacao, dataPagamento: quitacao.data_pagamento });
      linha.minutos += item.minutos;
      linha.valor = centavos(linha.valor + valor);
    });
    mes.set(quitacao.colaborador_id, linha);
    meses.set(competencia, mes);
  });

  const lista: MesRelatorioHe[] = [...meses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([competencia, mapa]) => {
    const colaboradores = [...mapa.values()]
      .map(c => ({ ...c, dias: [...c.dias].sort((a, b) => a.dia.localeCompare(b.dia) || a.valorHora - b.valorHora) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return {
      competencia, colaboradores,
      minutos: colaboradores.reduce((s, c) => s + c.minutos, 0),
      valor: centavos(colaboradores.reduce((s, c) => s + c.valor, 0)),
    };
  });
  const todosDias = lista.flatMap(m => m.colaboradores.flatMap(c => c.dias));
  return {
    meses: lista,
    minutos: lista.reduce((s, m) => s + m.minutos, 0),
    valor: centavos(lista.reduce((s, m) => s + m.valor, 0)),
    valorPendente: centavos(todosDias.filter(d => d.situacao === "pendente").reduce((s, d) => s + d.valor, 0)),
    valorPago: centavos(todosDias.filter(d => d.situacao === "pago").reduce((s, d) => s + d.valor, 0)),
    totalColaboradores: new Set(lista.flatMap(m => m.colaboradores.map(c => c.id))).size,
  };
}

/** Para o contador: um total de horas por dia trabalhado, sem valores. */
export function diasParaContador(colaborador: ColaboradorRelatorioHe) {
  const porDia = new Map<string, number>();
  colaborador.dias.forEach(d => porDia.set(d.dia, (porDia.get(d.dia) ?? 0) + d.minutos));
  return [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, minutos]) => ({ dia, minutos }));
}

const situacaoTexto = (d: DiaRelatorioHe) => d.situacao === "pago" ? `Pago em ${d.dataPagamento ? formatarDia(d.dataPagamento) : "data não informada"}` : "Pendente";

/** Tabela detalhada por competência. A versão do contador nunca recebe colunas de valor. */
export function tabelaDetalhadaHe(relatorio: RelatorioHe, tipo: TipoRelatorioHe): TabelaHe {
  const interno = tipo === "interno";
  const cabecalhos = interno
    ? ["Colaborador", "CPF", "Dia trabalhado", "Horas extras", "Valor da hora", "Total", "Situação"]
    : ["Colaborador", "CPF", "Dia trabalhado", "Horas extras"];
  const totalLinha = (rotulo: string, detalhe: string, minutos: number, valor: number) =>
    interno ? [rotulo, "", detalhe, formatarMinutos(minutos), "", formatarDinheiro(valor), ""] : [rotulo, "", detalhe, formatarMinutos(minutos)];
  const linhas: LinhaTabelaHe[] = [];
  relatorio.meses.forEach(mes => {
    linhas.push({ tipo: "titulo", celulas: [`Competência: ${nomeCompetencia(mes.competencia)}`] });
    mes.colaboradores.forEach(colaborador => {
      const dias = interno ? colaborador.dias : diasParaContador(colaborador);
      dias.forEach((dia, indice) => {
        const inicio = [indice ? "" : colaborador.nome, indice ? "" : formatarCpfRelatorio(colaborador.cpf), formatarDia(dia.dia), formatarMinutos(dia.minutos)];
        linhas.push({ tipo: "item", celulas: interno ? [...inicio, formatarDinheiro((dia as DiaRelatorioHe).valorHora), formatarDinheiro((dia as DiaRelatorioHe).valor), situacaoTexto(dia as DiaRelatorioHe)] : inicio });
      });
      const quantidade = new Set(colaborador.dias.map(d => d.dia)).size;
      linhas.push({ tipo: "subtotal", celulas: totalLinha(`Total de ${colaborador.nome}`, `${quantidade} dia(s)`, colaborador.minutos, colaborador.valor) });
    });
    linhas.push({ tipo: "mes", celulas: totalLinha(`Total de ${nomeCompetencia(mes.competencia)}`, `${mes.colaboradores.length} colaborador(es)`, mes.minutos, mes.valor) });
  });
  if (relatorio.meses.length > 1) linhas.push({ tipo: "total", celulas: totalLinha("Total geral do período", `${relatorio.totalColaboradores} colaborador(es)`, relatorio.minutos, relatorio.valor) });
  return { cabecalhos, linhas };
}

export interface CelulaAnualHe { minutos: number; valor: number }
export interface LinhaAnualHe { id: string; nome: string; cpf: string | null; unidade: string; setor: string; meses: CelulaAnualHe[]; minutos: number; valor: number }
export interface ResumoAnualHe { ano: number; linhas: LinhaAnualHe[]; meses: CelulaAnualHe[]; minutos: number; valor: number }

/** Consolida os doze meses do ano por colaborador; competências de outros anos são ignoradas. */
export function resumoAnualHe(relatorio: RelatorioHe, ano: number): ResumoAnualHe {
  const vazio = () => Array.from({ length: 12 }, () => ({ minutos: 0, valor: 0 }));
  const mapa = new Map<string, LinhaAnualHe>();
  const meses = vazio();
  relatorio.meses.filter(m => Number(m.competencia.slice(0, 4)) === ano).forEach(mes => {
    const indice = Number(mes.competencia.slice(5, 7)) - 1;
    mes.colaboradores.forEach(c => {
      const linha = mapa.get(c.id) ?? { id: c.id, nome: c.nome, cpf: c.cpf, unidade: c.unidade, setor: c.setor, meses: vazio(), minutos: 0, valor: 0 };
      linha.meses[indice].minutos += c.minutos; linha.meses[indice].valor = centavos(linha.meses[indice].valor + c.valor);
      linha.minutos += c.minutos; linha.valor = centavos(linha.valor + c.valor);
      meses[indice].minutos += c.minutos; meses[indice].valor = centavos(meses[indice].valor + c.valor);
      mapa.set(c.id, linha);
    });
  });
  const linhas = [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { ano, linhas, meses, minutos: linhas.reduce((s, l) => s + l.minutos, 0), valor: centavos(linhas.reduce((s, l) => s + l.valor, 0)) };
}

export function tabelaAnualHe(resumo: ResumoAnualHe, tipo: TipoRelatorioHe): TabelaHe {
  const celula = (c: CelulaAnualHe) => !c.minutos ? "—" : tipo === "interno" ? `${formatarMinutos(c.minutos)}\n${formatarDinheiro(c.valor)}` : formatarMinutos(c.minutos);
  const linhas: LinhaTabelaHe[] = resumo.linhas.map(l => ({
    tipo: "item", celulas: [l.nome, formatarCpfRelatorio(l.cpf), ...l.meses.map(celula), celula(l)],
  }));
  linhas.push({ tipo: "total", celulas: [`Total de ${resumo.ano}`, `${resumo.linhas.length} colaborador(es)`, ...resumo.meses.map(celula), celula(resumo)] });
  return { cabecalhos: ["Colaborador", "CPF", ...MESES.map(m => m.slice(0, 3)), "Total"], linhas };
}

/** Abas da planilha, com horas também em decimal para facilitar somas. */
export function planilhasHe(relatorio: RelatorioHe, tipo: TipoRelatorioHe, ano?: number): PlanilhaHe[] {
  const interno = tipo === "interno";
  const detalhado: (string | number)[][] = [[
    "Competência", "Colaborador", "CPF", "Unidade", "Setor", "Dia trabalhado", "Horas extras", "Horas (decimal)",
    ...(interno ? ["Valor da hora (R$)", "Total (R$)", "Situação", "Data do pagamento"] : []),
  ]];
  const totais: (string | number)[][] = [["Competência", "Colaborador", "CPF", "Dias trabalhados", "Horas extras", "Horas (decimal)", ...(interno ? ["Total (R$)"] : [])]];
  relatorio.meses.forEach(mes => {
    const competencia = nomeCompetencia(mes.competencia);
    mes.colaboradores.forEach(c => {
      const base = [competencia, c.nome, formatarCpfRelatorio(c.cpf), c.unidade, c.setor];
      if (interno) c.dias.forEach(d => detalhado.push([...base, formatarDia(d.dia), formatarMinutos(d.minutos), horasDecimais(d.minutos), d.valorHora, d.valor, d.situacao === "pago" ? "Pago" : "Pendente", d.dataPagamento ? formatarDia(d.dataPagamento) : ""]));
      else diasParaContador(c).forEach(d => detalhado.push([...base, formatarDia(d.dia), formatarMinutos(d.minutos), horasDecimais(d.minutos)]));
      totais.push([competencia, c.nome, formatarCpfRelatorio(c.cpf), new Set(c.dias.map(d => d.dia)).size, formatarMinutos(c.minutos), horasDecimais(c.minutos), ...(interno ? [c.valor] : [])]);
    });
    totais.push([competencia, "Total do mês", "", "", formatarMinutos(mes.minutos), horasDecimais(mes.minutos), ...(interno ? [mes.valor] : [])]);
  });
  totais.push(["Período", "Total geral", "", "", formatarMinutos(relatorio.minutos), horasDecimais(relatorio.minutos), ...(interno ? [relatorio.valor] : [])]);
  const abas: PlanilhaHe[] = [{ nome: "Detalhado", linhas: detalhado }, { nome: "Totais por mês", linhas: totais }];
  if (ano !== undefined) {
    const resumo = resumoAnualHe(relatorio, ano);
    const aba = (nome: string, valor: (c: CelulaAnualHe) => number): PlanilhaHe => ({
      nome,
      linhas: [
        ["Colaborador", "CPF", "Unidade", "Setor", ...MESES, "Total"],
        ...resumo.linhas.map(l => [l.nome, formatarCpfRelatorio(l.cpf), l.unidade, l.setor, ...l.meses.map(valor), valor(l)]),
        [`Total de ${ano}`, "", "", "", ...resumo.meses.map(valor), valor(resumo)],
      ],
    });
    abas.push(aba("Anual - horas (decimal)", c => horasDecimais(c.minutos)));
    if (interno) abas.push(aba("Anual - valores (R$)", c => c.valor));
  }
  return abas;
}

export function nomeArquivoRelatorioHe(tipo: TipoRelatorioHe, formato: FormatoRelatorioHe, filtros: Pick<FiltrosRelatorioHe, "inicio" | "fim">) {
  const periodo = formato === "anual" ? `anual-${filtros.inicio.slice(0, 4)}` : filtros.inicio === filtros.fim ? filtros.inicio : `${filtros.inicio}_a_${filtros.fim}`;
  return `horas-extras-${tipo}-${periodo}`;
}
