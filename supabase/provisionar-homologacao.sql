-- Executar uma única vez após as migrações no Supabase novo, como administrador.
-- O segredo de acesso fica no Vault e na variável sensível de Preview da Vercel.
-- O código da aplicação não tem acesso ao Vault.
do $provision$
declare
  senha text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform vault.create_secret(senha, 'urna_runtime_hml', 'Conexão da Urna em homologação');
  execute format('create role urna_runtime login noinherit connection limit 12 password %L', senha);
end
$provision$;
grant urna_access, urna_kiosk, urna_ensaio to urna_runtime;
