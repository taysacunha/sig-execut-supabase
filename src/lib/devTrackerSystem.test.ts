import { describe, expect, it } from "vitest";
import { normalizeDevTrackerSystem } from "./devTrackerSystem";

describe("identificador do sistema no histórico dev", () => {
  it("aceita Despesas dos registros antigos como despesas", () => {
    expect(normalizeDevTrackerSystem("Despesas")).toBe("despesas");
  });
  it("normaliza espaços e caixa nas novas gravações", () => {
    expect(normalizeDevTrackerSystem(" DESPESAS ")).toBe("despesas");
  });
  it("mantém sistemas desconhecidos distintos dos válidos", () => {
    expect(normalizeDevTrackerSystem(" desconhecido ")).toBe("desconhecido");
  });
});