import { describe, it, expect, vi, beforeEach } from "vitest";

const db: Record<string, any[]> = {};
const inserts: any[] = [];
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: any = {
      select: () => q, eq: () => q, gte: () => q, lte: () => q, in: () => q, update: () => q, delete: () => q,
      insert: (row: any) => { inserts.push({ table, row }); return q; },
      then: (r: any) => r({ data: db[table] || [], error: null }),
    };
    return q;
  };
  return { supabase: { from: (t: string) => chain(t) } };
});

import { avisosInicio, generateVacations, saveGeneratedVacations } from "./vacationGenerator";
import { resumoSalvamento } from "./geradorFeriasResumo";

const colab = (id: string, setor = "s1") => ({ id, nome: id, familiar_id: null, setor_titular_id: setor, data_admissao: "2020-01-10", setor_titular: { id: setor, nome: setor } });
const form = (id: string, extra: any = {}, setor = "s1") => ({
  colaborador_id: id, status: "pendente", periodo1_mes: 5, periodo2_mes: 8, periodo3_mes: null,
  periodo_preferencia: 1, modo_periodo: "15_15", vender_dias: false, dias_vender: 0,
  data_inicio_preferencia: null, data_inicio_q2_preferencia: null, colaborador: colab(id, setor), ...extra,
});
const regras = [
  { chave: "INICIO_SEGUNDA_FEIRA", valor: "true" }, { chave: "BLOQUEAR_SABADO", valor: "true" }, { chave: "BLOQUEAR_VESPERA_FERIADO", valor: "true" },
];
const dia = (s: string) => new Date(`${s}T12:00:00`).getDay();

beforeEach(() => {
  inserts.length = 0;
  db.ferias_configuracoes = regras; db.ferias_colaborador_setores_substitutos = []; db.ferias_ferias = [];
  db.ferias_feriados = [{ data: "2026-11-02", nome: "Finados", recorrente: true }, { data: "2026-05-01", nome: "Dia do Trabalho", recorrente: true }];
});

describe("gerador respeita as regras de início", () => {
  it("nunca propõe sábado, domingo, outro dia que não segunda ou véspera de feriado", async () => {
    db.ferias_formulario_anual = [1, 2, 3, 4, 5, 6].map((n) => form(`c${n}`, { periodo1_mes: 2 + n, periodo2_mes: n % 2 ? 11 : 8 }, n % 2 ? "s1" : "s2"));
    const r = await generateVacations(2027);
    const todas = [...r.success, ...r.conflicts];
    expect(todas.length).toBe(6);
    for (const v of todas) {
      expect(dia(v.quinzena1_inicio)).toBe(1);
      expect(dia(v.quinzena2_inicio)).toBe(1);
      expect(v.quinzena2_inicio).not.toBe("2027-11-01");
      expect(avisosInicio(v, r.context!)).toEqual([]);
    }
  });
  it("data do formulário em domingo é avançada para a segunda-feira e o ajuste fica registrado", async () => {
    db.ferias_formulario_anual = [form("ana", { periodo1_data: "2027-05-01", periodo2_data: "2027-08-01" })];
    const r = await generateVacations(2027);
    const v = r.success[0];
    expect(v.quinzena1_inicio).toBe("2027-05-03");
    expect(v.quinzena1_fim).toBe("2027-05-17");
    expect(v.quinzena2_inicio).toBe("2027-08-02");
    expect(v.ajustes_inicio?.map((a) => a.de)).toEqual(["2027-05-01", "2027-08-01"]);
  });
  it("sem regras configuradas mantém a data pedida", async () => {
    db.ferias_configuracoes = [];
    db.ferias_formulario_anual = [form("ana", { periodo1_data: "2027-05-01", periodo2_data: "2027-08-01" })];
    const v = (await generateVacations(2027)).success[0];
    expect(v.quinzena1_inicio).toBe("2027-05-01");
  });
});

describe("período da venda", () => {
  const gerar = async (extra: any) => {
    db.ferias_formulario_anual = [form("ana", { vender_dias: true, dias_vender: 10, ...extra })];
    return (await generateVacations(2027)).success[0];
  };
  it("sem indicação no formulário, a venda fica no 2º período", async () => expect((await gerar({})).quinzena_venda).toBe(2));
  it("respeita 1º período e 5 + 5 indicados no formulário", async () => {
    expect((await gerar({ quinzena_venda: 1 })).quinzena_venda).toBe(1);
    expect((await gerar({ quinzena_venda: 3 })).quinzena_venda).toBe(3);
  });
  it("5 + 5 com venda diferente de 10 dias volta para o 2º período", async () => expect((await gerar({ quinzena_venda: 3, dias_vender: 7 })).quinzena_venda).toBe(2));
  it("grava a alocação escolhida: 5/5, 10/0 e 0/10", async () => {
    for (const [q, q1, q2] of [[3, 5, 5], [1, 10, 0], [2, 0, 10]]) {
      inserts.length = 0;
      await saveGeneratedVacations([await gerar({ quinzena_venda: q })]);
      const row = inserts.find((i) => i.table === "ferias_ferias").row;
      expect([row.quinzena_venda, row.dias_vendidos_q1, row.dias_vendidos_q2]).toEqual([q, q1, q2]);
    }
  });
});

describe("período aquisitivo ao salvar", () => {
  const salvar = async () => {
    db.ferias_formulario_anual = [form("ana")];
    db.ferias_colaboradores = [{ id: "ana", data_admissao: "2020-01-10" }];
    inserts.length = 0;
    await saveGeneratedVacations([(await generateVacations(2027)).success[0]]);
    return inserts.find((i) => i.table === "ferias_ferias").row;
  };
  it("grava o período calculado pela admissão", async () => {
    db.ferias_antecipacoes = [];
    const row = await salvar();
    expect([row.periodo_aquisitivo_inicio, row.periodo_aquisitivo_fim]).toEqual(["2026-01-10", "2027-01-10"]);
  });
  it("com dia antecipado no período, salva sem período para escolha manual", async () => {
    db.ferias_antecipacoes = [{ colaborador_id: "ana", periodo_inicio: "2026-01-10", dias: 1, status: "ativo" }];
    const row = await salvar();
    expect(row.periodo_aquisitivo_inicio).toBeNull();
    db.ferias_antecipacoes = [];
  });
});

describe("aviso ao salvar a prévia", () => {
  it("lista quem fica pendente quando há conflito não marcado", async () => {
    db.ferias_formulario_anual = [form("ana", { periodo2_mes: null }), form("bia", { periodo2_mes: null })];
    const r = await generateVacations(2027);
    r.conflicts.push({ ...r.success[0], colaborador_id: "x", colaborador_nome: "Larissa", conflicts: [{ tipo: "setor", descricao: "Conflito com Ivone" }] });
    const selecionados = new Set(r.success.map((v) => v.colaborador_id));
    const resumo = resumoSalvamento(r, selecionados);
    expect(resumo.pendentes.map((p) => p.colaborador_nome)).toEqual(["Larissa"]);
    expect(resumo.pendentes[0].comConflito).toBe(true);
    expect(resumo.salvar.length).toBe(selecionados.size);
  });
  it("marcar o conflito tira da lista de pendentes e avisa que vira exceção", async () => {
    db.ferias_formulario_anual = [form("ana")];
    const r = await generateVacations(2027);
    r.conflicts.push({ ...r.success[0], colaborador_id: "x", colaborador_nome: "Larissa", conflicts: [{ tipo: "setor", descricao: "Conflito" }] });
    const resumo = resumoSalvamento(r, new Set(["ana", "x"]));
    expect(resumo.pendentes).toEqual([]);
    expect(resumo.excecoes.map((v) => v.colaborador_nome)).toEqual(["Larissa"]);
  });
  it("quem já tem férias completas não conta como pendente; outros não processados contam", () => {
    const resumo = resumoSalvamento({ success: [], conflicts: [], unprocessed: [
      { colaborador_nome: "A", motivo: "Já possui férias completas cadastradas para este ano" },
      { colaborador_nome: "B", motivo: "Formulário sem meses preenchidos" },
    ] }, new Set());
    expect(resumo.pendentes.map((p) => p.colaborador_nome)).toEqual(["B"]);
  });
});
