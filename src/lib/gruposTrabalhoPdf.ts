import jsPDF from "jspdf";
import type { ColaboradorGrupo, GrupoMembro, GrupoModelo } from "./escalaTrabalhoGrupos";

export interface DadosGruposPdf {
  grupos: GrupoModelo[];
  membros: GrupoMembro[];
  colaboradores: ColaboradorGrupo[];
}

export function criarGruposTrabalhoPdf(dados: DadosGruposPdf, selecionados: string[], atualizadoEm = new Date()) {
  const grupos = dados.grupos.filter(g => selecionados.includes(g.id)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (!grupos.length) throw new Error("Selecione pelo menos um grupo.");
  const pdf = new jsPDF({ format: "a4", unit: "mm" });
  const margem = 15;
  let y = 0;
  const escrever = (texto: string, tamanho: number, negrito = false) => {
    pdf.setFont("helvetica", negrito ? "bold" : "normal");
    pdf.setFontSize(tamanho);
    const linhas: string[] = pdf.splitTextToSize(texto, 180);
    for (const linha of linhas) {
      if (y + tamanho * 0.45 > 275) { pdf.addPage(); cabecalho(true); }
      pdf.text(linha, margem, y);
      y += tamanho * 0.45;
    }
    y += 2;
  };
  let grupoAtual: GrupoModelo;
  function cabecalho(continuacao = false) {
    y = 20;
    pdf.setTextColor(0);
    escrever("GRUPOS DE TRABALHO", 12, true);
    escrever(`${grupoAtual.nome}${continuacao ? " — continuação" : ""}`, 22, true);
    if (!grupoAtual.ativo) escrever("GRUPO INATIVO", 11, true);
    pdf.setDrawColor(0);
    pdf.line(margem, y, 195, y);
    y += 9;
  }
  grupos.forEach((grupo, indice) => {
    grupoAtual = grupo;
    if (indice) pdf.addPage();
    cabecalho();
    const integrantes = dados.membros.filter(m => m.grupo_id === grupo.id).map(m => ({
      ...m, pessoa: dados.colaboradores.find(c => c.id === m.colaborador_id),
    })).sort((a, b) => (a.pessoa?.nome ?? "").localeCompare(b.pessoa?.nome ?? "", "pt-BR"));
    const lideres = integrantes.filter(m => m.is_lider);
    escrever(lideres.length ? `LÍDER(ES): ${lideres.map(m => m.pessoa?.nome ?? "Cadastro indisponível").join(", ")}` : "LÍDER: não definido", 14, true);
    y += 3;
    escrever(`INTEGRANTES (${integrantes.length})`, 12, true);
    if (!integrantes.length) escrever("Nenhum integrante cadastrado.", 12);
    integrantes.forEach((m, i) => {
      const nome = m.pessoa?.nome ?? "Cadastro indisponível";
      pdf.setFontSize(13);
      pdf.setFont("helvetica", "bold");
      const nomeLinhas = pdf.splitTextToSize(`${i + 1}. ${nome}${m.is_lider ? " — LÍDER" : ""}`, 180).length;
      pdf.setFontSize(11);
      pdf.setFont("helvetica", "normal");
      const detalhe = `Unidade: ${m.pessoa?.unidade ?? "Não informada"} | Setor: ${m.pessoa?.setor ?? "Não informado"}${m.pessoa && m.pessoa.status !== "ativo" ? " | Colaborador inativo" : ""}`;
      const detalheLinhas = pdf.splitTextToSize(detalhe, 180).length;
      if (y + nomeLinhas * 13 * 0.45 + detalheLinhas * 11 * 0.45 + 10 > 275) { pdf.addPage(); cabecalho(true); }
      escrever(`${i + 1}. ${nome}${m.is_lider ? " — LÍDER" : ""}`, 13, true);
      escrever(detalhe, 11);
      y += 3;
    });
  });
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.text(`Atualizado em ${atualizadoEm.toLocaleDateString("pt-BR")} • Página ${i} de ${paginas}`, margem, 287);
  }
  return pdf;
}