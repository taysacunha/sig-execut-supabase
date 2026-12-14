import { describe, expect, it } from "vitest";
import { iniciosDoMes, lerRegrasInicio, motivoInicioBloqueado, proximoInicioPermitido } from "./feriasRegrasInicio";

const todas = lerRegrasInicio({ INICIO_SEGUNDA_FEIRA: "true", BLOQUEAR_SABADO: "true", BLOQUEAR_VESPERA_FERIADO: "true" });
const feriados = [
  { data: "2026-11-02", nome: "Finados", recorrente: true },
  { data: "2026-05-01", nome: "Dia do Trabalho", recorrente: true },
  { data: "2026-02-17", nome: "Terça de Carnaval", recorrente: false },
];
const diaSemana = (s: string) => new Date(`${s}T12:00:00`).getDay();

describe("regras de início das férias", () => {
  it("bloqueia início em domingo e em sábado", () => {
    expect(motivoInicioBloqueado("2027-08-01", todas, feriados)).toBe("início em domingo");
    expect(motivoInicioBloqueado("2027-05-01", todas, feriados)).toBe("início em sábado");
  });
  it("com a regra da segunda-feira, só a segunda é permitida", () => {
    expect(motivoInicioBloqueado("2027-03-16", todas, feriados)).toBe("início fora da segunda-feira");
    expect(motivoInicioBloqueado("2027-03-15", todas, feriados)).toBeNull();
  });
  it("bloqueia a véspera de feriado, inclusive recorrente de outro ano", () => {
    expect(motivoInicioBloqueado("2027-11-01", todas, feriados)).toBe("início na véspera do feriado Finados");
  });
  it("feriado não recorrente só vale no ano cadastrado", () => {
    expect(motivoInicioBloqueado("2026-02-16", todas, feriados)).toContain("véspera");
    expect(motivoInicioBloqueado("2027-02-15", todas, feriados)).toBeNull();
  });
  it("avança para a próxima segunda-feira permitida", () => {
    expect(proximoInicioPermitido("2027-08-01", todas, feriados)).toBe("2027-08-02");
    expect(proximoInicioPermitido("2027-05-01", todas, feriados)).toBe("2027-05-03");
    expect(proximoInicioPermitido("2027-11-01", todas, feriados)).toBe("2027-11-08");
    expect(proximoInicioPermitido("2027-03-15", todas, feriados)).toBe("2027-03-15");
  });
  it("as janelas do mês são só segundas-feiras permitidas", () => {
    for (let m = 1; m <= 12; m++) {
      const ini = iniciosDoMes(2027, m, todas, feriados);
      expect(ini.length).toBeGreaterThan(0);
      for (const d of ini) { expect(diaSemana(d)).toBe(1); expect(Number(d.slice(5, 7))).toBe(m); }
    }
    expect(iniciosDoMes(2027, 11, todas, feriados)).not.toContain("2027-11-01");
  });
  it("sem a regra da segunda, só pula sábado e véspera de feriado", () => {
    const r = lerRegrasInicio({ BLOQUEAR_SABADO: "true", BLOQUEAR_VESPERA_FERIADO: "true" });
    expect(motivoInicioBloqueado("2027-03-16", r, feriados)).toBeNull();
    expect(iniciosDoMes(2027, 5, r, feriados)[0]).toBe("2027-05-03");
  });
  it("regras desligadas mantêm os dias 1, 8, 16 e 23", () => {
    expect(iniciosDoMes(2027, 5, lerRegrasInicio({}), feriados)).toEqual(["2027-05-01", "2027-05-08", "2027-05-16", "2027-05-23"]);
  });
});
