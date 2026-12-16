import { describe, it, expect } from "vitest";
import { sugestoesCadastro } from "./feriasSugestoesCadastro";
import { mesesSeguidos, semParEspacado, descricaoMesesSeguidos } from "./feriasMesesSeguidos";

const regras = { segunda: true, sabado: true, vespera: true };
const sobrepoe = (a: { inicio: string; fim: string }, b: { inicio: string; fim: string }) => a.inicio <= b.fim && a.fim >= b.inicio;

describe("meses seguidos", () => {
  it("mesmo mês e meses vizinhos contam; com um mês de intervalo, não", () => {
    expect(mesesSeguidos("2027-10-05", "2027-11-23")).toBe(true);
    expect(mesesSeguidos("2027-06-07", "2027-07-05")).toBe(true);
    expect(mesesSeguidos("2027-12-06", "2028-01-10")).toBe(true);
    expect(mesesSeguidos("2027-08-02", "2027-10-04")).toBe(false);
    expect(mesesSeguidos("2027-09-27", "2027-11-01")).toBe(true); // termina em 11/10: só 20 dias de intervalo
    expect(mesesSeguidos("2027-09-13", "2027-11-01")).toBe(false);
    expect(mesesSeguidos("2027-08-02", "")).toBe(false);
  });
  it("descreve os meses em ordem", () => expect(descricaoMesesSeguidos("2027-11-08", "2027-10-04")).toContain("outubro e novembro"));
  it("formulário: avisa só quando nenhum par de meses é espaçado", () => {
    expect(semParEspacado([6, 7])).toBe(true);
    expect(semParEspacado([7, 10, 11])).toBe(false);
    expect(semParEspacado([8])).toBe(false);
  });
});

describe("datas sugeridas no cadastro manual", () => {
  const colega = { inicio: "2027-07-05", fim: "2027-07-19" };
  const base = { ocupados: [colega], admissao: "2020-01-10", regras, feriados: [{ data: "2027-09-07", nome: "Independência" }] };

  it("mudar de agosto para julho com colega de férias: sugere datas livres, em segunda-feira, antes do 2º período", () => {
    const [g] = sugestoesCadastro({ ...base, q1: { inicio: "2027-07-12", fim: "2027-07-26" }, q2: { inicio: "2027-10-04", fim: "2027-10-18" } });
    expect(g.periodo).toBe(1);
    expect(g.motivo).toBe("conflito");
    expect(g.opcoes.length).toBeGreaterThan(0);
    for (const o of g.opcoes) {
      expect(sobrepoe(o, colega)).toBe(false);
      expect(new Date(o.inicio + "T12:00:00").getDay()).toBe(1);
      expect(o.inicio).not.toBe("2027-09-06"); // véspera de feriado
      expect(o.fim < "2027-10-04").toBe(true);
      expect(mesesSeguidos(o.inicio, "2027-10-04")).toBe(false);
      expect([1, 12]).not.toContain(Number(o.inicio.slice(5, 7)));
    }
  });

  it("períodos em outubro e novembro sem conflito: sugere afastar um deles", () => {
    const gs = sugestoesCadastro({ ...base, q1: { inicio: "2027-10-04", fim: "2027-10-18" }, q2: { inicio: "2027-11-08", fim: "2027-11-22" } });
    expect(gs.map((g) => [g.periodo, g.motivo])).toEqual([[1, "meses_seguidos"], [2, "meses_seguidos"]]);
    for (const o of gs[0].opcoes) expect(mesesSeguidos(o.inicio, "2027-11-08")).toBe(false);
    expect(gs[0].opcoes.length).toBeGreaterThan(0);
  });

  it("período já enviado ao contador não recebe sugestão; sem problema, nenhuma sugestão", () => {
    const gs = sugestoesCadastro({ ...base, bloqueado1: true, q1: { inicio: "2027-07-12", fim: "2027-07-26" }, q2: { inicio: "2027-10-04", fim: "2027-10-18" } });
    expect(gs).toHaveLength(0);
    expect(sugestoesCadastro({ ...base, q1: { inicio: "2027-03-01", fim: "2027-03-15" }, q2: { inicio: "2027-10-04", fim: "2027-10-18" } })).toHaveLength(0);
  });
});
