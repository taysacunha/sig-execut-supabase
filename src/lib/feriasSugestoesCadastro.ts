import { differenceInCalendarDays, parseISO } from "date-fns";
import { janelasLivres, limitesSugestao, type FiltroJanelas, type JanelaSugerida } from "@/lib/feriasConflitoSugestoes";
import { mesesSeguidos } from "@/lib/feriasMesesSeguidos";
import type { FeriadoRef, RegrasInicio } from "@/lib/feriasRegrasInicio";

interface Intervalo { inicio: string; fim: string }

export interface GrupoSugestao {
  periodo: 1 | 2;
  /** Por que o período precisa mudar */
  motivo: "conflito" | "meses_seguidos";
  atual: Intervalo;
  opcoes: JanelaSugerida[];
}

const sobrepoe = (a: Intervalo, b: Intervalo) => a.inicio <= b.fim && a.fim >= b.inicio;

/**
 * Datas livres para o cadastro manual de férias: para cada período que coincide com colegas do setor
 * ou que deixa os dois períodos em meses seguidos. Segue as mesmas regras da prévia do gerador
 * (início permitido, janeiro/dezembro, período concessivo) e mantém a ordem dos períodos.
 */
export function sugestoesCadastro(p: {
  q1: Intervalo | null;
  q2: Intervalo | null;
  /** Ausências de colegas do mesmo setor, de quem o colaborador cobre e de quem o cobre */
  ocupados: Intervalo[];
  admissao?: string | null;
  regras: RegrasInicio;
  feriados?: FeriadoRef[];
  /** Períodos que não podem mudar (enviado ao contador, já gozado, cancelado) */
  bloqueado1?: boolean;
  bloqueado2?: boolean;
  periodoUnico?: boolean;
}): GrupoSugestao[] {
  const q2 = p.periodoUnico ? null : p.q2;
  const seguidos = !!p.q1 && !!q2 && mesesSeguidos(p.q1.inicio, q2.inicio);
  const out: GrupoSugestao[] = [];
  const montar = (periodo: 1 | 2) => {
    const atual = periodo === 1 ? p.q1 : q2;
    const outro = periodo === 1 ? q2 : p.q1;
    if (!atual || (periodo === 1 ? p.bloqueado1 : p.bloqueado2)) return;
    const conflito = p.ocupados.some((o) => sobrepoe(atual, o));
    if (!conflito && !seguidos) return;
    const duracao = differenceInCalendarDays(parseISO(atual.fim), parseISO(atual.inicio)) + 1;
    const filtro: FiltroJanelas = {
      inicio: atual.inicio, duracao,
      ...limitesSugestao(Number(atual.inicio.slice(0, 4)), p.admissao, atual.inicio, duracao),
      ocupados: p.ocupados, outroPeriodo: outro, ordem: outro ? (periodo === 1 ? "antes" : "depois") : undefined,
      mesesBloqueados: [1, 12], regras: p.regras, feriados: p.feriados,
    };
    const espacadas = janelasLivres({ ...filtro, evitarMesesSeguidos: true });
    // Para sair dos meses seguidos só servem datas espaçadas; para o conflito, qualquer data livre resolve.
    const opcoes = espacadas.length || !conflito ? espacadas : janelasLivres(filtro);
    out.push({ periodo, motivo: conflito ? "conflito" : "meses_seguidos", atual, opcoes });
  };
  montar(1);
  montar(2);
  return out;
}
