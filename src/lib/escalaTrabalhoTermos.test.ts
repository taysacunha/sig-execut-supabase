import { describe, expect, it } from "vitest";
import { criarTermoCompensacaoPdf } from "./escalaTrabalhoTermosPdf";
import {
  CONFIGURACAO_TERMOS_PADRAO, contextoTermo, formatarCpf, nomeArquivoTermo, participantesDoTermo,
  substituirVariaveisTermo, validarDadosTermo, type DadosTermo,
} from "./escalaTrabalhoTermos";
import type { ColaboradorGrupo, GrupoMembro } from "./escalaTrabalhoGrupos";

const pessoas: ColaboradorGrupo[] = [
  { id: "a", nome: "Ana Souza", status: "ativo", unidade_id: "u1", setor_titular_id: "s1", cargo_id: "c1", unidade: "Bessa", setor: "Comercial", cargo: "Coordenadora" },
  { id: "b", nome: "Bruno Lima", status: "ativo", unidade_id: "u2", setor_titular_id: "s2", cargo_id: null, unidade: "Tambaú", setor: "Apoio", cargo: "Sem cargo" },
];
const membros = [
  { id: "m1", grupo_id: "g1", colaborador_id: "a", is_lider: true, created_at: "", updated_at: "" },
  { id: "m2", grupo_id: "g1", colaborador_id: "b", is_lider: false, created_at: "", updated_at: "" },
] as GrupoMembro[];

function dados(tipo: "individual" | "coletivo" = "individual"): DadosTermo {
  return {
    tipo, dia: "2026-11-07", turno: "Manhã", horaInicio: "08:00", horaFim: "11:00",
    minutosTrabalhados: 180, minutosCompensar: 180,
    participantes: participantesDoTermo(pessoas, tipo === "individual" ? ["a"] : [], tipo === "coletivo" ? ["g1"] : [], membros, { a: "12345678909" }),
    configuracao: structuredClone(CONFIGURACAO_TERMOS_PADRAO),
  };
}

describe("Minutas de compensação", () => {
  it("expande grupos sem repetir quem também foi selecionado individualmente", () => {
    const participantes = participantesDoTermo(pessoas, ["a"], ["g1"], membros);
    expect(participantes.map(p => p.id)).toEqual(["a", "b"]);
    expect(participantes[0]).toMatchObject({ cargo: "Coordenadora", unidade: "Bessa", setor: "Comercial" });
  });

  it("substitui todos os campos dinâmicos com os valores preenchidos", () => {
    const contexto = contextoTermo(dados(), new Date("2026-12-07T12:00:00Z"));
    const texto = substituirVariaveisTermo("{nome_colaborador}|{cpf}|{cargo}|{unidade}|{setor}|{data}|{turno}|{horario}|{horas_trabalhadas}|{horas_compensar}|{data_emissao}", contexto);
    expect(texto).toBe("Ana Souza|123.456.789-09|Coordenadora|Bessa|Comercial|07/11/2026|Manhã|das 08:00 às 11:00|3h|3h|07/12/2026");
  });

  it("valida seleção, data, durações e horários antes de gerar", () => {
    expect(validarDadosTermo({ ...dados(), participantes: [] })).toMatch(/ao menos um/);
    expect(validarDadosTermo({ ...dados("coletivo"), participantes: [dados().participantes[0], dados().participantes[0]] })).toBeNull();
    expect(validarDadosTermo({ ...dados(), dia: "2026-02-31" })).toMatch(/data/);
    expect(validarDadosTermo({ ...dados(), minutosCompensar: 0 })).toMatch(/compensar/);
    expect(validarDadosTermo({ ...dados(), horaFim: "07:00" })).toMatch(/posterior/);
  });

  it("gera termo individual em A4 sem alterar os participantes", () => {
    const entrada = dados(); const antes = structuredClone(entrada);
    const pdf = criarTermoCompensacaoPdf(entrada, new Date("2026-12-07T12:00:00Z"));
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210);
    expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(297);
    expect(pdf.getNumberOfPages()).toBe(1);
    expect(new Uint8Array(pdf.output("arraybuffer")).length).toBeGreaterThan(1000);
    expect(entrada).toEqual(antes);
    expect(nomeArquivoTermo(entrada)).toContain("Individual_Ana_Souza_2026-11-07");
  });

  it("pagina o quadro coletivo e conserva todos os participantes", () => {
    const entrada = dados("coletivo");
    entrada.participantes = Array.from({ length: 40 }, (_, i) => ({ ...entrada.participantes[i % 2], id: `p${i}`, nome: `Colaborador ${String(i + 1).padStart(2, "0")}` }));
    const pdf = criarTermoCompensacaoPdf(entrada);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(entrada.participantes).toHaveLength(40);
  });

  it("formata CPF sem inventar dado ausente", () => {
    expect(formatarCpf("12345678909")).toBe("123.456.789-09");
    expect(formatarCpf(null)).toBe("Não informado");
  });
});
