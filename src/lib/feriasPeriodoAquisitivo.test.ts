import { describe, it, expect } from "vitest";
import { diasFeriasNovas, periodoAquisitivoDevido, usoPorColaborador } from "./feriasPeriodoAquisitivo";

describe("período aquisitivo das férias geradas", () => {
  it("usa o período já completo, com fim exclusivo", () => {
    expect(periodoAquisitivoDevido("2026-05-12", "2027-07-05", 30)).toEqual({ inicio: "2026-05-12", fim: "2027-05-12" });
    expect(periodoAquisitivoDevido("2010-12-01", "2027-06-01", 30)).toEqual({ inicio: "2025-12-01", fim: "2026-12-01" });
  });
  it("pula o período já quitado por férias anteriores", () => {
    expect(periodoAquisitivoDevido("2022-03-25", "2027-03-01", 30, { "2025-03-25": 30 })).toEqual({ inicio: "2026-03-25", fim: "2027-03-25" });
  });
  it("dia antecipado deixa o período sem saldo para 30 dias: fica para escolha manual", () => {
    expect(periodoAquisitivoDevido("2026-06-23", "2027-07-05", 30, { "2026-06-23": 1 })).toBeNull();
    expect(periodoAquisitivoDevido("2026-06-23", "2027-07-05", 29, { "2026-06-23": 1 })).toEqual({ inicio: "2026-06-23", fim: "2027-06-23" });
  });
  it("sem admissão ou com férias antes da admissão não identifica período", () => {
    expect(periodoAquisitivoDevido(null, "2027-07-05", 30)).toBeNull();
    expect(periodoAquisitivoDevido("2027-08-01", "2027-07-05", 30)).toBeNull();
  });
  it("soma férias, venda, quitação e antecipação por período, ignorando canceladas e substituídas", () => {
    const base = { colaborador_id: "ana", quinzena1_inicio: "2026-03-02", quinzena1_fim: "2026-03-16", quinzena2_inicio: "2026-10-05", quinzena2_fim: "2026-10-19", periodo_aquisitivo_inicio: "2025-03-25" };
    const uso = usoPorColaborador({
      ferias: [
        { ...base, id: "f1", status: "concluida", dias_vendidos: 10 },
        { ...base, id: "f2", status: "cancelada" },
        { ...base, id: "f3", status: "aprovada", periodo_aquisitivo_inicio: "2026-03-25" },
      ],
      quitados: [{ colaborador_id: "ana", periodo_inicio: "2024-03-25", dias_quitados: 30 }],
      antecipacoes: [{ colaborador_id: "bia", periodo_inicio: "2026-06-23", dias: 1, status: "ativo" }, { colaborador_id: "bia", periodo_inicio: "2026-06-23", dias: 5, status: "estornado" }],
    }, ["f3"]);
    expect(uso).toEqual({ ana: { "2025-03-25": 30, "2024-03-25": 30 }, bia: { "2026-06-23": 1 } });
  });
  it("férias novas contam 30 dias em 15 + 15 e em período único", () => {
    expect(diasFeriasNovas({ quinzena1_inicio: "2027-07-05", quinzena1_fim: "2027-07-19", quinzena2_inicio: "2027-10-25", quinzena2_fim: "2027-11-08" })).toBe(30);
    expect(diasFeriasNovas({ quinzena1_inicio: "2027-05-03", quinzena1_fim: "2027-06-01", quinzena2_inicio: "", quinzena2_fim: "", periodo_unico: true })).toBe(30);
  });
});
