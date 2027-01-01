-- A conexão do servidor assume este papel apenas dentro da transação autenticada.
create role urna_access nologin nosuperuser nobypassrls;
grant urna_access to current_user;
create schema urna;
revoke all on schema urna from public;
grant usage on schema urna to urna_access;
set search_path = urna, pg_catalog;

create type profile as enum ('admin','committee','clerk','viewer');
create type permission as enum ('team','roster','setup','devices','run','checkin','reconcile','partial','turnout','count','published','archive');
create table schools (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(trim(name)) between 2 and 100),
 owner_id uuid not null
);
create index on schools(owner_id);
create table elections (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references schools,
 title text not null check (char_length(trim(title)) between 2 and 100),
 phase text not null default 'draft' check(phase in ('draft','open','closed','archived')),
 unique(school_id,id)
);
create unique index one_open on elections(school_id) where phase='open';
create table memberships (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references schools,
 election_id uuid,
 person_id uuid not null,
 email text not null,
 profile profile not null,
 rights permission[] not null check(cardinality(rights)>0),
 check (election_id is null or not (rights && array['team','roster']::permission[])),
 foreign key (school_id,election_id) references elections(school_id,id),
 unique nulls not distinct(school_id,person_id,election_id)
);
create index on memberships(person_id,school_id);
create index on memberships(school_id,election_id);
create table invitations (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references schools,
 election_id uuid,
 email text not null check(email=lower(email)),
 profile profile not null,
 rights permission[] not null check(cardinality(rights)>0),
 check (election_id is null or not (rights && array['team','roster']::permission[])),
 created_at timestamptz not null default now(),
 foreign key(school_id,election_id) references elections(school_id,id),
 unique nulls not distinct(school_id,email,election_id)
);
create index on invitations(school_id,election_id);
-- Os dados de chamada nunca contêm a opção escolhida.
create table attendance (
 id uuid primary key default gen_random_uuid(), school_id uuid not null,
 election_id uuid not null, name text not null, present boolean not null default false,
 foreign key(school_id,election_id) references elections(school_id,id)
);
create index on attendance(school_id,election_id);
-- Arquivos privados de cada escola, sem URL pública nem caminho fornecido pelo cliente.
create table files (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references schools,
 election_id uuid, required permission not null, body bytea not null,
 foreign key(school_id,election_id) references elections(school_id,id)
);
create index on files(school_id,election_id);
create function person() returns uuid language sql stable as $$
 select nullif(current_setting('urna.person',true),'')::uuid
$$;
create function address() returns text language sql stable as $$
 select nullif(current_setting('urna.email',true),'')
$$;

-- Este auxiliar privado lê os vínculos sem recursão entre as políticas.
-- eid nulo considera somente vínculos permanentes, exceto ao mostrar o nome da escola.
create function permitted(sid uuid, eid uuid, need permission)
returns boolean language sql stable security definer set search_path = pg_catalog, urna as $$
 select (eid is null or exists(select from elections where id=eid and school_id=sid))
 and exists (
  select from memberships m left join elections e on e.id=m.election_id and e.school_id=m.school_id
  where m.school_id=sid and m.person_id=person()
   and (m.election_id is null or (e.phase<>'archived' and (m.election_id=eid or (eid is null and need is null))))
   and (need is null or need=any(m.rights))
 )
$$;
create function owner_of(sid uuid) returns uuid language sql stable security definer set search_path=pg_catalog,urna as $$
 select owner_id from schools where id=sid and permitted(sid,null,null)
$$;
create function can_assign(sid uuid,eid uuid,requested permission[])
returns boolean language sql stable security definer set search_path=pg_catalog,urna as $$
 select permitted(sid,null,'team') and
 (eid is null or exists(select from elections where school_id=sid and id=eid and phase<>'archived'))
 and not exists(select from unnest(requested) r where not permitted(sid,eid,r))
$$;

-- Únicos pontos de entrada para tornar o criador proprietário e aceitar o próprio convite.
create function create_school(school_name text) returns uuid
language plpgsql security definer set search_path=pg_catalog,urna as $$
declare sid uuid;
begin
 if person() is null or address() is null then raise insufficient_privilege; end if;
 insert into schools(name,owner_id) values(trim(school_name),person()) returning id into sid;
 insert into memberships(school_id,person_id,email,profile,rights)
 values(sid,person(),address(),'admin',enum_range(null::permission));
 return sid;
end $$;
create function accept_invite(invitation uuid) returns uuid
language plpgsql security definer set search_path=pg_catalog,urna as $$
declare i invitations;
begin
 select * into i from invitations where id=invitation and email=address() for update;
 if not found or person() is null then return null; end if;
 if i.election_id is not null and not exists(
   select from elections where id=i.election_id and school_id=i.school_id and phase<>'archived' for share
 ) then return null; end if;
 insert into memberships(school_id,election_id,person_id,email,profile,rights)
 values(i.school_id,i.election_id,person(),address(),i.profile,i.rights)
 on conflict do nothing;
 delete from invitations where id=i.id;
 return i.school_id;
end $$;
revoke all on all functions in schema urna from public;
grant execute on all functions in schema urna to urna_access;

alter table schools enable row level security;
alter table elections enable row level security;
alter table memberships enable row level security;
alter table invitations enable row level security;
alter table files enable row level security;
alter table attendance enable row level security;
grant select on schools, elections, memberships, invitations, files, attendance to urna_access;
grant update(name) on schools to urna_access;
grant insert(school_id,title) on elections to urna_access;
grant insert(school_id,election_id,email,profile,rights),delete on invitations to urna_access;
grant update(profile,rights),delete on memberships to urna_access;
grant update(present) on attendance to urna_access;

create policy view_school on schools for select to urna_access using(permitted(id,null,null));
create policy edit_school on schools for update to urna_access
 using(permitted(id,null,'team')) with check(permitted(id,null,'team'));
create policy view_election on elections for select to urna_access using(permitted(school_id,id,null));
create policy draft on elections for insert to urna_access with check(permitted(school_id,null,'setup'));
create policy view_people on memberships for select to urna_access
 using((person_id=person() and permitted(school_id,election_id,null)) or permitted(school_id,null,'team'));
create policy edit_people on memberships for update to urna_access
 using(person_id<>person() and person_id<>owner_of(school_id) and can_assign(school_id,election_id,rights))
 with check(person_id<>person() and person_id<>owner_of(school_id) and can_assign(school_id,election_id,rights));
create policy remove_people on memberships for delete to urna_access
 using(person_id<>person() and person_id<>owner_of(school_id) and can_assign(school_id,election_id,rights));
create policy read_invites on invitations for select to urna_access using(permitted(school_id,null,'team'));
create policy create_invite on invitations for insert to urna_access
 with check(email<>address() and can_assign(school_id,election_id,rights));
create policy cancel_invite on invitations for delete to urna_access using(permitted(school_id,null,'team'));
create policy view_files on files for select to urna_access using(permitted(school_id,election_id,required));
create policy view_attendance on attendance for select to urna_access
 using(permitted(school_id,election_id,'checkin') or permitted(school_id,election_id,'reconcile'));
create policy mark on attendance for update to urna_access using(
 (permitted(school_id,election_id,'checkin') and exists(select from elections where id=election_id and phase='open'))
 or (permitted(school_id,election_id,'reconcile') and exists(select from elections where id=election_id and phase='closed'))
) with check(permitted(school_id,election_id,'checkin') or permitted(school_id,election_id,'reconcile'));
reset search_path;
