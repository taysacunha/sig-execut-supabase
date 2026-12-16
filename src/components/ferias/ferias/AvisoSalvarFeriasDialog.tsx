import type { ReactNode } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titulo: string;
  descricao: string;
  /** Lista do problema e datas sugeridas */
  children?: ReactNode;
  textoContinuar: string;
  onContinuar: () => void;
}

/** Aviso ao salvar férias fora da regra (conflito de setor ou meses seguidos): ajustar ou seguir conscientemente. */
export function AvisoSalvarFeriasDialog({ open, onOpenChange, titulo, descricao, children, textoContinuar, onContinuar }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        {children && <div className="space-y-3 text-sm">{children}</div>}
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar e ajustar</AlertDialogCancel>
          <AlertDialogAction onClick={onContinuar}>{textoContinuar}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
