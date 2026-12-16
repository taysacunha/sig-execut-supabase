import { format, parseISO } from "date-fns";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GrupoSugestao } from "@/lib/feriasSugestoesCadastro";

const dia = (d: string) => format(parseISO(d), "dd/MM/yyyy");

interface Props {
  grupos: GrupoSugestao[];
  onAplicar: (periodo: 1 | 2, inicio: string) => void;
}

/** Datas livres sugeridas para os períodos em conflito ou em meses seguidos; um clique aplica a data. */
export function SugestoesDatasFerias({ grupos, onAplicar }: Props) {
  if (grupos.length === 0) return null;
  return (
    <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-3">
      <div className="flex items-start gap-1.5 text-sm font-medium text-primary">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
        Datas livres sugeridas (sem colega do setor, dentro das regras de início e do período concessivo)
      </div>
      {grupos.map((g) => (
        <div key={g.periodo} className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            {g.periodo}º período, hoje {dia(g.atual.inicio)} a {dia(g.atual.fim)}
            {g.motivo === "conflito" ? " (coincide com colega)" : " (em mês seguido ao outro período)"}: trocar para
          </p>
          {g.opcoes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {g.opcoes.map((o) => (
                <Button key={o.inicio} type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => onAplicar(g.periodo, o.inicio)}>
                  {dia(o.inicio)} a {dia(o.fim)}
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma data livre encontrada dentro das regras neste ano.</p>
          )}
        </div>
      ))}
    </div>
  );
}
