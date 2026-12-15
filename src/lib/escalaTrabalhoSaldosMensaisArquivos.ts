import jsPDF from "jspdf";
import * as XLSX from "xlsx";
import type { TabelaHe } from "./escalaTrabalhoRelatorios";
import { neutralizarFormulaCsv } from "./csvSeguro";
export function pdfSaldosMensais(tabela: TabelaHe, titulo: string) {
  const doc = new jsPDF({ orientation: "landscape", format: "a3" }); const w = 400 / tabela.cabecalhos.length;
  let y = 0;
  function cabecalho() { y = 16; doc.setFontSize(13); doc.text(titulo, 10, y); y += 7; doc.setFontSize(8); doc.text("Saldo pelas origens até o fim do mês, na situação atual. Previsão não efetua pagamento nem abate débitos.", 10, y); y += 5; doc.text("Previsão usa tarifa atual e crédito disponível acumulado; preparado/pago usa valores preservados. Saldos mensais não se somam.", 10, y); y += 6; doc.setFontSize(7); tabela.cabecalhos.forEach((c, i) => doc.text(doc.splitTextToSize(c, w - 3), 10 + i * w, y)); y += 15; }
  cabecalho();
  for (const l of tabela.linhas) { const celulas = l.celulas.map(c => doc.splitTextToSize(c, w - 3) as string[]); const h = Math.max(...celulas.map(c => c.length)) * 3.5 + 4; if (y + h > 280) { doc.addPage(); cabecalho(); } celulas.forEach((c, i) => doc.text(c, 10 + i * w, y)); doc.setDrawColor(180); doc.line(10, y + h - 3, 410, y + h - 3); y += h; }
  return doc;
}
export function planilhaSaldosMensais(tabela: TabelaHe, arquivo: string) {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([tabela.cabecalhos, ...tabela.linhas.map(l => l.celulas)].map(row => row.map(neutralizarFormulaCsv))), "Saldos mensais"); XLSX.writeFile(wb, arquivo);
}
