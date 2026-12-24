import { describe, expect, it } from "vitest";
import {
  expandirColaboradores, minutosDeCampos, minutosRestantes, motivosBaixaPara, MOTIVOS_DEBITO, primeiroDiaMes, sugestaoDePresenca, totaisQuitacao, valorHoraExtra,
  type BaixaHoras, type HoraLancada,
} from "./escalaTrabalhoHoras";
import type { GrupoMembro } from "./escalaTrabalhoGrupos";

const origem = (dados: Partial<HoraLancada> = {}) => ({ id: "h1", status: "ativo", minutos: 480, natureza: "debito", ...dados } as HoraLancada);
const baixa = (dados: Partial<BaixaHoras> = {}) => ({ id: "b1", origem_id: "h1", status: "ativo", minutos: 120, quitacao_id: null, valor_total: null, ...dados } as BaixaHoras);

describe("lançamento manual de horas", () => {
  it("permite compensação e não oferece atestado médico como dívida a compensar", () => {
    expect(MOTIVOS_DEBITO.map(m => m.valor)).toEqual(["compensacao", "consulta_medica", "falta", "outros"]);
  });
  it("converte 8h em 480 minutos e aceita minutos fracionados", () => {
    expect(minutosDeCampos("8", "0")).toBe(480);
    expect(minutosDeCampos("1", "30")).toBe(90);
  });
  it("recusa zero, minutos fora do relógio e números fracionados", () => {
    expect(minutosDeCampos("0", "0")).toBeNull();
    expect(minutosDeCampos("1", "60")).toBeNull();
    expect(minutosDeCampos("1.5", "0")).toBeNull();
  });
  it("expande grupos e pessoas sem duplicar quem já foi selecionado", () => {
    const membros = [
      { grupo_id: "g1", colaborador_id: "c1" }, { grupo_id: "g1", colaborador_id: "c2" }, { grupo_id: "g2", colaborador_id: "c3" },
    ] as GrupoMembro[];
    expect(expandirColaboradores(["c1", "c4"], ["g1"], membros)).toEqual(["c1", "c2", "c4"]);
  });
});

describe("sugestões semiautomáticas de presença", () => {
  it("quem deve 2h e trabalha 3h abate 2h e recebe 1h extra", () => {
    expect(sugestaoDePresenca(120, 180)).toMatchObject({ compensar: 120, extra: 60, debitoRestante: 0 });
  });
  it("quem deve 4h e trabalha 3h fica devendo 1h, sem crédito", () => {
    expect(sugestaoDePresenca(240, 180)).toMatchObject({ compensar: 180, extra: 0, debitoRestante: 60 });
  });
  it("sem dívida, as 3h trabalhadas viram crédito apenas se o usuário aplicar a sugestão", () => {
    expect(sugestaoDePresenca(0, 180)).toMatchObject({ compensar: 0, extra: 180, debitoRestante: 0 });
  });
});

describe("baixas parciais e prevenção de reuso", () => {
  it("8h menos 2h e depois mais 2h deixam 4h", () => {
    const h = origem();
    const restantes6h = minutosRestantes(h, [baixa({ id: "b1", minutos: 120 })]);
    expect(restantes6h).toBe(360);
    expect(minutosRestantes(h, [baixa({ id: "b1" }), baixa({ id: "b2" })])).toBe(240);
  });
  it("baixa estornada volta a disponibilizar os minutos, sem apagar o histórico", () => {
    expect(minutosRestantes(origem(), [baixa({ status: "estornado" })])).toBe(480);
  });
  it("origem estornada não pode ser utilizada novamente", () => {
    expect(minutosRestantes(origem({ status: "estornado" }), [])).toBe(0);
  });
  it("débito usa trabalho no sábado; crédito usa folga ou saída antecipada", () => {
    expect(motivosBaixaPara("debito").map(m => m.valor)).toEqual(["trabalho_sabado", "desconto_folha", "outros"]);
    expect(motivosBaixaPara("credito").map(m => m.valor)).toEqual(["folga", "saida_antecipada", "outros"]);
  });
});

describe("quitação financeira de horas extras", () => {
  it("5h a R$ 80 resultam em R$ 400", () => expect(valorHoraExtra(300, 80)).toBe(400));
  it("usa o primeiro dia da competência e não cria data inválida ao limpar o campo", () => {
    expect(primeiroDiaMes("2026-11-20")).toBe("2026-11-01");
    expect(primeiroDiaMes("")).toBe("");
  });
  it("calcula proporcionalmente 1h30 a R$ 80", () => expect(valorHoraExtra(90, 80)).toBe(120));
  it("soma horas e valores ativos da quitação, sem incluir itens estornados", () => {
    expect(totaisQuitacao("q1", [
      baixa({ id: "b1", quitacao_id: "q1", minutos: 300, valor_total: 400 }),
      baixa({ id: "b2", quitacao_id: "q1", minutos: 60, valor_total: 80 }),
      baixa({ id: "b3", quitacao_id: "q1", minutos: 60, valor_total: 80, status: "estornado" }),
      baixa({ id: "b4", quitacao_id: "q2", minutos: 60, valor_total: 80 }),
    ])).toEqual({ minutos: 360, valor: 480 });
  });
});
