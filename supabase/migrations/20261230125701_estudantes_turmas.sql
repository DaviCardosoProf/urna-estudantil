-- A lista permanente é da escola. As chamadas de eleições anteriores permanecem independentes.
alter table urna.schools add column registration_required boolean not null default false;
grant update(registration_required) on urna.schools to urna_access;

create table urna.students (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references urna.schools(id),
 name text not null check (length(trim(name)) between 2 and 150),
 classroom text not null check (length(trim(classroom)) between 1 and 64),
 registration text not null default '' check (length(registration)<=64),
 call_no text not null default '' check (call_no='' or call_no ~ '^[0-9]{1,4}$'),
 active boolean not null default true,
 unique(school_id,id)
);
create unique index student_registration on urna.students(school_id,upper(registration)) where registration<>'';
create index students_by_class on urna.students(school_id,active,classroom,name);
alter table urna.students enable row level security;
revoke all on urna.students from public,urna_kiosk,urna_access;
grant select,insert(school_id,name,classroom,registration,call_no),
 update(name,classroom,registration,call_no,active) on urna.students to urna_access;
create policy roster_access on urna.students for all to urna_access
 using (urna.permitted(school_id,null,'roster'))
 with check (urna.permitted(school_id,null,'roster'));
