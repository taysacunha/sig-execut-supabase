import { describe, expect, it } from "vitest";
import { getGozoIntervals } from "@/components/ferias/calendario/GanttFeriasView";
import { diasGozoSeparados } from "./feriasGozoProgramado";
import { camposPeriodoUnico, fimPeriodoUnico, validarPeriodoUnico, vendaADescontar } from "./feriasPeriodoUnico";

const base = { inicio: "2027-10-04", excecao: false, justificativa: "", vende: true, diasVendidos: 10, gozoInterno: null };
const interno = (data_inicio: string, data_fim: string, dias: number) => ({ id: data_inicio, data_inicio, data_fim, dias, referencia_periodo: 1, tipo: "gozo_diferente" as const });

describe("30 dias direto", () => {
  it("término automático: 30 dias sem venda, 20 com 10 vendidos", () => {
    expect(fimPeriodoUnico("2027-10-04", 0)).toBe("2027-11-02");
    expect(fimPeriodoUnico("2027-10-04", 10)).toBe("2027-10-23");
    expect(fimPeriodoUnico("", 10)).toBe("");
  });

  it("Padrão: salva a venda no 1º período, sem exceção nem justificativa", () => {
    expect(validarPeriodoUnico(base)).toBeNull();
    expect(camposPeriodoUnico(base)).toMatchObject({
      periodo_unico: true, is_excecao: false, excecao_motivo: null, excecao_justificativa: null,
      quinzena1_fim: "2027-10-23", quinzena2_inicio: null, vender_dias: true, dias_vendidos: 10, quinzena_venda: 1, dias_vendidos_q1: 10, dias_vendidos_q2: 0,
      gozo_flexivel: false,
    });
  });

  it("Exceção: exige justificativa e guarda as datas internas sem mudar as do contador", () => {
    const exc = { ...base, excecao: true, gozoInterno: [interno("2027-11-08", "2027-11-17", 10), interno("2027-10-04", "2027-10-13", 10)] };
    expect(validarPeriodoUnico(exc)).toContain("justificativa");
    const ok = { ...exc, justificativa: "A interesse da Diretoria" };
    expect(validarPeriodoUnico(ok)).toBeNull();
    expect(camposPeriodoUnico(ok)).toMatchObject({
      is_excecao: true, excecao_motivo: "periodo_unico_30", quinzena1_fim: "2027-10-23", dias_vendidos: 10,
      gozo_flexivel: true, gozo_diferente: true, gozo_quinzena1_inicio: "2027-10-04", gozo_quinzena1_fim: "2027-11-17",
    });
  });

  it("sem venda continua com 30 dias", () => {
    expect(camposPeriodoUnico({ ...base, vende: false })).toMatchObject({ quinzena1_fim: "2027-11-02", vender_dias: false, dias_vendidos: null, quinzena_venda: null });
  });

  it("não salva calado: avisa venda sem quantidade, data vazia, excesso e sobreposição", () => {
    const exc = { ...base, excecao: true, justificativa: "A interesse da Diretoria" };
    expect(validarPeriodoUnico({ ...base, diasVendidos: 0 })).toContain("de 1 a 10");
    expect(validarPeriodoUnico({ ...exc, gozoInterno: [interno("", "", 20)] })).toContain("data de início");
    expect(validarPeriodoUnico({ ...exc, gozoInterno: [interno("2027-10-04", "2027-11-02", 30)] })).toContain("30 dias");
    expect(validarPeriodoUnico({ ...exc, gozoInterno: [interno("2027-10-04", "2027-10-13", 10), interno("2027-10-13", "2027-10-22", 10)] })).toContain("sobrepõem");
  });

  it("os vendidos não são descontados duas vezes no contador, no calendário e no saldo", () => {
    const f = { ...camposPeriodoUnico(base), id: "1", colaborador_id: "1", status: "aprovada", origem: "manual" };
    expect(vendaADescontar(f, 10)).toBe(0);
    expect(vendaADescontar({ periodo_unico: false }, 10)).toBe(10);
    expect(getGozoIntervals(f as unknown as Parameters<typeof getGozoIntervals>[0])).toMatchObject([{ diasGozados: 20, diasVendidos: 10 }]);
    expect(diasGozoSeparados(f, [], "2026-12-29")).toEqual({ gozados: 0, programados: 20 });
  });
});
