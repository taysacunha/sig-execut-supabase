import { describe, expect, it } from "vitest";
import { alocacoesForaDaLotacao, montarAlertasGantt, montarLinhasGantt, resumoSaldosGantt } from "./escalaTrabalhoGantt";
import type { Alocacao, Sabado } from "./escalaTrabalhoCalendario";

const sabados = [
  { id: "s1", dia: "2026-11-07", unidade: "bessa" },
  { id: "s2", dia: "2026-11-14", unidade: "tambau" },
  { id: "s3", dia: "2026-12-05", unidade: "bessa" },
] as Sabado[];
function alocacao(id: string, colaborador: string, sabado: string, nome = "Ana"): Alocacao {
  return {
    id, sabado_id: sabado, dia: sabados.find(s => s.id === sabado)!.dia, colaborador_id: colaborador,
    grupo_dia_id: "gd1", grupo_nome_snapshot: "Grupo A", lider_snapshot: false, nome_snapshot: nome,
    unidade_cadastro_snapshot: "Bessa", setor_snapshot: "Comercial", debito_snapshot_minutos: 120,
    credito_snapshot_minutos: 60, he_reservada_snapshot_minutos: 0, saldo_snapshot_minutos: -60,
    saldo_total_snapshot_minutos: -60, snapshot_em: "2026-11-01T10:00:00Z", minutos_previstos_snapshot: 180,
    horarios_realizados: null, presenca: "pendente", minutos_trabalhados: null, presenca_confirmada_em: null, presenca_confirmada_por: null,
    status: "ativo", justificativa: null, chave_operacao: id, created_at: "", updated_at: "", created_by: null,
  };
}

describe("Visão Gantt da Escala de Trabalho", () => {
  it("agrupa sábados por colaborador sem reescrever snapshots e ignora outro mês", () => {
    const linhas = montarLinhasGantt([alocacao("a1", "c1", "s1"), alocacao("a2", "c1", "s2"), alocacao("a3", "c1", "s3")], ["2026-11-07", "2026-11-14"], undefined, sabados);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].alocacoes.map(a => a.id)).toEqual(["a1", "a2"]);
    expect(linhas[0].alocacoes[0].debito_snapshot_minutos).toBe(120);
  });

  it("filtra por nome, unidade da escala, grupo e setor", () => {
    const dados = [alocacao("a1", "c1", "s1", "Ana"), { ...alocacao("a2", "c2", "s2", "Bruno"), setor_snapshot: "Apoio", grupo_nome_snapshot: null }];
    expect(montarLinhasGantt(dados, ["2026-11-07", "2026-11-14"], { busca: "bruno", unidade: "tambau", grupo: "Individual", setor: "Apoio" }, sabados).map(l => l.nome)).toEqual(["Bruno"]);
    expect(montarLinhasGantt(dados, ["2026-11-07", "2026-11-14"], { busca: "", unidade: "bessa", grupo: "todos", setor: "todos" }, sabados).map(l => l.nome)).toEqual(["Ana"]);
  });

  it("alerta vários sábados e impedimentos sem confundir a própria alocação com duplicidade", () => {
    const dados = [alocacao("a1", "c1", "s1"), alocacao("a2", "c1", "s2")];
    const alertas = montarAlertasGantt(dados, sabados, ["2026-11-07", "2026-11-14"], [
      { sabado_id: "s1", colaborador_id: "c1", nome: "Ana", ativo: true, impedimento: "férias", mensagem: "Ana já está alocada neste sábado" },
      { sabado_id: "s2", colaborador_id: "c1", nome: "Ana", ativo: true, impedimento: null, mensagem: "Ana já está alocada neste sábado" },
    ] as never);
    expect(alertas.map(a => a.tipo)).toEqual(["impedimento", "varios_sabados"]);
    expect(alertas).toHaveLength(2);
  });

  it("alerta cadastro inativo mesmo sem impedimento de férias ou afastamento", () => {
    const dados = [alocacao("a1", "c1", "s1")];
    const alertas = montarAlertasGantt(dados, sabados, ["2026-11-07"], [
      { sabado_id: "s1", colaborador_id: "c1", nome: "Ana", ativo: false, impedimento: null, mensagem: null },
    ] as never);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ tipo: "inativo", nome: "Ana" });
    expect(alertas[0].detalhe).toContain("cadastro está inativo");
  });

  it("resume saldos pela alocação mais recente de cada pessoa", () => {
    const linhas = montarLinhasGantt([alocacao("a1", "c1", "s1"), { ...alocacao("a2", "c1", "s2"), debito_snapshot_minutos: 0 }], ["2026-11-07", "2026-11-14"], undefined, sabados);
    expect(resumoSaldosGantt(linhas)).toEqual({ comDebito: 0, comCredito: 1, comReserva: 0 });
  });

  it("identifica quem trabalha fora da unidade de lotação", () => {
    expect(alocacoesForaDaLotacao([alocacao("a1", "c1", "s2")], sabados, ["2026-11-14"])).toHaveLength(1);
  });
});
