import { describe, expect, it } from "vitest";
import { avisoTipoApuracao, calcularApuracao, justificarApuracao, lerApuracao, novaApuracao, pendenciasLancamentoHoras } from "./escalaTrabalhoApuracao";

const rejane = () => ({ ...novaApuracao(), ponto: { manha: { ativo: true, entrada: "08:08", saida: "12:00" }, tarde: { ativo: true, entrada: "13:36", saida: "16:02" } } });
describe("Apuração de horas por ponto ou quantidade", () => {
  it("alerta quando o tipo escolhido contradiz o débito calculado pelo ponto", () => {
    expect(avisoTipoApuracao(rejane(), "credito")).toContain("O ponto indica horas devidas");
    expect(avisoTipoApuracao(rejane(), "debito")).toBeNull();
  });
  it("alerta quando o tipo escolhido contradiz o crédito calculado pelo ponto", () => {
    const valor = novaApuracao(); valor.ponto.manha = { ativo: true, entrada: "08:00", saida: "17:30" };
    expect(avisoTipoApuracao(valor, "debito")).toContain("O ponto indica horas extras");
    expect(avisoTipoApuracao(valor, "credito")).toBeNull();
  });
  it("permite escolher livremente o tipo ao informar a quantidade direta", () => {
    const valor = { ...rejane(), modo: "direto" as const, horas: "1", minutos: "42" };
    expect(avisoTipoApuracao(valor, "credito")).toBeNull();
    expect(avisoTipoApuracao(valor, "debito")).toBeNull();
  });
  it("Rejane trabalha 6h18 e deve somente 1h42 em uma jornada de 8h", () => {
    expect(calcularApuracao(rejane(), "credito")).toEqual({ total: 102, natureza: "debito", trabalhado: 378, jornada: 480 });
  });
  it("9h30 trabalhadas geram apenas 1h30 extras", () => {
    const valor = novaApuracao(); valor.ponto.manha = { ativo: true, entrada: "08:00", saida: "17:30" };
    expect(calcularApuracao(valor, "debito")).toMatchObject({ total: 90, natureza: "credito" });
  });
  it("jornada cumprida não cria crédito ou débito", () => {
    const valor = novaApuracao(); valor.ponto.manha = { ativo: true, entrada: "08:00", saida: "16:00" };
    expect(calcularApuracao(valor, "debito").total).toBe(0);
  });
  it("jornada zero permite lançar trabalho em dia sem expediente", () => {
    const valor = rejane(); valor.jornadaHoras = "0";
    expect(calcularApuracao(valor, "debito")).toMatchObject({ total: 378, natureza: "credito" });
  });
  it("quantidade direta usa apenas horas/minutos e o tipo escolhido, ignorando o ponto", () => {
    const valor = { ...rejane(), modo: "direto" as const, horas: "1", minutos: "42" };
    expect(calcularApuracao(valor, "credito")).toMatchObject({ total: 102, natureza: "credito", trabalhado: null });
    expect(calcularApuracao(valor, "debito").natureza).toBe("debito");
  });
  it("impede horários incompletos, jornada inválida e quantidade inválida", () => {
    expect(calcularApuracao(novaApuracao(), "debito").total).toBeNull();
    expect(calcularApuracao({ ...rejane(), jornadaMinutos: "60" }, "debito").total).toBeNull();
    expect(calcularApuracao({ ...rejane(), jornadaHoras: "" }, "debito").total).toBeNull();
    for (const minutos of ["60", "-1", "1.5", ""]) expect(calcularApuracao({ ...novaApuracao(), modo: "direto", horas: "1", minutos }, "credito").total).toBeNull();
  });
  it("reabre ponto e jornada gravados sem duplicar a apuração", () => {
    const valor = rejane(), texto = justificarApuracao("Conferido no ponto", valor);
    expect(lerApuracao(texto, 102)).toEqual({ valor: { ...valor, horas: "1", minutos: "42" }, texto: "Conferido no ponto" });
    expect(justificarApuracao(texto, valor)).toBe(texto);
  });
  it("lançamento antigo mantém o total original sem recalculá-lo ao abrir a edição", () => {
    const lido = lerApuracao("Falta\nPonto — Manhã: 08:00–12:00", 240);
    expect(lido.valor).toMatchObject({ modo: "direto", horas: "4", minutos: "0" });
    expect(calcularApuracao(lido.valor, "debito").total).toBe(240);
  });
  it("inicia horas e minutos com 0 visível e aceita apenas 40 minutos sem apagar o zero", () => {
    const inicial = novaApuracao();
    expect(inicial.horas).toBe("0");
    expect(inicial.minutos).toBe("0");
    expect(calcularApuracao({ ...inicial, modo: "direto", minutos: "40" }, "debito")).toMatchObject({ total: 40, natureza: "debito" });
  });
  it("alerta explicitamente quando Horas ou Minutos ficam vazios no modo direto", () => {
    const base = { ids: ["c1"], dia: "2026-12-21", tipoDireto: "debito" as const, justificativa: "Atraso na entrada" };
    expect(pendenciasLancamentoHoras({ ...base, apuracao: { ...novaApuracao(), modo: "direto", horas: "", minutos: "40" } }))
      .toContain("Preencha o campo de Horas (informe 0 se for apenas minutos).");
    expect(pendenciasLancamentoHoras({ ...base, apuracao: { ...novaApuracao(), modo: "direto", horas: "1", minutos: "" } }))
      .toContain("Preencha o campo de Minutos (informe 0 se forem apenas horas cheias).");
    expect(pendenciasLancamentoHoras({ ...base, apuracao: { ...novaApuracao(), modo: "direto", horas: "0", minutos: "40" } })).toEqual([]);
  });
  it("lista todas as pendências obrigatórias antes de liberar a confirmação", () => {
    const faltas = pendenciasLancamentoHoras({ ids: [], dia: "", apuracao: { ...novaApuracao(), modo: "direto", horas: "0", minutos: "0" }, tipoDireto: "debito", justificativa: "ok" });
    expect(faltas).toHaveLength(4);
    expect(faltas.some(f => f.includes("colaborador ou grupo"))).toBe(true);
    expect(faltas.some(f => f.includes("data"))).toBe(true);
    expect(faltas.some(f => f.includes("maior que zero"))).toBe(true);
    expect(faltas.some(f => f.includes("justificativa"))).toBe(true);
  });
});