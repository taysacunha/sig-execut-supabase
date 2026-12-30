import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Calendar, User, Building2, AlertTriangle, DollarSign, Layers, Send } from "lucide-react";
import { format, parseISO, addDays, differenceInDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

interface FeriasViewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ferias: any | null;
}

import { FERIAS_STATUS_LABELS as statusLabels, FERIAS_STATUS_COLORS as statusColors } from "@/lib/dateUtils";

const excecaoMotivoLabels: Record<string, string> = {
  familiar: "Familiar sem coincidência",
  setor: "Conflito de setor",
  conflito_setor: "Conflito de setor",
  conflito_equipe: "Conflito de equipe",
  ajuste_setor: "Ajuste de setor",
  mes_bloqueado: "Férias em janeiro/dezembro",
  venda_acima_limite: "Venda acima de 10 dias",
  periodo_unico_30: "30 dias direto (período único)",
  periodo_aquisitivo: "Período aquisitivo irregular",
  outro: "Outro",
};

const distribuicaoLabels: Record<string, string> = {
  "1": "1º Período",
  "2": "2º Período",
  ambos: "Ambos os Períodos",
  livre: "Distribuição Livre",
};

export function FeriasViewDialog({ open, onOpenChange, ferias }: FeriasViewDialogProps) {
  // Fetch flexible gozo periods when dialog is open and ferias has gozo_flexivel
  const { data: gozoPeriodos = [] } = useQuery({
    queryKey: ["ferias-gozo-periodos", ferias?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ferias_gozo_periodos" as any)
        .select("*")
        .eq("ferias_id", ferias.id)
        .order("numero");
      if (error) throw error;
      return data as any[];
    },
    enabled: open && !!ferias?.id && !!ferias?.gozo_flexivel,
  });

  if (!ferias) return null;

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    try {
      return format(parseISO(dateStr), "dd/MM/yyyy", { locale: ptBR });
    } catch {
      return dateStr;
    }
  };

  const diasVendidos = ferias.dias_vendidos || 0;
  const hasVenda = ferias.vender_dias && diasVendidos > 0;
  const isFlexivel = !!ferias.gozo_flexivel;

  // Calcula dias vendidos por quinzena (mesma lógica de FeriasFerias.getVendaPorPeriodo)
  const getVendaPorPeriodo = (): { v1: number; v2: number } => {
    if (!ferias.vender_dias || !diasVendidos) return { v1: 0, v2: 0 };
    const q1Col = ferias.dias_vendidos_q1 as number | null | undefined;
    const q2Col = ferias.dias_vendidos_q2 as number | null | undefined;
    if (q1Col != null || q2Col != null) {
      return { v1: Math.max(0, q1Col || 0), v2: Math.max(0, q2Col || 0) };
    }
    const venderPeriods = gozoPeriodos.filter((p: any) => (p.tipo ?? "vender") === "vender");
    if (venderPeriods.length > 0) {
      const gozo1 = venderPeriods.filter((p: any) => p.referencia_periodo === 1).reduce((s: number, p: any) => s + (p.dias || 0), 0);
      const gozo2 = venderPeriods.filter((p: any) => p.referencia_periodo === 2).reduce((s: number, p: any) => s + (p.dias || 0), 0);
      const v1 = Math.max(0, 15 - gozo1);
      const v2 = Math.max(0, 15 - gozo2);
      if (v1 + v2 > 0 && Math.abs((v1 + v2) - diasVendidos) <= 1) return { v1, v2 };
    }
    const qv = ferias.quinzena_venda === 1 || ferias.quinzena_venda === 2 ? ferias.quinzena_venda : null;
    if (qv === 1) return { v1: diasVendidos, v2: 0 };
    if (qv === 2) return { v1: 0, v2: diasVendidos };
    return { v1: 0, v2: 0 };
  };

  const renderPeriodoAjustado = (inicio: string | null, fim: string | null, vendidos: number) => {
    if (!inicio || !fim) return "—";
    if (vendidos <= 0) return `${formatDate(inicio)} a ${formatDate(fim)}`;
    const restantes = 15 - vendidos;
    if (restantes <= 0) return "Vendido";
    try {
      const adjustedEnd = addDays(parseISO(inicio), restantes - 1);
      return `${formatDate(inicio)} a ${format(adjustedEnd, "dd/MM/yyyy", { locale: ptBR })}`;
    } catch {
      return `${formatDate(inicio)} a ${formatDate(fim)}`;
    }
  };

  const { v1: vendaQ1, v2: vendaQ2 } = getVendaPorPeriodo();
  // No período único o término oficial já exclui os dias vendidos.
  const ajustarOficial = !isFlexivel && !ferias.gozo_diferente && !ferias.periodo_unico;

  // Gozo real gravado nos campos planos (usado inclusive em cadastro padrão com venda)
  const gozoReal = (periodo: 1 | 2): { inicio: string; fim: string } | null => {
    const ini = periodo === 1 ? ferias.gozo_quinzena1_inicio : ferias.gozo_quinzena2_inicio;
    const fim = periodo === 1 ? ferias.gozo_quinzena1_fim : ferias.gozo_quinzena2_fim;
    if (!ini || !fim) return null;
    return { inicio: ini, fim };
  };

  const diasEntre = (ini: string, fim: string) => {
    try {
      return Math.max(0, differenceInDays(parseISO(fim), parseISO(ini)) + 1);
    } catch {
      return 0;
    }
  };

  // Faixas vendidas = o que sobra do período oficial fora do gozo real
  const faixasVendidas = (
    oficialIni: string | null,
    oficialFim: string | null,
    gozo: { inicio: string; fim: string } | null,
  ): string[] => {
    if (!oficialIni || !oficialFim || !gozo) return [];
    try {
      const oi = parseISO(oficialIni);
      const of = parseISO(oficialFim);
      const gi = parseISO(gozo.inicio);
      const gf = parseISO(gozo.fim);
      const out: string[] = [];
      if (gi > oi) out.push(`${formatDate(oficialIni)} a ${format(addDays(gi, -1), "dd/MM/yyyy", { locale: ptBR })}`);
      if (gf < of) out.push(`${format(addDays(gf, 1), "dd/MM/yyyy", { locale: ptBR })} a ${formatDate(oficialFim)}`);
      return out;
    } catch {
      return [];
    }
  };

  const gozoRealQ1 = !isFlexivel ? gozoReal(1) : null;
  const gozoRealQ2 = !isFlexivel ? gozoReal(2) : null;

  // Group flexible periods by referencia_periodo
  const periodosByRef = gozoPeriodos.reduce((acc: Record<string, any[]>, p: any) => {
    const key = p.referencia_periodo ? String(p.referencia_periodo) : "livre";
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Detalhes das Férias
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto min-h-0 flex-1 pr-1">
          {/* Header Info */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <User className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="font-medium">{ferias.colaborador?.nome || "—"}</p>
                <p className="text-sm text-muted-foreground flex items-center gap-1">
                  <Building2 className="h-3 w-3" />
                  {ferias.colaborador?.setor_titular?.nome || "Sem setor"}
                </p>
              </div>
            </div>
            <Badge variant="outline" className={statusColors[ferias.status]}>
              {statusLabels[ferias.status] || ferias.status}
            </Badge>
          </div>

          <Separator />

          {/* Official Periods - always 2 */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">1º Período (Direito)</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm">
                  {formatDate(ferias.quinzena1_inicio)} a {formatDate(ferias.quinzena1_fim)}
                </p>
                {gozoRealQ1 ? (
                  <>
                    <p className="text-xs text-muted-foreground mt-1">
                      Gozo: {formatDate(gozoRealQ1.inicio)} a {formatDate(gozoRealQ1.fim)} ({diasEntre(gozoRealQ1.inicio, gozoRealQ1.fim)} dias)
                    </p>
                    {vendaQ1 > 0 && (
                      <p className="text-xs text-primary mt-0.5">
                        Vendidos: {vendaQ1} dias
                        {faixasVendidas(ferias.quinzena1_inicio, ferias.quinzena1_fim, gozoRealQ1).length > 0 &&
                          ` — ${faixasVendidas(ferias.quinzena1_inicio, ferias.quinzena1_fim, gozoRealQ1).join(" e ")}`}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {ajustarOficial && vendaQ1 > 0 && vendaQ1 < 15 && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Gozo: {renderPeriodoAjustado(ferias.quinzena1_inicio, ferias.quinzena1_fim, vendaQ1)}
                      </p>
                    )}
                    {vendaQ1 >= 15 && (
                      <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs mt-1">Vendido (15 dias)</Badge>
                    )}
                    {vendaQ1 > 0 && vendaQ1 < 15 && (
                      <p className="text-xs text-primary mt-0.5">Vendido: {vendaQ1} dias</p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">2º Período (Direito)</CardTitle>
              </CardHeader>
              <CardContent>
                {ferias.quinzena2_inicio ? (
                  <>
                    <p className="text-sm">
                      {formatDate(ferias.quinzena2_inicio)} a {formatDate(ferias.quinzena2_fim)}
                    </p>
                    {gozoRealQ2 ? (
                      <>
                        <p className="text-xs text-muted-foreground mt-1">
                          Gozo: {formatDate(gozoRealQ2.inicio)} a {formatDate(gozoRealQ2.fim)} ({diasEntre(gozoRealQ2.inicio, gozoRealQ2.fim)} dias)
                        </p>
                        {vendaQ2 > 0 && (
                          <p className="text-xs text-primary mt-0.5">
                            Vendidos: {vendaQ2} dias
                            {faixasVendidas(ferias.quinzena2_inicio, ferias.quinzena2_fim, gozoRealQ2).length > 0 &&
                              ` — ${faixasVendidas(ferias.quinzena2_inicio, ferias.quinzena2_fim, gozoRealQ2).join(" e ")}`}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        {ajustarOficial && vendaQ2 > 0 && vendaQ2 < 15 && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Gozo: {renderPeriodoAjustado(ferias.quinzena2_inicio, ferias.quinzena2_fim, vendaQ2)}
                          </p>
                        )}
                        {vendaQ2 >= 15 && (
                          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs mt-1">Vendido (15 dias)</Badge>
                        )}
                        {vendaQ2 > 0 && vendaQ2 < 15 && (
                          <p className="text-xs text-primary mt-0.5">Vendido: {vendaQ2} dias</p>
                        )}
                      </>
                    )}
                  </>
                ) : ferias.q2_cancelado ? (
                  <>
                    <p className="text-sm font-medium text-destructive">
                      Cancelado — {({ desligamento: "Desligamento", aviso_previo: "Aviso prévio", outro: "Outro" } as Record<string, string>)[ferias.q2_cancelamento_motivo] || ferias.q2_cancelamento_motivo || "Motivo não informado"}
                    </p>
                    {ferias.q2_cancelamento_justificativa && (
                      <p className="text-xs text-muted-foreground mt-1">{ferias.q2_cancelamento_justificativa}</p>
                    )}
                    {ferias.q2_cancelado_em && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Cancelado em {formatDate(String(ferias.q2_cancelado_em).slice(0, 10))}
                      </p>
                    )}
                  </>
                ) : ferias.periodo_unico ? (
                  <p className="text-sm text-muted-foreground">Não se aplica: 30 dias direto (período único)</p>
                ) : (
                  <p className="text-sm text-amber-600 italic">Ainda não definido</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Flexible gozo periods */}
          {isFlexivel && gozoPeriodos.length > 0 && (() => {
            const hasQ2Flex = gozoPeriodos.some((p: any) => p.referencia_periodo === 2);
            return (
              <>
                <Separator />
                <div className="space-y-3">
                  <h4 className="font-medium text-sm flex items-center gap-2">
                    <Layers className="h-4 w-4 text-primary" />
                    Períodos de Gozo
                    {ferias.distribuicao_tipo && (
                      <Badge variant="secondary" className="text-xs">
                        {distribuicaoLabels[ferias.distribuicao_tipo] || ferias.distribuicao_tipo}
                      </Badge>
                    )}
                  </h4>

                  {Object.entries(periodosByRef).map(([refKey, periodos]) => (
                    <div key={refKey} className="space-y-2">
                      {refKey !== "livre" && (
                        <p className="text-xs text-muted-foreground font-medium">
                          Ref. {refKey}º Período
                        </p>
                      )}
                      <div className="grid gap-2 md:grid-cols-2">
                        {(periodos as any[]).map((p: any, idx: number) => (
                          <Card key={p.id || idx} className="border-primary/20 bg-primary/5">
                            <CardContent className="p-3">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-medium text-primary">
                                  Sub-período {p.numero || idx + 1}
                                </span>
                                <Badge variant="outline" className="text-xs">
                                  {p.dias} dias
                                </Badge>
                              </div>
                              <p className="text-sm">
                                {formatDate(p.data_inicio)} a {formatDate(p.data_fim)}
                              </p>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* Show official Q2 if no flexible sub-periods cover it */}
                  {!hasQ2Flex && ferias.quinzena2_inicio && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-medium">2º Período (Oficial)</p>
                      <div className="grid gap-2 md:grid-cols-2">
                        <Card>
                          <CardContent className="p-3">
                            <p className="text-sm">
                              {formatDate(ferias.quinzena2_inicio)} a {formatDate(ferias.quinzena2_fim)}
                            </p>
                          </CardContent>
                        </Card>
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {/* Legacy gozo diferente (non-flexible) */}
          {!isFlexivel && ferias.gozo_diferente && (
            <>
              <Separator />
              <div className="space-y-2">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Gozo em Datas Diferentes
                </h4>
                <div className="grid gap-4 md:grid-cols-2">
                  {ferias.gozo_quinzena1_inicio && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium text-primary">
                          {ferias.gozo_quinzena2_inicio ? "1º Período (Gozo)" : "Gozo Único"}
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm">
                          {formatDate(ferias.gozo_quinzena1_inicio)} a {formatDate(ferias.gozo_quinzena1_fim)}
                        </p>
                      </CardContent>
                    </Card>
                  )}

                  {ferias.gozo_quinzena2_inicio && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium text-primary">2º Período (Gozo)</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm">
                          {formatDate(ferias.gozo_quinzena2_inicio)} a {formatDate(ferias.gozo_quinzena2_fim)}
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Venda de dias */}
          {hasVenda && (
            <>
              <Separator />
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <DollarSign className="h-5 w-5 text-primary" />
                  <div>
                    <p className="font-medium">Venda de Dias</p>
                    <p className="text-sm text-muted-foreground">
                      {diasVendidos} dias vendidos — {30 - diasVendidos} dias restantes
                    </p>
                  </div>
                </div>

                {/* Legacy gozo dates from sale (non-flexible) */}
                {!isFlexivel && ferias.gozo_quinzena1_inicio && (
                  <div className="grid gap-4 md:grid-cols-2 mt-2">
                    <Card className="border-primary/20 bg-primary/5">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-xs text-primary">
                          {ferias.gozo_quinzena2_inicio ? "1º Período de Gozo" : "Período de Gozo"}
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm">{formatDate(ferias.gozo_quinzena1_inicio)} a {formatDate(ferias.gozo_quinzena1_fim)}</p>
                      </CardContent>
                    </Card>
                    {ferias.gozo_quinzena2_inicio && (
                      <Card className="border-primary/20 bg-primary/5">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-xs text-primary">2º Período de Gozo</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm">{formatDate(ferias.gozo_quinzena2_inicio)} a {formatDate(ferias.gozo_quinzena2_fim)}</p>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}

                {diasVendidos === 30 && (
                  <p className="text-sm text-destructive font-medium">Venda integral — sem período de gozo</p>
                )}
              </div>
            </>
          )}

          {/* Exceção */}
          {ferias.is_excecao && (
            <>
              <Separator />
              <Card className="border-destructive/20 bg-destructive/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2 text-destructive">
                    <AlertTriangle className="h-4 w-4" />
                    Exceção
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Motivo</p>
                    <p className="text-sm">
                      {excecaoMotivoLabels[ferias.excecao_motivo] || ferias.excecao_motivo || "—"}
                    </p>
                  </div>
                  {ferias.excecao_justificativa && (
                    <div>
                      <p className="text-xs text-muted-foreground">Justificativa</p>
                      <p className="text-sm">{ferias.excecao_justificativa}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          {/* Período Aquisitivo */}
          {(ferias.periodo_aquisitivo_inicio || ferias.periodo_aquisitivo_fim) && (
            <>
              <Separator />
              <div>
                <p className="text-sm font-medium mb-1">Período Aquisitivo</p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(ferias.periodo_aquisitivo_inicio)} a {formatDate(ferias.periodo_aquisitivo_fim)}
                </p>
              </div>
            </>
          )}

          {/* Enviado ao Contador */}
          {ferias.enviado_contador && (
            <>
              <Separator />
              <div className="flex items-center gap-3">
                <Send className="h-5 w-5 text-green-600" />
                <div>
                  <p className="font-medium text-green-600">Enviado ao Contador</p>
                  <p className="text-sm text-muted-foreground">
                    {ferias.enviado_contador_em ? `Em ${formatDate(ferias.enviado_contador_em)}` : "Data não registrada"}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* Metadata */}
          <Separator />
          <div className="text-xs text-muted-foreground">
            <p>Criado em: {formatDate(ferias.created_at)}</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
