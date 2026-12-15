import { describe, expect, it } from "vitest";
import { filtrarExtrato, montarExtrato, saldoTotal, type RegistroAuditoria } from "./escalaTrabalhoExtrato";
import type { BaixaHoras, HoraLancada, QuitacaoHe } from "./escalaTrabalhoHoras";
import type { Alocacao } from "./escalaTrabalhoCalendario";

const origem = (dados: Partial<HoraLancada> = {}) => ({
  id: "h1", lote_id: "l1", colaborador_id: "c1", dia: "2026-11-18", natureza: "debito", minutos: 480,
  motivo: "falta", justificativa: "Falta de novembro", status: "ativo", estorno_justificativa: null,
  created_at: "2026-11-18T12:00:00Z", updated_at: "2026-11-18T12:00:00Z", ...dados,
} as HoraLancada);
const baixa = (dados: Partial<BaixaHoras> = {}) => ({
  id: "b1", origem_id: "h1", quitacao_id: null, dia: "2026-11-19", minutos: 120, tipo: "compensacao",
  motivo: "trabalho_sabado", justificativa: "Compensação parcial", status: "ativo", estorno_justificativa: null,
  valor_hora: null, valor_total: null, created_at: "2026-11-19T12:00:00Z", updated_at: "2026-11-19T12:00:00Z", ...dados,
} as BaixaHoras);
const quitacao = (dados: Partial<QuitacaoHe> = {}) => ({
  id: "q1", colaborador_id: "c1", competencia: "2026-11-01", dia: "2026-11-20", status: "pendente",
  data_pagamento: null, justificativa: "HE de novembro", estorno_justificativa: null,
  created_at: "2026-11-20T12:00:00Z", updated_at: "2026-11-20T12:00:00Z", ...dados,
} as QuitacaoHe);
const dados = (horas: HoraLancada[], baixas: BaixaHoras[] = [], quitacoes: QuitacaoHe[] = [], alocacoes: Alocacao[] = [], auditoria: RegistroAuditoria[] = []) => ({
  colaboradorId: "c1", horas, baixas, quitacoes, alocacoes, auditoria,
});
const audit = (id: string, registroId: string, createdAt: string, antes: object, depois: object) => ({
  id, registro_id: registroId, acao: "UPDATE", dados_anteriores: antes, dados_novos: depois, created_at: createdAt,
} as RegistroAuditoria);

describe("extrato individual e saldo após cada movimento", () => {
  it("8h no dia 18, baixas de 2h nos dias 19 e 20 deixam 4h devidas", () => {
    const extrato = montarExtrato(dados([origem()], [
      baixa(), baixa({ id: "b2", dia: "2026-11-20", created_at: "2026-11-20T12:00:00Z", updated_at: "2026-11-20T12:00:00Z" }),
    ]));
    expect(extrato.eventos.map(e => e.saldo.debito)).toEqual([480, 360, 240]);
    expect(extrato.saldoFinal).toEqual({ debito: 240, disponivel: 0, pendente: 0 });
  });

  it("estorno de uma baixa devolve os minutos sem apagar a baixa original", () => {
    const original = baixa({ status: "estornado", estorno_justificativa: "Lançamento duplicado", updated_at: "2026-11-21T12:00:00Z" });
    const extrato = montarExtrato(dados([origem()], [original]));
    expect(extrato.eventos).toHaveLength(3);
    expect(extrato.eventos[2].titulo).toBe("Baixa desfeita");
    expect(extrato.saldoFinal.debito).toBe(480);
  });

  it("5h a R$80 ficam reservadas como R$400 e o pagamento zera o crédito total", () => {
    const credito = origem({ natureza: "credito", minutos: 300, motivo: "hora_extra" });
    const preparacao = baixa({ tipo: "pagamento_he", quitacao_id: "q1", motivo: "pagamento_he", minutos: 300, valor_hora: 80, valor_total: 400, dia: "2026-11-20", created_at: "2026-11-20T12:00:00Z" });
    const pendente = montarExtrato(dados([credito], [preparacao], [quitacao()]));
    expect(pendente.saldoFinal).toEqual({ debito: 0, disponivel: 0, pendente: 300 });
    expect(saldoTotal(pendente.saldoFinal)).toBe(300);
    expect(pendente.valorPendente).toBe(400);
    const pago = montarExtrato(dados([credito], [preparacao], [quitacao({ status: "pago", data_pagamento: "2026-11-21", updated_at: "2026-11-21T12:00:00Z" })]));
    expect(pago.saldoFinal).toEqual({ debito: 0, disponivel: 0, pendente: 0 });
    expect(saldoTotal(pago.saldoFinal)).toBe(0);
    expect(pago.valorPago).toBe(400);
  });

  it("estorno da quitação devolve as horas ao crédito disponível", () => {
    const credito = origem({ natureza: "credito", minutos: 300, motivo: "hora_extra" });
    const item = baixa({ tipo: "pagamento_he", quitacao_id: "q1", motivo: "pagamento_he", minutos: 300, valor_hora: 80, valor_total: 400, status: "estornado", dia: "2026-11-20" });
    const extrato = montarExtrato(dados([credito], [item], [quitacao({ status: "estornado", estorno_justificativa: "Valor informado incorretamente", updated_at: "2026-11-22T12:00:00Z" })]));
    expect(extrato.saldoFinal).toEqual({ debito: 0, disponivel: 300, pendente: 0 });
    expect(extrato.valorPendente).toBe(0);
  });

  it("filtro de período não muda o saldo acumulado nem mistura outro colaborador", () => {
    const extrato = montarExtrato(dados([origem(), origem({ id: "h2", lote_id: "l2", colaborador_id: "c2" })], [baixa()]));
    const filtrados = filtrarExtrato(extrato.eventos, { de: "2026-11-19", ate: "2026-11-19", categoria: "baixa" });
    expect(filtrados).toHaveLength(1);
    expect(filtrados[0].saldo.debito).toBe(360);
    expect(extrato.saldoFinal.debito).toBe(360);
  });

  it("mantém pagamento confirmado e desfeito na auditoria, terminando novamente como pendente", () => {
    const credito = origem({ natureza: "credito", minutos: 300, motivo: "hora_extra" });
    const item = baixa({ tipo: "pagamento_he", quitacao_id: "q1", motivo: "pagamento_he", minutos: 300, valor_hora: 80, valor_total: 400, dia: "2026-11-20" });
    const historico = [
      audit("aq1", "q1", "2026-11-21T12:00:00Z", { status: "pendente", data_pagamento: null }, { status: "pago", data_pagamento: "2026-11-21", estorno_justificativa: "Pagamento confirmado" }),
      audit("aq2", "q1", "2026-11-22T12:00:00Z", { status: "pago", data_pagamento: "2026-11-21" }, { status: "pendente", data_pagamento: null, estorno_justificativa: "Pagamento desfeito" }),
    ];
    const extrato = montarExtrato(dados([credito], [item], [quitacao()], [], historico));
    expect(extrato.eventos.map(e => e.titulo)).toContain("Pagamento confirmado");
    expect(extrato.eventos.map(e => e.titulo)).toContain("Marcação de pago desfeita");
    expect(extrato.saldoFinal).toEqual({ debito: 0, disponivel: 0, pendente: 300 });
  });

  it("estorno depois de pago libera o crédito sem criar reserva negativa", () => {
    const credito = origem({ natureza: "credito", minutos: 300, motivo: "hora_extra" });
    const item = baixa({ tipo: "pagamento_he", quitacao_id: "q1", motivo: "pagamento_he", minutos: 300, valor_hora: 80, valor_total: 400, status: "estornado", dia: "2026-11-20" });
    const historico = [
      audit("aq1", "q1", "2026-11-21T12:00:00Z", { status: "pendente", data_pagamento: null }, { status: "pago", data_pagamento: "2026-11-21" }),
      audit("aq2", "q1", "2026-11-22T12:00:00Z", { status: "pago", data_pagamento: "2026-11-21" }, { status: "estornado", data_pagamento: null, estorno_justificativa: "Quitação desfeita" }),
    ];
    const extrato = montarExtrato(dados([credito], [item], [quitacao({ status: "estornado", estorno_justificativa: "Quitação desfeita" })], [], historico));
    expect(extrato.saldoFinal).toEqual({ debito: 0, disponivel: 300, pendente: 0 });
  });

  it("presença desfeita continua visível e conserva as 3h da confirmação original", () => {
    const alocacao = {
      id: "a1", colaborador_id: "c1", dia: "2026-11-21", presenca: "pendente", minutos_trabalhados: null,
      debito_snapshot_minutos: 480, credito_snapshot_minutos: 0, status: "ativo", justificativa: null,
      updated_at: "2026-11-22T12:00:00Z",
    } as Alocacao;
    const historico = [
      audit("aa1", "a1", "2026-11-21T18:00:00Z", { presenca: "pendente" }, { presenca: "presente", minutos_trabalhados: 180, horarios_realizados: [{ turno: "manha", entrada: "08:00", saida: "11:00" }] }),
      audit("aa2", "a1", "2026-11-22T12:00:00Z", { presenca: "presente", minutos_trabalhados: 180 }, { presenca: "pendente", minutos_trabalhados: null }),
    ];
    const extrato = montarExtrato(dados([], [], [], [alocacao], historico));
    expect(extrato.eventos.map(e => e.titulo)).toEqual(["Presença confirmada", "Presença desfeita"]);
    expect(extrato.eventos[0].descricao).toContain("3h trabalhados");
    expect(extrato.eventos[0].descricao).toContain("Manhã: 08:00–11:00");
    expect(extrato.saldoFinal).toEqual({ debito: 0, disponivel: 0, pendente: 0 });
  });
});
