import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";

const db = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const tables = [
  "escala_trabalho_grupos", "escala_trabalho_grupo_membros", "escala_trabalho_sabados",
  "escala_trabalho_grupos_dia", "escala_trabalho_alocacoes", "escala_trabalho_lotes",
  "escala_trabalho_horas", "escala_trabalho_baixas", "escala_trabalho_quitacoes_he",
  "escala_trabalho_auditoria", "escala_trabalho_presenca_operacoes", "escala_trabalho_presenca_vinculos",
] as const;
const fakeId = "00000000-0000-4000-8000-000000000001";

describe("Escala de Trabalho: visitante não acessa dados nem ações", () => {
  it.each(tables)("bloqueia leitura anônima de %s", async table => {
    const { data, error } = await db.from(table).select("id").limit(1);
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não divulga saldo sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_saldo_detalhado", {
      p_colaborador: fakeId, p_dia: "2026-11-07",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite salvar grupos-modelo sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_salvar_grupo", {
      p_id: fakeId, p_nome: "Grupo de teste", p_descricao: "Teste de acesso",
      p_ativo: true, p_membros: [], p_updated_at: "2026-12-06T00:00:00Z",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite lançar 8h em lote sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_lancar_lote", {
      p_chave: fakeId, p_colaboradores: [fakeId], p_dia: "2026-11-18",
      p_natureza: "debito", p_minutos: 480, p_motivo: "falta", p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite baixa em conjunto sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_baixar_total", {
      p_chave: fakeId, p_colaborador: fakeId, p_modo: "abatimento", p_origem: null, p_origens: [fakeId],
      p_dia: "2026-12-12", p_minutos: 60, p_motivo: "abatimento", p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501"); expect(data).toBeNull();
  });
  it("não permite exclusão definitiva sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_excluir_definitivo", {
      p_colaborador: fakeId, p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501"); expect(data).toBeNull();
  });
  it("não permite compensar 2h sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_compensar", {
      p_chave: fakeId, p_origem: fakeId, p_dia: "2026-11-19", p_minutos: 120,
      p_motivo: "trabalho_sabado", p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite preparar pagamento de 5h a R$80 sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_preparar_he", {
      p_chave: fakeId, p_colaborador: fakeId, p_competencia: "2026-11-01", p_dia: "2026-11-20",
      p_itens: [{ origem_id: fakeId, minutos: 300, valor_hora: 80 }], p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não divulga férias, afastamentos e saldos da conferência sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_conferir", { p_sabado: fakeId, p_colaboradores: [fakeId] });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite escalar grupo sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_alocar_grupo", {
      p_chave: fakeId, p_sabado: fakeId, p_grupo: fakeId, p_excluir: [], p_substitutos: [],
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite escalar colaboradores sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_alocar_pessoas", {
      p_chave: fakeId, p_sabado: fakeId, p_colaboradores: [fakeId], p_grupo_dia: null,
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite remover pessoa ou grupo da escala sem autenticação", async () => {
    const pessoa = await db.rpc("escala_trabalho_cancelar_alocacoes", { p_alocacoes: [fakeId], p_justificativa: "Teste de acesso anônimo" });
    const grupo = await db.rpc("escala_trabalho_cancelar_grupo_dia", { p_grupo_dia: fakeId, p_justificativa: "Teste de acesso anônimo" });
    expect([pessoa.error?.code, grupo.error?.code]).toEqual(["42501", "42501"]);
    expect([pessoa.data, grupo.data]).toEqual([null, null]);
  });
  it("não permite transferir pessoa ou grupo sem autenticação", async () => {
    const pessoa = await db.rpc("escala_trabalho_transferir_alocacoes", { p_chave: fakeId, p_alocacoes: [fakeId], p_sabado_destino: fakeId, p_observacao: "" });
    const grupo = await db.rpc("escala_trabalho_transferir_grupo_dia", { p_chave: fakeId, p_grupo_dia: fakeId, p_sabado_destino: fakeId, p_observacao: "" });
    expect([pessoa.error?.code, grupo.error?.code]).toEqual(["42501", "42501"]);
    expect([pessoa.data, grupo.data]).toEqual([null, null]);
  });
  it("não permite definir horário de sábado sem autenticação", async () => {
    const { data, error } = await db.from("escala_trabalho_sabados")
      .insert({ dia: "2097-11-02", unidade: "bessa", hora_inicio: "08:00", hora_fim: "11:00" }).select();
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite confirmar presença ou aplicar sugestão sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_confirmar_presenca", {
      p_chave: fakeId, p_itens: [{ alocacao_id: fakeId, presenca: "presente", minutos_trabalhados: 180, aplicar_sugestao: true, updated_at: "2026-12-06T00:00:00Z" }], p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite desfazer presença sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_desfazer_presenca", { p_alocacoes: [fakeId], p_justificativa: "Teste de acesso anônimo" });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite editar lançamento sem autenticação", async () => {
    const { data, error } = await db.rpc("escala_trabalho_editar_horas", {
      p_origem: fakeId, p_esperado: "2026-12-06T00:00:00Z", p_dia: "2026-11-14", p_natureza: "debito",
      p_minutos: 90, p_motivo: "falta", p_justificativa: "Teste de acesso anônimo",
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
  it("não permite corrigir lançamento ou baixa sem autenticação", async () => {
    const horas = await db.rpc("escala_trabalho_substituir_horas", {
      p_origem: fakeId, p_esperado: "2026-12-06T00:00:00Z", p_dia: "2026-11-18", p_natureza: "debito",
      p_minutos: 480, p_motivo: "falta", p_justificativa: "Teste de acesso anônimo", p_motivo_edicao: "Teste de acesso anônimo",
    });
    const baixa = await db.rpc("escala_trabalho_substituir_baixa", {
      p_baixa: fakeId, p_esperado: "2026-12-06T00:00:00Z", p_dia: "2026-11-19",
      p_minutos: 120, p_motivo: "trabalho_sabado", p_justificativa: "Teste de acesso anônimo", p_motivo_edicao: "Teste de acesso anônimo",
    });
    expect([horas.error?.code, baixa.error?.code]).toEqual(["42501", "42501"]);
    expect([horas.data, baixa.data]).toEqual([null, null]);
  });
  it("não permite estornar origens ou baixas sem autenticação", async () => {
    const horas = await db.rpc("escala_trabalho_estornar_horas", {
      p_origens: [fakeId], p_justificativa: "Teste de acesso anônimo",
    });
    const baixas = await db.rpc("escala_trabalho_estornar_baixas", {
      p_baixas: [fakeId], p_justificativa: "Teste de acesso anônimo",
    });
    expect([horas.error?.code, baixas.error?.code]).toEqual(["42501", "42501"]);
    expect([horas.data, baixas.data]).toEqual([null, null]);
  });
  it("não permite pagar, editar ou desfazer quitação sem autenticação", async () => {
    for (const status of ["pago", "pendente", "estornado"]) {
      const { data, error } = await db.rpc("escala_trabalho_atualizar_pagamento", {
        p_quitacao: fakeId, p_esperado: "pendente", p_status: status,
        p_data: status === "pago" ? "2026-11-20" : null,
        p_justificativa: "Teste de acesso anônimo",
      });
      expect(error?.code).toBe("42501");
      expect(data).toBeNull();
    }
  });
});
