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
  "escala_trabalho_auditoria",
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
});
