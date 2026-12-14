import jsPDF from "jspdf";
import { labelPeriodoVenda } from "@/lib/feriasVenda";
import { format, isValid, parseISO } from "date-fns";

/** Only stored preferences are exported; this report does not schedule vacations. */
export interface FormularioDadosPreenchidos {
  ano_referencia: number;
  periodo1_mes: number | null;
  periodo2_mes: number | null;
  periodo3_mes: number | null;
  periodo1_quinzena?: string | null;
  periodo2_quinzena?: string | null;
  periodo3_quinzena?: string | null;
  periodo1_data?: string | null;
  periodo2_data?: string | null;
  periodo3_data?: string | null;
  periodo_preferencia: number | null;
  data_inicio_preferencia?: string | null;
  data_inicio_q2_preferencia?: string | null;
  modo_periodo?: string | null;
  vender_dias: boolean | null;
  dias_vender: number | null;
  quinzena_venda?: number | null;
  observacao?: string | null;
  status: string | null;
  colaborador?: { nome: string; setor_titular?: { nome: string } | null } | null;
}

const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const statusLabels: Record<string, string> = { pendente: "Pendente", aprovado: "Aprovado", rejeitado: "Rejeitado", em_analise: "Em análise" };
const naoInformado = "Não informado";

function dataPreenchida(value?: string | null) {
  if (!value) return naoInformado;
  const date = parseISO(value);
  return isValid(date) ? format(date, "dd/MM/yyyy") : value;
}

function opcao(mes: number | null, quinzena?: string | null, data?: string | null) {
  const partes: string[] = [];
  if (mes && meses[mes - 1]) partes.push(meses[mes - 1]);
  if (quinzena === "1" || quinzena === "2") partes.push(`${quinzena}ª quinzena`);
  if (data) partes.push(`Dia: ${dataPreenchida(data)}`);
  return partes.join("\n") || naoInformado;
}

export function formularioDadosLinha(f: FormularioDadosPreenchidos): string[] {
  const mesPreferido = f.periodo_preferencia === 1 ? f.periodo1_mes : f.periodo_preferencia === 2 ? f.periodo2_mes : f.periodo_preferencia === 3 ? f.periodo3_mes : null;
  return [
    `${f.colaborador?.nome || naoInformado}\n${f.colaborador?.setor_titular?.nome || "Sem setor"}`,
    f.modo_periodo === "30" ? "30 dias direto" : f.modo_periodo === "15_15" ? "15/15 dias" : naoInformado,
    opcao(f.periodo1_mes, f.periodo1_quinzena, f.periodo1_data),
    opcao(f.periodo2_mes, f.periodo2_quinzena, f.periodo2_data),
    opcao(f.periodo3_mes, f.periodo3_quinzena, f.periodo3_data),
    f.periodo_preferencia ? `${f.periodo_preferencia}ª opção${mesPreferido ? `\n${meses[mesPreferido - 1]}` : ""}` : naoInformado,
    `1º início: ${dataPreenchida(f.data_inicio_preferencia)}${f.modo_periodo === "30" ? "" : `\n2º início: ${dataPreenchida(f.data_inicio_q2_preferencia)}`}`,
    f.vender_dias === true ? `Sim${f.dias_vender != null ? ` (${f.dias_vender} dias)` : " (quantidade não informada)"}${f.quinzena_venda && f.modo_periodo !== "30" ? `\n${labelPeriodoVenda(f.quinzena_venda)}` : ""}` : f.vender_dias === false ? "Não" : naoInformado,
    f.observacao?.trim() || naoInformado,
    f.status ? statusLabels[f.status] || f.status : naoInformado,
  ];
}

export function criarFormularioDadosPdf(formularios: FormularioDadosPreenchidos[], ano: number, filtros: string, emitidoEm = new Date()) {
  const registros = formularios.filter(f => f.ano_referencia === ano);
  if (!registros.length) throw new Error("Nenhum formulário cadastrado para os filtros selecionados.");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  pdf.setProperties({ title: `Dados Preenchidos - Formulários Anuais ${ano}`, subject: "Conferência de preferências cadastradas" });
  const margin = 10;
  const widths = [37, 18, 25, 25, 25, 23, 33, 20, 49, 22];
  const headers = ["Colaborador / Setor", "Formato", "1ª opção", "2ª opção", "3ª opção", "Preferência", "Datas de início preenchidas", "Venda solicitada", "Observações", "Status"];
  const bottom = 194;
  const lineHeight = 3.5;
  let y = 0;

  const pageHeader = () => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text("Dados Preenchidos - Formulários Anuais de Férias", margin, 14);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    const info = pdf.splitTextToSize(`Ano: ${ano} | ${registros.length} formulário(s) | ${filtros}`, 277) as string[];
    pdf.text(info, margin, 20);
    const noteY = 20 + info.length * 3.5;
    pdf.text("Preferências cadastradas; não representam férias efetivadas nem venda realizada.", margin, noteY);
    y = noteY + 4;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    let x = margin;
    headers.forEach((header, index) => {
      const width = widths[index];
      pdf.setDrawColor(150);
      pdf.setFillColor(235, 235, 235);
      pdf.rect(x, y, width, 12, "FD");
      pdf.text(pdf.splitTextToSize(header, width - 4), x + 2, y + 4);
      x += width;
    });
    y += 12;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
  };

  pageHeader();
  registros.slice().sort((a, b) => (a.colaborador?.nome || "").localeCompare(b.colaborador?.nome || "", "pt-BR")).forEach(f => {
    let cells = formularioDadosLinha(f).map((text, index) => pdf.splitTextToSize(text, widths[index] - 4) as string[]);
    // Split exceptionally long observations over pages without discarding any text.
    while (cells.some(cell => cell.length)) {
      let count = Math.max(...cells.map(cell => cell.length));
      let height = count * lineHeight + 4;
      if (y + height > bottom && y > 60) {
        pdf.addPage();
        pageHeader();
      }
      count = Math.min(count, Math.floor((bottom - y - 4) / lineHeight));
      if (count < 1) { pdf.addPage(); pageHeader(); continue; }
      height = count * lineHeight + 4;
      let x = margin;
      cells.forEach((cell, index) => {
        pdf.setDrawColor(185);
        pdf.rect(x, y, widths[index], height);
        const lines = cell.slice(0, count);
        if (lines.length) pdf.text(lines, x + 2, y + 4);
        x += widths[index];
      });
      cells = cells.map(cell => cell.slice(count));
      y += height;
    }
  });
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setFontSize(7);
    pdf.text(`Uso interno | Emitido em ${format(emitidoEm, "dd/MM/yyyy HH:mm")}`, margin, 203);
    pdf.text(`Página ${page} de ${pages}`, 287, 203, { align: "right" });
  }
  return pdf;
}