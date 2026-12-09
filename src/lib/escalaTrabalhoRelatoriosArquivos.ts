import jsPDF from "jspdf";
import * as XLSX from "xlsx";
import { format } from "date-fns";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { formatarDinheiro } from "@/lib/escalaTrabalhoHoras";
import { CONFIGURACAO_TERMOS_PADRAO } from "@/lib/escalaTrabalhoTermos";
import {
  nomeCompetencia, planilhasHe, resumoAnualHe, tabelaAnualHe, tabelaDetalhadaHe,
  type FormatoRelatorioHe, type LinhaTabelaHe, type RelatorioHe, type TabelaHe, type TipoRelatorioHe,
} from "@/lib/escalaTrabalhoRelatorios";

export interface OpcoesRelatorioHePdf {
  tipo: TipoRelatorioHe;
  formato: FormatoRelatorioHe;
  inicio: string;
  fim: string;
  /** Descrição dos filtros aplicados, impressa no cabeçalho. */
  filtros: string;
  emitidoEm?: Date;
}

const MARGEM = 12;
const ALTURA_LINHA = 3.6;

function desenharTabela(pdf: jsPDF, tabela: TabelaHe, larguras: number[], direita: number[], fonte: number, limite: number, cabecalhoPagina: () => number) {
  const larguraTotal = larguras.reduce((s, l) => s + l, 0);
  let y = 0;
  const cabecalho = () => {
    y = cabecalhoPagina();
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(fonte); pdf.setTextColor(0);
    const textos = tabela.cabecalhos.map((texto, i) => pdf.splitTextToSize(texto, larguras[i] - 3) as string[]);
    const altura = Math.max(...textos.map(t => t.length)) * ALTURA_LINHA + 4.4;
    let x = MARGEM;
    textos.forEach((texto, i) => {
      pdf.setFillColor(225, 225, 225); pdf.setDrawColor(140);
      pdf.rect(x, y, larguras[i], altura, "FD");
      pdf.text(texto, direita.includes(i) ? x + larguras[i] - 1.5 : x + 1.5, y + 5, { align: direita.includes(i) ? "right" : "left" });
      x += larguras[i];
    });
    y += altura;
  };
  cabecalho();
  const desenhar = (linha: LinhaTabelaHe) => {
    if (linha.tipo === "titulo") {
      if (y + 7 + 14 > limite) { pdf.addPage(); cabecalho(); }
      pdf.setFillColor(70, 70, 70); pdf.setDrawColor(70);
      pdf.rect(MARGEM, y, larguraTotal, 7, "FD");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(fonte + 1); pdf.setTextColor(255);
      pdf.text(linha.celulas[0], MARGEM + 2, y + 4.8);
      pdf.setTextColor(0);
      y += 7;
      return;
    }
    const destaque = linha.tipo !== "item";
    pdf.setFont("helvetica", destaque ? "bold" : "normal"); pdf.setFontSize(fonte);
    // Totais usam as duas primeiras colunas juntas para o rótulo não quebrar em excesso.
    const mescla = destaque && linha.celulas[1] === "";
    const celulas = linha.celulas.map((texto, i) => {
      if (mescla && i === 1) return [] as string[];
      const largura = mescla && i === 0 ? larguras[0] + larguras[1] : larguras[i];
      return pdf.splitTextToSize(texto, largura - 3) as string[];
    });
    const altura = Math.max(...celulas.map(c => c.length), 1) * ALTURA_LINHA + 2.6;
    if (y + altura > limite) { pdf.addPage(); cabecalho(); pdf.setFont("helvetica", destaque ? "bold" : "normal"); pdf.setFontSize(fonte); }
    let x = MARGEM;
    celulas.forEach((texto, i) => {
      if (mescla && i === 1) { x += larguras[1]; return; }
      const largura = mescla && i === 0 ? larguras[0] + larguras[1] : larguras[i];
      const inicio = mescla && i === 0 ? MARGEM : x;
      pdf.setDrawColor(170);
      if (linha.tipo === "subtotal") pdf.setFillColor(243, 243, 243);
      else if (destaque) pdf.setFillColor(215, 215, 215);
      pdf.rect(inicio, y, largura, altura, destaque ? "FD" : "S");
      if (texto.length) pdf.text(texto, direita.includes(i) ? inicio + largura - 1.5 : inicio + 1.5, y + 4.1, { align: direita.includes(i) ? "right" : "left" });
      x += larguras[i];
    });
    y += altura;
  };
  tabela.linhas.forEach(desenhar);
  return y;
}

/** Somente leitura: a emissão do relatório não paga, estorna nem altera horas. */
export function criarRelatorioHePdf(relatorio: RelatorioHe, opcoes: OpcoesRelatorioHePdf) {
  if (!relatorio.meses.length) throw new Error("Nenhuma hora extra encontrada para os filtros selecionados.");
  const interno = opcoes.tipo === "interno";
  const anual = opcoes.formato === "anual";
  const emitidoEm = opcoes.emitidoEm ?? new Date();
  const pdf = new jsPDF({ orientation: anual ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const larguraPagina = anual ? 297 : 210;
  const alturaPagina = anual ? 210 : 297;
  const ano = Number(opcoes.inicio.slice(0, 4));
  const titulo = `Relatório de Horas Extras — ${interno ? "Uso interno" : "Contador"}${anual ? ` — Resumo anual ${ano}` : ""}`;
  const periodo = anual ? `Ano: ${ano}` : opcoes.inicio === opcoes.fim ? `Competência: ${nomeCompetencia(opcoes.inicio)}` : `Competências: ${nomeCompetencia(opcoes.inicio)} a ${nomeCompetencia(opcoes.fim)}`;
  pdf.setProperties({ title: titulo, subject: interno ? "Uso interno — contém valores" : "Contabilidade — horas extras sem valores", creator: "SIG Execut" });

  const cabecalhoPagina = () => {
    pdf.setTextColor(0);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
    pdf.text(CONFIGURACAO_TERMOS_PADRAO.empresa, MARGEM, 12);
    pdf.setFontSize(13);
    pdf.text(titulo, MARGEM, 19);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
    const resumo = `${periodo} | ${relatorio.totalColaboradores} colaborador(es) | ${formatarMinutos(relatorio.minutos)} de horas extras${interno ? ` | Total: ${formatarDinheiro(relatorio.valor)}` : ""}`;
    const linhas = pdf.splitTextToSize(`${resumo}\nFiltros: ${opcoes.filtros}`, larguraPagina - MARGEM * 2) as string[];
    pdf.text(linhas, MARGEM, 24.5);
    return 24.5 + linhas.length * 3.6 + 1.5;
  };

  const tabela = anual ? tabelaAnualHe(resumoAnualHe(relatorio, ano), opcoes.tipo) : tabelaDetalhadaHe(relatorio, opcoes.tipo);
  const larguras = anual ? [38, 26, ...Array.from({ length: 12 }, () => 15.5), 23]
    : interno ? [42, 27, 27, 19, 22, 24, 25] : [72, 36, 40, 38];
  const direita = anual ? Array.from({ length: 13 }, (_, i) => i + 2) : interno ? [3, 4, 5] : [3];
  const fim = desenharTabela(pdf, tabela, larguras, direita, anual ? 6.2 : 8, alturaPagina - 16, cabecalhoPagina);

  if (interno && fim + 12 <= alturaPagina - 16) {
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
    pdf.text(`A pagar (pendente): ${formatarDinheiro(relatorio.valorPendente)}   |   Já pago: ${formatarDinheiro(relatorio.valorPago)}   |   Total: ${formatarDinheiro(relatorio.valor)}`, MARGEM, fim + 7);
  }

  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(80);
    pdf.text(interno ? "Uso interno — contém valores. Considera pagamentos pendentes e pagos; estornados não entram." : "Documento para a contabilidade — sem valores. Estornos não entram.", MARGEM, alturaPagina - 9);
    pdf.text(`Emitido em ${format(emitidoEm, "dd/MM/yyyy HH:mm")}  |  Página ${pagina} de ${paginas}`, larguraPagina - MARGEM, alturaPagina - 9, { align: "right" });
  }
  pdf.setTextColor(0);
  return pdf;
}

export function criarPlanilhaHe(relatorio: RelatorioHe, tipo: TipoRelatorioHe, ano?: number) {
  if (!relatorio.meses.length) throw new Error("Nenhuma hora extra encontrada para os filtros selecionados.");
  const pasta = XLSX.utils.book_new();
  planilhasHe(relatorio, tipo, ano).forEach(aba => {
    const folha = XLSX.utils.aoa_to_sheet(aba.linhas);
    folha["!cols"] = aba.linhas[0].map((_, i) => ({ wch: i === 1 ? 34 : 18 }));
    XLSX.utils.book_append_sheet(pasta, folha, aba.nome);
  });
  return pasta;
}

export const salvarPlanilhaHe = (pasta: XLSX.WorkBook, nome: string) => XLSX.writeFile(pasta, `${nome}.xlsx`);
