import { minutosRestantes, type BaixaHoras, type HoraLancada, type QuitacaoHe } from "./escalaTrabalhoHoras";

export function resumoHoras(horas: HoraLancada[], baixas: BaixaHoras[], quitacoes: QuitacaoHe[] = []) {
  return horas.reduce((r, h) => {
    if (h.status !== "ativo") return r;
    const livre = minutosRestantes(h, baixas);
    if (h.natureza === "credito") {
      r.credito += livre; r.creditoLancado += h.minutos;
      for (const b of baixas.filter(b => b.origem_id === h.id && b.tipo === "pagamento_he" && b.status === "ativo")) {
        if (quitacoes.find(q => q.id === b.quitacao_id)?.status === "pago") r.pago += b.minutos;
        else r.reservado += b.minutos;
      }
    } else { r.debito += livre; r.debitoLancado += h.minutos; }
    r.liquido = r.credito - r.debito;
    return r;
  }, { credito: 0, debito: 0, creditoLancado: 0, debitoLancado: 0, reservado: 0, pago: 0, liquido: 0 });
}

/** Distribuição apenas para prévia; o banco repete a conferência sob trava por colaborador. */
export function distribuirBaixa(horas: HoraLancada[], baixas: BaixaHoras[], natureza: string, dia: string, minutos: number, origem?: HoraLancada | null) {
  let falta = minutos;
  const partes: { origem: HoraLancada; minutos: number }[] = [];
  for (const h of [...horas].sort((a, b) => a.dia.localeCompare(b.dia) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    if (h.status !== "ativo" || h.natureza !== natureza || h.dia > dia || (origem?.natureza === natureza && h.id !== origem.id)) continue;
    const usar = Math.min(Math.max(0, falta), minutosRestantes(h, baixas));
    if (usar > 0) partes.push({ origem: h, minutos: usar });
    falta -= usar;
  }
  return { partes, falta };
}

type SaldoAberto = { credito: number; debito: number; reservado?: number };

/** Diferença entre o que continua em aberto: nunca os dois lados ao mesmo tempo. Informativo, não gera abatimento. */
export function saldosAbertos(r: SaldoAberto) {
  const liquido = r.credito - r.debito;
  return { colaboradorDeve: Math.max(0, -liquido), empresaDeve: Math.max(0, liquido) };
}

export function situacaoSaldo(r: SaldoAberto) {
  if (!r.credito && !r.debito) return r.reservado ? "Sem saldo em aberto; hora extra aguardando pagamento" : "Quitado / Sem pendências";
  if (r.credito === r.debito) return "Créditos e débitos em aberto se equivalem (falta registrar o abatimento)";
  return r.credito > r.debito ? "Saldo a ser pago pela empresa" : "Saldo devedor a ser compensado pelo colaborador";
}

/** Situação de um lançamento para conferência impressa. */
export function situacaoLancamento(h: HoraLancada, baixas: BaixaHoras[], quitacoes: QuitacaoHe[] = []) {
  if (h.status !== "ativo") return "Estornado";
  const restante = minutosRestantes(h, baixas);
  if (restante >= h.minutos) return "Em aberto";
  if (restante > 0) return "Parcialmente baixado";
  const aguardando = baixas.some(b => b.origem_id === h.id && b.status === "ativo" && b.tipo === "pagamento_he" && quitacoes.find(q => q.id === b.quitacao_id)?.status !== "pago");
  return aguardando ? "Aguardando pagamento" : "Quitado";
}

export interface PendenciaDia { colaborador: string; minutos: number; origens: { origem: HoraLancada; minutos: number }[] }

/** Lançamentos de um único dia que ainda têm saldo, somados por colaborador; nunca inclui outros dias nem o que já foi baixado. */
export function pendenciasDoDia(horas: HoraLancada[], baixas: BaixaHoras[], dia: string, natureza: "debito" | "credito" = "debito"): PendenciaDia[] {
  const mapa = new Map<string, PendenciaDia>();
  for (const h of [...horas].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    if (h.status !== "ativo" || h.natureza !== natureza || h.dia !== dia) continue;
    const livre = minutosRestantes(h, baixas);
    if (livre <= 0) continue;
    const item = mapa.get(h.colaborador_id) ?? { colaborador: h.colaborador_id, minutos: 0, origens: [] };
    item.minutos += livre; item.origens.push({ origem: h, minutos: livre });
    mapa.set(h.colaborador_id, item);
  }
  return [...mapa.values()];
}

/** Dias que ainda têm lançamentos em aberto, do mais recente para o mais antigo. */
export function diasComPendencia(horas: HoraLancada[], baixas: BaixaHoras[], natureza: "debito" | "credito" = "debito") {
  const dias = new Map<string, Set<string>>();
  for (const h of horas) {
    if (h.status !== "ativo" || h.natureza !== natureza || minutosRestantes(h, baixas) <= 0) continue;
    dias.set(h.dia, (dias.get(h.dia) ?? new Set()).add(h.colaborador_id));
  }
  return [...dias].map(([dia, pessoas]) => ({ dia, colaboradores: pessoas.size })).sort((a, b) => b.dia.localeCompare(a.dia));
}

/** Agrupa por quantidade: mais de um grupo significa horas diferentes entre os selecionados e exige confirmação. */
export function gruposPorQuantidade(itens: { colaborador: string; minutos: number }[]) {
  const grupos = new Map<number, string[]>();
  for (const i of itens) grupos.set(i.minutos, [...(grupos.get(i.minutos) ?? []), i.colaborador]);
  return [...grupos].map(([minutos, colaboradores]) => ({ minutos, colaboradores })).sort((a, b) => b.minutos - a.minutos);
}
