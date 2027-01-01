-- Cada conta administra somente as escolas que criou. As políticas e as
-- operações eleitorais existentes usam esta mesma verificação de propriedade.
alter function urna.person() set search_path=pg_catalog;
alter function urna.address() set search_path=pg_catalog;
create or replace function urna.permitted(sid uuid, eid uuid, need urna.permission)
returns boolean language sql stable security definer set search_path=pg_catalog,urna,pg_temp as $$
 select exists (select from urna.schools s where s.id=sid and s.owner_id=urna.person())
    and (eid is null or exists (select from urna.elections e where e.id=eid and e.school_id=sid))
$$;

create or replace function urna.create_school(school_name text) returns uuid
language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare sid uuid;
begin
 if urna.person() is null or urna.address() is null then raise insufficient_privilege; end if;
 insert into urna.schools(name,owner_id) values(trim(school_name),urna.person()) returning id into sid;
 return sid;
end $$;

-- Mantém os dados das versões anteriores isolados, sem novas atribuições
-- nem possibilidade de aceitar um convite antigo.
revoke all on table urna.memberships, urna.invitations from public, urna_access, urna_kiosk;
revoke execute on function urna.accept_invite(uuid), urna.can_assign(uuid,uuid,urna.permission[]),
 urna.owner_of(uuid) from public, urna_access, urna_kiosk;
