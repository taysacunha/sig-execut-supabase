import { describe, expect, it } from "vitest";
import { criarGruposTrabalhoPdf, type DadosGruposPdf } from "./gruposTrabalhoPdf";

const grupo = (id: string) => ({ id, nome: `Grupo ${id}`, descricao: null, ativo: true, created_at: "", updated_at: "", created_by: null });
const dados: DadosGruposPdf = { grupos: [grupo("A"), grupo("B"), grupo("C")], membros: [], colaboradores: [] };
describe("PDF dos grupos de trabalho", () => {
  it("recusa seleção vazia ou inexistente", () => {
    expect(() => criarGruposTrabalhoPdf(dados, [])).toThrow("Selecione pelo menos um grupo.");
    expect(() => criarGruposTrabalhoPdf(dados, ["inexistente"])).toThrow();
  });
  it("inclui apenas os grupos escolhidos, uma folha por grupo", () => {
    expect(criarGruposTrabalhoPdf(dados, ["B"]).getNumberOfPages()).toBe(1);
    expect(criarGruposTrabalhoPdf(dados, ["A", "C"]).getNumberOfPages()).toBe(2);
    expect(criarGruposTrabalhoPdf(dados, dados.grupos.map(g => g.id)).getNumberOfPages()).toBe(3);
  });
  it("continua grupos grandes sem omitir integrantes", () => {
    const pessoas = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, nome: `Pessoa ${i}`, status: "ativo", unidade_id: null, setor_titular_id: null, unidade: "Bessa", setor: "Administrativo" }));
    const pdf = criarGruposTrabalhoPdf({ grupos: [grupo("A")], colaboradores: pessoas, membros: pessoas.map(p => ({ id: p.id, grupo_id: "A", colaborador_id: p.id, is_lider: false, created_at: "", updated_at: "", created_by: null })) }, ["A"]);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    // The PDF must contain all names even when the group spans several pages.
    const conteudo = pdf.output();
    pessoas.forEach(p => expect(conteudo).toContain(p.nome));
  });
});