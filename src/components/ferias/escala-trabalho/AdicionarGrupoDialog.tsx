import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAlocarGrupo, useConferenciaEscala } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { formatarDia, nomeUnidade, novaChave, type Sabado } from "@/lib/escalaTrabalhoCalendario";
import type { ColaboradorGrupo, GrupoMembro, GrupoModelo } from "@/lib/escalaTrabalhoGrupos";
import { SelosSaldo } from "./SabadoCard";

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void; sabado: Sabado | undefined;
  grupos: GrupoModelo[]; membros: GrupoMembro[]; colaboradores: ColaboradorGrupo[];
  gruposNoDia: { grupo_id: string; unidade: string }[];
}

export default function AdicionarGrupoDialog({ open, onOpenChange, sabado, grupos, membros, colaboradores, gruposNoDia }: Props) {
  const alocar = useAlocarGrupo();
  const [grupoId, setGrupoId] = useState("");
  const [fora, setFora] = useState<string[]>([]);
  const [substitutos, setSubstitutos] = useState<string[]>([]);
  const [chave, setChave] = useState(novaChave);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { if (open) { setGrupoId(""); setFora([]); setSubstitutos([]); setChave(novaChave()); setErro(null); } }, [open]);

  const doGrupo = useMemo(() => membros.filter(m => m.grupo_id === grupoId), [membros, grupoId]);
  const ids = useMemo(() => [...new Set([...colaboradores.filter(c => c.status === "ativo").map(c => c.id), ...doGrupo.map(m => m.colaborador_id)])], [colaboradores, doGrupo]);
  const conferencia = useConferenciaEscala(sabado?.id, ids, open && !!grupoId);
  const situacao = useMemo(() => new Map((conferencia.data ?? []).map(c => [c.colaborador_id, c])), [conferencia.data]);

  const linhas = doGrupo.map(m => ({ ...m, pessoa: colaboradores.find(c => c.id === m.colaborador_id), conf: situacao.get(m.colaborador_id) }))
    .sort((a, b) => Number(b.is_lider) - Number(a.is_lider) || (a.pessoa?.nome ?? "").localeCompare(b.pessoa?.nome ?? "", "pt-BR"));
  const bloqueados = linhas.filter(l => l.conf?.mensagem);
  const excluir = linhas.filter(l => l.conf?.mensagem || fora.includes(l.colaborador_id)).map(l => l.colaborador_id);
  const candidatos = colaboradores.filter(c => c.status === "ativo" && !doGrupo.some(m => m.colaborador_id === c.id) && situacao.has(c.id) && !situacao.get(c.id)?.mensagem);
  const total = linhas.length - excluir.length + substitutos.length;
  const pronto = !!grupoId && conferencia.isSuccess && !conferencia.isFetching;
  const grupo = grupos.find(g => g.id === grupoId);

  async function confirmar() {
    if (!sabado || !grupo) return;
    try {
      await alocar.mutateAsync({ chave, sabado: sabado.id, grupo: grupo.id, excluir, substitutos });
      toast.success(`Grupo ${grupo.nome} escalado em ${nomeUnidade(sabado.unidade)} em ${formatarDia(sabado.dia)} com ${total} pessoa(s).`);
      onOpenChange(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível escalar o grupo.");
      void conferencia.refetch();
    }
  }

  return <Dialog open={open} onOpenChange={v => { if (!alocar.isPending) onOpenChange(v); }}>
    <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>Adicionar grupo</DialogTitle>
        <DialogDescription>{sabado && `${nomeUnidade(sabado.unidade)}, sábado ${formatarDia(sabado.dia)}. `}O grupo vem com a formação cadastrada em Estrutura; o que você mudar aqui vale só para este sábado. Nenhuma hora é lançada.</DialogDescription>
      </DialogHeader>
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        <div className="space-y-1">
          <Label htmlFor="grupo-modelo">Grupo</Label>
          <Select value={grupoId} onValueChange={v => { setGrupoId(v); setFora([]); setSubstitutos([]); setErro(null); }}>
            <SelectTrigger id="grupo-modelo" aria-label="Grupo"><SelectValue placeholder={grupos.length ? "Escolha um grupo" : "Nenhum grupo ativo cadastrado"} /></SelectTrigger>
            <SelectContent>{grupos.map(g => {
              const ocupado = gruposNoDia.find(x => x.grupo_id === g.id);
              return <SelectItem key={g.id} value={g.id} disabled={!!ocupado}>{g.nome}{ocupado && ` (já em ${nomeUnidade(ocupado.unidade)} neste dia)`}</SelectItem>;
            })}</SelectContent>
          </Select>
          {gruposNoDia.length > 0 && <p className="text-xs text-muted-foreground">Um grupo não pode estar nas duas unidades no mesmo dia. Para mudá-lo de unidade, use Transferir grupo.</p>}
        </div>
        {grupoId && conferencia.isFetching && <p className="text-sm text-muted-foreground">Conferindo férias, afastamentos e alocações deste dia...</p>}
        {grupoId && conferencia.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive"><span>Não foi possível conferir os integrantes: {conferencia.error.message}</span><Button size="sm" variant="outline" onClick={() => void conferencia.refetch()}>Tentar novamente</Button></div>}
        {pronto && <>
          {bloqueados.length > 0 && <div role="status" className="rounded-md border border-destructive/50 p-3 text-sm">
            <p className="font-medium">{bloqueados.length} integrante(s) não pode(m) ser escalado(s) neste dia.</p>
            <p className="text-muted-foreground">Você pode manter o grupo sem ele(s) ou escolher substituto(s) abaixo.</p>
          </div>}
          <ul className="divide-y rounded-md border" aria-label="Integrantes do grupo">{linhas.map(l => {
            const bloqueio = l.conf?.mensagem;
            const id = `integrante-${l.colaborador_id}`;
            return <li key={l.colaborador_id} className="flex items-start gap-3 p-3">
              <Checkbox id={id} className="mt-1" disabled={!!bloqueio} checked={!bloqueio && !fora.includes(l.colaborador_id)}
                onCheckedChange={v => setFora(f => v === true ? f.filter(x => x !== l.colaborador_id) : [...f, l.colaborador_id])} />
              <div className="min-w-0 space-y-1">
                <label htmlFor={id} className="text-sm font-medium break-words">{l.pessoa?.nome ?? l.conf?.nome ?? "Colaborador indisponível"}{l.is_lider && <Badge variant="outline" className="ml-2">Líder</Badge>}</label>
                <p className="text-xs text-muted-foreground">Lotação: {l.pessoa?.unidade ?? "Sem unidade"} • {l.pessoa?.setor ?? "Sem setor"}</p>
                {l.conf && <div className="flex flex-wrap gap-1"><SelosSaldo debito={l.conf.debito_minutos} credito={l.conf.credito_minutos} reservado={l.conf.he_reservada_minutos} /></div>}
                {bloqueio && <p className="text-sm text-destructive break-words">{bloqueio}</p>}
              </div>
            </li>;
          })}</ul>
          <div className="space-y-1">
            <Label className="block">Substitutos ou reforços para este sábado (opcional)</Label>
            <MultiSelect options={candidatos.map(c => ({ value: c.id, label: `${c.nome} (${c.unidade})` }))} selected={substitutos} onChange={setSubstitutos} searchable className="w-full" placeholder="Nenhum substituto" searchPlaceholder="Buscar colaborador..." />
            <p className="text-xs text-muted-foreground">Só aparecem colaboradores ativos, sem férias ou afastamento e ainda não escalados neste dia. Eles entram no grupo apenas neste sábado.</p>
          </div>
        </>}
        {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" disabled={alocar.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button disabled={alocar.isPending || !pronto || total === 0} onClick={confirmar}>{alocar.isPending ? "Escalando..." : pronto ? `Escalar grupo com ${total} pessoa(s)` : "Escalar grupo"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
