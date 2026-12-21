INSERT INTO public.dev_tracker_log (occurred_on, system_name, title, description, change_type, hours)
SELECT
  '2026-12-21',
  'ferias',
  'Escala de Trabalho: aviso de campos pendentes, zero inicial e seleção em lote no lançamento de horas',
  'Horas passa a iniciar com 0 visível mantendo validação explícita se o campo for apagado; painel de pendências indica exatamente o que falta para confirmar; adicionados botões Selecionar todos e Desmarcar todos para colaboradores e grupos.',
  'ajuste',
  1.0
WHERE NOT EXISTS (
  SELECT 1
  FROM public.dev_tracker_log
  WHERE system_name = 'ferias'
    AND title = 'Escala de Trabalho: aviso de campos pendentes, zero inicial e seleção em lote no lançamento de horas'
);