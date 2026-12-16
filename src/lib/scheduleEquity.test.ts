import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { equalizeLoad, equityTieRank } from "./scheduleEquity";
import { __equityTesting, type EquityTestBroker, type EquityTestContext, type EquityTestDemand } from "./scheduleGenerator";

const { rebalanceExternalEquity, registerExternal, checkAbsoluteRules } = __equityTesting;

// Semana de 23/11/2026 (segunda) a 29/11/2026 (domingo)
const DIAS: Record<string, [string, string]> = {
  seg: ["2026-11-23", "monday"], ter: ["2026-11-24", "tuesday"], qua: ["2026-11-25", "wednesday"],
  qui: ["2026-11-26", "thursday"], sex: ["2026-11-27", "friday"],
};
const SEMANA = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

function corretor(id: string, extra: Partial<EquityTestBroker> = {}): EquityTestBroker {
  return {
    brokerId: id, brokerName: id, externalShiftCount: 0, lastExternalDate: null, availableWeekdays: SEMANA,
    internalLocation: null, recentSaturdayTotalCount: 0, previousWeekExternals: 0, externalLocationCount: 1,
    externalCredit: 2, targetExternals: 2, workedSaturdayLastWeek: false, ...extra,
  };
}

function vaga(local: string, dia: keyof typeof DIAS, elegiveis: string[]): EquityTestDemand {
  const [dateStr, dayOfWeek] = DIAS[dia];
  return {
    locationId: local, locationName: local, date: new Date(`${dateStr}T00:00:00`), dateStr, dayOfWeek, shift: "morning",
    startTime: "09:00", endTime: "13:00", eligibleBrokerIds: elegiveis, builderCompany: null, needsSameBroker: false,
    locationBrokerMap: new Map(elegiveis.map(id => [id, { available_morning: true, available_afternoon: true }])),
  };
}

function contexto(corretores: EquityTestBroker[], locais: string[]): EquityTestContext {
  return {
    assignments: [], brokerQueue: corretores, externalShiftTargets: new Map(), dailyExternalAssignments: new Map(),
    weekendExternalAssignments: new Map(), externalLocations: locais.map(id => ({ id, name: id, builder_company: null, location_brokers: [] })),
    saturdayBessaExternalCount: new Map(), lastWeekExternals: [], allocatedExternalDays: new Map(), mandatoryReservations: new Map(),
    saturdayInternalWorkers: new Set(), saturdayExternalWorkers: new Set(), locationRotationQueues: new Map(),
    locationAllocationsForQueueUpdate: [], internalLocationIds: new Set(["tambau"]), dailyBessaExternalCount: new Map(),
    activeBrokerIdsSet: new Set(corretores.map(c => c.brokerId)), weekSeed: 1,
  };
}

function entregar(ctx: EquityTestContext, demanda: EquityTestDemand, c: EquityTestBroker) {
  registerExternal(demanda, c, ctx);
  ctx.locationAllocationsForQueueUpdate.push({ location_id: demanda.locationId, broker_id: c.brokerId, assignment_date: demanda.dateStr });
}

const contagem = (ctx: EquityTestContext) => Object.fromEntries(ctx.brokerQueue.map(b => [b.brokerId, b.externalShiftCount]));

describe("equilíbrio final dos plantões externos (regras reais do gerador)", () => {
  it("ninguém fica com 2 enquanto um colega que pode assumir está com 0", () => {
    const ana = corretor("ana"), bia = corretor("bia");
    const ctx = contexto([ana, bia], ["botanic"]);
    const vagas = [vaga("botanic", "seg", ["ana", "bia"]), vaga("botanic", "qua", ["ana", "bia"])];
    vagas.forEach(v => entregar(ctx, v, ana));

    const trocas = rebalanceExternalEquity(ctx, vagas, 0);

    expect(contagem(ctx)).toEqual({ ana: 1, bia: 1 });
    expect(trocas).toHaveLength(1);
    expect(ctx.assignments).toHaveLength(2);
  });

  it("quem só pode um local ganha plantão por troca em ponte, quando um colega precisa mudar antes", () => {
    // versátil: só Nammos, com 3. ponte: Botanic e Nammos, com 2 no Botanic. restrito: só Botanic, com 0.
    const versatil = corretor("versatil"), ponte = corretor("ponte", { externalLocationCount: 2 }), restrito = corretor("restrito");
    const ctx = contexto([versatil, ponte, restrito], ["nammos", "botanic"]);
    const nammos = (["seg", "qua", "sex"] as const).map(d => vaga("nammos", d, ["versatil", "ponte"]));
    const botanic = (["ter", "qui"] as const).map(d => vaga("botanic", d, ["ponte", "restrito"]));
    nammos.forEach(v => entregar(ctx, v, versatil));
    botanic.forEach(v => entregar(ctx, v, ponte));

    const trocas = rebalanceExternalEquity(ctx, [...nammos, ...botanic], 0);

    expect(contagem(ctx)).toEqual({ versatil: 2, ponte: 2, restrito: 1 });
    expect(trocas.map(t => t.kind)).toEqual(["ponte", "ponte"]);
    // todas as vagas continuam cobertas, uma única vez
    expect(ctx.assignments).toHaveLength(5);
    expect(new Set(ctx.assignments.map(a => `${a.location_id}-${a.assignment_date}`)).size).toBe(5);
    // a fila de rodízio do local acompanha quem ficou com o plantão
    const fila = ctx.locationAllocationsForQueueUpdate.map(e => `${e.location_id}-${e.assignment_date}-${e.broker_id}`).sort();
    const real = ctx.assignments.map(a => `${a.location_id}-${a.assignment_date}-${a.broker_id}`).sort();
    expect(fila).toEqual(real);
  });

  it("não transfere quando a regra impede: colega indisponível no dia continua sem o plantão", () => {
    const ana = corretor("ana"), bia = corretor("bia", { availableWeekdays: ["saturday"] });
    const ctx = contexto([ana, bia], ["botanic"]);
    const vagas = [vaga("botanic", "seg", ["ana", "bia"]), vaga("botanic", "qua", ["ana", "bia"])];
    vagas.forEach(v => entregar(ctx, v, ana));

    expect(rebalanceExternalEquity(ctx, vagas, 0)).toHaveLength(0);
    expect(contagem(ctx)).toEqual({ ana: 2, bia: 0 });
  });

  it("não cria três dias seguidos de externo ao transferir", () => {
    const ana = corretor("ana"), bia = corretor("bia");
    const ctx = contexto([ana, bia], ["botanic", "nammos"]);
    const deAna = (["seg", "qua", "sex"] as const).map(d => vaga("botanic", d, ["ana"]));
    const disputada = vaga("nammos", "qua", ["ana", "bia"]);
    const deBia = [vaga("nammos", "ter", ["bia"]), vaga("nammos", "qui", ["bia"])];
    // ana 3 (seg, qua, sex) x bia 2: diferença de 1, nada a fazer
    deAna.forEach(v => entregar(ctx, v, ana));
    deBia.forEach(v => entregar(ctx, v, bia));
    expect(rebalanceExternalEquity(ctx, [...deAna, ...deBia, disputada], 0)).toHaveLength(0);
    expect(contagem(ctx)).toEqual({ ana: 3, bia: 2 });
  });

  it("nos passes normais ninguém passa de 2 externos, nem com compensação de sábado", () => {
    const ana = corretor("ana", { workedSaturdayLastWeek: true, externalShiftCount: 2 });
    const ctx = contexto([ana], ["botanic"]);
    const v = vaga("botanic", "sex", ["ana"]);
    for (const passe of [1, 2, 3, 4, 5]) {
      expect(checkAbsoluteRules(ana, v, ctx, passe).allowed).toBe(false);
    }
    // o 3º só pode ser considerado na emergência
    expect(checkAbsoluteRules(ana, v, ctx, 9).allowed).toBe(true);
  });
});

describe("equalizeLoad (modelo simples)", () => {
  function modelo(inicial: Record<string, string[]>, pode: Record<string, string[]>) {
    const estado = new Map(Object.entries(inicial).map(([k, v]) => [k, [...v]]));
    return {
      estado,
      adapter: {
        brokerIds: Object.keys(inicial),
        load: (id: string) => estado.get(id)!.length,
        slotsOf: (id: string) => [...estado.get(id)!],
        release: (s: string, id: string) => { estado.set(id, estado.get(id)!.filter(x => x !== s)); },
        take: (s: string, id: string) => { estado.get(id)!.push(s); },
        canTake: (s: string, id: string) => pode[id].includes(s),
      },
    };
  }

  it("três com um e zero com outro vira dois e um", () => {
    const { estado, adapter } = modelo({ a: ["x", "y", "z"], b: [] }, { a: ["x", "y", "z"], b: ["z"] });
    equalizeLoad(adapter);
    expect(estado.get("a")).toHaveLength(2);
    expect(estado.get("b")).toEqual(["z"]);
  });

  it("deixa tudo como estava quando nenhuma troca é permitida", () => {
    const { estado, adapter } = modelo({ a: ["x", "y", "z"], b: [] }, { a: ["x", "y", "z"], b: [] });
    expect(equalizeLoad(adapter)).toEqual([]);
    expect([...estado.get("a")!].sort()).toEqual(["x", "y", "z"]);
  });

  it("diferença de um plantão não gera troca", () => {
    const { adapter } = modelo({ a: ["x", "y"], b: ["z"] }, { a: ["x", "y", "z"], b: ["x", "y", "z"] });
    expect(equalizeLoad(adapter)).toEqual([]);
  });
});

describe("desempate rotativo", () => {
  it("a ordem entre corretores empatados muda de uma semana para outra", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const ordem = (semana: number) => [...ids].sort((x, y) => equityTieRank(x, semana) - equityTieRank(y, semana)).join("");
    expect(ordem(10)).toBe(ordem(10));
    expect(new Set([10, 11, 12, 13].map(ordem)).size).toBeGreaterThan(1);
  });
});
