import { describe, it, expect } from "vitest";
import { calcularTurnos } from "./escalaTrabalhoPresenca";
import { sugestaoDePresenca } from "./escalaTrabalhoHoras";
describe("Presença por horários reais", () => {
  it("08:02–11:58 soma 3h56, sem arredondamento", () => expect(calcularTurnos([{ turno: "manha", entrada: "08:02", saida: "11:58" }])).toBe(236));
  it("10:30–12:00 soma 1h30 mesmo que previsto 9–12", () => expect(calcularTurnos([{ turno: "manha", entrada: "10:30", saida: "12:00" }])).toBe(90));
  it("soma manhã e tarde sem intervalo", () => expect(calcularTurnos([{ turno: "manha", entrada: "08:02", saida: "11:58" }, { turno: "tarde", entrada: "14:00", saida: "16:00" }])).toBe(356));
  it("rejeita turnos sobrepostos", () => expect(calcularTurnos([{ turno: "manha", entrada: "08:02", saida: "14:00" }, { turno: "tarde", entrada: "13:00", saida: "16:00" }])).toBeNull());
  it("rejeita saída anterior e horário inválido", () => { expect(calcularTurnos([{ turno: "manha", entrada: "12:00", saida: "10:30" }])).toBeNull(); expect(calcularTurnos([{ turno: "manha", entrada: "25:00", saida: "26:00" }])).toBeNull(); });
  it("10h de dívida e 4h trabalhadas deixam 6h", () => expect(sugestaoDePresenca(600, 240)).toMatchObject({ compensar: 240, extra: 0, debitoRestante: 360 }));
  it("sem dívida todas as horas viram crédito", () => expect(sugestaoDePresenca(0, 236)).toMatchObject({ compensar: 0, extra: 236 }));
  it("quita dívida e gera só sobra", () => expect(sugestaoDePresenca(120, 236)).toMatchObject({ compensar: 120, extra: 116, debitoRestante: 0 }));
});
