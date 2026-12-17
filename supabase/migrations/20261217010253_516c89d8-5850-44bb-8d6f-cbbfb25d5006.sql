CREATE SCHEMA dev_tracker_privado;
REVOKE ALL ON SCHEMA dev_tracker_privado FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA dev_tracker_privado TO authenticated, service_role;
ALTER FUNCTION public.dev_owner_verificado() SET SCHEMA dev_tracker_privado;