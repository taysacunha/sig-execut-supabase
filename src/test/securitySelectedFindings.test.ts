import { describe, expect, it, vi } from "vitest";
import inviteSource from "../../supabase/functions/invite-user/index.ts?raw";
import generatorSource from "@/lib/scheduleGenerator.ts?raw";
import validationSource from "@/lib/schedulePostValidation.ts?raw";
import calendarSource from "@/components/ScheduleCalendarView.tsx?raw";
import { canRecreatePendingAccount } from "../../supabase/functions/invite-user/recreationScope";
import { logValidationResult } from "@/lib/schedulePostValidation";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("convites respeitam o escopo antes de recriar contas", () => {
  const scope = new Set(["estoque"]);
  it("permite ao administrador reenviar colaborador integralmente no escopo", () => {
    expect(canRecreatePendingAccount("admin", "collaborator", [{ system_name: "estoque" }], scope)).toBe(true);
  });
  it("bloqueia alvo com qualquer acesso fora do escopo", () => {
    expect(canRecreatePendingAccount("admin", "collaborator", [{ system_name: "estoque" }, { system_name: "ferias" }], scope)).toBe(false);
  });
  it("bloqueia perfil privilegiado mesmo se todos os sistemas estiverem no escopo", () => {
    expect(canRecreatePendingAccount("admin", "admin", [{ system_name: "estoque" }], scope)).toBe(false);
  });
  it("falha fechado se não consegue carregar perfil ou sistemas", () => {
    expect(canRecreatePendingAccount("admin", null, [], scope)).toBe(false);
    expect(canRecreatePendingAccount("admin", "collaborator", null, scope)).toBe(false);
    expect(canRecreatePendingAccount("admin", "collaborator", [], null)).toBe(false);
  });
  it("preserva a gestão global do superadministrador", () => {
    expect(canRecreatePendingAccount("super_admin", "admin", [{ system_name: "ferias" }], null)).toBe(true);
  });
  it("não permite a outros perfis recriar uma conta", () => {
    expect(canRecreatePendingAccount("manager", "collaborator", [], scope)).toBe(false);
  });
  it("aplica a guarda antes da primeira exclusão nos dois caminhos", () => {
    const source = inviteSource;
    for (const start of [source.indexOf("if (resend && user_id)"), source.indexOf("if (existingUser) {")]) {
      const path = source.slice(start);
      expect(start).toBeGreaterThan(0);
      expect(path.indexOf("!canRecreatePendingAccount(")).toBeGreaterThan(0);
      expect(path.indexOf("!canRecreatePendingAccount(")).toBeLessThan(path.indexOf('.delete().eq("user_id"'));
    }
  });
});

describe("diagnósticos de escala sem dados pessoais no console", () => {
  it("não imprime o relatório de revalidação", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logValidationResult({ brokerReports: [{ brokerName: "Nome privado" }] } as any);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  for (const [path, source] of [["geração", generatorSource], ["revalidação", validationSource], ["calendário", calendarSource]]) {
    it(`não envia diagnósticos ao console: ${path}`, () => {
      expect(source).not.toMatch(/console\.(log|warn|error)\s*\(/);
    });
  }
});