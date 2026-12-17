import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle } from "lucide-react";
import { diasQuitacaoValidos, limiteQuitacao, type StatusPeriodo } from "./quitacaoPeriodo";

interface QuitarPeriodoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodos: Array<{
    colaboradorId: string;
    colaboradorNome: string;
    periodoInicio: string;
    periodoFim: string;
    saldo: number;
    status: StatusPeriodo;
  }>;
  onConfirm: (diasQuitados: number, observacoes: string) => void;
  isLoading?: boolean;
}

export function QuitarPeriodoDialog({
  open, onOpenChange, periodos, onConfirm, isLoading,
}: QuitarPeriodoDialogProps) {
  const [dias, setDias] = useState(30);
  const [obs, setObs] = useState("Férias gozadas antes da implantação do sistema");

  const isBatch = periodos.length > 1;
  const limite = limiteQuitacao(periodos);
  const parciais = periodos.filter(p => p.status === "parcial");
  useEffect(() => {
    if (open) {
      setDias(limite);
      setObs("Férias gozadas antes da implantação do sistema");
    }
  }, [open, periodos, limite]);
  const formatDate = (d: string) => {
    try { return format(parseISO(d), "dd/MM/yyyy", { locale: ptBR }); } catch { return d; }
  };

  const handleConfirm = () => {
    if (!diasQuitacaoValidos(dias, limite)) return;
    onConfirm(dias, obs);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isBatch ? `Quitar ${periodos.length} períodos` : "Quitar período aquisitivo"}
          </DialogTitle>
          <DialogDescription>
            Registre os dias já usufruídos que ainda constam no saldo deste período.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {parciais.length > 0 && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Atenção: status Parcial</AlertTitle>
              <AlertDescription>
                {isBatch ? "A seleção inclui períodos com status Parcial." : "Este período está com status Parcial."}
                {parciais.map(p => (
                  <div key={`${p.colaboradorId}-${p.periodoInicio}`}>
                    {p.colaboradorNome} — saldo restante: {p.saldo} {p.saldo === 1 ? "dia" : "dias"}.
                  </div>
                ))}
                Confirme somente os dias já usufruídos que ainda não foram registrados. Nenhuma quitação será feita até confirmar.
              </AlertDescription>
            </Alert>
          )}
          {!isBatch && periodos.length === 1 && (
            <div className="space-y-2 text-sm">
              <div><span className="font-medium">Colaborador:</span> {periodos[0].colaboradorNome}</div>
              <div><span className="font-medium">Período:</span> {formatDate(periodos[0].periodoInicio)} a {formatDate(periodos[0].periodoFim)}</div>
              <div><span className="font-medium">Saldo atual:</span> {periodos[0].saldo} {periodos[0].saldo === 1 ? "dia" : "dias"}</div>
            </div>
          )}

          {isBatch && (
            <div className="text-sm text-muted-foreground max-h-32 overflow-y-auto space-y-1">
              {periodos.map((p, i) => (
                <div key={i}>{p.colaboradorNome} — {formatDate(p.periodoInicio)} a {formatDate(p.periodoFim)} — saldo: {p.saldo} dias</div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="dias-quitar">Dias a quitar</Label>
            <Input
              id="dias-quitar"
              type="number"
              min={1}
              max={limite}
              value={dias}
              onChange={e => setDias(Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">
              {isBatch ? `A mesma quantidade será aplicada a cada período. Máximo: ${limite} ${limite === 1 ? "dia" : "dias"} (menor saldo selecionado).` : `Máximo: ${limite} ${limite === 1 ? "dia" : "dias"}, conforme o saldo restante.`}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="observacoes-quitar">Observações</Label>
            <Textarea
              id="observacoes-quitar"
              value={obs}
              onChange={e => setObs(e.target.value)}
              placeholder="Ex: Férias gozadas antes do sistema"
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={isLoading || !diasQuitacaoValidos(dias, limite)}>
            {isLoading ? "Salvando..." : isBatch ? `Quitar ${periodos.length} períodos` : "Quitar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
