import { minutosRestantes, valorHoraExtra, totaisQuitacao, formatarDinheiro } from "./escalaTrabalhoHoras";
import { formatarMinutos } from "./escalaTrabalhoCalendario";
import { expandirColaboradores } from "./escalaTrabalhoHoras";
import type { DadosRelatorioHe, FiltrosRelatorioHe, TipoRelatorioHe, TabelaHe, LinhaTabelaHe } from "./escalaTrabalhoRelatorios";
export interface SaldoMensal { mes: string; id: string; nome: string; cpf: string; cargo: string; debito: number; credito: number; novasExtras: number; tarifa: number | null; previsao: number | null; horasPendentes: number; pendente: number; horasPagas: number; pago: number }
export function montarSaldosMensais(dados: DadosRelatorioHe, filtros: FiltrosRelatorioHe) {
  const selecionados = filtros.colaboradores.length || filtros.grupos.length ? new Set(expandirColaboradores(filtros.colaboradores, filtros.grupos, dados.membros)) : null;
  const linhas: SaldoMensal[] = [];
  for (let mes = filtros.inicio; mes <= filtros.fim;) {
    const [ano, m] = mes.split("-").map(Number); const fim = `${mes}-${new Date(ano, m, 0).getDate()}`;
    const baixas = dados.baixas.filter(b => b.dia <= fim);
    for (const c of dados.colaboradores) {
      if ((selecionados && !selecionados.has(c.id)) || (filtros.unidade !== "todas" && c.unidade_id !== filtros.unidade)) continue;
      const horas = dados.horas.filter(h => h.colaborador_id === c.id && h.status === "ativo" && h.dia <= fim);
      const debito = horas.filter(h => h.natureza === "debito").reduce((s, h) => s + minutosRestantes(h, baixas), 0);
      const credito = horas.filter(h => h.natureza === "credito").reduce((s, h) => s + minutosRestantes(h, baixas), 0);
      const novasExtras = horas.filter(h => h.natureza === "credito" && h.dia.startsWith(mes)).reduce((s, h) => s + h.minutos, 0);
      const qs = dados.quitacoes.filter(q => q.colaborador_id === c.id && q.competencia.startsWith(mes) && (q.status === "pendente" || q.status === "pago"));
      const pendentes = qs.filter(q => q.status === "pendente").map(q => totaisQuitacao(q.id, dados.baixas));
      const pagas = qs.filter(q => q.status === "pago").map(q => totaisQuitacao(q.id, dados.baixas));
      if (!debito && !credito && !novasExtras && !qs.length) continue;
      linhas.push({ mes, id: c.id, nome: c.nome, cpf: dados.cpfs?.[c.id] ?? "Não informado", cargo: c.cargo ?? "Não informado", debito, credito, novasExtras, tarifa: c.valor_hora_extra ?? null,
        previsao: c.valor_hora_extra ? Math.round(horas.filter(h => h.natureza === "credito").reduce((s, h) => s + valorHoraExtra(minutosRestantes(h, baixas), c.valor_hora_extra), 0) * 100) / 100 : null,
        horasPendentes: pendentes.reduce((s, p) => s + p.minutos, 0), pendente: pendentes.reduce((s, p) => s + p.valor, 0),
        horasPagas: pagas.reduce((s, p) => s + p.minutos, 0), pago: pagas.reduce((s, p) => s + p.valor, 0) });
    }
    mes = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, "0")}`;
  }
  return linhas.sort((a, b) => a.mes.localeCompare(b.mes) || a.nome.localeCompare(b.nome, "pt-BR"));
}
export function tabelaSaldosMensais(linhas: SaldoMensal[], tipo: TipoRelatorioHe): TabelaHe {
  const interno = tipo === "interno";
  const cabecalhos = ["Mês", "Colaborador", "CPF", "Cargo", "Crédito gerado no mês", "Colaborador deve", "Crédito disponível acumulado", "HE preparada", "HE paga", ...(interno ? ["Tarifa atual", "Previsão do crédito", "Pagamento pendente", "Pago"] : [])];
  const itens: LinhaTabelaHe[] = linhas.map(l => ({ tipo: "item", celulas: [l.mes, l.nome, l.cpf, l.cargo, formatarMinutos(l.novasExtras), formatarMinutos(l.debito), formatarMinutos(l.credito), formatarMinutos(l.horasPendentes), formatarMinutos(l.horasPagas), ...(interno ? [l.tarifa === null ? "Sem tarifa" : formatarDinheiro(l.tarifa), l.previsao === null ? "Sem tarifa" : formatarDinheiro(l.previsao), formatarDinheiro(l.pendente), formatarDinheiro(l.pago)] : [])] }));
  const resultado: LinhaTabelaHe[] = [];
  for (const mes of [...new Set(linhas.map(l => l.mes))]) {
    const grupo = linhas.filter(l => l.mes === mes);
    resultado.push(...itens.filter((_, i) => linhas[i].mes === mes));
    const soma = (campo: "novasExtras" | "debito" | "credito" | "horasPendentes" | "horasPagas" | "pendente" | "pago") => grupo.reduce((s, l) => s + l[campo], 0);
    const previsao = grupo.reduce((s, l) => s + (l.previsao ?? 0), 0);
    const faltamTarifas = grupo.some(l => l.credito > 0 && l.previsao === null);
    resultado.push({ tipo: "mes", celulas: [mes, "Total do mês", "", "", formatarMinutos(soma("novasExtras")), formatarMinutos(soma("debito")), formatarMinutos(soma("credito")), formatarMinutos(soma("horasPendentes")), formatarMinutos(soma("horasPagas")), ...(interno ? ["", `${formatarDinheiro(previsao)}${faltamTarifas ? " (parcial: faltam tarifas)" : ""}`, formatarDinheiro(soma("pendente")), formatarDinheiro(soma("pago"))] : [])] });
  }
  return { cabecalhos, linhas: resultado };
}
