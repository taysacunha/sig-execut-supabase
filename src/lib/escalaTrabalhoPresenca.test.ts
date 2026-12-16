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

import { calcularPonto, descreverPonto, juntarPonto, lerPonto, pontoVazio, type PontoDia } from "./escalaTrabalhoPresenca";
const dia = (manha: Partial<PontoDia["manha"]>, tarde?: Partial<PontoDia["tarde"]>): PontoDia => {
  const p = pontoVazio();
  return { manha: { ...p.manha, ...manha }, tarde: tarde ? { ...p.tarde, ativo: true, ...tarde } : p.tarde };
};
describe("Lançamento por horário de entrada e saída", () => {
  it("manhã 10h30–12h: 1h30", () => expect(calcularPonto(dia({ entrada: "10:30", saida: "12:00" }))).toBe(90));
  it("manhã 08:02–11:58: 3h56, sem arredondar", () => expect(calcularPonto(dia({ entrada: "08:02", saida: "11:58" }))).toBe(236));
  it("somente tarde 16h–18h: 2h", () => expect(calcularPonto(dia({ ativo: false }, { entrada: "16:00", saida: "18:00" }))).toBe(120));
  it("soma manhã e tarde", () => expect(calcularPonto(dia({ entrada: "08:00", saida: "12:00" }, { entrada: "13:00", saida: "19:30" }))).toBe(630));
  it("não calcula com turno em branco, par incompleto, saída antes da entrada ou turnos sobrepostos", () => {
    expect(calcularPonto(pontoVazio())).toBeNull();
    expect(calcularPonto(dia({ entrada: "08:00" }))).toBeNull();
    expect(calcularPonto(dia({ entrada: "12:00", saida: "08:00" }))).toBeNull();
    expect(calcularPonto(dia({ entrada: "08:00", saida: "14:00" }, { entrada: "13:00", saida: "18:00" }))).toBeNull();
    expect(calcularPonto(dia({ ativo: false }))).toBeNull();
  });
  it("horário ausente não quebra a tela: apenas não calcula", () => expect(calcularPonto({ manha: { ativo: true }, tarde: { ativo: true } } as unknown as PontoDia)).toBeNull());
  it("registra os horários no histórico e não os duplica ao corrigir", () => {
    const texto = descreverPonto(dia({ entrada: "10:30", saida: "12:00" }));
    expect(texto).toBe("Manhã: 10:30–12:00");
    expect(juntarPonto(juntarPonto("Atraso", texto), "Manhã: 09:00–12:00")).toBe("Atraso\nPonto — Manhã: 09:00–12:00");
  });
  it("a edição abre com os horários que foram lançados", () => {
    const lido = lerPonto("Chegou atrasado\nPonto — Manhã: 10:30–12:00 • Tarde: 13:00–18:00");
    expect(lido.texto).toBe("Chegou atrasado");
    expect(lido.ponto).toEqual({ manha: { ativo: true, entrada: "10:30", saida: "12:00" }, tarde: { ativo: true, entrada: "13:00", saida: "18:00" } });
    expect(calcularPonto(lido.ponto!)).toBe(390);
  });
  it("lançamento antigo sem horários mantém o texto e não inventa horário", () => {
    expect(lerPonto("Falta do dia 14")).toEqual({ texto: "Falta do dia 14", ponto: null });
    const antigo = "Atraso\nPonto — Manhã: previsto 09:00–12:00, ponto 10:30–12:00";
    expect(lerPonto(antigo)).toEqual({ texto: antigo, ponto: null });
  });
});
