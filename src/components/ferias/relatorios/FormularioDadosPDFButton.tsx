import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { criarFormularioDadosPdf, type FormularioDadosPreenchidos } from "@/lib/formularioAnualDadosPdf";

interface Props {
  formularios: FormularioDadosPreenchidos[];
  ano: number;
  filtros: string;
  disabled?: boolean;
}

export function FormularioDadosPDFButton({ formularios, ano, filtros, disabled }: Props) {
  const [generating, setGenerating] = useState(false);
  const generate = async () => {
    setGenerating(true);
    try {
      const pdf = criarFormularioDadosPdf(formularios, ano, filtros);
      await pdf.save(`dados-preenchidos-formularios-anuais-${ano}.pdf`, { returnPromise: true });
      toast.success("PDF de dados preenchidos gerado com sucesso.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o PDF.");
    } finally { setGenerating(false); }
  };
  return (
    <Button variant="outline" onClick={generate} disabled={disabled || generating || !formularios.length} className="h-auto min-h-10 max-w-full gap-2 whitespace-normal py-2 text-left">
      {generating ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Download className="h-4 w-4 shrink-0" />}
      <span>Gerar PDF de Dados Preenchidos - Formulários Anuais</span>
    </Button>
  );
}