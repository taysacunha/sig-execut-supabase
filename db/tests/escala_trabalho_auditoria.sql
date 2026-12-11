-- Read-only structural regression: permissions must not bypass the manual actions.
DO $audit$
DECLARE t record; f record; total integer;
BEGIN
  SELECT count(*) INTO total FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'escala_trabalho_%';
  IF total<>12 THEN RAISE EXCEPTION 'Esperadas 12 tabelas da Escala de Trabalho, encontradas %',total; END IF;
  FOR t IN SELECT c.oid,c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'escala_trabalho_%'
  LOOP
    IF NOT t.relrowsecurity OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=t.oid) THEN
      RAISE EXCEPTION 'Tabela sem proteção de leitura: %',t.relname;
    END IF;
    IF has_table_privilege('anon',t.oid,'SELECT') OR has_table_privilege('anon',t.oid,'INSERT')
      OR has_table_privilege('anon',t.oid,'UPDATE') OR has_table_privilege('anon',t.oid,'DELETE') THEN
      RAISE EXCEPTION 'Acesso anônimo indevido: %',t.relname;
    END IF;
    IF has_table_privilege('authenticated',t.oid,'DELETE') THEN
      RAISE EXCEPTION 'Exclusão direta indevida: %',t.relname;
    END IF;
    IF t.relname<>'escala_trabalho_sabados' AND (has_table_privilege('authenticated',t.oid,'INSERT')
      OR has_table_privilege('authenticated',t.oid,'UPDATE')) THEN
      RAISE EXCEPTION 'Gravação operacional direta indevida: %',t.relname;
    END IF;
  END LOOP;
  FOR f IN SELECT p.oid,p.proname,p.prosecdef,n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='escala_trabalho_privado' OR (n.nspname='public' AND p.proname LIKE 'escala_trabalho_%')
  LOOP
    IF has_function_privilege('anon',f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Rotina aberta a visitante: %',f.proname; END IF;
    IF f.nspname='public' AND f.prosecdef AND has_function_privilege('authenticated',f.oid,'EXECUTE') THEN
      RAISE EXCEPTION 'Rotina interna exposta: %',f.proname;
    END IF;
  END LOOP;
  IF has_schema_privilege('anon','escala_trabalho_privado','USAGE') THEN
    RAISE EXCEPTION 'Visitante acessa o esquema privado';
  END IF;
  RAISE NOTICE 'Auditoria estrutural: 12 tabelas protegidas, ações operacionais apenas por rotinas, visitantes bloqueados.';
END $audit$;