import { describe, expect, it } from "vitest";
import { saldosAbertos, situacaoLancamento, situacaoSaldo } from "./escalaTrabalhoBaixas";
import type { BaixaHoras, HoraLancada, QuitacaoHe } from "./escalaTrabalhoHoras";
import { criarSaldoHorasPdf, montarSaldosPdf, type DadosSaldoPdf } from "./escalaTrabalhoSaldoPdf";

const h = (id: string, colaborador_id: string, dia: string, minutos: number, natureza: string, extra: Partial<HoraLancada> = {}) => ({ id, colaborador_id, dia, minutos, natureza, status: "ativo", motivo: natureza === "debito" ? "falta" : "hora_extra", justificativa: `Origem ${id}`, created_at: `${dia}T12:00:00Z`, ...extra } as HoraLancada);
const b = (origem_id: string, minutos: number, extra: Partial<BaixaHoras> = {}) => ({ id: `b-${origem_id}`, origem_id, minutos, status: "ativo", tipo: "compensacao", motivo: "folga", dia: "2026-12-15", ...extra } as BaixaHoras);
const pessoa = (id: string, nome: string, valor: number | null = 20) => ({ id, nome, status: "ativo", unidade_id: null, setor_titular_id: null, unidade: "Bessa", setor: "Administrativo", cargo: "Assistente", valor_hora_extra: valor });
const dados: DadosSaldoPdf = {
  colaboradores: [pessoa("a", "Ana Credora"), pessoa("d", "Davi Devedor"), pessoa("q", "Quiteria Quitada")],
  horas: [h("a1", "a", "2026-12-05", 1200, "credito"), h("a2", "a", "2026-12-11", 960, "debito"), h("d1", "d", "2026-12-07", 600, "credito"), h("d2", "d", "2026-12-08", 960, "debito"), h("q1", "q", "2026-12-09", 120, "credito")],
  baixas: [b("q1", 120)], quitacoes: [],
};

describe("saldo em aberto: quem deve a quem", () => {
  it("20h extras e 16h devidas: a empresa paga 4h e o colaborador não deve nada", () => {
    expect(saldosAbertos({ credito: 1200, debito: 960 })).toEqual({ colaboradorDeve: 0, empresaDeve: 240 });
    expect(situacaoSaldo({ credito: 1200, debito: 960 })).toBe("Saldo a ser pago pela empresa");
  });
  it("10h extras e 16h devidas: o colaborador compensa 6h e a empresa não paga nada", () => {
    expect(saldosAbertos({ credito: 600, debito: 960 })).toEqual({ colaboradorDeve: 360, empresaDeve: 0 });
    expect(situacaoSaldo({ credito: 600, debito: 960 })).toBe("Saldo devedor a ser compensado pelo colaborador");
  });
  it("sem nada em aberto aparece como quitado, e não some", () => {
    expect(situacaoSaldo({ credito: 0, debito: 0 })).toBe("Quitado / Sem pendências");
    expect(situacaoSaldo({ credito: 0, debito: 0, reservado: 60 })).toContain("aguardando pagamento");
    expect(situacaoSaldo({ credito: 300, debito: 300 })).toContain("se equivalem");
  });
  it("status de cada lançamento acompanha as baixas", () => {
    const origem = h("x", "a", "2026-12-05", 180, "credito");
    expect(situacaoLancamento(origem, [])).toBe("Em aberto");
    expect(situacaoLancamento(origem, [b("x", 60)])).toBe("Parcialmente baixado");
    expect(situacaoLancamento(origem, [b("x", 180)])).toBe("Quitado");
    expect(situacaoLancamento(origem, [b("x", 60, { status: "estornado" })])).toBe("Em aberto");
    expect(situacaoLancamento({ ...origem, status: "estornado" }, [])).toBe("Estornado");
    const pagamento = [b("x", 180, { tipo: "pagamento_he", quitacao_id: "q" })];
    expect(situacaoLancamento(origem, pagamento, [{ id: "q", status: "pendente" }] as QuitacaoHe[])).toBe("Aguardando pagamento");
    expect(situacaoLancamento(origem, pagamento, [{ id: "q", status: "pago" }] as QuitacaoHe[])).toBe("Quitado");
  });
});

describe("PDF de saldo de horas", () => {
  const todos = ["a", "d", "q"];
  it("monta os saldos de cada colaborador escolhido, mantendo quem está quitado", () => {
    const r = montarSaldosPdf(dados, { selecionados: todos, modelo: "resumido" });
    expect(r.map(p => [p.nome, p.saldos.colaboradorDeve, p.saldos.empresaDeve, p.situacao])).toEqual([
      ["Ana Credora", 0, 240, "Saldo a ser pago pela empresa"],
      ["Davi Devedor", 360, 0, "Saldo devedor a ser compensado pelo colaborador"],
      ["Quiteria Quitada", 0, 0, "Quitado / Sem pendências"],
    ]);
    expect(r[0].valorEmpresa).toBe(80);
  });
  it("inclui só os selecionados e respeita o período", () => {
    expect(montarSaldosPdf(dados, { selecionados: ["d"], modelo: "resumido" }).map(p => p.id)).toEqual(["d"]);
    const r = montarSaldosPdf(dados, { selecionados: ["a"], modelo: "detalhado", de: "2026-12-10", ate: "2026-12-31" })[0];
    expect(r.lancamentos.map(l => l.origem.id)).toEqual(["a2"]);
    expect(r.saldos).toEqual({ colaboradorDeve: 960, empresaDeve: 0 });
  });
  it("estornado só entra no detalhado quando pedido e nunca conta no saldo", () => {
    const comEstorno = { ...dados, horas: [...dados.horas, h("a3", "a", "2026-12-12", 300, "debito", { status: "estornado" })] };
    expect(montarSaldosPdf(comEstorno, { selecionados: ["a"], modelo: "detalhado" })[0].lancamentos).toHaveLength(2);
    const r = montarSaldosPdf(comEstorno, { selecionados: ["a"], modelo: "detalhado", estornados: true })[0];
    expect(r.lancamentos.map(l => l.situacao)).toEqual(["Em aberto", "Em aberto", "Estornado"]);
    expect(r.saldos.empresaDeve).toBe(240);
  });
  it("resumido traz os dois saldos e a indicação de quitado; recusa seleção vazia", () => {
    expect(() => criarSaldoHorasPdf(dados, { selecionados: [], modelo: "resumido" })).toThrow("Selecione pelo menos um colaborador.");
    const texto = criarSaldoHorasPdf(dados, { selecionados: todos, modelo: "resumido", valores: true }).output();
    ["Ana Credora", "Davi Devedor", "Quiteria Quitada", "Saldo devedor a ser compensado pelo colaborador: 6h", "Saldo a ser pago pela empresa: 4h", "Quitado / Sem pend", "R$ 80,00"].forEach(t => expect(texto).toContain(t));
    expect(criarSaldoHorasPdf(dados, { selecionados: todos, modelo: "resumido" }).output()).not.toContain("R$");
  });
  it("detalhado abre uma folha por colaborador com cada lançamento e seu status", () => {
    const pdf = criarSaldoHorasPdf(dados, { selecionados: todos, modelo: "detalhado" });
    expect(pdf.getNumberOfPages()).toBe(3);
    const texto = pdf.output();
    ["05/12/2026", "11/12/2026", "Status: Em aberto", "Status: Quitado", "Origem a1", "Origem d2", "Saldo a ser pago pela empresa: 4h"].forEach(t => expect(texto).toContain(t));
  });
  it("muitos lançamentos continuam em outra folha sem omitir nenhum", () => {
    const muitas = Array.from({ length: 60 }, (_, i) => h(`m${i}`, "a", "2026-11-01", 60, "credito", { justificativa: `Lote ${i} fim` }));
    const pdf = criarSaldoHorasPdf({ ...dados, horas: muitas }, { selecionados: ["a"], modelo: "detalhado" });
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    const texto = pdf.output();
    muitas.forEach(m => expect(texto).toContain(`${m.justificativa}`));
  });
});
