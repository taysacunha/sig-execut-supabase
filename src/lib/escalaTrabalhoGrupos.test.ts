import { describe, expect, it } from "vitest";
import { filtrarColaboradoresGrupo, selecionarIntegrantes, validarGrupoModelo } from "./escalaTrabalhoGrupos";
import type { ColaboradorGrupo } from "./escalaTrabalhoGrupos";

const pessoas: ColaboradorGrupo[] = [
  { id: "a", nome: "João", status: "ativo", unidade_id: "bessa", setor_titular_id: "rh", unidade: "Bessa", setor: "RH" },
  { id: "b", nome: "Maria", status: "ativo", unidade_id: "tambau", setor_titular_id: "sti", unidade: "Tambaú", setor: "STI" },
  { id: "c", nome: "José", status: "inativo", unidade_id: "bessa", setor_titular_id: "rh", unidade: "Bessa", setor: "RH" },
];

describe("Grupos-modelo da Escala de Trabalho", () => {
  it("seleção rápida não duplica integrante já selecionado e preserva sua liderança", () => {
    expect(selecionarIntegrantes([{ colaborador_id: "a", is_lider: true }], ["a", "b", "b"]))
      .toEqual([{ colaborador_id: "a", is_lider: true }, { colaborador_id: "b", is_lider: false }]);
  });
  it("permite mais de um líder no modelo", () => {
    expect(validarGrupoModelo("Grupo A", [{ colaborador_id: "a", is_lider: true }, { colaborador_id: "b", is_lider: true }])).toBeNull();
  });
  it("bloqueia duplicidade dentro do mesmo grupo", () => {
    expect(validarGrupoModelo("Grupo A", [{ colaborador_id: "a", is_lider: true }, { colaborador_id: "a", is_lider: false }])).not.toBeNull();
  });
  it("seleciona por nome sem acentos, unidade e setor sem oferecer inativos", () => {
    expect(filtrarColaboradoresGrupo(pessoas, "jo", ["bessa"], ["rh"]).map(c => c.id)).toEqual(["a"]);
    expect(filtrarColaboradoresGrupo(pessoas, "", ["tambau"], ["sti"]).map(c => c.id)).toEqual(["b"]);
    expect(filtrarColaboradoresGrupo(pessoas, "", [], []).map(c => c.id)).toEqual(["a", "b"]);
  });
});