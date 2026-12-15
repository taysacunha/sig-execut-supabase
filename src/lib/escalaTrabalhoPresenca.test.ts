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

import { calcularPonto, descreverPonto, juntarPonto, pontoVazio, type PontoDia } from "./escalaTrabalhoPresenca";
const dia = (manha: Partial<PontoDia["manha"]>, tarde?: Partial<PontoDia["tarde"]>): PontoDia => {
  const p = pontoVazio();
  return { manha: { ...p.manha, ...manha }, tarde: tarde ? { ...p.tarde, ativo: true, ...tarde } : p.tarde };
};
describe("Lançamento pelo ponto (previsto × registrado)", () => {
  it("previsto 9h–12h e ponto 10h30–12h: deve 1h30", () => expect(calcularPonto(dia({ previstoEntrada: "09:00", previstoSaida: "12:00", pontoEntrada: "10:30", pontoSaida: "12:00" }))).toEqual({ previsto: 180, registrado: 90, diferenca: -90 }));
  it("ponto 08:02–11:58 sem expediente previsto: 3h56 de crédito", () => expect(calcularPonto(dia({ pontoEntrada: "08:02", pontoSaida: "11:58" }))?.diferenca).toBe(236));
  it("sem registro no ponto: deve todo o previsto", () => expect(calcularPonto(dia({ previstoEntrada: "08:00", previstoSaida: "12:00" }))?.diferenca).toBe(-240));
  it("saída antecipada à tarde: previsto 13h–18h, ponto 13h–16h = 2h a menos", () => expect(calcularPonto(dia({ ativo: false }, { previstoEntrada: "13:00", previstoSaida: "18:00", pontoEntrada: "13:00", pontoSaida: "16:00" }))?.diferenca).toBe(-120));
  it("soma manhã e tarde e desconta o previsto", () => expect(calcularPonto(dia({ previstoEntrada: "08:00", previstoSaida: "12:00", pontoEntrada: "08:00", pontoSaida: "12:00" }, { previstoEntrada: "13:00", previstoSaida: "18:00", pontoEntrada: "13:00", pontoSaida: "19:30" }))).toEqual({ previsto: 540, registrado: 630, diferenca: 90 }));
  it("não calcula com turno em branco, par incompleto, saída antes da entrada ou turnos sobrepostos", () => {
    expect(calcularPonto(pontoVazio())).toBeNull();
    expect(calcularPonto(dia({ pontoEntrada: "08:00" }))).toBeNull();
    expect(calcularPonto(dia({ pontoEntrada: "12:00", pontoSaida: "08:00" }))).toBeNull();
    expect(calcularPonto(dia({ pontoEntrada: "08:00", pontoSaida: "14:00" }, { pontoEntrada: "13:00", pontoSaida: "18:00" }))).toBeNull();
  });
  it("registra os horários no histórico e não os duplica ao corrigir", () => {
    const texto = descreverPonto(dia({ previstoEntrada: "09:00", previstoSaida: "12:00", pontoEntrada: "10:30", pontoSaida: "12:00" }));
    expect(texto).toBe("Manhã: previsto 09:00–12:00, ponto 10:30–12:00");
    expect(juntarPonto(juntarPonto("Atraso", texto), "Manhã: previsto 09:00–12:00, sem registro no ponto")).toBe("Atraso\nPonto — Manhã: previsto 09:00–12:00, sem registro no ponto");
  });
});
