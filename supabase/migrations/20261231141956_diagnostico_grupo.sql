-- Diagnósticos anônimos e descartáveis, fora das tabelas e dos backups de eleição.
create role urna_ensaio nologin noinherit nosuperuser nobypassrls;
create schema urna_ensaio;
revoke all on schema urna_ensaio from public;
grant usage on schema urna_ensaio to urna_ensaio;

create unlogged table urna_ensaio.grupos (
  codigo text primary key check (codigo ~ '^[0-9]{6}$'),
  -- Limita a quantidade de grupos temporários, inclusive na entrada pública.
  vaga smallint not null unique check (vaga between 0 and 2047),
  organizador text not null unique check (organizador ~ '^[0-9a-f]{64}$'),
  inicio bigint not null,
  dispositivos jsonb not null default '{}'::jsonb check (jsonb_typeof(dispositivos)='object'
    and octet_length(dispositivos::text) <= 32768)
);
revoke all on urna_ensaio.grupos from public;
alter table urna_ensaio.grupos enable row level security;
grant select, insert, delete, update(dispositivos) on urna_ensaio.grupos to urna_ensaio;
create policy abrir on urna_ensaio.grupos for insert to urna_ensaio
  with check (codigo = (select current_setting('ensaio.codigo',true)));
create policy atualizar on urna_ensaio.grupos for update to urna_ensaio
  using (codigo = (select current_setting('ensaio.codigo',true)))
  with check (codigo = (select current_setting('ensaio.codigo',true)));
-- O serviço remove os grupos vencidos na próxima criação, mesmo se o celular não voltar.
create policy consultar on urna_ensaio.grupos for select to urna_ensaio
  using (codigo = (select current_setting('ensaio.codigo',true)) or inicio < extract(epoch from now()) - 7200);
create policy encerrar on urna_ensaio.grupos for delete to urna_ensaio
  using (codigo = (select current_setting('ensaio.codigo',true)) or inicio < extract(epoch from now()) - 7200);
do $$
begin
  if exists(select from pg_roles where rolname = 'urna_runtime') then
    grant urna_ensaio to urna_runtime;
  end if;
end
$$;
