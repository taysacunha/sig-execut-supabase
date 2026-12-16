import { describe, it, expect, vi, beforeEach } from "vitest";

const db: Record<string, any[]> = {};
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: any = {
      select: () => q, eq: () => q, gte: () => q, lte: () => q, in: () => q,
      then: (r: any) => r({ data: db[table] || [], error: null }),
    };
    return q;
  };
  return { supabase: { from: (t: string) => chain(t) } };
});

import { generateVacations, recheckVacationConflicts } from "./vacationGenerator";
import { sugerirResolucoes, aplicarJanela } from "./feriasConflitoSugestoes";
import { mesesSeguidos } from "./feriasMesesSeguidos";

const setor = { id: "s1", nome: "Financeiro" };
const colab = (id: string) => ({ id, nome: id, familiar_id: null, setor_titular_id: "s1", data_admissao: "2020-01-10", setor_titular: setor });
const ferias = (id: string, i1: string, f1: string, i2: string, f2: string) => ({
  id: "f" + id, colaborador_id: id, quinzena1_inicio: i1, quinzena1_fim: f1, quinzena2_inicio: i2, quinzena2_fim: f2,
  status: "aprovada", origem: "manual", colaborador: { id, nome: id, setor_titular_id: "s1" },
});
const ivone = (extra: any = {}) => ({
  colaborador_id: "ivone", status: "pendente", periodo1_mes: 2, periodo2_mes: 5, periodo3_mes: 10,
  periodo_preferencia: 3, modo_periodo: "15_15", vender_dias: false, dias_vender: 0,
  data_inicio_preferencia: null, data_inicio_q2_preferencia: null, colaborador: colab("ivone"), ...extra,
});
const mes = (d: string) => Number(d.slice(5, 7));

beforeEach(() => {
  db.ferias_configuracoes = []; db.ferias_colaborador_setores_substitutos = []; db.ferias_ferias = [];
});

describe("gerador com 3 meses e preferência", () => {
  it("usa o mês preferido quando livre, em ordem cronológica", async () => {
    db.ferias_formulario_anual = [ivone()];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([mes(v.quinzena1_inicio), mes(v.quinzena2_inicio)]).toEqual([2, 10]);
    expect(v.preferencia_atendida).toBe(true);
  });

  it("2º período tenta Maio quando Fevereiro está ocupado", async () => {
    db.ferias_formulario_anual = [ivone()];
    db.ferias_ferias = [ferias("x", "2027-02-01", "2027-02-28", "2027-03-01", "2027-03-15")];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([mes(v.quinzena1_inicio), mes(v.quinzena2_inicio)]).toEqual([5, 10]);
  });

  it("preferido ocupado: usa outros meses sem conflito", async () => {
    db.ferias_formulario_anual = [ivone()];
    db.ferias_ferias = [ferias("x", "2027-10-01", "2027-10-31", "2027-11-01", "2027-11-15")];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([mes(v.quinzena1_inicio), mes(v.quinzena2_inicio)]).toEqual([2, 5]);
    expect(v.preferencia_atendida).toBe(false);
  });

  it("datas exatas são mantidas", async () => {
    db.ferias_formulario_anual = [ivone({ data_inicio_preferencia: "2027-10-04", data_inicio_q2_preferencia: "2027-05-10" })];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([v.quinzena1_inicio, v.quinzena2_inicio]).toEqual(["2027-05-10", "2027-10-04"]);
  });

  it("data por mês: escolhe a melhor combinação e mantém as datas de cada mês", async () => {
    db.ferias_formulario_anual = [ivone({ periodo1_data: "2027-02-04", periodo2_data: "2027-05-06", periodo3_data: "2027-10-18" })];
    db.ferias_ferias = [ferias("x", "2027-02-01", "2027-02-28", "2027-03-01", "2027-03-15")];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([v.quinzena1_inicio, v.quinzena2_inicio]).toEqual(["2027-05-06", "2027-10-18"]);
  });
});

describe("períodos em meses seguidos", () => {
  const edneideEmJulho = ferias("edneide", "2027-07-01", "2027-07-31", "2027-03-01", "2027-03-15");

  it("julho ocupado e só restam outubro e novembro: vai para revisão com alerta, sem passar em silêncio", async () => {
    db.ferias_formulario_anual = [ivone({ periodo1_mes: 7, periodo2_mes: 10, periodo3_mes: 11, periodo_preferencia: 1 })];
    db.ferias_ferias = [edneideEmJulho];
    const r = await generateVacations(2027);
    expect(r.success).toHaveLength(0);
    const v = r.conflicts[0];
    expect([mes(v.quinzena1_inicio), mes(v.quinzena2_inicio)]).toEqual([10, 11]);
    expect(v.conflicts.map((c) => c.tipo)).toEqual(["meses_seguidos"]);
  });

  it("formulário pedindo só junho e julho também é alertado", async () => {
    db.ferias_formulario_anual = [ivone({ periodo1_mes: 6, periodo2_mes: 7, periodo3_mes: null, periodo_preferencia: 1 })];
    const r = await generateVacations(2027);
    expect(r.success).toHaveLength(0);
    expect(r.conflicts[0].conflicts.some((c) => c.tipo === "meses_seguidos")).toBe(true);
  });

  it("havendo mês pedido mais distante e livre, usa ele em vez do mês seguido", async () => {
    db.ferias_formulario_anual = [ivone({ periodo1_mes: 10, periodo2_mes: 11, periodo3_mes: 3, periodo_preferencia: 1 })];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect([mes(v.quinzena1_inicio), mes(v.quinzena2_inicio)]).toEqual([3, 10]);
    expect(v.conflicts).toHaveLength(0);
  });

  it("a data sugerida tira o alerta, não coincide com colega e respeita a segunda-feira", async () => {
    db.ferias_configuracoes = [{ chave: "INICIO_SEGUNDA_FEIRA", valor: "true" }];
    db.ferias_formulario_anual = [ivone({ periodo1_mes: 7, periodo2_mes: 10, periodo3_mes: 11, periodo_preferencia: 1 })];
    db.ferias_ferias = [edneideEmJulho];
    const r = await generateVacations(2027);
    const v = r.conflicts[0];
    const [s] = sugerirResolucoes(v, r.conflicts, r.context!, 2027);
    expect(s.mesesSeguidos).toBe(true);
    const o = s.moverEste.opcoes[0];
    expect(new Date(o.inicio + "T12:00:00").getDay()).toBe(1);
    expect(mesesSeguidos(o.inicio, v.quinzena1_inicio)).toBe(false);
    expect(o.inicio <= "2027-07-31" && o.fim >= "2027-07-01").toBe(false);
    const novo = aplicarJanela(v, 2, o.inicio, o.fim);
    expect(recheckVacationConflicts(novo, [novo], r.context!)).toHaveLength(0);
  });
});
