import { describe, expect, it } from "vitest";
import { diasGozoSeparados, statusSaldoZerado } from "./feriasGozoProgramado";

const alice = { quinzena1_inicio: "2027-07-05", quinzena1_fim: "2027-07-19", quinzena2_inicio: "2027-09-16", quinzena2_fim: "2027-09-30" };

describe("dias gozados × programados", () => {
  it("férias de 2027 vistas em dezembro de 2026 são 30 dias programados, nenhum gozado", () => {
    const r = diasGozoSeparados(alice, [], "2026-12-22");
    expect(r).toEqual({ gozados: 0, programados: 30 });
    expect(statusSaldoZerado(r.programados)).toBe("programado");
  });
  it("depois que o primeiro período começa, 15 gozados e 15 programados", () => {
    expect(diasGozoSeparados(alice, [], "2027-07-05")).toEqual({ gozados: 15, programados: 15 });
  });
  it("só vira quitado quando o último período começou", () => {
    const r = diasGozoSeparados(alice, [], "2027-09-16");
    expect(r).toEqual({ gozados: 30, programados: 0 });
    expect(statusSaldoZerado(r.programados)).toBe("quitado");
  });
  it("venda no segundo período futuro: 15 gozados e só 5 programados", () => {
    const f = { ...alice, dias_vendidos: 10, dias_vendidos_q1: 0, dias_vendidos_q2: 10 };
    expect(diasGozoSeparados(f, [], "2027-08-01")).toEqual({ gozados: 15, programados: 5 });
  });
  it("gozo real registrado em partes usa as datas e os dias de cada parte", () => {
    const partes = [
      { tipo: "gozo_diferente", dias: 10, data_inicio: "2026-11-02", data_fim: "2026-11-11" },
      { tipo: "gozo_diferente", dias: 20, data_inicio: "2027-02-01", data_fim: "2027-02-20" },
      { tipo: "venda", dias: 10, data_inicio: "2027-02-01", data_fim: "2027-02-10" },
    ];
    expect(diasGozoSeparados(alice, partes, "2026-12-22")).toEqual({ gozados: 10, programados: 20 });
  });
});
