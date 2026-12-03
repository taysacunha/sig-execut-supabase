import { useState, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { format, parseISO, subDays, addDays } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useInvalidateFeriasMovimentos } from '@/hooks/ferias/useFeriasAntecipacoes';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2, CalendarMinus } from 'lucide-react';

interface Props { open: boolean; onOpenChange: (open: boolean) => void; ferias: {id:string} | null; colaboradorNome: string; onSuccess: () => void }
interface Previa { inicio: string; fim: string; maximo: number }
export function ReducaoFeriasDialog({open,onOpenChange,ferias,colaboradorNome,onSuccess}:Props) {
 const [dias,setDias]=useState(1),[justificativa,setJustificativa]=useState(''),[confirmar,setConfirmar]=useState(false);
 const invalidar=useInvalidateFeriasMovimentos(),navigate=useNavigate();
 useEffect(()=>{if(open){setDias(1);setJustificativa('');setConfirmar(false);}},[open,ferias?.id]);
 const {data:previa,error,isLoading}=useQuery({queryKey:['ferias-reterno-previa',ferias?.id],enabled:open&&!!ferias,staleTime:0,queryFn:async()=>{if(!ferias)throw new Error('Férias não encontradas.');const {data,error}=await supabase.rpc('ferias_retorno_previa',{p_ferias_id:ferias.id});if(error)throw error;return data as unknown as Previa;}});
 const valido=!!previa&&Number.isInteger(dias)&&dias>=1&&dias<=previa.maximo&&!!justificativa.trim();
 const mutation=useMutation({mutationFn:async()=>{if(!ferias||!previa||!valido)throw new Error('Confira dias e justificativa.');const {error}=await supabase.rpc('ferias_antecipar_retorno',{p_ferias_id:ferias.id,p_dias:dias,p_justificativa:justificativa.trim(),p_fim_esperado:previa.fim});if(error)throw error;},onSuccess:async()=>{await invalidar();setConfirmar(false);onOpenChange(false);onSuccess();toast.success(`Retorno antecipado confirmado. ${dias} dia(s) de crédito de férias disponíveis para ${colaboradorNome}.`,{duration:10000,action:{label:'Ver créditos',onClick:()=>navigate('/ferias/creditos')}});},onError:(e:Error)=>{setConfirmar(false);toast.error(e.message);}});
 const fimNovo=previa?subDays(parseISO(previa.fim),dias):null;
 return <><Dialog open={open} onOpenChange={v=>{if(!mutation.isPending)onOpenChange(v);}}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle className="flex items-center gap-2"><CalendarMinus className="h-5 w-5 text-primary"/>Antecipar Retorno das Férias</DialogTitle><DialogDescription>{colaboradorNome} — os dias não gozados ficam como crédito, sem perda do direito.</DialogDescription></DialogHeader>
 {isLoading?<Loader2 className="h-6 w-6 animate-spin"/>:error?<Alert variant="destructive"><AlertDescription>{error.message}</AlertDescription></Alert>:previa&&<div className="space-y-4"><p className="text-sm">Período de gozo: {format(parseISO(previa.inicio),'dd/MM/yyyy')} a {format(parseISO(previa.fim),'dd/MM/yyyy')}. Disponível para antecipação: {previa.maximo} dia(s).</p><div className="space-y-2"><Label htmlFor="retorno-dias">Dias de retorno antecipado</Label><Input id="retorno-dias" type="number" min={1} max={previa.maximo} step={1} value={dias} onChange={e=>setDias(Number(e.target.value))}/></div><div className="space-y-2"><Label htmlFor="retorno-justificativa">Justificativa</Label><Textarea id="retorno-justificativa" value={justificativa} onChange={e=>setJustificativa(e.target.value)}/></div>{fimNovo&&dias>=1&&dias<=previa.maximo&&<Alert><AlertDescription className="space-y-2"><p>Novo término do gozo: <strong>{format(fimNovo,'dd/MM/yyyy')}</strong>. Retorno ao trabalho: <strong>{format(addDays(fimNovo,1),'dd/MM/yyyy')}</strong>.</p><p>Será gerado <strong>crédito de {dias} dia(s) de férias</strong> para gozo futuro ou pagamento, visível em <strong>Créditos / Débitos → Créditos</strong>. As datas oficiais do contador permanecem inalteradas.</p></AlertDescription></Alert>}</div>}
 <DialogFooter><Button variant="outline" onClick={()=>onOpenChange(false)} disabled={mutation.isPending}>Cancelar</Button><Button onClick={()=>setConfirmar(true)} disabled={!valido||mutation.isPending}>Revisar retorno</Button></DialogFooter></DialogContent></Dialog><AlertDialog open={confirmar} onOpenChange={v=>{if(!mutation.isPending)setConfirmar(v);}}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Confirmar Antecipação de Retorno</AlertDialogTitle><AlertDialogDescription>Confirma o retorno antecipado de {colaboradorNome} e a geração de {dias} dia(s) de crédito de férias? Nenhum dia de direito será perdido.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><Button variant="outline" onClick={()=>setConfirmar(false)} disabled={mutation.isPending}>Voltar</Button><Button onClick={()=>mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending&&<Loader2 className="h-4 w-4 mr-2 animate-spin"/>}Confirmar retorno e crédito</Button></AlertDialogFooter></AlertDialogContent></AlertDialog></>;
}
