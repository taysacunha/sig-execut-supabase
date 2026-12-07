import { normalizeText } from "@/lib/textUtils";
import type { Database } from "@/integrations/supabase/types";

type Tabelas = Database["public"]["Tables"];
export type Unidade = "bessa" | "tambau";
export type Sabado = Tabelas["escala_trabalho_sabados"]["Row"];
export type GrupoDia = Tabelas["escala_trabalho_grupos_dia"]["Row"];
export type Alocacao = Tabelas["escala_trabalho_alocacoes"]["Row"];
export type Conferencia = Database["public"]["Functions"]["escala_trabalho_conferir"]["Returns"][number];

export const UNIDADES: { valor: Unidade; nome: string }[] = [
  { valor: "bessa", nome: "Bessa" },
  { valor: "tambau", nome: "Tambaú" },
];
export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const nomeUnidade = (unidade: string) => UNIDADES.find(u => u.valor === unidade)?.nome ?? unidade;
const dois = (n: number) => String(n).padStart(2, "0");

/** Datas (AAAA-MM-DD) de todos os sábados do mês; `mes` vai de 1 a 12. */
export function sabadosDoMes(ano: number, mes: number): string[] {
  const dias: string[] = [];
  const ultimo = new Date(ano, mes, 0).getDate();
  for (let dia = 1; dia <= ultimo; dia++) {
    if (new Date(ano, mes - 1, dia).getDay() === 6) dias.push(`${ano}-${dois(mes)}-${dois(dia)}`);
  }
  return dias;
}

export function mesSeguinte(ano: number, mes: number) {
  return mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 };
}
export function mesAnterior(ano: number, mes: number) {
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}

export function formatarDia(iso: string) {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}
export const formatarHora = (hora: string) => hora.slice(0, 5);

export function formatarMinutos(minutos: number) {
  const total = Math.abs(Math.round(minutos));
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  if (!horas) return `${resto}min`;
  return resto ? `${horas}h${dois(resto)}` : `${horas}h`;
}

/** Minutos entre dois horários HH:MM; nulo quando o fim não vem depois do início. */
export function duracaoMinutos(inicio: string, fim: string) {
  const paraMinutos = (valor: string) => {
    const [h, m] = valor.split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
  };
  const total = paraMinutos(fim) - paraMinutos(inicio);
  return Number.isFinite(total) && total > 0 ? total : null;
}

export interface SaldoHoras { debito: number; credito: number; reservado: number }
export interface SeloSaldo { tipo: "devedor" | "credor" | "reservado" | "zerado"; texto: string }

/** Devedor e credor aparecem separados: um não esconde o outro. */
export function selosDeSaldo({ debito, credito, reservado }: SaldoHoras): SeloSaldo[] {
  const selos: SeloSaldo[] = [];
  if (debito > 0) selos.push({ tipo: "devedor", texto: `Deve ${formatarMinutos(debito)}` });
  if (credito > 0) selos.push({ tipo: "credor", texto: `Crédito ${formatarMinutos(credito)}` });
  if (reservado > 0) selos.push({ tipo: "reservado", texto: `HE a pagar ${formatarMinutos(reservado)}` });
  return selos.length ? selos : [{ tipo: "zerado", texto: "Sem saldo" }];
}
export const saldoDaAlocacao = (a: Alocacao): SaldoHoras => ({
  debito: a.debito_snapshot_minutos, credito: a.credito_snapshot_minutos, reservado: a.he_reservada_snapshot_minutos,
});

/** A lotação do cadastro é outra unidade (ou não foi informada como Bessa/Tambaú). */
export function foraDaLotacao(unidadeCadastro: string | null, unidade: string) {
  if (!unidadeCadastro) return false;
  return normalizeText(unidadeCadastro) !== normalizeText(nomeUnidade(unidade));
}

export interface PessoaRepetida { colaborador_id: string; nome: string; ocorrencias: { dia: string; unidade: string }[] }

/** Colaboradores ativos em mais de um sábado entre as datas informadas (as duas unidades contam). */
export function colaboradoresEmVariosSabados(alocacoes: Alocacao[], sabados: Sabado[], dias: string[]): PessoaRepetida[] {
  const unidadePorSabado = new Map(sabados.map(s => [s.id, s.unidade]));
  const mapa = new Map<string, PessoaRepetida>();
  alocacoes.filter(a => a.status === "ativo" && dias.includes(a.dia)).forEach(a => {
    const pessoa = mapa.get(a.colaborador_id) ?? { colaborador_id: a.colaborador_id, nome: a.nome_snapshot, ocorrencias: [] };
    pessoa.ocorrencias.push({ dia: a.dia, unidade: unidadePorSabado.get(a.sabado_id) ?? "" });
    mapa.set(a.colaborador_id, pessoa);
  });
  return [...mapa.values()]
    .filter(p => new Set(p.ocorrencias.map(o => o.dia)).size > 1)
    .map(p => ({ ...p, ocorrencias: [...p.ocorrencias].sort((a, b) => a.dia.localeCompare(b.dia)) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

const porLiderENome = (a: Alocacao, b: Alocacao) =>
  Number(b.lider_snapshot) - Number(a.lider_snapshot) || a.nome_snapshot.localeCompare(b.nome_snapshot, "pt-BR");

export interface SabadoMontado {
  grupos: { grupoDia: GrupoDia; membros: Alocacao[] }[];
  individuais: Alocacao[];
  total: number;
}

/** Separa as alocações ativas de um sábado/unidade em grupos do dia e individuais. */
export function montarSabado(sabadoId: string | undefined, gruposDia: GrupoDia[], alocacoes: Alocacao[]): SabadoMontado {
  if (!sabadoId) return { grupos: [], individuais: [], total: 0 };
  const ativas = alocacoes.filter(a => a.sabado_id === sabadoId && a.status === "ativo");
  const grupos = gruposDia
    .filter(g => g.sabado_id === sabadoId && g.status === "ativo")
    .sort((a, b) => a.nome_snapshot.localeCompare(b.nome_snapshot, "pt-BR"))
    .map(grupoDia => ({ grupoDia, membros: ativas.filter(a => a.grupo_dia_id === grupoDia.id).sort(porLiderENome) }));
  const individuais = ativas.filter(a => !a.grupo_dia_id).sort(porLiderENome);
  return { grupos, individuais, total: ativas.length };
}

/** Texto explicando o que a transferência faz, conforme o destino seja no mesmo dia ou em outro sábado. */
export function efeitoDaTransferencia(origem: { dia: string; unidade: string }, destino: { dia: string; unidade: string }, grupo: boolean) {
  if (origem.dia === destino.dia) {
    return `${grupo ? "O grupo sai" : "Sai"} de ${nomeUnidade(origem.unidade)} e passa a constar em ${nomeUnidade(destino.unidade)} no mesmo dia. O saldo de horas registrado para ${formatarDia(origem.dia)} é mantido.`;
  }
  return `A escala de ${formatarDia(origem.dia)} em ${nomeUnidade(origem.unidade)} é encerrada e uma nova é registrada em ${formatarDia(destino.dia)} (${nomeUnidade(destino.unidade)}), com o saldo de horas daquele momento.`;
}

export function novaChave() { return crypto.randomUUID(); }
