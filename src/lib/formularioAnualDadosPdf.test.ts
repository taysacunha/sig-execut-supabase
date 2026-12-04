import { describe, expect, it } from "vitest";
import { criarFormularioDadosPdf, type FormularioDadosPreenchidos } from "./formularioAnualDadosPdf";

const formulario: FormularioDadosPreenchidos = {
  ano_referencia: 2027,
  periodo1_mes: 6, periodo2_mes: 8, periodo3_mes: null,
  periodo1_data: "2027-06-03", periodo_preferencia: 1,
  data_inicio_preferencia: "2027-06-03", modo_periodo: "15_15",
  vender_dias: true, dias_vender: 10, observacao: "Observação de conferência.",
  status: "pendente", colaborador: { nome: "Colaborador de teste", setor_titular: { nome: "RH" } },
};

describe("PDF de dados preenchidos", () => {
  it("exporta somente o ano selecionado, sem alterar os dados cadastrados", () => {
    const registros = [formulario, ...Array.from({ length: 100 }, () => ({ ...formulario, ano_referencia: 2026 }))];
    const antes = structuredClone(registros);
    expect(criarFormularioDadosPdf(registros, 2027, "Todos").getNumberOfPages()).toBe(1);
    expect(registros).toEqual(antes);
  });

  it("recusa relatório vazio ou de outro ano", () => {
    expect(() => criarFormularioDadosPdf([], 2027, "Todos")).toThrow();
    expect(() => criarFormularioDadosPdf([formulario], 2026, "Todos")).toThrow();
  });

  it("pagina todos os 42 formulários em A4 paisagem", () => {
    const pdf = criarFormularioDadosPdf(Array.from({ length: 42 }, () => formulario), 2027, "Todos");
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(pdf.internal.pageSize.getWidth()).toBeGreaterThan(pdf.internal.pageSize.getHeight());
    expect(new Uint8Array(pdf.output("arraybuffer")).length).toBeGreaterThan(1000);
  });
});