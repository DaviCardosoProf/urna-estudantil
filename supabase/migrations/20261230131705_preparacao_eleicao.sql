-- As preferências da escola são copiadas uma única vez por eleição.
set search_path = urna, pg_catalog;
create function valid_rules(r jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(
    jsonb_typeof(r)='object' and r - array['victory','tie','single'] = '{}'::jsonb
    and r->>'victory' in ('absolute','simple')
    and r->>'tie' in ('vote','school')
    and r->>'single' in ('direct','approval'),false)
$$;
revoke all on function valid_rules(jsonb) from public;
grant execute on function valid_rules(jsonb) to urna_access;
alter table schools add column election_defaults jsonb not null
 default '{"victory":"absolute","tie":"vote","single":"direct"}' check(valid_rules(election_defaults));
grant update(election_defaults) on schools to urna_access;

alter table elections
 add column election_year integer not null default extract(year from now() at time zone 'America/Sao_Paulo')::int
   check (election_year between 1900 and 9999),
 add column revision integer not null default 1,
 add column rules jsonb,
 -- null inclui também as turmas que surgirem nas próximas importações.
 add column classrooms jsonb check(jsonb_typeof(classrooms)='array');
update elections e set rules=s.election_defaults from schools s where s.id=e.school_id;
-- Validar depois da cópia, inclusive quando já há rascunhos das etapas anteriores.
alter table elections alter column rules set not null, add constraint elections_rules_check check(valid_rules(rules));

create function initialize_election() returns trigger language plpgsql
set search_path=pg_catalog,urna,pg_temp as $$
begin
 select election_defaults into new.rules from schools where id=new.school_id;
 return new;
end $$;
revoke all on function initialize_election() from public;
create trigger election_defaults before insert on elections
 for each row execute function initialize_election();

grant update(title,election_year,revision,rules,classrooms) on elections to urna_access;
create policy edit_draft on elections for update to urna_access
 using(phase='draft' and permitted(school_id,id,'setup'))
 with check(phase='draft' and permitted(school_id,id,'setup'));

create table slates (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null, election_id uuid not null,
 number integer not null check (number between 1 and 9999),
 name text not null check (length(trim(name)) between 1 and 80),
 approved boolean not null default false,
 foreign key(school_id,election_id) references elections(school_id,id),
 unique(school_id,election_id,number)
);
create unique index slate_names on slates(school_id,election_id,lower(trim(name)));

-- A chave é o código permanente do estudante, nunca seu nome ou turma.
create table voter_exceptions (
 school_id uuid not null, election_id uuid not null, student_id uuid not null,
 included boolean not null,
 primary key(school_id,election_id,student_id),
 foreign key(school_id,election_id) references elections(school_id,id),
 foreign key(school_id,student_id) references students(school_id,id)
);
create index voter_by_student on voter_exceptions(school_id,student_id);
alter table slates enable row level security;
alter table voter_exceptions enable row level security;
revoke all on slates,voter_exceptions from public,urna_access,urna_kiosk;
grant select,insert(school_id,election_id,number,name,approved),update(number,name,approved),delete on slates to urna_access;
grant select,insert(school_id,election_id,student_id,included),update(included),delete on voter_exceptions to urna_access;

create function preparing(sid uuid,eid uuid) returns boolean language sql stable
set search_path=pg_catalog,urna,pg_temp as $$
 select permitted(sid,eid,'setup') and exists (
   select from elections where id=eid and school_id=sid and phase='draft')
$$;
revoke all on function preparing(uuid,uuid) from public;
grant execute on function preparing(uuid,uuid) to urna_access;
create policy prepare_slates on slates for all to urna_access
 using(preparing(school_id,election_id)) with check(preparing(school_id,election_id));
create policy prepare_exceptions on voter_exceptions for all to urna_access
 using(preparing(school_id,election_id)) with check(preparing(school_id,election_id));

-- A comissão vê apenas estudantes ativos, sem poder editar o cadastro.
-- O RA só é exibido para distinguir homônimos da mesma turma.
create function draft_students(sid uuid,eid uuid)
returns table(id uuid,name text,classroom text,call_no text,registration text,missing boolean)
language plpgsql stable security definer set search_path=pg_catalog,urna,pg_temp as $$
begin
 if person() is null or not preparing(sid,eid) then raise insufficient_privilege; end if;
 return query
 select s.id,s.name,s.classroom,s.call_no,
   case when count(*) over(partition by lower(s.name),lower(s.classroom))>1 then s.registration else '' end,
   sc.registration_required and s.registration=''
 from students s join schools sc on sc.id=s.school_id
 where s.school_id=sid and s.active
 order by s.classroom,s.name,s.call_no,s.id;
end $$;
revoke all on function draft_students(uuid,uuid) from public;
grant execute on function draft_students(uuid,uuid) to urna_access;
reset search_path;
