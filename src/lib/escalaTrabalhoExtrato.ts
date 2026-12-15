import { descreverTurnos } from "./escalaTrabalhoPresenca";
import { normalizeText } from "@/lib/textUtils";
import type { Database } from "@/integrations/supabase/types";
import { formatarMinutos, type Alocacao } from "@/lib/escalaTrabalhoCalendario";
import { nomeMotivo, nomeNatureza, type BaixaHoras, type HoraLancada, type QuitacaoHe } from "@/lib/escalaTrabalhoHoras";

export type CategoriaExtrato = "lancamento" | "baixa" | "preparacao_he" | "pagamento_he" | "estorno" | "presenca";
export type RegistroAuditoria = Database["public"]["Tables"]["escala_trabalho_auditoria"]["Row"];
export interface SaldoExtrato { debito: number; disponivel: number; pendente: number }

export interface EventoExtrato {
  id: string;
  categoria: CategoriaExtrato;
  dia: string;
  registradoEm: string;
  prioridade: number;
  titulo: string;
  descricao: string;
  justificativa: string | null;
  minutos: number;
  valor: number | null;
  efeito: SaldoExtrato;
  saldo: SaldoExtrato;
  origem?: HoraLancada;
  baixa?: BaixaHoras;
  quitacao?: QuitacaoHe;
  alocacao?: Alocacao;
}

interface DadosExtrato {
  colaboradorId: string;
  horas: HoraLancada[];
  baixas: BaixaHoras[];
  quitacoes: QuitacaoHe[];
  alocacoes: Alocacao[];
  auditoria?: RegistroAuditoria[];
}
interface DadosAuditados { horarios_realizados?: unknown; status?: string; presenca?: string; minutos_trabalhados?: number | null; data_pagamento?: string | null; estorno_justificativa?: string | null }

const zero = (): SaldoExtrato => ({ debito: 0, disponivel: 0, pendente: 0 });
const soma = (saldo: SaldoExtrato, efeito: SaldoExtrato): SaldoExtrato => ({
  debito: saldo.debito + efeito.debito,
  disponivel: saldo.disponivel + efeito.disponivel,
  pendente: saldo.pendente + efeito.pendente,
});
export const saldoTotal = (saldo: SaldoExtrato) => saldo.disponivel + saldo.pendente - saldo.debito;
const dataLocal = (iso: string) => {
  const data = new Date(iso);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
};
const dinheiro = (valor: number) => Math.round(valor * 100) / 100;
const dadosAuditados = (dados: unknown) => dados && typeof dados === "object" ? dados as DadosAuditados : {};

/** Reconstitui os movimentos na ordem em que foram registrados, sem apagar origens ou estornos. */
export function montarExtrato({ colaboradorId, horas, baixas, quitacoes, alocacoes, auditoria = [] }: DadosExtrato) {
  const origens = horas.filter(h => h.colaborador_id === colaboradorId);
  const origemPorId = new Map(origens.map(h => [h.id, h]));
  const idsOrigens = new Set(origemPorId.keys());
  const consumos = baixas.filter(b => idsOrigens.has(b.origem_id));
  const quitacaoPorId = new Map(quitacoes.filter(q => q.colaborador_id === colaboradorId).map(q => [q.id, q]));
  const eventos: Omit<EventoExtrato, "saldo">[] = [];
  const adicionar = (evento: Omit<EventoExtrato, "saldo">) => eventos.push(evento);
  const auditoriaDe = (id: string) => auditoria.filter(a => a.registro_id === id && a.acao === "UPDATE")
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));

  origens.forEach(origem => {
    const sinal = origem.natureza === "debito" ? "debito" : "disponivel";
    adicionar({
      id: `origem-${origem.id}`, categoria: "lancamento", dia: origem.dia, registradoEm: origem.created_at, prioridade: 20,
      titulo: origem.natureza === "debito" ? "Horas devidas lançadas" : "Crédito / hora extra lançado",
      descricao: `${nomeNatureza(origem.natureza)} • ${nomeMotivo(origem.motivo)}`,
      justificativa: origem.justificativa, minutos: origem.minutos, valor: null,
      efeito: { ...zero(), [sinal]: origem.minutos }, origem,
    });
    if (origem.status === "estornado") adicionar({
      id: `estorno-origem-${origem.id}`, categoria: "estorno", dia: dataLocal(origem.updated_at), registradoEm: origem.updated_at, prioridade: 10,
      titulo: "Lançamento estornado", descricao: "A origem deixou de contar no saldo; o registro foi preservado.",
      justificativa: origem.estorno_justificativa, minutos: origem.minutos, valor: null,
      efeito: { ...zero(), [sinal]: -origem.minutos }, origem,
    });
  });

  consumos.filter(b => b.tipo === "compensacao").forEach(baixa => {
    const origem = origemPorId.get(baixa.origem_id)!;
    const campo = origem.natureza === "debito" ? "debito" : "disponivel";
    adicionar({
      id: `baixa-${baixa.id}`, categoria: "baixa", dia: baixa.dia, registradoEm: baixa.created_at, prioridade: 20,
      titulo: origem.natureza === "debito" ? "Compensação de horas devidas" : "Utilização de crédito",
      descricao: `${nomeMotivo(baixa.motivo)} • origem de ${origem.dia.split("-").reverse().join("/")}`,
      justificativa: baixa.justificativa, minutos: baixa.minutos, valor: null,
      efeito: { ...zero(), [campo]: -baixa.minutos }, origem, baixa,
    });
    if (baixa.status === "estornado") adicionar({
      id: `estorno-baixa-${baixa.id}`, categoria: "estorno", dia: dataLocal(baixa.updated_at), registradoEm: baixa.updated_at, prioridade: 10,
      titulo: "Baixa desfeita", descricao: "Os minutos voltaram à origem, sem apagar o movimento anterior.",
      justificativa: baixa.estorno_justificativa, minutos: baixa.minutos, valor: null,
      efeito: { ...zero(), [campo]: baixa.minutos }, origem, baixa,
    });
  });

  quitacaoPorId.forEach(quitacao => {
    const itens = consumos.filter(b => b.quitacao_id === quitacao.id);
    const minutos = itens.reduce((total, b) => total + b.minutos, 0);
    const valor = dinheiro(itens.reduce((total, b) => total + Number(b.valor_total ?? 0), 0));
    if (!itens.length) return;
    const criadoEm = [...itens].sort((a, b) => a.created_at.localeCompare(b.created_at))[0].created_at;
    adicionar({
      id: `preparacao-${quitacao.id}`, categoria: "preparacao_he", dia: quitacao.dia, registradoEm: criadoEm, prioridade: 20,
      titulo: "Pagamento de hora extra preparado",
      descricao: `${itens.length} ${itens.length === 1 ? "item" : "itens"} • competência ${quitacao.competencia.slice(0, 7).split("-").reverse().join("/")} • horas reservadas`,
      justificativa: quitacao.justificativa, minutos, valor,
      efeito: { debito: 0, disponivel: -minutos, pendente: minutos }, quitacao,
    });
    const mudancas = auditoriaDe(quitacao.id);
    if (mudancas.length) mudancas.forEach(registro => {
      const antes = dadosAuditados(registro.dados_anteriores); const depois = dadosAuditados(registro.dados_novos);
      const base = { quitacao, minutos, valor, registradoEm: registro.created_at };
      if (antes.status === depois.status && antes.data_pagamento !== depois.data_pagamento) adicionar({
        ...base, id: `data-pagamento-${registro.id}`, categoria: "pagamento_he", dia: depois.data_pagamento ?? quitacao.dia, prioridade: 30,
        titulo: "Data do pagamento corrigida", descricao: "Somente a data foi alterada; as horas permanecem quitadas.",
        justificativa: depois.estorno_justificativa ?? null, efeito: zero(),
      });
      else if (depois.status === "pago" && antes.status !== "pago") adicionar({
        ...base, id: `pagamento-${registro.id}`, categoria: "pagamento_he", dia: depois.data_pagamento ?? quitacao.dia, prioridade: 30,
        titulo: "Pagamento confirmado", descricao: "As horas reservadas foram quitadas financeiramente.",
        justificativa: depois.estorno_justificativa ?? null, efeito: { debito: 0, disponivel: 0, pendente: -minutos },
      });
      else if (depois.status === "pendente" && antes.status === "pago") adicionar({
        ...base, id: `desfazer-pagamento-${registro.id}`, categoria: "estorno", dia: dataLocal(registro.created_at), prioridade: 10,
        titulo: "Marcação de pago desfeita", descricao: "As horas voltaram a ficar reservadas como pagamento pendente.",
        justificativa: depois.estorno_justificativa ?? null, efeito: { debito: 0, disponivel: 0, pendente: minutos },
      });
      else if (depois.status === "estornado" && antes.status !== "estornado") adicionar({
        ...base, id: `estorno-he-${registro.id}`, categoria: "estorno", dia: dataLocal(registro.created_at), prioridade: 10,
        titulo: "Quitação de hora extra estornada", descricao: "A quitação foi desfeita e os minutos voltaram ao crédito disponível.",
        justificativa: depois.estorno_justificativa ?? null,
        efeito: { debito: 0, disponivel: minutos, pendente: antes.status === "pendente" ? -minutos : 0 },
      });
    });
    else if (quitacao.status === "pago") adicionar({
      id: `pagamento-${quitacao.id}`, categoria: "pagamento_he", dia: quitacao.data_pagamento ?? quitacao.dia,
      registradoEm: quitacao.updated_at, prioridade: 30, titulo: "Pagamento confirmado",
      descricao: "As horas reservadas foram quitadas financeiramente.", justificativa: quitacao.estorno_justificativa,
      minutos, valor, efeito: { debito: 0, disponivel: 0, pendente: -minutos }, quitacao,
    });
    else if (quitacao.status === "estornado") adicionar({
      id: `estorno-he-${quitacao.id}`, categoria: "estorno", dia: dataLocal(quitacao.updated_at), registradoEm: quitacao.updated_at, prioridade: 10,
      titulo: "Quitação de hora extra estornada", descricao: "A reserva foi desfeita e os minutos voltaram ao crédito disponível.",
      justificativa: quitacao.estorno_justificativa, minutos, valor,
      efeito: { debito: 0, disponivel: minutos, pendente: -minutos }, quitacao,
    });
  });

  const adicionarPresenca = (alocacao: Alocacao, presenca: string, minutos: number, registradoEm: string, id = alocacao.id, horarios: unknown = alocacao.horarios_realizados) => adicionar({
    id: `presenca-${id}`, categoria: "presenca", dia: alocacao.dia, registradoEm, prioridade: 5,
    titulo: presenca === "presente" ? "Presença confirmada" : "Ausência confirmada",
    descricao: presenca === "presente"
      ? `${formatarMinutos(minutos)} trabalhados • ${descreverTurnos(horarios)} • saldo ao escalar: ${formatarMinutos(alocacao.debito_snapshot_minutos)} devidos e ${formatarMinutos(alocacao.credito_snapshot_minutos)} disponíveis`
      : "Nenhum débito foi criado automaticamente pela ausência.",
    justificativa: alocacao.justificativa, minutos, valor: null, efeito: zero(), alocacao,
  });
  alocacoes.filter(a => a.colaborador_id === colaboradorId).forEach(alocacao => {
    const mudancas = auditoriaDe(alocacao.id).filter(registro => dadosAuditados(registro.dados_anteriores).presenca !== dadosAuditados(registro.dados_novos).presenca);
    if (mudancas.length) mudancas.forEach(registro => {
      const antes = dadosAuditados(registro.dados_anteriores); const depois = dadosAuditados(registro.dados_novos);
      if (antes.presenca === "pendente" && (depois.presenca === "presente" || depois.presenca === "ausente")) {
        const minutos = depois.presenca === "presente" ? depois.minutos_trabalhados ?? alocacao.minutos_trabalhados ?? 0 : 0;
        adicionarPresenca(alocacao, depois.presenca, minutos, registro.created_at, registro.id, depois.horarios_realizados);
      } else if (antes.presenca !== "pendente" && depois.presenca === "pendente") adicionar({
        id: `desfazer-presenca-${registro.id}`, categoria: "estorno", dia: dataLocal(registro.created_at), registradoEm: registro.created_at, prioridade: 10,
        titulo: "Presença desfeita", descricao: "A alocação voltou para pendente; os lançamentos vinculados foram estornados antes disso.",
        justificativa: null, minutos: 0, valor: null, efeito: zero(), alocacao,
      });
    });
    else if (alocacao.presenca !== "pendente") adicionarPresenca(alocacao, alocacao.presenca, alocacao.minutos_trabalhados ?? 0, alocacao.presenca_confirmada_em ?? alocacao.updated_at);
  });

  eventos.sort((a, b) => a.registradoEm.localeCompare(b.registradoEm) || a.prioridade - b.prioridade || a.id.localeCompare(b.id));
  let saldo = zero();
  const comSaldos: EventoExtrato[] = eventos.map(evento => {
    saldo = soma(saldo, evento.efeito);
    return { ...evento, saldo };
  });
  const ativos = consumos.filter(b => b.status === "ativo" && b.tipo === "pagamento_he");
  const valorEm = (status: string) => dinheiro(ativos.filter(b => quitacaoPorId.get(b.quitacao_id ?? "")?.status === status)
    .reduce((total, b) => total + Number(b.valor_total ?? 0), 0));
  return { eventos: comSaldos, saldoFinal: saldo, valorPendente: valorEm("pendente"), valorPago: valorEm("pago") };
}

export interface FiltrosExtrato { de?: string; ate?: string; categoria?: string; busca?: string }
/** Filtros mudam apenas a exibição; o saldo de cada item continua considerando toda a cadeia de operações. */
export function filtrarExtrato(eventos: EventoExtrato[], filtros: FiltrosExtrato) {
  const termo = normalizeText(filtros.busca ?? "");
  return eventos.filter(evento => {
    const categoria = !filtros.categoria || filtros.categoria === "todos"
      || (filtros.categoria === "estorno" ? evento.categoria === "estorno" : evento.categoria === filtros.categoria);
    return categoria && (!filtros.de || evento.dia >= filtros.de) && (!filtros.ate || evento.dia <= filtros.ate)
      && (!termo || normalizeText(`${evento.titulo} ${evento.descricao} ${evento.justificativa ?? ""}`).includes(termo));
  });
}
