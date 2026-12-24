ALTER TABLE public.escala_trabalho_horas DROP CONSTRAINT escala_trabalho_horas_check;
ALTER TABLE public.escala_trabalho_horas ADD CONSTRAINT escala_trabalho_horas_check CHECK ((natureza='debito' AND motivo IN ('compensacao','consulta_medica','falta','outros')) OR (natureza='credito' AND motivo IN ('trabalho_sabado','hora_extra','outros')));
DO $migration$
DECLARE definicao text;
BEGIN
 SELECT pg_get_functiondef('escala_trabalho_privado.editar_horas(uuid,timestamp with time zone,date,text,integer,text,text)'::regprocedure) INTO definicao;
 IF position('''atestado_medico''' IN definicao)=0 THEN RAISE EXCEPTION 'Validação esperada não encontrada na edição de horas.'; END IF;
 EXECUTE replace(definicao,'''atestado_medico''','''compensacao''');
END $migration$;