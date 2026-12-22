import jsPDF from "jspdf";
import { resumoHoras, saldosAbertos, situacaoLancamento, situacaoSaldo } from "./escalaTrabalhoBaixas";
import { formatarDia, formatarMinutos } from "./escalaTrabalhoCalendario";
import type { ColaboradorGrupo } from "./escalaTrabalhoGrupos";
import { formatarDinheiro, minutosRestantes, nomeMotivo, nomeStatus, valorHoraExtra, type BaixaHoras, type HoraLancada, type QuitacaoHe } from "./escalaTrabalhoHoras";

export type ModeloSaldoPdf = "resumido" | "detalhado";
export interface DadosSaldoPdf { horas: HoraLancada[]; baixas: BaixaHoras[]; quitacoes: QuitacaoHe[]; colaboradores: ColaboradorGrupo[] }
export interface OpcoesSaldoPdf { selecionados: string[]; modelo: ModeloSaldoPdf; de?: string; ate?: string; valores?: boolean; estornados?: boolean }

/** Dados do PDF por colaborador; os saldos consideram só o que continua em aberto nos lançamentos do período. */
export function montarSaldosPdf(dados: DadosSaldoPdf, opcoes: OpcoesSaldoPdf) {
  return [...new Set(opcoes.selecionados)].map(id => {
    const pessoa = dados.colaboradores.find(c => c.id === id);
    const horas = dados.horas.filter(h => h.colaborador_id === id && (!opcoes.de || h.dia >= opcoes.de) && (!opcoes.ate || h.dia <= opcoes.ate))
      .sort((a, b) => a.dia.localeCompare(b.dia) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const resumo = resumoHoras(horas, dados.baixas, dados.quitacoes);
    const saldos = saldosAbertos(resumo);
    const tarifa = pessoa?.valor_hora_extra ?? null;
    const lancamentos = horas.filter(h => h.status === "ativo" || opcoes.estornados).map(h => {
      const restante = minutosRestantes(h, dados.baixas);
      return { origem: h, restante, baixado: h.status === "ativo" ? h.minutos - restante : 0, situacao: situacaoLancamento(h, dados.baixas, dados.quitacoes), baixas: dados.baixas.filter(b => b.origem_id === h.id && b.status === "ativo") };
    });
    return {
      id, nome: pessoa?.nome?.trim() || "Colaborador não encontrado", unidade: pessoa?.unidade ?? "Não informada", setor: pessoa?.setor ?? "Não informado", cargo: pessoa?.cargo ?? "Não informado",
      resumo, saldos, situacao: situacaoSaldo(resumo), lancamentos,
      valorEmpresa: tarifa === null ? null : valorHoraExtra(saldos.empresaDeve, tarifa),
    };
  }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function criarSaldoHorasPdf(dados: DadosSaldoPdf, opcoes: OpcoesSaldoPdf, emitidoEm = new Date()) {
  const pessoas = montarSaldosPdf(dados, opcoes);
  if (!pessoas.length) throw new Error("Selecione pelo menos um colaborador.");
  const detalhado = opcoes.modelo === "detalhado";
  const pdf = new jsPDF({ format: "a4", unit: "mm" });
  const margem = 15;
  let y = 0; let atual = "";
  const periodo = opcoes.de || opcoes.ate ? `Lançamentos de ${opcoes.de ? formatarDia(opcoes.de) : "início"} a ${opcoes.ate ? formatarDia(opcoes.ate) : "hoje"}` : "Todos os lançamentos";
  const dinheiro = (v: number) => formatarDinheiro(v).replace(/\u00a0/g, " ");
  function cabecalho(continuacao = false) {
    y = 18;
    escrever(`ESCALA DE TRABALHO — SALDO DE HORAS (${detalhado ? "DETALHADO" : "RESUMIDO"})`, 13, true);
    if (detalhado && atual) escrever(`${atual}${continuacao ? " — continuação" : ""}`, 16, true);
    escrever(`${periodo} • Posição em ${emitidoEm.toLocaleDateString("pt-BR")}${detalhado ? "" : " • Somente o que ainda não foi quitado"}`, 9);
    pdf.line(margem, y, 195, y);
    y += 7;
  }
  function escrever(texto: string, tamanho: number, negrito = false, recuo = 0) {
    pdf.setFont("helvetica", negrito ? "bold" : "normal");
    pdf.setFontSize(tamanho);
    for (const linha of pdf.splitTextToSize(texto, 180 - recuo) as string[]) {
      if (y + tamanho * 0.45 > 275) { pdf.addPage(); cabecalho(true); pdf.setFont("helvetica", negrito ? "bold" : "normal"); pdf.setFontSize(tamanho); }
      pdf.text(linha, margem + recuo, y);
      y += tamanho * 0.45;
    }
    y += 1.5;
  }
  const caber = (altura: number) => { if (y + altura > 275) { pdf.addPage(); cabecalho(true); } };
  const saldo = (p: typeof pessoas[number]) => {
    caber(30);
    escrever(`Créditos em aberto: ${formatarMinutos(p.resumo.credito)} | Débitos em aberto: ${formatarMinutos(p.resumo.debito)}${p.resumo.reservado ? ` | Hora extra aguardando pagamento: ${formatarMinutos(p.resumo.reservado)}` : ""}`, 10);
    escrever(`Saldo devedor a ser compensado pelo colaborador: ${formatarMinutos(p.saldos.colaboradorDeve)}`, 11, true);
    escrever(`Saldo a ser pago pela empresa: ${formatarMinutos(p.saldos.empresaDeve)}${opcoes.valores && p.saldos.empresaDeve ? ` (${p.valorEmpresa === null ? "cargo sem tarifa cadastrada" : `previsão pela tarifa atual do cargo: ${dinheiro(p.valorEmpresa)}`})` : ""}`, 11, true);
    escrever(`Situação: ${p.situacao}`, 10);
  };
  if (detalhado) pessoas.forEach((p, i) => {
    atual = p.nome;
    if (i) pdf.addPage();
    cabecalho();
    escrever(`Unidade: ${p.unidade} | Setor: ${p.setor} | Cargo: ${p.cargo}`, 10);
    y += 2;
    for (const tipo of ["credito", "debito"] as const) {
      const itens = p.lancamentos.filter(l => l.origem.natureza === tipo);
      caber(20);
      escrever(tipo === "credito" ? `CRÉDITOS — a empresa deve (${itens.length})` : `DÉBITOS — o colaborador deve (${itens.length})`, 12, true);
      if (!itens.length) escrever("Nenhum lançamento deste tipo no período.", 10);
      for (const l of itens) {
        caber(18);
        escrever(`${formatarDia(l.origem.dia)} — ${nomeMotivo(l.origem.motivo)} — Status: ${l.situacao}`, 10, true);
        escrever(`Lançado: ${formatarMinutos(l.origem.minutos)} | Baixado: ${formatarMinutos(l.baixado)} | Em aberto: ${formatarMinutos(l.restante)}`, 10, false, 4);
        if (l.origem.justificativa) escrever(l.origem.justificativa.replace(/\s*\n\s*/g, " • "), 9, false, 4);
        for (const b of l.baixas) escrever(`Baixa em ${formatarDia(b.dia)}: ${formatarMinutos(b.minutos)} — ${nomeMotivo(b.motivo)}${b.tipo === "pagamento_he" ? ` (${nomeStatus(dados.quitacoes.find(q => q.id === b.quitacao_id)?.status ?? "pendente")})` : ""}`, 9, false, 8);
        y += 1.5;
      }
      y += 3;
    }
    escrever("SALDO EM ABERTO", 12, true);
    saldo(p);
  });
  else {
    cabecalho();
    pessoas.forEach((p, i) => {
      caber(42);
      escrever(`${i + 1}. ${p.nome}`, 12, true);
      escrever(`Unidade: ${p.unidade} | Setor: ${p.setor} | Cargo: ${p.cargo}`, 9);
      saldo(p);
      y += 4;
    });
    caber(26);
    pdf.line(margem, y - 2, 195, y - 2);
    y += 4;
    escrever(`TOTAL GERAL (${pessoas.length} colaborador${pessoas.length > 1 ? "es" : ""})`, 12, true);
    escrever(`Saldo devedor a ser compensado pelos colaboradores: ${formatarMinutos(pessoas.reduce((s, p) => s + p.saldos.colaboradorDeve, 0))}`, 11);
    escrever(`Saldo a ser pago pela empresa: ${formatarMinutos(pessoas.reduce((s, p) => s + p.saldos.empresaDeve, 0))}${opcoes.valores ? ` (previsão: ${dinheiro(pessoas.reduce((s, p) => s + (p.valorEmpresa ?? 0), 0))}${pessoas.some(p => p.valorEmpresa === null && p.saldos.empresaDeve) ? ", sem contar cargos sem tarifa" : ""})` : ""}`, 11);
    escrever(`Quitados / sem pendências: ${pessoas.filter(p => !p.resumo.credito && !p.resumo.debito).length}`, 11);
  }
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.text(`Emitido em ${emitidoEm.toLocaleDateString("pt-BR")} • Página ${i} de ${paginas}`, margem, 287);
  }
  return pdf;
}
