import { describe, expect, it } from "vitest";
import { diasQuitacaoValidos, limiteQuitacao, podeQuitarPeriodo } from "./quitacaoPeriodo";

describe("quitação pelo usuário", () => {
  it("libera período parcial com um dia de saldo", () => {
    expect(podeQuitarPeriodo({ status: "parcial", saldo: 1 })).toBe(true);
    expect(limiteQuitacao([{ saldo: 1 }])).toBe(1);
  });
  it("não libera período quitado ou sem saldo", () => {
    expect(podeQuitarPeriodo({ status: "quitado", saldo: 0 })).toBe(false);
    expect(podeQuitarPeriodo({ status: "parcial", saldo: 0 })).toBe(false);
  });
  it("mantém pendente, vencido e a vencer disponíveis", () => {
    for (const status of ["pendente", "vencido", "a_vencer"] as const) {
      expect(podeQuitarPeriodo({ status, saldo: 30 })).toBe(true);
    }
  });
  it("não permite confirmar mais dias que o saldo nem frações", () => {
    expect(diasQuitacaoValidos(1, 1)).toBe(true);
    for (const dias of [0, 2, 0.5, NaN]) expect(diasQuitacaoValidos(dias, 1)).toBe(false);
  });
  it("usa o menor saldo em lote para não exceder nenhum período", () => {
    expect(limiteQuitacao([{ saldo: 30 }, { saldo: 1 }, { saldo: 15 }])).toBe(1);
    expect(limiteQuitacao([])).toBe(0);
  });
});