import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAlocarPessoas, useConferenciaEscala } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { formatarDia, nomeUnidade, novaChave, type GrupoDia, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import type { ColaboradorGrupo } from "@/lib/escalaTrabalhoGrupos";
import { normalizeText } from "@/lib/textUtils";
import { SelosSaldo } from "./SabadoCard";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void; sabado: Sabado | undefined;
  grupoDia: GrupoDia | null; colaboradores: ColaboradorGrupo[];
}

export default function AdicionarPessoasDialog({ open, onOpenChange, sabado, grupoDia, colaboradores }: Props) {
  const alocar = useAlocarPessoas();
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [chave, setChave] = useState(novaChave);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (open) { setBusca(""); setSelecionados([]); setChave(novaChave()); setErro(null); } }, [open]);

  const ativos = useMemo(() => colaboradores.filter(c => c.status === "ativo"), [colaboradores]);
  const ids = useMemo(() => ativos.map(c => c.id), [ativos]);
  const conferencia = useConferenciaEscala(sabado?.id, ids, open);
  const situacao = useMemo(() => new Map((conferencia.data ?? []).map(c => [c.colaborador_id, c])), [conferencia.data]);
  const termo = normalizeText(busca);
  const visiveis = ativos.filter(c => normalizeText(`${c.nome} ${c.unidade} ${c.setor}`).includes(termo));
  const pronto = conferencia.isSuccess && !conferencia.isFetching;
  const validos = selecionados.filter(id => situacao.has(id) && !situacao.get(id)?.mensagem);

  async function confirmar() {
    if (!sabado || !validos.length) return;
    try {
      await alocar.mutateAsync({ chave, sabado: sabado.id, colaboradores: validos, grupoDia: grupoDia?.id ?? null });
      toast.success(`${validos.length} colaborador(es) escalado(s) em ${nomeUnidade(sabado.unidade)} em ${formatarDia(sabado.dia)}.`);
      onOpenChange(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível escalar.");
      void conferencia.refetch();
    }
  }

  return <Dialog open={open} onOpenChange={v => { if (!alocar.isPending) onOpenChange(v); }}>
    <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{grupoDia ? `Incluir no grupo ${grupoDia.nome_snapshot}` : "Adicionar colaborador"}</DialogTitle>
        <DialogDescription>
          {sabado && `${nomeUnidade(sabado.unidade)}, sábado ${formatarDia(sabado.dia)}. `}
          {grupoDia ? "A pessoa entra no grupo apenas neste sábado; o grupo cadastrado em Estrutura não muda. " : "Escolha um ou mais colaboradores para escalar individualmente. "}
          Quem está de férias, afastado ou já escalado neste dia aparece bloqueado, com o motivo. Nenhuma hora é lançada.
        </DialogDescription>
      </DialogHeader>
      <Input aria-label="Buscar colaborador" placeholder="Buscar por nome, unidade ou setor..." value={busca} onChange={e => setBusca(e.target.value)} />
      <div className="flex-1 overflow-y-auto pr-1">
        {conferencia.isFetching && <p className="py-4 text-sm text-muted-foreground">Conferindo férias, afastamentos e alocações deste dia...</p>}
        {conferencia.error && <div role="alert" className="flex flex-wrap items-center gap-2 py-4 text-sm text-destructive"><span>Não foi possível conferir os colaboradores: {conferencia.error.message}</span><Button size="sm" variant="outline" onClick={() => void conferencia.refetch()}>Tentar novamente</Button></div>}
        {pronto && (visiveis.length ? <ul className="divide-y rounded-md border" aria-label="Colaboradores">{visiveis.map(c => {
          const conf = situacao.get(c.id);
          const bloqueio = conf ? conf.mensagem : "Situação não conferida. Atualize a tela.";
          const id = `pessoa-${c.id}`;
          return <li key={c.id} className="flex items-start gap-3 p-3">
            <Checkbox id={id} className="mt-1" disabled={!!bloqueio} checked={!bloqueio && selecionados.includes(c.id)}
              onCheckedChange={v => setSelecionados(s => v === true ? [...s, c.id] : s.filter(x => x !== c.id))} />
            <div className="min-w-0 space-y-1">
              <label htmlFor={id} className="text-sm font-medium break-words">{c.nome}</label>
              <p className="text-xs text-muted-foreground">Lotação: {c.unidade} • {c.setor}</p>
              {conf && <div className="flex flex-wrap gap-1"><SelosSaldo debito={conf.debito_minutos} credito={conf.credito_minutos} reservado={conf.he_reservada_minutos} /></div>}
              {bloqueio && <p className="text-sm text-destructive break-words">{bloqueio}</p>}
            </div>
          </li>;
        })}</ul> : <p className="py-4 text-sm text-muted-foreground">Nenhum colaborador encontrado.</p>)}
      </div>
      {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={alocar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button disabled={alocar.isPending || !pronto || !validos.length} onClick={confirmar}>{alocar.isPending ? "Escalando..." : `Escalar ${validos.length} selecionado(s)`}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
