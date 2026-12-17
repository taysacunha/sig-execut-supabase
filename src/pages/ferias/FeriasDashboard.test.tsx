import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import FeriasDashboard from "./FeriasDashboard";

const fixtures = vi.hoisted(() => ({ segundaQuinzena: true }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: (table: string) => {
      const data = table === "ferias_colaboradores"
        ? [{ id: "taysa", nome: "Taysa", data_admissao: "2025-01-11", data_nascimento: "1990-02-01" }]
        : table === "ferias_ferias"
          ? [{ id: "ferias", colaborador_id: "taysa", status: "concluida", periodo_aquisitivo_inicio: "2025-01-11", periodo_aquisitivo_fim: "2026-01-11", quinzena1_inicio: "2026-03-16", quinzena1_fim: "2026-03-30", quinzena2_inicio: fixtures.segundaQuinzena ? "2026-09-22" : null, quinzena2_fim: fixtures.segundaQuinzena ? "2026-10-06" : null, dias_vendidos: 10 }]
          : table === "ferias_gozo_periodos"
            ? [{ ferias_id: "ferias", tipo: "vender", dias: 5, data_inicio: "2026-09-28", data_fim: "2026-10-02" }]
            : [];
      const chain: any = { then: (resolve: any) => Promise.resolve({ data, count: data.length, error: null }).then(resolve) };
      for (const method of ["select", "eq", "neq", "in", "range", "gte", "lte", "not"]) chain[method] = () => chain;
      return chain;
    },
  },
}));

describe("Saldo dos alertas do Dashboard de Férias", () => {
  let root: Root;
  let container: HTMLDivElement;
  afterEach(async () => { await act(async () => root?.unmount()); container?.remove(); vi.useRealTimers(); fixtures.segundaQuinzena = true; });
  async function abrir() {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T12:00:00"));
    container = document.createElement("div"); document.body.append(container);
    root = createRoot(container);
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><FeriasDashboard /></QueryClientProvider>); await new Promise(resolve => setTimeout(resolve, 30)); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  }
  it("não alerta Taysa com 20 dias gozados e 10 vendidos, mesmo com detalhe de venda de 5 dias", async () => {
    await abrir();
    expect(container.textContent).toContain("Nenhum alerta no momento");
    expect(container.textContent).not.toContain("15 dias pendentes • Limite: 11/01/2027");
  });
  it("mantém alerta de saldo real de 15 dias, sem contar detalhe de venda como gozo", async () => {
    fixtures.segundaQuinzena = false;
    await abrir();
    expect(container.textContent).toContain("15 dias pendentes • Limite: 11/01/2027");
  });
});