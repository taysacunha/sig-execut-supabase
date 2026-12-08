import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AdicionarGrupoDialog from "@/components/ferias/escala-trabalho/AdicionarGrupoDialog";
import AdicionarPessoasDialog from "@/components/ferias/escala-trabalho/AdicionarPessoasDialog";
import HorarioDialog from "@/components/ferias/escala-trabalho/HorarioDialog";
import ExtratoTab from "@/components/ferias/escala-trabalho/ExtratoTab";
import HorasTab from "@/components/ferias/escala-trabalho/HorasTab";
import PagamentosTab from "@/components/ferias/escala-trabalho/PagamentosTab";
import PresencaDialog from "@/components/ferias/escala-trabalho/PresencaDialog";
import RemoverDialog, { type AlvoEscala } from "@/components/ferias/escala-trabalho/RemoverDialog";
import SabadoCard from "@/components/ferias/escala-trabalho/SabadoCard";
import TransferirDialog from "@/components/ferias/escala-trabalho/TransferirDialog";
import TermosTab from "@/components/ferias/escala-trabalho/TermosTab";
import GanttTab from "@/components/ferias/escala-trabalho/GanttTab";
import RelatoriosTab from "@/components/ferias/escala-trabalho/RelatoriosTab";
import { useEscalaTrabalhoCalendario } from "@/hooks/ferias/useEscalaTrabalhoCalendario";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { useSystemAccess } from "@/hooks/useSystemAccess";
import { getYearOptions } from "@/lib/dateUtils";
import {
  colaboradoresEmVariosSabados, formatarDia, mesAnterior, mesSeguinte, MESES, montarSabado, nomeUnidade, sabadosDoMes, UNIDADES,
  type GrupoDia, type Unidade,
} from "@/lib/escalaTrabalhoCalendario";

type Janela =
  | { tipo: "horario"; dia: string }
  | { tipo: "grupo"; dia: string }
  | { tipo: "pessoas"; dia: string; grupoDia: GrupoDia | null }
  | { tipo: "presenca"; dia: string };
type Aba = "calendario" | "horas" | "extrato" | "pagamentos" | "termos" | "gantt" | "relatorios";

export default function FeriasEscalaTrabalho() {
  const [params, setParams] = useSearchParams();
  const hoje = new Date();
  const anoParam = Number(params.get("ano"));
  const mesParam = Number(params.get("mes"));
  const ano = Number.isInteger(anoParam) && anoParam >= 2000 && anoParam <= 2100 ? anoParam : hoje.getFullYear();
  const mes = Number.isInteger(mesParam) && mesParam >= 1 && mesParam <= 12 ? mesParam : hoje.getMonth() + 1;
  const unidade: Unidade = params.get("unidade") === "tambau" ? "tambau" : "bessa";
  const abaParam = params.get("aba");
  const aba: Aba = abaParam === "horas" || abaParam === "extrato" || abaParam === "pagamentos" || abaParam === "termos" || abaParam === "gantt" || abaParam === "relatorios" ? abaParam : "calendario";
  const definir = (valores: Record<string, string | number>) => setParams(anterior => {
    const novo = new URLSearchParams(anterior);
    Object.entries(valores).forEach(([chave, valor]) => novo.set(chave, String(valor)));
    return novo;
  }, { replace: true });

  const { canEdit } = useSystemAccess();
  const editar = canEdit("ferias");
  const calendario = useEscalaTrabalhoCalendario(ano, mes);
  const estrutura = useEscalaTrabalhoGrupos();
  const [janela, setJanela] = useState<Janela | null>(null);
  const [transferir, setTransferir] = useState<AlvoEscala | null>(null);
  const [remover, setRemover] = useState<AlvoEscala | null>(null);

  const dias = useMemo(() => sabadosDoMes(ano, mes), [ano, mes]);
  const diasDestino = useMemo(() => { const p = mesSeguinte(ano, mes); return [...dias, ...sabadosDoMes(p.ano, p.mes)]; }, [ano, mes, dias]);
  const sabados = calendario.data?.sabados ?? [];
  const gruposDia = calendario.data?.gruposDia ?? [];
  const alocacoes = calendario.data?.alocacoes ?? [];
  const repetidos = useMemo(() => colaboradoresEmVariosSabados(alocacoes, sabados, dias), [alocacoes, sabados, dias]);
  const idsRepetidos = useMemo(() => new Set(repetidos.map(r => r.colaborador_id)), [repetidos]);
  const anos = useMemo(() => [...new Set([...getYearOptions(), ano])].sort((a, b) => a - b), [ano]);
  const sabadoDe = (dia: string, u: string = unidade) => sabados.find(s => s.dia === dia && s.unidade === u);
  const sabadoDaJanela = janela ? sabadoDe(janela.dia) : undefined;
  const sugestaoHorario = [...sabados].filter(s => s.unidade === unidade).sort((a, b) => b.dia.localeCompare(a.dia))[0];
  const gruposNoDia = janela?.tipo === "grupo"
    ? gruposDia.filter(g => g.dia === janela.dia).map(g => ({ grupo_id: g.grupo_id, unidade: sabados.find(s => s.id === g.sabado_id)?.unidade ?? "" }))
    : [];
  const erro = calendario.error ?? estrutura.error;

  return <div className="space-y-6">
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Escala de Trabalho</h1>
      <p className="text-muted-foreground">Escale, confirme presença e gerencie horas manualmente. Nenhuma alocação gera lançamento automático.</p>
    </div>

    <Tabs value={aba} onValueChange={v => definir({ aba: v })}>
      <TabsList className="flex h-auto w-full flex-wrap justify-start sm:w-auto"><TabsTrigger value="calendario">Calendário</TabsTrigger><TabsTrigger value="horas">Horas e baixas</TabsTrigger><TabsTrigger value="extrato">Extrato individual</TabsTrigger><TabsTrigger value="pagamentos">Pagamentos</TabsTrigger><TabsTrigger value="termos">Termos</TabsTrigger><TabsTrigger value="gantt">Visão Gantt</TabsTrigger><TabsTrigger value="relatorios">Relatórios</TabsTrigger></TabsList>
    </Tabs>

    {aba === "horas" ? <HorasTab editar={editar} /> : aba === "extrato" ? <ExtratoTab editar={editar} /> : aba === "pagamentos" ? <PagamentosTab editar={editar} /> : aba === "termos" ? <TermosTab /> : aba === "relatorios" ? <RelatoriosTab /> : aba === "gantt" ? <GanttTab ano={ano} mes={mes} onPeriodo={(novoAno, novoMes) => definir({ ano: novoAno, mes: novoMes })} /> : <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => definir(mesAnterior(ano, mes))}><ChevronLeft className="h-4 w-4" /></Button>
        <Select value={String(mes)} onValueChange={v => definir({ mes: v })}>
          <SelectTrigger aria-label="Mês" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{MESES.map((nome, i) => <SelectItem key={nome} value={String(i + 1)}>{nome}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={String(ano)} onValueChange={v => definir({ ano: v })}>
          <SelectTrigger aria-label="Ano" className="w-28"><SelectValue /></SelectTrigger>
          <SelectContent>{anos.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => definir(mesSeguinte(ano, mes))}><ChevronRight className="h-4 w-4" /></Button>
        <Tabs value={unidade} onValueChange={v => definir({ unidade: v })} className="ml-auto">
          <TabsList>{UNIDADES.map(u => <TabsTrigger key={u.valor} value={u.valor}>{u.nome}</TabsTrigger>)}</TabsList>
        </Tabs>
      </div>

      {erro ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive">
        <p>Não foi possível carregar a escala: {erro.message}</p>
        <Button variant="outline" onClick={() => { void calendario.refetch(); void estrutura.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button>
      </div> : calendario.isLoading || estrutura.isLoading ? <p className="py-8 text-center text-muted-foreground">Carregando escala...</p> : <>
        {!editar && <p className="text-sm text-muted-foreground">Você tem acesso somente para consulta.</p>}
        {editar && !estrutura.data?.grupos.some(g => g.ativo) && <p className="text-sm text-muted-foreground">Ainda não há grupos de trabalho ativos. Cadastre-os em <Link className="text-primary underline" to="/ferias/estrutura?tab=grupos-trabalho">Estrutura → Grupos de Trabalho</Link>; colaboradores individuais já podem ser escalados.</p>}
        {repetidos.length > 0 && <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{repetidos.length} colaborador(es) em mais de um sábado em {MESES[mes - 1]} de {ano}</AlertTitle>
          <AlertDescription><ul className="mt-1 space-y-1">{repetidos.map(r => <li key={r.colaborador_id}><span className="font-medium">{r.nome}:</span> {r.ocorrencias.map(o => `${formatarDia(o.dia)} (${nomeUnidade(o.unidade)})`).join(", ")}</li>)}</ul></AlertDescription>
        </Alert>}
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{dias.map(dia => {
          const sabado = sabadoDe(dia);
          const outra = sabadoDe(dia, unidade === "bessa" ? "tambau" : "bessa");
          return <SabadoCard key={dia} dia={dia} unidade={unidade} sabado={sabado} editar={editar} repetidos={idsRepetidos}
            montado={montarSabado(sabado?.id, gruposDia, alocacoes)}
            naOutraUnidade={outra ? alocacoes.filter(a => a.sabado_id === outra.id).length : 0}
            onHorario={() => setJanela({ tipo: "horario", dia })}
            onAdicionarGrupo={() => setJanela({ tipo: "grupo", dia })}
            onAdicionarPessoas={grupoDia => setJanela({ tipo: "pessoas", dia, grupoDia })}
            onConferirPresenca={() => setJanela({ tipo: "presenca", dia })}
            onTransferirPessoa={alocacao => setTransferir({ tipo: "pessoa", alocacao, unidade })}
            onRemoverPessoa={alocacao => setRemover({ tipo: "pessoa", alocacao, unidade })}
            onTransferirGrupo={(grupoDia, membros) => setTransferir({ tipo: "grupo", grupoDia, membros, unidade })}
            onRemoverGrupo={(grupoDia, membros) => setRemover({ tipo: "grupo", grupoDia, membros, unidade })} />;
        })}</div>
      </>}
    </>}

    <HorarioDialog open={janela?.tipo === "horario"} onOpenChange={v => { if (!v) setJanela(null); }} dia={janela?.dia ?? dias[0]} unidade={unidade}
      sabado={sabadoDaJanela} sugestao={sugestaoHorario} outrosDias={dias.filter(d => d !== janela?.dia)} />
    <AdicionarGrupoDialog open={janela?.tipo === "grupo"} onOpenChange={v => { if (!v) setJanela(null); }} sabado={sabadoDaJanela}
      grupos={(estrutura.data?.grupos ?? []).filter(g => g.ativo)} membros={estrutura.data?.membros ?? []} colaboradores={estrutura.data?.colaboradores ?? []} gruposNoDia={gruposNoDia} />
    <AdicionarPessoasDialog open={janela?.tipo === "pessoas"} onOpenChange={v => { if (!v) setJanela(null); }} sabado={sabadoDaJanela}
      grupoDia={janela?.tipo === "pessoas" ? janela.grupoDia : null} colaboradores={estrutura.data?.colaboradores ?? []} />
    <PresencaDialog open={janela?.tipo === "presenca"} onOpenChange={v => { if (!v) setJanela(null); }} sabado={sabadoDaJanela}
      alocacoes={sabadoDaJanela ? alocacoes.filter(a => a.sabado_id === sabadoDaJanela.id) : []} />
    <TransferirDialog alvo={transferir} onClose={() => setTransferir(null)} sabados={sabados} dias={diasDestino} />
    <RemoverDialog alvo={remover} onClose={() => setRemover(null)} />
  </div>;
}
