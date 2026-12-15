import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, ImagePlus, RefreshCw, RotateCcw, Save, Trash2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useEscalaTrabalhoGrupos } from "@/hooks/ferias/useEscalaTrabalhoGrupos";
import { supabase } from "@/integrations/supabase/client";
import { formatarDia, formatarMinutos } from "@/lib/escalaTrabalhoCalendario";
import { expandirColaboradores, minutosDeCampos } from "@/lib/escalaTrabalhoHoras";
import { calcularTurnos } from "@/lib/escalaTrabalhoPresenca";
import { Checkbox } from "@/components/ui/checkbox";
import {
  carregarConfiguracaoTermos, CONFIGURACAO_TERMOS_PADRAO, limparConfiguracaoTermos, nomeArquivoTermo,
  participantesDoTermo, salvarConfiguracaoTermos, validarDadosTermo, VARIAVEIS_TERMOS,
  type AlinhamentoTermo, type ConfiguracaoTermos, type DadosTermo, type ImagemTermo, type TipoTermo,
} from "@/lib/escalaTrabalhoTermos";
import { criarTermoCompensacaoPdf } from "@/lib/escalaTrabalhoTermosPdf";
import CamposHorasMinutos from "./CamposHorasMinutos";
import CamposTurnos, { turnosDe, turnosVazios } from "./CamposTurnos";

const hoje = () => {
  const data = new Date();
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
};

async function lerImagem(arquivo: File): Promise<ImagemTermo> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(arquivo.type)) throw new Error("Use uma imagem PNG, JPG ou WebP.");
  if (arquivo.size > 4 * 1024 * 1024) throw new Error("A imagem deve ter no máximo 4 MB.");
  const url = await new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    leitor.readAsDataURL(arquivo);
  });
  const imagem = await new Promise<HTMLImageElement>((resolve, reject) => {
    const elemento = new Image();
    elemento.onload = () => resolve(elemento);
    elemento.onerror = () => reject(new Error("A imagem está inválida ou corrompida."));
    elemento.src = url;
  });
  const escala = Math.min(1, 1400 / imagem.naturalWidth, 300 / imagem.naturalHeight);
  const largura = Math.max(1, Math.round(imagem.naturalWidth * escala));
  const altura = Math.max(1, Math.round(imagem.naturalHeight * escala));
  const canvas = document.createElement("canvas");
  canvas.width = largura; canvas.height = altura;
  const contexto = canvas.getContext("2d");
  if (!contexto) throw new Error("Não foi possível preparar a imagem.");
  contexto.drawImage(imagem, 0, 0, largura, altura);
  return { dataUrl: canvas.toDataURL("image/png"), largura, altura };
}

interface ImagemProps {
  id: string;
  titulo: string;
  imagem: ImagemTermo | null;
  alinhamento: "esquerda" | "centro" | "direita";
  onImagem: (imagem: ImagemTermo | null) => void;
  onAlinhamento: (alinhamento: "esquerda" | "centro" | "direita") => void;
}

function ConfiguracaoImagem({ id, titulo, imagem, alinhamento, onImagem, onAlinhamento }: ImagemProps) {
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  async function selecionar(arquivo?: File) {
    if (!arquivo) return;
    setCarregando(true); setErro(null);
    try { onImagem(await lerImagem(arquivo)); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível carregar a imagem."); }
    finally { setCarregando(false); if (input.current) input.current.value = ""; }
  }
  return <div className="space-y-3 rounded-md border p-4">
    <div><Label>{titulo}</Label><p className="text-xs text-muted-foreground">PNG, JPG ou WebP, até 4 MB. A imagem é ajustada ao PDF sem cortar.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp" disabled={carregando} onChange={e => void selecionar(e.target.files?.[0])} /></div>
      <Select value={alinhamento} onValueChange={v => onAlinhamento(v as "esquerda" | "centro" | "direita")}><SelectTrigger aria-label={`Alinhamento da ${titulo.toLowerCase()}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="esquerda">À esquerda</SelectItem><SelectItem value="centro">Centralizada</SelectItem><SelectItem value="direita">À direita</SelectItem></SelectContent></Select>
    </div>
    {imagem && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 p-3"><img src={imagem.dataUrl} alt={`Prévia da ${titulo.toLowerCase()}`} className="max-h-16 max-w-56 object-contain" /><Button type="button" size="sm" variant="outline" onClick={() => onImagem(null)}><Trash2 className="mr-2 h-4 w-4" />Remover imagem</Button></div>}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
  </div>;
}

export default function TermosTab() {
  const estrutura = useEscalaTrabalhoGrupos();
  const [subaba, setSubaba] = useState("emissao");
  const [tipo, setTipo] = useState<TipoTermo>("individual");
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [dia, setDia] = useState(hoje);
  const [turnos, setTurnos] = useState(turnosVazios);
  const [compensarIgual, setCompensarIgual] = useState(true);
  const [compensarHoras, setCompensarHoras] = useState("");
  const [compensarMinutos, setCompensarMinutos] = useState("");
  const [configuracao, setConfiguracao] = useState<ConfiguracaoTermos>(() => carregarConfiguracaoTermos(window.localStorage));
  const [erro, setErro] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [restaurar, setRestaurar] = useState(false);

  const colaboradores = useMemo(() => [...(estrutura.data?.colaboradores ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [estrutura.data]);
  const ids = useMemo(() => expandirColaboradores(pessoas, tipo === "coletivo" ? grupos : [], estrutura.data?.membros ?? []), [pessoas, grupos, tipo, estrutura.data]);
  const cpfs = useQuery({
    queryKey: ["escala-trabalho-termos-cpfs", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("ferias_colaboradores_dados_sensiveis").select("colaborador_id,cpf").in("colaborador_id", ids);
      if (error) throw new Error(error.message);
      return Object.fromEntries((data ?? []).map(item => [item.colaborador_id, item.cpf])) as Record<string, string | null>;
    },
  });
  const participantes = useMemo(() => participantesDoTermo(colaboradores, pessoas, tipo === "coletivo" ? grupos : [], estrutura.data?.membros ?? [], cpfs.data), [colaboradores, pessoas, grupos, tipo, estrutura.data, cpfs.data]);
  // Horas trabalhadas saem dos horários de entrada e saída; não são digitadas.
  const realizados = turnosDe(turnos);
  const minutosTrabalhados = calcularTurnos(realizados);
  const validos = minutosTrabalhados !== null;
  const dados: DadosTermo = {
    tipo, dia,
    turno: realizados.length === 2 ? "Manhã e tarde" : realizados[0]?.turno === "tarde" ? "Tarde" : realizados.length ? "Manhã" : "",
    horaInicio: validos ? realizados.map(t => t.entrada).sort()[0] : "",
    horaFim: validos ? realizados.map(t => t.saida).sort().reverse()[0] : "",
    minutosTrabalhados,
    minutosCompensar: compensarIgual ? minutosTrabalhados : minutosDeCampos(compensarHoras, compensarMinutos),
    participantes, configuracao,
  };
  const erroGeral = estrutura.error;

  function mudarTipo(valor: TipoTermo) {
    setTipo(valor); setErro(null);
    if (valor === "individual") { setPessoas(atual => atual.slice(0, 1)); setGrupos([]); }
  }
  function atualizar<K extends keyof ConfiguracaoTermos>(chave: K, valor: ConfiguracaoTermos[K]) {
    setConfiguracao(atual => ({ ...atual, [chave]: valor }));
  }
  function gerar() {
    const invalido = validarDadosTermo(dados);
    if (invalido) { setErro(invalido); return; }
    setGerando(true); setErro(null);
    try {
      const pdf = criarTermoCompensacaoPdf(dados);
      pdf.save(nomeArquivoTermo(dados));
      toast.success(`${tipo === "individual" ? "Termo individual" : "Termo coletivo"} gerado para ${participantes.length} colaborador(es). Nenhuma hora foi lançada ou alterada.`);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."); }
    finally { setGerando(false); }
  }
  function salvarPersonalizacao() {
    try {
      salvarConfiguracaoTermos(configuracao, window.localStorage);
      toast.success("Personalização das minutas salva neste navegador.");
    } catch { setErro("Não foi possível salvar a personalização. Reduza o tamanho das imagens e tente novamente."); }
  }
  function confirmarRestauracao() {
    limparConfiguracaoTermos(window.localStorage);
    setConfiguracao(structuredClone(CONFIGURACAO_TERMOS_PADRAO));
    setRestaurar(false); setErro(null);
    toast.success("Textos, alinhamentos e imagens restaurados ao padrão.");
  }

  return <section className="space-y-5">
    <div><h2 className="text-xl font-semibold">Termos de compensação</h2><p className="text-sm text-muted-foreground">Gere minutas individuais ou coletivas com os dados preenchidos, quadro de participantes e campos de assinatura.</p></div>
    <Alert><AlertDescription>A geração do PDF não lança, compensa, paga ou altera horas. Revise a minuta e os dados cadastrais antes de colher as assinaturas.</AlertDescription></Alert>
    <Tabs value={subaba} onValueChange={setSubaba}>
      <TabsList><TabsTrigger value="emissao"><FileText className="mr-2 h-4 w-4" />Emissão</TabsTrigger><TabsTrigger value="personalizar"><ImagePlus className="mr-2 h-4 w-4" />Personalizar minuta</TabsTrigger></TabsList>
      <TabsContent value="emissao" className="space-y-4 pt-2">
        <Card><CardHeader><CardTitle className="text-base">Participantes</CardTitle><CardDescription>No individual, escolha uma pessoa. No coletivo, combine pessoas e grupos; cada nome aparece uma só vez.</CardDescription></CardHeader><CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Formato do termo</Label><Select value={tipo} onValueChange={v => mudarTipo(v as TipoTermo)}><SelectTrigger aria-label="Formato do termo"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Individual</SelectItem><SelectItem value="coletivo">Coletivo</SelectItem></SelectContent></Select></div>
            <div className="space-y-1"><Label htmlFor="termo-data">Data de referência</Label><Input id="termo-data" type="date" value={dia} onChange={e => { setDia(e.target.value); setErro(null); }} /></div>
          </div>
          {tipo === "individual" ? <div className="space-y-1"><Label>Colaborador</Label><Select value={pessoas[0] ?? ""} onValueChange={v => { setPessoas([v]); setErro(null); }}><SelectTrigger aria-label="Colaborador do termo individual"><SelectValue placeholder="Selecione o colaborador" /></SelectTrigger><SelectContent>{colaboradores.map(c => <SelectItem key={c.id} value={c.id}>{c.nome} — {c.unidade} • {c.setor}{c.status !== "ativo" ? " (inativo)" : ""}</SelectItem>)}</SelectContent></Select></div> : <>
            <div className="space-y-1"><div className="flex flex-wrap items-center justify-between gap-2"><Label>Colaboradores</Label><Button size="sm" variant="ghost" onClick={() => { setPessoas(colaboradores.filter(c => c.status === "ativo").map(c => c.id)); setGrupos([]); }}>Selecionar todos os ativos</Button></div><MultiSelect options={colaboradores.map(c => ({ value: c.id, label: `${c.nome} — ${c.unidade} • ${c.setor}${c.status !== "ativo" ? " (inativo)" : ""}` }))} selected={pessoas} onChange={setPessoas} searchable searchPlaceholder="Buscar por nome, unidade ou setor..." placeholder="Selecionar colaboradores" className="w-full" /></div>
            <div className="space-y-1"><Label>Grupos</Label><MultiSelect options={(estrutura.data?.grupos ?? []).filter(g => g.ativo).map(g => ({ value: g.id, label: g.nome }))} selected={grupos} onChange={setGrupos} searchable searchPlaceholder="Buscar grupo..." placeholder="Selecionar grupos" className="w-full" /><p className="text-xs text-muted-foreground">A formação atual do grupo é usada somente para preencher esta minuta.</p></div>
          </>}
          {participantes.length > 0 && <div className="rounded-md bg-muted/40 p-3"><div className="flex flex-wrap items-center gap-2"><UsersRound className="h-4 w-4 text-primary" /><strong>{participantes.length} participante(s)</strong>{cpfs.isFetching && <Badge variant="outline">Carregando CPFs...</Badge>}</div><p className="mt-2 text-sm break-words">{participantes.map(p => p.nome).join(", ")}</p><p className="mt-1 text-xs text-muted-foreground">CPF e cargo são incluídos quando disponíveis no cadastro e permitidos pelo seu acesso.</p></div>}
          {cpfs.error && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os CPFs: {cpfs.error.message}. <Button variant="link" className="h-auto p-0" onClick={() => void cpfs.refetch()}>Tentar novamente</Button></p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Dados da compensação</CardTitle><CardDescription>Os mesmos valores preenchem todos os participantes de um termo coletivo.</CardDescription></CardHeader><CardContent className="space-y-4">
          <CamposTurnos prefixo="termo" valor={turnos} onChange={v => { setTurnos(v); setErro(null); }} />
          <p className="rounded-md bg-muted/40 p-3 text-sm" aria-live="polite">{minutosTrabalhados === null ? "Preencha entrada e saída de ao menos um turno, com saída após a entrada e sem sobrepor manhã e tarde." : <>Horas trabalhadas por participante: <strong>{formatarMinutos(minutosTrabalhados)}</strong></>}</p>
          <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={compensarIgual} onCheckedChange={v => setCompensarIgual(v === true)} />Horas a compensar iguais às trabalhadas</label>
          {!compensarIgual && <div className="space-y-2 sm:max-w-sm"><Label>Horas a compensar por participante (combinadas no termo)</Label><CamposHorasMinutos prefixo="termo-compensar" horas={compensarHoras} minutos={compensarMinutos} onHoras={setCompensarHoras} onMinutos={setCompensarMinutos} /></div>}
          {dados.minutosCompensar !== null && dia && <Alert><AlertDescription>Minuta {tipo} de <strong>{formatarDia(dia)}</strong>, com <strong>{formatarMinutos(dados.minutosCompensar)}</strong> a compensar para cada um dos {participantes.length || 0} participante(s).</AlertDescription></Alert>}
        </CardContent></Card>
        {erroGeral ? <div role="alert" className="flex flex-wrap items-center gap-3 text-destructive"><p>Não foi possível carregar os participantes: {erroGeral.message}</p><Button variant="outline" onClick={() => void estrutura.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Tentar novamente</Button></div> : null}
        {erro && <p role="alert" className="whitespace-pre-line text-sm text-destructive">{erro}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Texto atual: {tipo === "individual" ? "modelo individual" : "modelo coletivo"} • alinhamento {configuracao.alinhamentoTexto}.</p><Button size="lg" disabled={gerando || estrutura.isLoading || !!erroGeral} onClick={gerar}><Download className="mr-2 h-4 w-4" />{gerando ? "Gerando PDF..." : `Gerar PDF ${tipo === "individual" ? "individual" : "coletivo"}`}</Button></div>
      </TabsContent>
      <TabsContent value="personalizar" className="space-y-4 pt-2">
        <Card><CardHeader><CardTitle className="text-base">Cabeçalho, texto e rodapé</CardTitle><CardDescription>Edite o modelo {tipo} selecionado na aba Emissão. As variáveis são substituídas no momento de gerar o PDF.</CardDescription></CardHeader><CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="termo-empresa">Nome da empresa</Label><Input id="termo-empresa" value={configuracao.empresa} onChange={e => atualizar("empresa", e.target.value)} /></div><div className="space-y-1"><Label htmlFor="termo-local">Local de assinatura</Label><Input id="termo-local" value={configuracao.localAssinatura} onChange={e => atualizar("localAssinatura", e.target.value)} /></div></div>
          <ConfiguracaoImagem id="termo-imagem-topo" titulo="Imagem de topo" imagem={configuracao.imagemTopo} alinhamento={configuracao.alinhamentoTopo} onImagem={imagem => atualizar("imagemTopo", imagem)} onAlinhamento={alinhamento => atualizar("alinhamentoTopo", alinhamento)} />
          <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><Label htmlFor="termo-texto">Texto da minuta {tipo}</Label><Select value={configuracao.alinhamentoTexto} onValueChange={v => atualizar("alinhamentoTexto", v as AlinhamentoTermo)}><SelectTrigger aria-label="Alinhamento do texto" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="esquerda">À esquerda</SelectItem><SelectItem value="centro">Centralizado</SelectItem><SelectItem value="direita">À direita</SelectItem><SelectItem value="justificado">Justificado</SelectItem></SelectContent></Select></div><Textarea id="termo-texto" rows={18} className="font-mono text-sm" value={tipo === "individual" ? configuracao.textoIndividual : configuracao.textoColetivo} onChange={e => atualizar(tipo === "individual" ? "textoIndividual" : "textoColetivo", e.target.value)} /></div>
          <div className="space-y-2"><Label>Inserir campo automático no fim do texto</Label><div className="flex flex-wrap gap-2">{VARIAVEIS_TERMOS.map(v => <Button key={v.tag} type="button" size="sm" variant="outline" title={v.nome} onClick={() => atualizar(tipo === "individual" ? "textoIndividual" : "textoColetivo", `${tipo === "individual" ? configuracao.textoIndividual : configuracao.textoColetivo}\n${v.tag}`)}>{v.tag}</Button>)}{tipo === "coletivo" && <Button type="button" size="sm" variant="outline" title="Insere o quadro de nomes, CPFs, lotação, horas e assinaturas" onClick={() => atualizar("textoColetivo", `${configuracao.textoColetivo}\n{tabela_colaboradores}`)}>{"{tabela_colaboradores}"}</Button>}</div></div>
          <ConfiguracaoImagem id="termo-imagem-rodape" titulo="Imagem de rodapé" imagem={configuracao.imagemRodape} alinhamento={configuracao.alinhamentoRodape} onImagem={imagem => atualizar("imagemRodape", imagem)} onAlinhamento={alinhamento => atualizar("alinhamentoRodape", alinhamento)} />
          <div className="space-y-1"><Label htmlFor="termo-texto-rodape">Texto do rodapé</Label><Textarea id="termo-texto-rodape" rows={2} value={configuracao.textoRodape} onChange={e => atualizar("textoRodape", e.target.value)} /></div>
        </CardContent></Card>
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <div className="flex flex-wrap justify-between gap-3"><Button variant="outline" onClick={() => setRestaurar(true)}><RotateCcw className="mr-2 h-4 w-4" />Restaurar padrão</Button><Button onClick={salvarPersonalizacao}><Save className="mr-2 h-4 w-4" />Salvar personalização</Button></div>
      </TabsContent>
    </Tabs>
    <AlertDialog open={restaurar} onOpenChange={setRestaurar}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Restaurar a personalização padrão?</AlertDialogTitle><AlertDialogDescription>Os textos editados, alinhamentos e imagens de topo e rodapé serão substituídos neste navegador. Escalas, colaboradores e horas não serão alterados.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={confirmarRestauracao}>Restaurar padrão</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
