import { format, isValid, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { expandirColaboradores } from "@/lib/escalaTrabalhoHoras";
import type { ColaboradorGrupo, GrupoMembro } from "@/lib/escalaTrabalhoGrupos";

export type TipoTermo = "individual" | "coletivo";
export type AlinhamentoTermo = "esquerda" | "centro" | "direita" | "justificado";

export interface ImagemTermo {
  dataUrl: string;
  largura: number;
  altura: number;
}

export interface ConfiguracaoTermos {
  empresa: string;
  localAssinatura: string;
  textoIndividual: string;
  textoColetivo: string;
  alinhamentoTexto: AlinhamentoTermo;
  textoRodape: string;
  imagemTopo: ImagemTermo | null;
  imagemRodape: ImagemTermo | null;
  alinhamentoTopo: Exclude<AlinhamentoTermo, "justificado">;
  alinhamentoRodape: Exclude<AlinhamentoTermo, "justificado">;
}

export interface ParticipanteTermo {
  id: string;
  nome: string;
  cpf: string | null;
  cargo: string;
  unidade: string;
  setor: string;
}

export interface DadosTermo {
  tipo: TipoTermo;
  dia: string;
  turno: string;
  horaInicio: string;
  horaFim: string;
  minutosTrabalhados: number | null;
  minutosCompensar: number | null;
  participantes: ParticipanteTermo[];
  configuracao: ConfiguracaoTermos;
}

export const CONFIGURACAO_TERMOS_PADRAO: ConfiguracaoTermos = {
  empresa: "EXECUT - CONSULTORIA & NEGÓCIOS IMOBILIÁRIOS LTDA.",
  localAssinatura: "João Pessoa/PB",
  alinhamentoTexto: "justificado",
  textoRodape: "MINUTA para conferência e assinatura. Este documento não comprova presença, trabalho ou quitação de horas.",
  imagemTopo: null,
  imagemRodape: null,
  alinhamentoTopo: "centro",
  alinhamentoRodape: "centro",
  textoIndividual: `Pelo presente instrumento, {empresa}, doravante denominada EMPREGADORA, e {nome_colaborador}, CPF {cpf}, cargo {cargo}, lotado(a) na unidade {unidade}, setor {setor}, doravante denominado(a) COLABORADOR(A), registram sua ciência e seu compromisso quanto à compensação de horas descrita neste documento.

1. Data de referência: {data}.
2. Turno e horário: {turno}; {horario}.
3. Horas trabalhadas: {horas_trabalhadas}.
4. Horas a compensar: {horas_compensar}.
5. As compensações e os respectivos saldos deverão ser registrados e acompanhados nos controles internos da EMPREGADORA, observados os acordos aplicáveis e a legislação vigente.

As partes declaram que leram e compreenderam as condições acima, devendo conferir os dados antes da assinatura.`,
  textoColetivo: `Pelo presente instrumento, {empresa}, doravante denominada EMPREGADORA, e os COLABORADORES identificados no quadro de participantes, registram sua ciência e seu compromisso quanto à compensação coletiva de horas descrita neste documento.

1. Data de referência: {data}.
2. Turno e horário: {turno}; {horario}.
3. Horas trabalhadas por participante: {horas_trabalhadas}.
4. Horas a compensar por participante: {horas_compensar}.
5. As compensações e os respectivos saldos deverão ser registrados e acompanhados individualmente nos controles internos da EMPREGADORA, observados os acordos aplicáveis e a legislação vigente.

Os participantes declaram que leram e compreenderam as condições acima, devendo conferir seus dados antes da assinatura.

{tabela_colaboradores}`,
};

export const VARIAVEIS_TERMOS = [
  { tag: "{nome_colaborador}", nome: "Nome (individual)" },
  { tag: "{nomes_colaboradores}", nome: "Nomes dos participantes" },
  { tag: "{cpf}", nome: "CPF (individual)" },
  { tag: "{cargo}", nome: "Cargo" },
  { tag: "{unidade}", nome: "Unidade" },
  { tag: "{setor}", nome: "Setor" },
  { tag: "{data}", nome: "Data" },
  { tag: "{data_extenso}", nome: "Data por extenso" },
  { tag: "{turno}", nome: "Turno" },
  { tag: "{hora_inicio}", nome: "Hora inicial" },
  { tag: "{hora_fim}", nome: "Hora final" },
  { tag: "{horario}", nome: "Horário completo" },
  { tag: "{horas_trabalhadas}", nome: "Horas trabalhadas" },
  { tag: "{horas_compensar}", nome: "Horas a compensar" },
  { tag: "{empresa}", nome: "Empresa" },
  { tag: "{local_assinatura}", nome: "Local da assinatura" },
  { tag: "{data_emissao}", nome: "Data de emissão" },
] as const;

export function formatarCpf(valor: string | null | undefined) {
  if (!valor?.trim()) return "Não informado";
  const numeros = valor.replace(/\D/g, "");
  return numeros.length === 11 ? numeros.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : valor.trim();
}

export function participantesDoTermo(
  colaboradores: ColaboradorGrupo[],
  pessoasSelecionadas: string[],
  gruposSelecionados: string[],
  membros: GrupoMembro[],
  cpfs: Record<string, string | null> = {},
): ParticipanteTermo[] {
  const ids = expandirColaboradores(pessoasSelecionadas, gruposSelecionados, membros);
  return ids.map(id => colaboradores.find(c => c.id === id)).filter((c): c is ColaboradorGrupo => !!c)
    .map(c => ({
      id: c.id,
      nome: c.nome,
      cpf: cpfs[c.id] ?? null,
      cargo: c.cargo || "Não informado",
      unidade: c.unidade || "Sem unidade",
      setor: c.setor || "Sem setor",
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

function dataValida(dia: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) && isValid(parseISO(dia));
}

export function validarDadosTermo(dados: DadosTermo) {
  if (!dados.configuracao.empresa.trim()) return "Informe o nome da empresa.";
  if (!dados.configuracao.localAssinatura.trim()) return "Informe o local de assinatura.";
  if (!(dados.tipo === "individual" ? dados.configuracao.textoIndividual : dados.configuracao.textoColetivo).trim()) return "O texto da minuta não pode ficar vazio.";
  if (!dados.participantes.length) return "Selecione ao menos um colaborador ou grupo com integrantes.";
  if (dados.tipo === "individual" && dados.participantes.length !== 1) return "O termo individual deve ter exatamente um colaborador.";
  if (!dataValida(dados.dia)) return "Informe uma data de referência válida.";
  if (!dados.turno.trim()) return "Informe o turno.";
  if (dados.minutosTrabalhados === null || dados.minutosTrabalhados <= 0) return "Informe as horas trabalhadas.";
  if (dados.minutosCompensar === null || dados.minutosCompensar <= 0) return "Informe as horas a compensar.";
  if (!!dados.horaInicio !== !!dados.horaFim) return "Preencha os dois horários ou deixe ambos em branco.";
  if (dados.horaInicio && dados.horaFim && dados.horaFim <= dados.horaInicio) return "O horário final deve ser posterior ao horário inicial.";
  return null;
}

const valorUnicoOuConjunto = (valores: string[], vazio: string) => {
  const unicos = [...new Set(valores.filter(Boolean))];
  return unicos.length ? unicos.join(", ") : vazio;
};

export function contextoTermo(dados: DadosTermo, emitidoEm = new Date()): Record<string, string> {
  const primeiro = dados.participantes[0];
  const individual = dados.tipo === "individual";
  const horario = dados.horaInicio && dados.horaFim ? `das ${dados.horaInicio} às ${dados.horaFim}` : "horário não informado";
  return {
    "{nome_colaborador}": individual ? primeiro?.nome ?? "" : "os colaboradores identificados neste termo",
    "{nomes_colaboradores}": dados.participantes.map(p => p.nome).join(", "),
    "{cpf}": individual ? formatarCpf(primeiro?.cpf) : "conforme quadro de participantes",
    "{cargo}": individual ? primeiro?.cargo ?? "Não informado" : valorUnicoOuConjunto(dados.participantes.map(p => p.cargo), "Não informado"),
    "{unidade}": individual ? primeiro?.unidade ?? "Sem unidade" : valorUnicoOuConjunto(dados.participantes.map(p => p.unidade), "Sem unidade"),
    "{setor}": individual ? primeiro?.setor ?? "Sem setor" : valorUnicoOuConjunto(dados.participantes.map(p => p.setor), "Sem setor"),
    "{data}": dataValida(dados.dia) ? formatarDia(dados.dia) : dados.dia,
    "{data_extenso}": dataValida(dados.dia) ? format(parseISO(dados.dia), "d 'de' MMMM 'de' yyyy", { locale: ptBR }) : dados.dia,
    "{turno}": dados.turno || "Não informado",
    "{hora_inicio}": dados.horaInicio || "Não informado",
    "{hora_fim}": dados.horaFim || "Não informado",
    "{horario}": horario,
    "{horas_trabalhadas}": dados.minutosTrabalhados !== null ? formatarMinutos(dados.minutosTrabalhados) : "Não informado",
    "{horas_compensar}": dados.minutosCompensar !== null ? formatarMinutos(dados.minutosCompensar) : "Não informado",
    "{empresa}": dados.configuracao.empresa,
    "{local_assinatura}": dados.configuracao.localAssinatura,
    "{data_emissao}": format(emitidoEm, "dd/MM/yyyy"),
  };
}

export function substituirVariaveisTermo(texto: string, contexto: Record<string, string>) {
  return Object.entries(contexto).reduce((resultado, [tag, valor]) => resultado.split(tag).join(valor), texto);
}

export function nomeArquivoTermo(dados: DadosTermo) {
  const sufixo = dados.tipo === "individual" ? dados.participantes[0]?.nome ?? "Colaborador" : `${dados.participantes.length}_participantes`;
  const seguro = sufixo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `Minuta_Termo_Compensacao_${dados.tipo === "individual" ? "Individual" : "Coletivo"}_${seguro}_${dados.dia}.pdf`;
}

const CHAVE_CONFIGURACAO = "escala-trabalho-termos-configuracao-v1";

export function carregarConfiguracaoTermos(storage?: Pick<Storage, "getItem">): ConfiguracaoTermos {
  try {
    const salvo = storage?.getItem(CHAVE_CONFIGURACAO);
    if (!salvo) return structuredClone(CONFIGURACAO_TERMOS_PADRAO);
    const valor = JSON.parse(salvo) as Partial<ConfiguracaoTermos>;
    return { ...structuredClone(CONFIGURACAO_TERMOS_PADRAO), ...valor };
  } catch {
    return structuredClone(CONFIGURACAO_TERMOS_PADRAO);
  }
}

export function salvarConfiguracaoTermos(configuracao: ConfiguracaoTermos, storage: Pick<Storage, "setItem">) {
  storage.setItem(CHAVE_CONFIGURACAO, JSON.stringify(configuracao));
}

export function limparConfiguracaoTermos(storage: Pick<Storage, "removeItem">) {
  storage.removeItem(CHAVE_CONFIGURACAO);
}
