// Equilíbrio final dos plantões externos.
// Módulo puro (sem banco): recebe um adaptador com as regras reais do gerador
// e move plantões de quem tem mais para quem tem menos até que ninguém fique
// dois ou mais plantões acima de um colega que poderia assumir um deles.

export interface EquityAdapter<S> {
  /** Corretores participantes, na ordem da fila. */
  brokerIds: string[];
  /** Quantidade atual de externos do corretor. */
  load(brokerId: string): number;
  /** Plantões externos que podem sair do corretor, do mais fácil ao mais difícil de mover. */
  slotsOf(brokerId: string): S[];
  /** Retira o plantão do corretor (precisa ser o inverso exato de `take`). */
  release(slot: S, brokerId: string): void;
  /** Entrega o plantão ao corretor, sem validar. */
  take(slot: S, brokerId: string): void;
  /** Regras reais: o corretor pode assumir o plantão, que está vago neste momento? */
  canTake(slot: S, brokerId: string): boolean;
  /** Chamado uma vez para cada troca confirmada. */
  onMove?(slot: S, from: string, to: string): void;
}

export interface EquityMove<S> {
  slot: S;
  from: string;
  to: string;
  /** "direta": de quem tem mais para quem tem menos. "ponte": passou por um terceiro corretor. */
  kind: "direta" | "ponte";
}

export interface EquityOptions {
  /** Diferença mínima entre dois corretores para tentar equilibrar (padrão 2). */
  minGap?: number;
  /** Trava de segurança contra laços. */
  maxRounds?: number;
}

/**
 * Enquanto existir um corretor com `minGap` plantões a mais que outro, tenta:
 * 1. troca direta: um plantão do mais carregado vai para o menos carregado;
 * 2. troca em ponte: o plantão do mais carregado vai para um terceiro corretor,
 *    que cede um dos seus ao menos carregado (o terceiro fica com a mesma quantidade).
 * Cada troca reduz a desigualdade, então o processo sempre termina.
 */
export function equalizeLoad<S>(adapter: EquityAdapter<S>, options: EquityOptions = {}): EquityMove<S>[] {
  const minGap = options.minGap ?? 2;
  const maxRounds = options.maxRounds ?? 500;
  const moves: EquityMove<S>[] = [];

  const commit = (slot: S, from: string, to: string, kind: EquityMove<S>["kind"]) => {
    moves.push({ slot, from, to, kind });
    adapter.onMove?.(slot, from, to);
  };

  const tryDirect = (high: string, low: string): boolean => {
    for (const slot of adapter.slotsOf(high)) {
      adapter.release(slot, high);
      if (adapter.canTake(slot, low)) {
        adapter.take(slot, low);
        commit(slot, high, low, "direta");
        return true;
      }
      adapter.take(slot, high);
    }
    return false;
  };

  const tryBridge = (high: string, low: string): boolean => {
    for (const middle of adapter.brokerIds) {
      if (middle === high || middle === low) continue;
      if (adapter.load(middle) >= adapter.load(high)) continue;
      for (const fromHigh of adapter.slotsOf(high)) {
        for (const fromMiddle of adapter.slotsOf(middle)) {
          adapter.release(fromHigh, high);
          adapter.release(fromMiddle, middle);
          if (adapter.canTake(fromHigh, middle)) {
            adapter.take(fromHigh, middle);
            if (adapter.canTake(fromMiddle, low)) {
              adapter.take(fromMiddle, low);
              commit(fromHigh, high, middle, "ponte");
              commit(fromMiddle, middle, low, "ponte");
              return true;
            }
            adapter.release(fromHigh, middle);
          }
          adapter.take(fromMiddle, middle);
          adapter.take(fromHigh, high);
        }
      }
    }
    return false;
  };

  for (let round = 0; round < maxRounds; round++) {
    const order = adapter.brokerIds
      .map((id, index) => ({ id, index, load: adapter.load(id) }))
      .sort((a, b) => a.load - b.load || a.index - b.index);
    let moved = false;

    for (let l = 0; l < order.length && !moved; l++) {
      for (let h = order.length - 1; h > l && !moved; h--) {
        if (order[h].load - order[l].load < minGap) break;
        moved = tryDirect(order[h].id, order[l].id) || tryBridge(order[h].id, order[l].id);
      }
    }
    if (!moved) break;
  }

  return moves;
}

/**
 * Desempate rotativo: quando dois corretores estão iguais em todos os critérios,
 * a ordem muda a cada semana em vez de seguir sempre a ordem do cadastro.
 */
export function equityTieRank(brokerId: string, weekSeed: number): number {
  let hash = 2166136261;
  const text = `${weekSeed}:${brokerId}`;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
