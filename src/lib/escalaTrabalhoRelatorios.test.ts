import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { ColaboradorGrupo, GrupoMembro } from "./escalaTrabalhoGrupos";
import type { BaixaHoras, HoraLancada, QuitacaoHe } from "./escalaTrabalhoHoras";
import {
  diasParaContador, montarRelatorioHe, nomeArquivoRelatorioHe, planilhasHe, resumoAnualHe, tabelaAnualHe, tabelaDetalhadaHe,
  validarFiltrosRelatorioHe, type DadosRelatorioHe, type FiltrosRelatorioHe,
} from "./escalaTrabalhoRelatorios";
import { criarPlanilhaHe, criarRelatorioHePdf } from "./escalaTrabalhoRelatoriosArquivos";

const pessoa = (id: string, nome: string, unidade_id: string): ColaboradorGrupo => ({ id, nome, status: "ativo", unidade_id, setor_titular_id: "s1", unidade: unidade_id === "u1" ? "Bessa" : "Tambaú", setor: "Comercial" });
const origem = (id: string, colaborador_id: string, dia: string) => ({ id, colaborador_id, dia, natureza: "credito", minutos: 600, status: "ativo" }) as HoraLancada;
const quitacao = (id: string, colaborador_id: string, competencia: string, status: string, data_pagamento: string | null = null) => ({ id, colaborador_id, competencia, dia: competencia, status, data_pagamento }) as QuitacaoHe;
const baixa = (id: string, quitacao_id: string, origem_id: string, minutos: number, valor_hora: number, status = "ativo") => ({
  id, quitacao_id, origem_id, minutos, valor_hora, valor_total: Math.round(minutos / 60 * valor_hora * 100) / 100, tipo: "pagamento_he", motivo: "pagamento_he", status, dia: "2026-11-30",
}) as BaixaHoras;

const dados: DadosRelatorioHe = {
  colaboradores: [pessoa("c1", "Ana", "u1"), pessoa("c2", "Bruno", "u2")],
  membros: [{ grupo_id: "g1", colaborador_id: "c2" } as GrupoMembro],
  cpfs: { c1: "12345678901" },
  horas: [origem("o1", "c1", "2026-11-07"), origem("o2", "c1", "2026-11-14"), origem("o3", "c2", "2026-11-07"), origem("o4", "c1", "2026-12-05")],
  quitacoes: [
    quitacao("q1", "c1", "2026-11-01", "pendente"),
    quitacao("q2", "c2", "2026-11-01", "pago", "2026-12-05"),
    quitacao("q3", "c1", "2026-12-01", "pago", "2026-12-20"),
    quitacao("q4", "c2", "2026-11-01", "estornado"),
  ],
  baixas: [
    baixa("b1", "q1", "o1", 180, 80), baixa("b2", "q1", "o2", 120, 80),
    baixa("b3", "q2", "o3", 90, 60),
    baixa("b4", "q3", "o4", 60, 100),
    baixa("b5", "q4", "o3", 300, 60),
    baixa("b6", "q1", "o1", 60, 80, "estornado"),
  ],
};
const filtros = (extra: Partial<FiltrosRelatorioHe> = {}): FiltrosRelatorioHe => ({ inicio: "2026-11", fim: "2026-11", situacao: "todas", unidade: "todas", colaboradores: [], grupos: [], ...extra });

describe("Relatórios de horas extras", () => {
  it("multiplica horas pelo valor informado: 5h a R$ 80 somam R$ 400 para o colaborador", () => {
    const r = montarRelatorioHe(dados, filtros());
    const ana = r.meses[0].colaboradores[0];
    expect(ana.nome).toBe("Ana");
    expect(ana.minutos).toBe(300);
    expect(ana.valor).toBe(400);
    expect(ana.dias.map(d => [d.dia, d.minutos, d.valor])).toEqual([["2026-11-07", 180, 240], ["2026-11-14", 120, 160]]);
  });

  it("traz o total geral do mês com mais de um colaborador e ignora estornos", () => {
    const r = montarRelatorioHe(dados, filtros());
    expect(r.meses).toHaveLength(1);
    expect(r.totalColaboradores).toBe(2);
    expect(r.minutos).toBe(390);
    expect(r.valor).toBe(490);
    expect(r.valorPendente).toBe(400);
    expect(r.valorPago).toBe(90);
  });

  it("filtra por situação, competência, unidade, colaborador e grupo", () => {
    expect(montarRelatorioHe(dados, filtros({ situacao: "pago" })).valor).toBe(90);
    expect(montarRelatorioHe(dados, filtros({ situacao: "pendente" })).valor).toBe(400);
    expect(montarRelatorioHe(dados, filtros({ fim: "2026-12" })).meses.map(m => m.competencia)).toEqual(["2026-11", "2026-12"]);
    expect(montarRelatorioHe(dados, filtros({ unidade: "u2" })).meses[0].colaboradores.map(c => c.nome)).toEqual(["Bruno"]);
    expect(montarRelatorioHe(dados, filtros({ colaboradores: ["c1"] })).totalColaboradores).toBe(1);
    expect(montarRelatorioHe(dados, filtros({ grupos: ["g1"] })).meses[0].colaboradores.map(c => c.nome)).toEqual(["Bruno"]);
    expect(montarRelatorioHe(dados, filtros({ colaboradores: ["c1"], grupos: ["g1"] })).totalColaboradores).toBe(2);
    expect(montarRelatorioHe(dados, filtros({ inicio: "2025-01", fim: "2025-02" })).meses).toEqual([]);
  });

  it("rejeita período inválido", () => {
    expect(validarFiltrosRelatorioHe(filtros({ inicio: "2026-12", fim: "2026-11" }))).toMatch(/anterior/);
    expect(validarFiltrosRelatorioHe(filtros({ inicio: "" }))).toMatch(/competência/);
    expect(validarFiltrosRelatorioHe(filtros())).toBeNull();
  });

  it("relatório do contador tem nome, CPF, dias e horas, e nenhum valor", () => {
    const tabela = tabelaDetalhadaHe(montarRelatorioHe(dados, filtros()), "contador");
    expect(tabela.cabecalhos).toEqual(["Colaborador", "CPF", "Dia trabalhado", "Horas extras"]);
    const texto = JSON.stringify(tabela);
    expect(texto).not.toContain("R$");
    expect(texto).toContain("123.456.789-01");
    expect(texto).toContain("Não informado");
    expect(tabela.linhas.find(l => l.tipo === "subtotal")!.celulas).toEqual(["Total de Ana", "", "2 dia(s)", "5h"]);
    expect(tabela.linhas.find(l => l.tipo === "mes")!.celulas[3]).toBe("6h30");
    const planilha = JSON.stringify(planilhasHe(montarRelatorioHe(dados, filtros()), "contador", 2026));
    expect(planilha).not.toMatch(/R\$|Valor|Situação/);
  });

  it("soma no contador as horas do mesmo dia pagas com valores diferentes", () => {
    const extra = { ...dados, baixas: [...dados.baixas, baixa("b7", "q1", "o1", 30, 90)] };
    const ana = montarRelatorioHe(extra, filtros()).meses[0].colaboradores[0];
    expect(ana.dias).toHaveLength(3);
    expect(diasParaContador(ana)).toEqual([{ dia: "2026-11-07", minutos: 210 }, { dia: "2026-11-14", minutos: 120 }]);
  });

  it("relatório interno detalha valor por dia, total por colaborador, por mês e geral", () => {
    const tabela = tabelaDetalhadaHe(montarRelatorioHe(dados, filtros({ fim: "2026-12" })), "interno");
    const moeda = (c: string) => c.replace(/\s/g, " ");
    expect(tabela.linhas[1].celulas.map(moeda)).toEqual(["Ana", "123.456.789-01", "07/11/2026", "3h", "R$ 80,00", "R$ 240,00", "Pendente"]);
    expect(moeda(tabela.linhas.find(l => l.tipo === "subtotal")!.celulas[5])).toBe("R$ 400,00");
    expect(moeda(tabela.linhas.find(l => l.tipo === "mes")!.celulas[5])).toBe("R$ 490,00");
    expect(moeda(tabela.linhas.find(l => l.tipo === "total")!.celulas[5])).toBe("R$ 590,00");
    expect(JSON.stringify(tabela)).toContain("Pago em 05/12/2026");
  });

  it("resumo anual consolida os meses e o total do ano", () => {
    const resumo = resumoAnualHe(montarRelatorioHe(dados, filtros({ inicio: "2026-01", fim: "2026-12" })), 2026);
    const ana = resumo.linhas[0];
    expect([ana.meses[10], ana.meses[11]]).toEqual([{ minutos: 300, valor: 400 }, { minutos: 60, valor: 100 }]);
    expect(ana.valor).toBe(500);
    expect(resumo.meses[10]).toEqual({ minutos: 390, valor: 490 });
    expect([resumo.minutos, resumo.valor]).toEqual([450, 590]);
    expect(JSON.stringify(tabelaAnualHe(resumo, "contador"))).not.toContain("R$");
    expect(tabelaAnualHe(resumo, "interno").cabecalhos).toHaveLength(15);
  });

  it("gera PDFs e planilhas e recusa relatório vazio", () => {
    const mensal = montarRelatorioHe(dados, filtros());
    const anual = montarRelatorioHe(dados, filtros({ inicio: "2026-01", fim: "2026-12" }));
    const opcoes = { inicio: "2026-11", fim: "2026-11", filtros: "todos" };
    expect(criarRelatorioHePdf(mensal, { ...opcoes, tipo: "interno", formato: "mensal" }).getNumberOfPages()).toBe(1);
    expect(criarRelatorioHePdf(anual, { ...opcoes, inicio: "2026-01", fim: "2026-12", tipo: "contador", formato: "anual" }).getNumberOfPages()).toBe(1);
    expect(criarPlanilhaHe(anual, "interno", 2026).SheetNames).toEqual(["Detalhado", "Totais por mês", "Anual - horas (decimal)", "Anual - valores (R$)"]);
    const contador = criarPlanilhaHe(mensal, "contador");
    expect(contador.SheetNames).toEqual(["Detalhado", "Totais por mês"]);
    expect(XLSX.utils.sheet_to_csv(contador.Sheets["Detalhado"])).not.toMatch(/R\$|Valor/);
    const vazio = montarRelatorioHe(dados, filtros({ inicio: "2025-01", fim: "2025-01" }));
    expect(() => criarRelatorioHePdf(vazio, { ...opcoes, tipo: "interno", formato: "mensal" })).toThrow(/Nenhuma hora extra/);
    expect(() => criarPlanilhaHe(vazio, "interno")).toThrow(/Nenhuma hora extra/);
    expect(nomeArquivoRelatorioHe("contador", "mensal", { inicio: "2026-11", fim: "2026-11" })).toBe("horas-extras-contador-2026-11");
    expect(nomeArquivoRelatorioHe("interno", "anual", { inicio: "2026-01", fim: "2026-12" })).toBe("horas-extras-interno-anual-2026");
  });
});
