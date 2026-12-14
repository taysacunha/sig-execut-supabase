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
