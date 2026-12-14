ALTER TABLE public.ferias_formulario_anual
  ADD COLUMN IF NOT EXISTS quinzena_venda smallint;

ALTER TABLE public.ferias_formulario_anual
  DROP CONSTRAINT IF EXISTS ferias_formulario_anual_quinzena_venda_check;
ALTER TABLE public.ferias_formulario_anual
  ADD CONSTRAINT ferias_formulario_anual_quinzena_venda_check
  CHECK (quinzena_venda IS NULL OR quinzena_venda IN (1, 2) OR (quinzena_venda = 3 AND COALESCE(vender_dias, false) AND dias_vender = 10));

COMMENT ON COLUMN public.ferias_formulario_anual.quinzena_venda IS 'Período indicado para a venda de dias: 1 = 1º período, 2 = 2º período, 3 = 5 dias em cada. Nulo = padrão (2º período).';