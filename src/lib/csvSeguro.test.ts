import { describe, expect, it } from "vitest";
import { neutralizarFormulaCsv } from "./csvSeguro";

describe("neutralizarFormulaCsv", () => {
  it("neutraliza textos que começam com caracteres de fórmula", () => {
    expect(neutralizarFormulaCsv("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(neutralizarFormulaCsv("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(neutralizarFormulaCsv("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizarFormulaCsv("-2+3")).toBe("'-2+3");
    expect(neutralizarFormulaCsv("  =1+1")).toBe("'  =1+1");
    expect(neutralizarFormulaCsv("\t=1+1")).toBe("'\t=1+1");
  });

  it("mantém textos comuns e números", () => {
    expect(neutralizarFormulaCsv("Aluguel de novembro")).toBe("Aluguel de novembro");
    expect(neutralizarFormulaCsv("-12,50")).toBe("-12,50");
    expect(neutralizarFormulaCsv("1500,00")).toBe("1500,00");
    expect(neutralizarFormulaCsv(null)).toBe("");
  });
});
