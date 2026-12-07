import jsPDF from "jspdf";
import { format } from "date-fns";
import { formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import {
  contextoTermo, formatarCpf, substituirVariaveisTermo, validarDadosTermo,
  type AlinhamentoTermo, type DadosTermo, type ImagemTermo, type ParticipanteTermo,
} from "@/lib/escalaTrabalhoTermos";

const MARGEM = 20;
const LARGURA_UTIL = 170;
const RODAPE_Y = 270;
const ALTURA_LINHA = 5.2;

function xAlinhado(alinhamento: AlinhamentoTermo) {
  if (alinhamento === "centro") return MARGEM + LARGURA_UTIL / 2;
  if (alinhamento === "direita") return MARGEM + LARGURA_UTIL;
  return MARGEM;
}

function desenharImagem(pdf: jsPDF, imagem: ImagemTermo, y: number, alinhamento: AlinhamentoTermo, larguraMaxima: number, alturaMaxima: number) {
  const escala = Math.min(larguraMaxima / imagem.largura, alturaMaxima / imagem.altura, 1);
  const largura = Math.max(1, imagem.largura * escala);
  const altura = Math.max(1, imagem.altura * escala);
  const x = alinhamento === "centro" ? MARGEM + (LARGURA_UTIL - largura) / 2
    : alinhamento === "direita" ? MARGEM + LARGURA_UTIL - largura : MARGEM;
  pdf.addImage(imagem.dataUrl, "PNG", x, y, largura, altura);
  return altura;
}

function quebrarParagrafo(pdf: jsPDF, texto: string, largura: number) {
  const linhas: string[] = [];
  let atual = "";
  texto.trim().split(/\s+/).filter(Boolean).forEach(palavra => {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (atual && pdf.getTextWidth(tentativa) > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = tentativa;
  });
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [""];
}

function desenharLinhaJustificada(pdf: jsPDF, linha: string, y: number, largura: number) {
  const palavras = linha.split(" ");
  if (palavras.length < 2) { pdf.text(linha, MARGEM, y); return; }
  const sobra = largura - pdf.getTextWidth(linha);
  const espaco = pdf.getTextWidth(" ") + sobra / (palavras.length - 1);
  let x = MARGEM;
  palavras.forEach(palavra => {
    pdf.text(palavra, x, y);
    x += pdf.getTextWidth(palavra) + espaco;
  });
}

/** Gera somente o documento: nenhum dado da escala ou das horas é gravado ou alterado. */
export function criarTermoCompensacaoPdf(dados: DadosTermo, emitidoEm = new Date()) {
  const erro = validarDadosTermo(dados);
  if (erro) throw new Error(erro);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  pdf.setProperties({
    title: `Minuta de Termo de Compensação ${dados.tipo === "individual" ? "Individual" : "Coletivo"}`,
    subject: "Minuta para conferência e assinatura — sem alteração de lançamentos",
    creator: "SIG Execut",
  });
  const contexto = contextoTermo(dados, emitidoEm);
  let y = 15;

  const novaPagina = () => { pdf.addPage(); y = 15; };
  const garantir = (altura: number) => { if (y + altura > RODAPE_Y) novaPagina(); };
  const cabecalho = () => {
    if (dados.configuracao.imagemTopo) {
      y += desenharImagem(pdf, dados.configuracao.imagemTopo, y, dados.configuracao.alinhamentoTopo, 170, 22) + 4;
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.text(pdf.splitTextToSize(dados.configuracao.empresa, LARGURA_UTIL), 105, y, { align: "center" });
    y += dados.configuracao.empresa.length > 85 ? 11 : 6;
    pdf.setFontSize(15);
    const titulo = `MINUTA DE TERMO DE COMPENSAÇÃO DE HORAS — ${dados.tipo.toUpperCase()}`;
    const tituloLinhas = pdf.splitTextToSize(titulo, LARGURA_UTIL) as string[];
    pdf.text(tituloLinhas, 105, y, { align: "center" });
    y += tituloLinhas.length * 7 + 2;
    pdf.setDrawColor(120);
    pdf.line(MARGEM, y, MARGEM + LARGURA_UTIL, y);
    y += 9;
  };
  cabecalho();

  const texto = dados.tipo === "individual" ? dados.configuracao.textoIndividual : dados.configuracao.textoColetivo;
  const textoPreenchido = substituirVariaveisTermo(texto, contexto);

  const escreverTexto = (conteudo: string) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(11);
    conteudo.split("\n").forEach(paragrafo => {
      if (!paragrafo.trim()) { y += 3; return; }
      const linhas = quebrarParagrafo(pdf, paragrafo, LARGURA_UTIL);
      linhas.forEach((linha, indice) => {
        garantir(ALTURA_LINHA);
        const alinhamento = dados.configuracao.alinhamentoTexto;
        if (alinhamento === "justificado" && indice < linhas.length - 1) desenharLinhaJustificada(pdf, linha, y, LARGURA_UTIL);
        else pdf.text(linha, xAlinhado(alinhamento), y, { align: alinhamento === "centro" ? "center" : alinhamento === "direita" ? "right" : "left" });
        y += ALTURA_LINHA;
      });
      y += 2;
    });
  };

  const quadroParticipantes = (participantes: ParticipanteTermo[]) => {
    const larguras = [45, 27, 42, 20, 36];
    const cabecalhos = ["Colaborador", "CPF", "Unidade / Setor", "A compensar", "Assinatura"];
    const desenharCabecalho = () => {
      garantir(13);
      pdf.setFillColor(235, 235, 235);
      pdf.setDrawColor(130);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      let x = MARGEM;
      cabecalhos.forEach((cabecalho, indice) => {
        pdf.setFillColor(235, 235, 235);
        pdf.setDrawColor(130);
        pdf.setTextColor(0);
        pdf.rect(x, y, larguras[indice], 9, "FD");
        pdf.text(cabecalho, x + 2, y + 5.5);
        x += larguras[indice];
      });
      y += 9;
    };
    desenharCabecalho();
    participantes.forEach(participante => {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      const celulas = [
        participante.nome,
        formatarCpf(participante.cpf),
        `${participante.unidade}\n${participante.setor}`,
        formatarMinutos(dados.minutosCompensar!),
        "\n________________",
      ].map((valor, indice) => pdf.splitTextToSize(valor, larguras[indice] - 4) as string[]);
      const altura = Math.max(16, Math.max(...celulas.map(c => c.length)) * 4 + 5);
      if (y + altura > RODAPE_Y) { novaPagina(); desenharCabecalho(); }
      let x = MARGEM;
      celulas.forEach((linhas, indice) => {
        pdf.rect(x, y, larguras[indice], altura);
        pdf.text(linhas, x + 2, y + 4.5);
        x += larguras[indice];
      });
      y += altura;
    });
    y += 8;
  };

  if (dados.tipo === "coletivo") {
    const partes = textoPreenchido.split("{tabela_colaboradores}");
    escreverTexto(partes[0]);
    quadroParticipantes(dados.participantes);
    if (partes[1]) escreverTexto(partes.slice(1).join("{tabela_colaboradores}"));
  } else escreverTexto(textoPreenchido);

  garantir(49);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(`${dados.configuracao.localAssinatura}, ${contexto["{data_extenso}"]}.`, 190, y, { align: "right" });
  y += 22;
  if (dados.tipo === "individual") {
    pdf.line(25, y, 95, y);
    pdf.line(115, y, 185, y);
    pdf.setFontSize(8.5);
    pdf.text(pdf.splitTextToSize(dados.participantes[0].nome, 68), 60, y + 5, { align: "center" });
    pdf.text("Assinatura do(a) colaborador(a)", 60, y + 10, { align: "center" });
    pdf.text("Assinatura da empregadora", 150, y + 5, { align: "center" });
  } else {
    pdf.line(60, y, 150, y);
    pdf.setFontSize(9);
    pdf.text("Assinatura da empregadora", 105, y + 5, { align: "center" });
  }

  const paginas = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    pdf.setPage(pagina);
    let rodapeY = 276;
    if (dados.configuracao.imagemRodape) {
      const altura = desenharImagem(pdf, dados.configuracao.imagemRodape, rodapeY, dados.configuracao.alinhamentoRodape, 170, 8);
      rodapeY += altura + 1;
    }
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(80);
    pdf.text(pdf.splitTextToSize(dados.configuracao.textoRodape, 108), MARGEM, 288);
    pdf.text(`Emitido em ${format(emitidoEm, "dd/MM/yyyy HH:mm")}`, 190, 288, { align: "right" });
    pdf.text(`Página ${pagina} de ${paginas}`, 190, 293, { align: "right" });
    pdf.setTextColor(0);
  }
  return pdf;
}
