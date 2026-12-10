// Impede que um texto digitado por um usuário seja executado como fórmula
// quando a planilha exportada é aberta (Excel, LibreOffice, Google Planilhas).
const INICIO_DE_FORMULA = /^[\s]*[=+\-@]|^[\t\r\n]/;
const NUMERO_SIMPLES = /^[+-]?\d+(?:[.,]\d+)*$/;

export function neutralizarFormulaCsv(valor: unknown): string {
  const texto = String(valor ?? "");
  if (!INICIO_DE_FORMULA.test(texto)) return texto;
  // Valores numéricos negativos (ex.: -12,50) continuam sendo números.
  if (NUMERO_SIMPLES.test(texto.trim())) return texto;
  return `'${texto}`;
}
