import { describe, expect, it } from "vitest";
import {
  colaboradoresEmVariosSabados, duracaoMinutos, efeitoDaTransferencia, foraDaLotacao, formatarMinutos,
  montarSabado, sabadosDoMes, selosDeSaldo, type Alocacao, type GrupoDia, type Sabado,
} from "./escalaTrabalhoCalendario";

const alocacao = (dados: Partial<Alocacao>): Alocacao => ({
  id: "a", sabado_id: "s1", dia: "2026-11-07", colaborador_id: "c1", grupo_dia_id: null, grupo_nome_snapshot: null,
  lider_snapshot: false, nome_snapshot: "Ana", status: "ativo", debito_snapshot_minutos: 0, credito_snapshot_minutos: 0,
  he_reservada_snapshot_minutos: 0, ...dados,
} as Alocacao);
const sabado = (id: string, dia: string, unidade: string) => ({ id, dia, unidade }) as Sabado;

describe("calendário de sábados", () => {
  it("lista os sábados de novembro de 2026", () => {
    expect(sabadosDoMes(2026, 11)).toEqual(["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28"]);
  });
  it("lista cinco sábados quando o mês tem cinco", () => {
    expect(sabadosDoMes(2026, 10)).toHaveLength(5);
  });
});

describe("saldo no mapa", () => {
  it("mostra 10h a compensar como devedor", () => {
    expect(selosDeSaldo({ debito: 600, credito: 0, reservado: 0 })).toEqual([{ tipo: "devedor", texto: "Deve 10h" }]);
  });
  it("mostra crédito e débito separados, sem um esconder o outro", () => {
    expect(selosDeSaldo({ debito: 120, credito: 90, reservado: 60 }).map(s => s.texto))
      .toEqual(["Deve 2h", "Crédito 1h30", "HE a pagar 1h"]);
  });
  it("indica quando não há saldo", () => {
    expect(selosDeSaldo({ debito: 0, credito: 0, reservado: 0 })).toEqual([{ tipo: "zerado", texto: "Sem saldo" }]);
  });
  it("formata minutos quebrados", () => {
    expect([formatarMinutos(45), formatarMinutos(180), formatarMinutos(125)]).toEqual(["45min", "3h", "2h05"]);
  });
});

describe("horário de funcionamento", () => {
  it("calcula 3h entre 08:00 e 11:00", () => expect(duracaoMinutos("08:00", "11:00")).toBe(180));
  it("recusa fim antes ou igual ao início", () => {
    expect(duracaoMinutos("11:00", "08:00")).toBeNull();
    expect(duracaoMinutos("08:00", "08:00")).toBeNull();
  });
});

describe("avisos do mapa", () => {
  it("avisa quem aparece em mais de um sábado, somando as duas unidades", () => {
    const repetidos = colaboradoresEmVariosSabados([
      alocacao({ id: "a1", colaborador_id: "c1", dia: "2026-11-07", sabado_id: "s1" }),
      alocacao({ id: "a2", colaborador_id: "c1", dia: "2026-11-14", sabado_id: "s2" }),
      alocacao({ id: "a3", colaborador_id: "c2", nome_snapshot: "Bia", dia: "2026-11-07", sabado_id: "s1" }),
      alocacao({ id: "a4", colaborador_id: "c2", nome_snapshot: "Bia", dia: "2026-11-14", sabado_id: "s2", status: "cancelado" }),
    ], [sabado("s1", "2026-11-07", "bessa"), sabado("s2", "2026-11-14", "tambau")], ["2026-11-07", "2026-11-14"]);
    expect(repetidos).toHaveLength(1);
    expect(repetidos[0].ocorrencias).toEqual([{ dia: "2026-11-07", unidade: "bessa" }, { dia: "2026-11-14", unidade: "tambau" }]);
  });
  it("sinaliza colaborador de outra lotação, ignorando acento", () => {
    expect(foraDaLotacao("Tambau", "tambau")).toBe(false);
    expect(foraDaLotacao("Bessa", "tambau")).toBe(true);
    expect(foraDaLotacao(null, "bessa")).toBe(false);
  });
});

describe("montagem do sábado", () => {
  it("separa grupo e individuais, com líder primeiro e sem cancelados", () => {
    const grupo = { id: "g1", sabado_id: "s1", status: "ativo", nome_snapshot: "Grupo A" } as GrupoDia;
    const montado = montarSabado("s1", [grupo], [
      alocacao({ id: "a1", nome_snapshot: "Zeca", grupo_dia_id: "g1", lider_snapshot: true }),
      alocacao({ id: "a2", nome_snapshot: "Ana", grupo_dia_id: "g1" }),
      alocacao({ id: "a3", nome_snapshot: "Caio" }),
      alocacao({ id: "a4", nome_snapshot: "Removido", status: "cancelado" }),
      alocacao({ id: "a5", nome_snapshot: "Outra unidade", sabado_id: "s2" }),
    ]);
    expect(montado.grupos[0].membros.map(m => m.nome_snapshot)).toEqual(["Zeca", "Ana"]);
    expect(montado.individuais.map(m => m.nome_snapshot)).toEqual(["Caio"]);
    expect(montado.total).toBe(3);
  });
});

describe("explicação da transferência", () => {
  it("no mesmo dia mantém o saldo registrado", () => {
    expect(efeitoDaTransferencia({ dia: "2026-11-07", unidade: "bessa" }, { dia: "2026-11-07", unidade: "tambau" }, false))
      .toContain("O saldo de horas registrado para 07/11/2026 é mantido");
  });
  it("em outro sábado registra nova escala com o saldo do momento", () => {
    expect(efeitoDaTransferencia({ dia: "2026-11-07", unidade: "bessa" }, { dia: "2026-11-14", unidade: "bessa" }, true))
      .toContain("uma nova é registrada em 14/11/2026 (Bessa)");
  });
});
