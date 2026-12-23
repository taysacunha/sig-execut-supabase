import { describe, expect, it } from "vitest";
import { diasComPendencia, distribuirBaixa, gruposPorQuantidade, pendenciasDoDia, resumoHoras } from "./escalaTrabalhoBaixas";
import type { BaixaHoras, HoraLancada, QuitacaoHe } from "./escalaTrabalhoHoras";
const h = (id: string, dia: string, minutos: number, natureza = "credito") => ({ id, dia, minutos, natureza, status: "ativo", colaborador_id: "c1", created_at: `${dia}T12:00:00Z` } as HoraLancada);
const sabado = h("h1", "2026-12-05", 180); const extra = h("h2", "2026-12-11", 120);
const b = (origem_id: string, minutos: number, data: Partial<BaixaHoras> = {}) => ({ id: "b1", origem_id, minutos, status: "ativo", tipo: "compensacao", ...data } as BaixaHoras);
describe("totais com origens individuais preservadas", () => {
  it("soma 3h de 05/12 e 2h de 11/12 sem fundir as origens", () => {
    expect(resumoHoras([sabado, extra], [])).toMatchObject({ credito: 300, creditoLancado: 300 });
    expect(distribuirBaixa([extra, sabado], [], "credito", "2026-12-12", 300).partes.map(p => [p.origem.id, p.minutos])).toEqual([["h1", 180], ["h2", 120]]);
  });
  it("20h extras e 16h devidas mostram líquido de 4h sem baixar nada", () => {
    expect(resumoHoras([h("c", "2026-12-05", 1200), h("d", "2026-12-11", 960, "debito")], [])).toMatchObject({ credito: 1200, debito: 960, liquido: 240 });
  });
  it("baixa parcial mantém quantidade original e restante por dia", () => {
    expect(resumoHoras([sabado, extra], [b("h1", 60)])).toMatchObject({ credito: 240, creditoLancado: 300 });
    expect(distribuirBaixa([sabado, extra], [b("h1", 60)], "credito", "2026-12-12", 180).partes.map(p => [p.origem.id, p.minutos])).toEqual([["h1", 120], ["h2", 60]]);
  });
  it("baixa individual nunca consome a outra origem", () => {
    const r = distribuirBaixa([sabado, extra], [], "credito", "2026-12-12", 240, sabado);
    expect(r.partes.map(p => p.origem.id)).toEqual(["h1"]); expect(r.falta).toBe(60);
  });
  it("não usa lançamento futuro nem estornado", () => {
    expect(distribuirBaixa([sabado, extra], [], "credito", "2026-12-05", 300).falta).toBe(120);
    expect(resumoHoras([{ ...sabado, status: "estornado" }, extra], []).credito).toBe(120);
  });
  it("separa pagamento pendente do pago, sem permitir reutilizar nenhum", () => {
    const baixas = [b("h1", 60, { tipo: "pagamento_he", quitacao_id: "q1" }), b("h2", 120, { tipo: "pagamento_he", quitacao_id: "q2" })];
    const q = [{ id: "q1", status: "pendente" }, { id: "q2", status: "pago" }] as QuitacaoHe[];
    expect(resumoHoras([sabado, extra], baixas, q)).toMatchObject({ credito: 120, reservado: 60, pago: 120 });
  });
  it("estorno de baixa devolve minutos e mantém o total lançado", () => {
    expect(resumoHoras([sabado, extra], [b("h1", 60, { status: "estornado" })])).toMatchObject({ credito: 300, creditoLancado: 300 });
  });
  it("abatimento de 16h consome 16h de cada lado, preservando 4h extras", () => {
    const credito = h("c", "2026-12-05", 1200); const debito = h("d", "2026-12-11", 960, "debito");
    const baixas = [b("c", 960), b("d", 960)];
    expect(resumoHoras([credito, debito], baixas)).toMatchObject({ credito: 240, debito: 0, liquido: 240 });
  });
});

describe("quitação em lote dos débitos de um dia", () => {
  const d = (id: string, colaborador: string, dia: string, minutos: number, extra: Partial<HoraLancada> = {}) => ({ ...h(id, dia, minutos, "debito"), colaborador_id: colaborador, ...extra } as HoraLancada);
  const horas = [d("a1", "ana", "2026-12-14", 60), d("a2", "ana", "2026-12-14", 30), d("a0", "ana", "2026-12-10", 120), d("b1", "bia", "2026-12-14", 40),
    d("c1", "caio", "2026-12-14", 60), d("e1", "eva", "2026-12-14", 60, { status: "estornado" }), { ...d("f1", "fabio", "2026-12-14", 60), natureza: "credito" } as HoraLancada];
  it("lista só os débitos do dia escolhido, somando os lançamentos da mesma pessoa e sem tocar em dias anteriores", () => {
    const r = pendenciasDoDia(horas, [], "2026-12-14");
    expect(r.map(p => [p.colaborador, p.minutos])).toEqual([["ana", 90], ["bia", 40], ["caio", 60]]);
    expect(r[0].origens.map(o => o.origem.id)).toEqual(["a1", "a2"]);
  });
  it("desconta o que já foi baixado e omite quem já está zerado", () => {
    const r = pendenciasDoDia(horas, [b("a1", 60), b("b1", 40), b("c1", 15, { id: "b3" })], "2026-12-14");
    expect(r.map(p => [p.colaborador, p.minutos])).toEqual([["ana", 30], ["caio", 45]]);
  });
  it("horas diferentes entre os selecionados formam mais de um grupo; iguais formam um só", () => {
    expect(gruposPorQuantidade(pendenciasDoDia(horas, [], "2026-12-14"))).toEqual([{ minutos: 90, colaboradores: ["ana"] }, { minutos: 60, colaboradores: ["caio"] }, { minutos: 40, colaboradores: ["bia"] }]);
    expect(gruposPorQuantidade([{ colaborador: "ana", minutos: 60 }, { colaborador: "caio", minutos: 60 }])).toHaveLength(1);
  });
  it("oferece apenas os dias que ainda têm débito em aberto", () => {
    expect(diasComPendencia(horas, [b("a0", 120)])).toEqual([{ dia: "2026-12-14", colaboradores: 3 }]);
  });
});
