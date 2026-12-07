import { ArrowLeftRight, ClipboardCheck, Clock, Plus, Trash2, UserPlus, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  foraDaLotacao, formatarDia, formatarHora, formatarMinutos, nomeUnidade, saldoDaAlocacao, selosDeSaldo,
  type Alocacao, type GrupoDia, type Sabado, type SabadoMontado, type SeloSaldo, type Unidade,
} from "@/lib/escalaTrabalhoCalendario";

const VARIANTE: Record<SeloSaldo["tipo"], "destructive" | "default" | "secondary" | "outline"> = {
  devedor: "destructive", credor: "default", reservado: "secondary", zerado: "outline",
};

export function SelosSaldo({ debito, credito, reservado, titulo }: { debito: number; credito: number; reservado: number; titulo?: string }) {
  return <>{selosDeSaldo({ debito, credito, reservado }).map(s => <Badge key={s.tipo} variant={VARIANTE[s.tipo]} title={titulo}>{s.texto}</Badge>)}</>;
}

interface LinhaProps {
  alocacao: Alocacao; unidade: Unidade; repetido: boolean; editar: boolean;
  onTransferir: (a: Alocacao) => void; onRemover: (a: Alocacao) => void;
}

function LinhaPessoa({ alocacao: a, unidade, repetido, editar, onTransferir, onRemover }: LinhaProps) {
  const saldo = saldoDaAlocacao(a);
  return <li className="flex items-start justify-between gap-2 py-2">
    <div className="min-w-0 space-y-1">
      <div className="text-sm font-medium break-words">{a.nome_snapshot}{a.lider_snapshot && <Badge variant="outline" className="ml-2">Líder</Badge>}</div>
      <p className="text-xs text-muted-foreground break-words">Lotação: {a.unidade_cadastro_snapshot ?? "Sem unidade"} • {a.setor_snapshot ?? "Sem setor"}</p>
      <div className="flex flex-wrap gap-1">
        <SelosSaldo {...saldo} titulo={`Saldo registrado em ${new Date(a.snapshot_em).toLocaleString("pt-BR")}`} />
        {foraDaLotacao(a.unidade_cadastro_snapshot, unidade) && <Badge variant="secondary">Lotação em outra unidade</Badge>}
        {repetido && <Badge variant="secondary">Em mais de um sábado</Badge>}
      </div>
      {!a.grupo_dia_id && a.grupo_nome_snapshot && <p className="text-xs text-muted-foreground">Veio do grupo {a.grupo_nome_snapshot}</p>}
      {a.justificativa && <p className="text-xs italic text-muted-foreground break-words">{a.justificativa}</p>}
    </div>
    {editar && <div className="flex shrink-0">
      <Button variant="ghost" size="icon" title="Transferir" aria-label={`Transferir ${a.nome_snapshot}`} onClick={() => onTransferir(a)}><ArrowLeftRight className="h-4 w-4 text-primary" /></Button>
      <Button variant="ghost" size="icon" title="Remover deste sábado" aria-label={`Remover ${a.nome_snapshot}`} onClick={() => onRemover(a)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
    </div>}
  </li>;
}

interface Props {
  dia: string; unidade: Unidade; sabado?: Sabado; montado: SabadoMontado; naOutraUnidade: number; repetidos: Set<string>; editar: boolean;
  onHorario: () => void; onAdicionarGrupo: () => void; onAdicionarPessoas: (grupoDia: GrupoDia | null) => void; onConferirPresenca: () => void;
  onTransferirPessoa: (a: Alocacao) => void; onRemoverPessoa: (a: Alocacao) => void;
  onTransferirGrupo: (g: GrupoDia, membros: Alocacao[]) => void; onRemoverGrupo: (g: GrupoDia, membros: Alocacao[]) => void;
}

export default function SabadoCard(p: Props) {
  const outra = nomeUnidade(p.unidade === "bessa" ? "tambau" : "bessa");
  const titulo = `Sábado ${formatarDia(p.dia)}`;
  return <Card aria-label={`${titulo} em ${nomeUnidade(p.unidade)}`} role="region">
    <CardHeader className="space-y-2 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">{titulo}</CardTitle>
        <Badge variant="outline">{p.montado.total} pessoa(s)</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Clock className="h-4 w-4 text-primary" />
        {p.sabado
          ? <span>{formatarHora(p.sabado.hora_inicio)} às {formatarHora(p.sabado.hora_fim)} ({formatarMinutos(p.sabado.minutos_previstos ?? 0)})</span>
          : <span className="text-muted-foreground">Horário não definido</span>}
        {p.editar && <Button variant="outline" size="sm" onClick={p.onHorario}>{p.sabado ? "Alterar horário" : "Definir horário"}</Button>}
      </div>
      {p.sabado?.observacoes && <p className="text-xs text-muted-foreground break-words">{p.sabado.observacoes}</p>}
      {p.naOutraUnidade > 0 && <p className="text-xs text-muted-foreground">Em {outra} neste dia: {p.naOutraUnidade} pessoa(s).</p>}
      {p.editar && <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!p.sabado} onClick={p.onAdicionarGrupo}><UsersRound className="mr-2 h-4 w-4" />Adicionar grupo</Button>
        <Button size="sm" variant="outline" disabled={!p.sabado} onClick={() => p.onAdicionarPessoas(null)}><UserPlus className="mr-2 h-4 w-4" />Adicionar colaborador</Button>
        <Button size="sm" variant="outline" disabled={!p.montado.total} onClick={p.onConferirPresenca}><ClipboardCheck className="mr-2 h-4 w-4" />Conferir presença</Button>
      </div>}
      {p.editar && !p.sabado && <p className="text-xs text-muted-foreground">Defina o horário de funcionamento para começar a escalar este sábado.</p>}
    </CardHeader>
    <CardContent className="space-y-4">
      {!p.montado.total && <p className="text-sm text-muted-foreground">Ninguém escalado.</p>}
      {p.montado.grupos.map(({ grupoDia, membros }) => <section key={grupoDia.id} aria-label={`Grupo ${grupoDia.nome_snapshot}`} className="rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold break-words">{grupoDia.nome_snapshot} <span className="text-sm font-normal text-muted-foreground">({membros.length})</span></h3>
          {p.editar && <div className="flex">
            <Button variant="ghost" size="icon" title="Incluir pessoa neste grupo, só neste sábado" aria-label={`Incluir pessoa no grupo ${grupoDia.nome_snapshot}`} onClick={() => p.onAdicionarPessoas(grupoDia)}><Plus className="h-4 w-4 text-primary" /></Button>
            <Button variant="ghost" size="icon" title="Transferir grupo" aria-label={`Transferir grupo ${grupoDia.nome_snapshot}`} onClick={() => p.onTransferirGrupo(grupoDia, membros)}><ArrowLeftRight className="h-4 w-4 text-primary" /></Button>
            <Button variant="ghost" size="icon" title="Remover grupo deste sábado" aria-label={`Remover grupo ${grupoDia.nome_snapshot}`} onClick={() => p.onRemoverGrupo(grupoDia, membros)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
          </div>}
        </div>
        <ul className="divide-y">{membros.map(a => <LinhaPessoa key={a.id} alocacao={a} unidade={p.unidade} repetido={p.repetidos.has(a.colaborador_id)} editar={p.editar} onTransferir={p.onTransferirPessoa} onRemover={p.onRemoverPessoa} />)}</ul>
      </section>)}
      {p.montado.individuais.length > 0 && <section aria-label="Colaboradores individuais" className="rounded-md border p-3">
        <h3 className="font-semibold">Individuais <span className="text-sm font-normal text-muted-foreground">({p.montado.individuais.length})</span></h3>
        <ul className="divide-y">{p.montado.individuais.map(a => <LinhaPessoa key={a.id} alocacao={a} unidade={p.unidade} repetido={p.repetidos.has(a.colaborador_id)} editar={p.editar} onTransferir={p.onTransferirPessoa} onRemover={p.onRemoverPessoa} />)}</ul>
      </section>}
    </CardContent>
  </Card>;
}
