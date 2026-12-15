import { describe, expect, it } from "vitest";
import { montarSaldosMensais, tabelaSaldosMensais } from "./escalaTrabalhoSaldosMensais";
import type { DadosRelatorioHe, FiltrosRelatorioHe } from "./escalaTrabalhoRelatorios";
const filtros: FiltrosRelatorioHe = { inicio: "2026-12", fim: "2026-12", situacao: "todas", unidade: "todas", colaboradores: [], grupos: [] };
const dados = { colaboradores: [{ id: "c", nome: "Ana", cargo: "Recepção", valor_hora_extra: 80 }], membros: [], horas: [{ id: "h", colaborador_id: "c", dia: "2026-12-05", status: "ativo", natureza: "credito", minutos: 1200 }, { id: "d", colaborador_id: "c", dia: "2026-11-10", status: "ativo", natureza: "debito", minutos: 960 }], baixas: [{ origem_id: "h", quitacao_id: "q", dia: "2026-12-12", status: "ativo", minutos: 240, valor_total: 280 }], quitacoes: [{ id: "q", colaborador_id: "c", competencia: "2026-12-01", status: "pendente" }] } as unknown as DadosRelatorioHe;
describe("Resumo mensal de saldos", () => {
 it("inclui crédito não preparado e débito anterior sem abatimento implícito", () => { const l = montarSaldosMensais(dados, filtros)[0]; expect(l).toMatchObject({ credito: 960, debito: 960, novasExtras: 1200, previsao: 1280 }); });
 it("não duplica pagamento reservado na previsão e preserva tarifa excepcional", () => expect(montarSaldosMensais(dados, filtros)[0]).toMatchObject({ horasPendentes: 240, pendente: 280, pago: 0, previsao: 1280 }));
 it("não apresenta tarifa ausente como zero", () => expect(montarSaldosMensais({ ...dados, colaboradores: [{ ...dados.colaboradores[0], valor_hora_extra: null }] }, filtros)[0].previsao).toBeNull());
 it("previsão soma valores arredondados por origem, como o pagamento", () => { const d = { ...dados, colaboradores: [{ ...dados.colaboradores[0], valor_hora_extra: 1 }], baixas: [], quitacoes: [], horas: [{ ...dados.horas[0], minutos: 1 }, { ...dados.horas[0], id: "h2", minutos: 1 }] }; expect(montarSaldosMensais(d, filtros)[0].previsao).toBe(0.04); });
 it("contador não recebe colunas financeiras em tabela ou exportação", () => { const t = tabelaSaldosMensais(montarSaldosMensais(dados, filtros), "contador"); expect(t.cabecalhos).toHaveLength(9); expect(t.linhas[0].celulas.join("|")).not.toContain("R$"); expect(t.cabecalhos.join("|")).not.toMatch(/Tarifa|Pagamento pendente|Previsão/); });
 it("respeita mês e pessoas selecionadas", () => { expect(montarSaldosMensais(dados, { ...filtros, colaboradores: ["outro"] })).toEqual([]); expect(montarSaldosMensais(dados, { ...filtros, inicio: "2026-11", fim: "2026-11" })[0].credito).toBe(0); });
});
