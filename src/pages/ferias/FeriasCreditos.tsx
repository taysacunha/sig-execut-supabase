import { AntecipacoesPanel } from "@/components/ferias/ferias/AntecipacoesPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useMemo } from "react";
import { normalizeText } from "@/lib/textUtils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { CreditCard, Search, Loader2, CheckCircle, Clock, DollarSign, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSystemAccess } from "@/hooks/useSystemAccess";
import { UtilizarCreditoFolgaDialog } from "@/components/ferias/creditos/UtilizarCreditoFolgaDialog";
import { UtilizarCreditoFeriasDialog } from "@/components/ferias/creditos/UtilizarCreditoFeriasDialog";

const FeriasCreditos = () => {
  const queryClient = useQueryClient();
  const { canEdit } = useSystemAccess();
  const canEditFerias = canEdit("ferias");
  
  const [filterTipo, setFilterTipo] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  
  // Dialog state for paying credit (manual reference)
  const [payDialog, setPayDialog] = useState<any | null>(null);
  const [payRef, setPayRef] = useState("");

  // Smart consume dialogs
  const [consumeFolga, setConsumeFolga] = useState<any | null>(null);
  const [consumeFerias, setConsumeFerias] = useState<any | null>(null);

  // Delete dialog
  const [deleteCredito, setDeleteCredito] = useState<any | null>(null);
  const [deleteJustif, setDeleteJustif] = useState("");

  const { data: creditos = [], isLoading } = useQuery({
    queryKey: ["ferias-creditos", filterTipo, filterStatus],
    queryFn: async () => {
      let query = supabase
        .from("ferias_folgas_creditos")
        .select("*, colaborador:ferias_colaboradores!ferias_folgas_creditos_colaborador_id_fkey(nome, nome_exibicao)")
        .order("created_at", { ascending: false });

      if (filterTipo !== "all") query = query.eq("tipo", filterTipo);
      if (filterStatus !== "all") query = query.eq("status", filterStatus);

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const filteredCreditos = useMemo(() => {
    if (!searchTerm.trim()) return creditos;
    const term = normalizeText(searchTerm);
    return creditos.filter((c: any) =>
      normalizeText(c.colaborador?.nome || "").includes(term) ||
      normalizeText(c.colaborador?.nome_exibicao || "").includes(term)
    );
  }, [creditos, searchTerm]);

  const stats = useMemo(() => {
    const disponiveis = creditos.filter((c: any) => c.status === "disponivel");
    return {
      total: creditos.length,
      disponiveis: disponiveis.length,
      diasDisponiveis: disponiveis.reduce((sum: number, c: any) => sum + c.dias, 0),
      utilizados: creditos.filter((c: any) => c.status === "utilizado").length,
      pagos: creditos.filter((c: any) => c.status === "pago").length,
    };
  }, [creditos]);

  const updateMutation = useMutation({
    mutationFn: async ({ id, status, referencia }: { id: string; status: string; referencia: string }) => {
      const { error } = await supabase
        .from("ferias_folgas_creditos")
        .update({
          status,
          utilizado_em: new Date().toISOString().split("T")[0],
          utilizado_referencia: referencia,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Crédito atualizado!");
      queryClient.invalidateQueries({ queryKey: ["ferias-creditos"] });
      setPayDialog(null);
      setPayRef("");
    },
    onError: () => toast.error("Erro ao atualizar crédito"),
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ credito, justificativa }: { credito: any; justificativa: string }) => {
      if (!justificativa.trim()) throw new Error("Justificativa é obrigatória");
      const { data: retorno, error: retornoError } = await supabase.from("ferias_retornos_antecipados").select("id").eq("credito_id", credito.id).limit(1);
      if (retornoError) throw retornoError;
      if (retorno?.length) throw new Error("Este crédito está vinculado a um retorno antecipado. Use a aba Férias Antecipadas e Retornos para desfazer o movimento, preservando o histórico.");
      const { data: { user } } = await supabase.auth.getUser();

      // Nota de justificativa em module_audit_logs (o DELETE em si será registrado
      // automaticamente pelo trigger do banco em module_audit_logs)
      const { error: logError } = await supabase
        .from("module_audit_logs")
        .insert({
          module_name: "ferias",
          table_name: "ferias_folgas_creditos",
          record_id: credito.id,
          action: "DELETE_NOTE",
          old_data: credito,
          new_data: { justificativa: justificativa.trim() },
          changed_by: user?.id || null,
          changed_by_email: user?.email || "sistema@interno",
        });
      if (logError) throw logError;

      const { error } = await supabase
        .from("ferias_folgas_creditos")
        .delete()
        .eq("id", credito.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Crédito excluído!");
      queryClient.invalidateQueries({ queryKey: ["ferias-creditos"] });
      setDeleteCredito(null);
      setDeleteJustif("");
    },
    onError: (e: Error) => toast.error(e.message || "Erro ao excluir crédito"),
  });

  const getDisplayName = (colab: any) => {
    if (!colab) return "—";
    return colab.nome_exibicao || colab.nome;
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "disponivel":
        return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300"><Clock className="h-3 w-3 mr-1" />Disponível</Badge>;
      case "utilizado":
        return <Badge variant="secondary"><CheckCircle className="h-3 w-3 mr-1" />Utilizado</Badge>;
      case "estornado":
        return <Badge variant="secondary">Estornado</Badge>;
      case "pago":
        return <Badge variant="outline"><DollarSign className="h-3 w-3 mr-1" />Pago</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <CreditCard className="h-8 w-8" />
          Créditos e Débitos de Férias
        </h1>
        <p className="text-muted-foreground">
          Controle interno de créditos gerados por remoção de folgas ou antecipação do retorno das férias
        </p>
      </div>

      <Tabs defaultValue="creditos"><TabsList className="flex h-auto flex-wrap"><TabsTrigger value="creditos">Créditos</TabsTrigger><TabsTrigger value="antecipacoes">Férias Antecipadas e Retornos</TabsTrigger></TabsList>
      <TabsContent value="antecipacoes"><AntecipacoesPanel /></TabsContent>
      <TabsContent value="creditos" className="space-y-6">
      {/* Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total de Créditos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Disponíveis</CardTitle>
            <Clock className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">{stats.disponiveis}</div>
            <p className="text-xs text-muted-foreground">{stats.diasDisponiveis} dia(s)</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Utilizados</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.utilizados}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pagos</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pagos}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select value={filterTipo} onValueChange={setFilterTipo}>
                <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="folga">Folga</SelectItem>
                  <SelectItem value="ferias">Férias</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="disponivel">Disponível</SelectItem>
                  <SelectItem value="utilizado">Utilizado</SelectItem>
                  <SelectItem value="pago">Pago</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por nome..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>Créditos Registrados</CardTitle>
          <CardDescription>Lista completa de créditos de folga e férias</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredCreditos.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum crédito encontrado
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="font-semibold">Colaborador</TableHead>
                  <TableHead className="font-semibold">Tipo</TableHead>
                  <TableHead className="font-semibold">Data Origem</TableHead>
                  <TableHead className="font-semibold">Dias</TableHead>
                  <TableHead className="font-semibold">Justificativa</TableHead>
                  <TableHead className="font-semibold">Status</TableHead>
                  <TableHead className="font-semibold">Utilizado em</TableHead>
                  {canEditFerias && <TableHead className="text-right font-semibold">Ações</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCreditos.map((credito: any, idx: number) => (
                  <TableRow key={credito.id} className={cn(idx % 2 === 0 ? "bg-background" : "bg-muted/30")}>
                    <TableCell className="font-medium">{getDisplayName(credito.colaborador)}</TableCell>
                    <TableCell>
                      <Badge variant={credito.tipo === "folga" ? "secondary" : "outline"}>
                        {credito.tipo === "folga" ? "Folga" : "Férias"}
                      </Badge>
                    </TableCell>
                    <TableCell>{format(new Date(credito.origem_data + "T12:00:00"), "dd/MM/yyyy")}</TableCell>
                    <TableCell>{credito.dias}</TableCell>
                    <TableCell className="max-w-[200px] truncate" title={credito.justificativa}>
                      {credito.justificativa}
                    </TableCell>
                    <TableCell>{statusBadge(credito.status)}</TableCell>
                    <TableCell>
                      {credito.utilizado_em ? (
                        <div>
                          <div>{format(new Date(credito.utilizado_em + "T12:00:00"), "dd/MM/yyyy")}</div>
                          {credito.utilizado_referencia && (
                            <div className="text-xs text-muted-foreground">{credito.utilizado_referencia}</div>
                          )}
                        </div>
                      ) : "—"}
                    </TableCell>
                    {canEditFerias && (
                      <TableCell className="text-right space-x-1">
                        {credito.status === "disponivel" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (credito.tipo === "folga") setConsumeFolga(credito);
                                else setConsumeFerias(credito);
                              }}
                            >
                              Usar
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setPayDialog(credito)}
                            >
                              Pagar
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          title="Excluir crédito"
                          onClick={() => setDeleteCredito(credito)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      </TabsContent></Tabs>
      {/* Smart consumption dialogs */}
      <UtilizarCreditoFolgaDialog
        open={!!consumeFolga}
        onOpenChange={(o) => !o && setConsumeFolga(null)}
        credito={consumeFolga}
      />
      <UtilizarCreditoFeriasDialog
        open={!!consumeFerias}
        onOpenChange={(o) => !o && setConsumeFerias(null)}
        credito={consumeFerias}
        allCredits={creditos.filter((c: any) => c.status === "disponivel" && c.tipo === "ferias")}
      />

      {/* Pay Dialog (manual reference) */}
      <Dialog open={!!payDialog} onOpenChange={() => { setPayDialog(null); setPayRef(""); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Marcar como Pago</DialogTitle>
            <DialogDescription>
              Confirme o pagamento deste crédito (ex: pago na folha de fevereiro/2026).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Referência</Label>
              <Textarea
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Ex: Pago na folha de fevereiro/2026"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setPayDialog(null); setPayRef(""); }}>
              Cancelar
            </Button>
            <Button
              onClick={() => payDialog && updateMutation.mutate({
                id: payDialog.id,
                status: "pago",
                referencia: payRef,
              })}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Credit Dialog */}
      <AlertDialog open={!!deleteCredito} onOpenChange={(o) => { if (!o) { setDeleteCredito(null); setDeleteJustif(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir crédito</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O crédito de <strong>{deleteCredito?.dias} dia(s)</strong> de{" "}
              <strong>{deleteCredito?.tipo === "folga" ? "folga" : "férias"}</strong> de{" "}
              <strong>{getDisplayName(deleteCredito?.colaborador)}</strong> será removido.
              Informe a justificativa (será registrada na auditoria).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label>Justificativa *</Label>
            <Textarea
              value={deleteJustif}
              onChange={(e) => setDeleteJustif(e.target.value)}
              placeholder="Motivo da exclusão deste crédito..."
              rows={3}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (deleteCredito) deleteMutation.mutate({ credito: deleteCredito, justificativa: deleteJustif });
              }}
              disabled={!deleteJustif.trim() || deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default FeriasCreditos;
