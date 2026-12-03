import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Antecipacao, useInvalidateFeriasMovimentos } from '@/hooks/ferias/useFeriasAntecipacoes';
import { diasAntecipados, periodoEmFormacao } from '@/lib/feriasAntecipacoes';
import { normalizeText } from '@/lib/textUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { Loader2 } from 'lucide-react';

export function AntecipacaoFeriasDialog({ open, onOpenChange, registro }: { open: boolean; onOpenChange: (v: boolean) => void; registro?: Antecipacao | null }) {
 const [colaborador, setColaborador] = useState(''), [inicio,setInicio] = useState(''), [fim,setFim] = useState(''), [justificativa,setJustificativa] = useState(''), [busca,setBusca] = useState(''), [confirmar,setConfirmar] = useState(false);
 const invalidar = useInvalidateFeriasMovimentos();
 const {data: colaboradores = [], isLoading, error} = useQuery({queryKey:['ferias-antecipacao-colaboradores'],enabled:open,queryFn:async()=>{
  const {data,error} = await supabase.from('ferias_colaboradores').select('id,nome,nome_exibicao,data_admissao,status').order('nome').range(0,4999); if(error) throw error; return data ?? [];
 }});
 useEffect(()=>{ if(open) {setColaborador(registro?.colaborador_id ?? '');setInicio(registro?.data_inicio ?? '');setFim(registro?.data_fim ?? '');setJustificativa(registro?.justificativa ?? '');setBusca('');setConfirmar(false);} },[open,registro]);
 const colab = colaboradores.find(c=>c.id===colaborador);
 const periodo = colab ? periodoEmFormacao(colab.data_admissao,inicio) : null;
 const dias = diasAntecipados(inicio,fim);
 const valido = !!colab && !!periodo && dias>0 && dias<=30 && fim<periodo.fim && !!justificativa.trim();
 const mutation = useMutation({ mutationFn:async()=>{
  if(!valido || !periodo) throw new Error('Confira colaborador, datas, período aquisitivo e justificativa.');
  const row = {colaborador_id:colaborador,data_inicio:inicio,data_fim:fim,periodo_inicio:registro?.periodo_inicio ?? periodo.inicio,periodo_fim:registro?.periodo_fim ?? periodo.fim,dias,justificativa:justificativa.trim()};
  const result = registro ? await supabase.from('ferias_antecipacoes').update(row).eq('id',registro.id).eq('status','ativo').select('id').single() : await supabase.from('ferias_antecipacoes').insert(row).select('id').single();
  if(result.error) throw result.error;
 },onSuccess:async()=>{ await invalidar();setConfirmar(false);onOpenChange(false);toast.success(`${dias} dia(s) de férias antecipadas registrados como débito interno. Nenhum crédito gerado.`,{duration:8000}); },onError:(e:Error)=>{setConfirmar(false);toast.error(e.message);} });
 const dataFmt = (d:string)=>format(parseISO(d),'dd/MM/yyyy');
 return <><Dialog open={open} onOpenChange={v=>{if(!mutation.isPending)onOpenChange(v);}}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{registro ? 'Editar Férias Antecipadas' : 'Lançar Férias Antecipadas'}</DialogTitle><DialogDescription>Gozo antes da conclusão do período aquisitivo — exceção interna.</DialogDescription></DialogHeader>
 <div className="space-y-4">
 {!registro && <><Input aria-label="Buscar colaborador" placeholder="Buscar colaborador..." value={busca} onChange={e=>setBusca(e.target.value)}/><div className="space-y-2"><Label>Colaborador</Label><Select value={colaborador} onValueChange={setColaborador} disabled={isLoading}><SelectTrigger aria-label="Colaborador"><SelectValue placeholder="Selecionar colaborador"/></SelectTrigger><SelectContent>{colaboradores.filter(c=>c.status==='ativo'&&normalizeText(c.nome+' '+(c.nome_exibicao ?? '')).includes(normalizeText(busca))).map(c=><SelectItem key={c.id} value={c.id}>{c.nome_exibicao || c.nome}</SelectItem>)}</SelectContent></Select></div></>}
 {registro && <p className="font-medium">{colab?.nome}</p>}
 {error && <Alert variant="destructive"><AlertDescription>Não foi possível consultar os colaboradores.</AlertDescription></Alert>}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="antecipacao-inicio">Início do gozo</Label><Input id="antecipacao-inicio" type="date" value={inicio} onChange={e=>setInicio(e.target.value)}/></div><div className="space-y-2"><Label htmlFor="antecipacao-fim">Fim do gozo</Label><Input id="antecipacao-fim" type="date" value={fim} onChange={e=>setFim(e.target.value)}/></div></div>
 <div className="space-y-2"><Label htmlFor="antecipacao-justificativa">Justificativa</Label><Textarea id="antecipacao-justificativa" value={justificativa} onChange={e=>setJustificativa(e.target.value)}/></div>
 {periodo && <Alert><AlertDescription className="space-y-2"><p><strong>Débito interno: {dias} dia(s).</strong> Não gera crédito e não altera as datas oficiais do contador.</p><p>Período aquisitivo: {dataFmt(periodo.inicio)} a {dataFmt(periodo.fim)} (conclusão).</p><p>Os dias já gozados serão descontados do saldo desse período, sem novo desconto ao agendar as férias restantes. Consulte em <strong>Créditos / Débitos → Férias Antecipadas</strong>.</p></AlertDescription></Alert>}
 {inicio && fim && !valido && <p className="text-sm text-destructive">Informe a justificativa e até 30 dias de gozo, dentro do período aquisitivo em formação.</p>}
 </div><DialogFooter><Button variant="outline" onClick={()=>onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button><Button onClick={()=>setConfirmar(true)} disabled={!valido || mutation.isPending}>Revisar lançamento</Button></DialogFooter></DialogContent></Dialog>
 <AlertDialog open={confirmar} onOpenChange={v=>{if(!mutation.isPending)setConfirmar(v);}}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Confirmar Férias Antecipadas</AlertDialogTitle><AlertDialogDescription>Registrar {dias} dia(s) de gozo antecipado para {colab?.nome}, de {inicio && dataFmt(inicio)} a {fim && dataFmt(fim)}, como débito interno? Esses dias não gerarão crédito e não poderão ser gozados ou vendidos novamente.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><Button variant="outline" onClick={()=>setConfirmar(false)} disabled={mutation.isPending}>Voltar</Button><Button onClick={()=>mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Confirmar lançamento</Button></AlertDialogFooter></AlertDialogContent></AlertDialog></>;
}
