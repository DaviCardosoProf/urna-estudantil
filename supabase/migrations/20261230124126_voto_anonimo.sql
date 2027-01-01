-- Esta migração não inclui escolas, dispositivos ou eleitores de demonstração.
create role urna_kiosk nologin nosuperuser nobypassrls;
grant urna_kiosk to current_user;
grant usage on schema urna to urna_kiosk;
set search_path = urna, pg_catalog;

create table voting_rounds (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null,
 election_id uuid not null,
 phase text not null check (phase in ('open','paused','closed')),
 revision integer not null default 1,
 eligible integer not null check (eligible > 0),
 received integer not null default 0 check (received between 0 and eligible),
 foreign key (school_id,election_id) references elections(school_id,id)
);
create unique index voting_round_active on voting_rounds (school_id,election_id) where phase <> 'closed';
create index on voting_rounds(school_id,election_id);

create table round_choices (
 id uuid primary key default gen_random_uuid(),
 round_id uuid not null references voting_rounds,
 label text not null check (length(trim(label)) between 1 and 100),
 kind text not null check (kind in ('slate','blank','null')),
 position smallint not null,
 unique(round_id,id),
 unique(round_id,position)
);

-- A autorização é da eleição. Uma sessão pertence a um único turno e revisão.
create table voting_devices (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null,
 election_id uuid not null,
 token_hash text not null unique check (length(token_hash)=64),
 enabled boolean not null default true,
 ready_at timestamptz,
 foreign key(school_id,election_id) references elections(school_id,id)
);
create index on voting_devices(school_id,election_id);
create table voting_sessions (
 id uuid primary key default gen_random_uuid(),
 device_id uuid not null references voting_devices,
 round_id uuid not null references voting_rounds,
 revision integer not null,
 state text not null default 'pending' check(state in ('pending','recorded','void')),
 expires_at timestamptz not null
);
create unique index one_session_per_device on voting_sessions(device_id) where state='pending';
create index on voting_sessions(round_id);

-- A cédula não contém sessão, dispositivo, pessoa, horário ou número de sequência.
create table ballots (
 id uuid primary key default gen_random_uuid(),
 round_id uuid not null,
 choice_id uuid not null,
 foreign key(round_id,choice_id) references round_choices(round_id,id)
);
create index on ballots(round_id,choice_id);

alter table voting_rounds enable row level security;
alter table round_choices enable row level security;
alter table voting_devices enable row level security;
alter table voting_sessions enable row level security;
alter table ballots enable row level security;
revoke all on voting_rounds,round_choices,voting_devices,voting_sessions,ballots
 from public,urna_kiosk,urna_access;

create function advance_revision() returns trigger language plpgsql
set search_path=pg_catalog,urna,pg_temp as $$
begin
 if new.phase is distinct from old.phase then new.revision := old.revision + 1; end if;
 return new;
end $$;
create trigger round_transition before update of phase on voting_rounds
 for each row execute function advance_revision();

create function end_open_round() returns trigger language plpgsql security definer
set search_path=pg_catalog,urna,pg_temp as $$
begin
 if new.phase <> 'open' and old.phase='open' then
  update voting_rounds set phase='closed'
   where school_id=new.school_id and election_id=new.id and phase <> 'closed';
 end if;
 if new.phase='archived' then
  update voting_devices set enabled=false where school_id=new.school_id and election_id=new.id;
 end if;
 return new;
end $$;
create trigger election_transition after update of phase on elections
 for each row execute function end_open_round();

-- Sempre bloqueia na mesma ordem. Pausa, fechamento, troca de turno e votos
-- concorrentes precisam esperar a decisão sobre a sessão e a última vaga.
create function vote_request(
 p_school uuid,p_election uuid,p_round uuid,p_token text,
 p_action text,p_session uuid default null,p_choice uuid default null
) returns jsonb language plpgsql security definer
set search_path=pg_catalog,urna,pg_temp as $$
declare
 election_phase text;
 r voting_rounds;
 d voting_devices;
 s voting_sessions;
begin
 if p_action is null or p_action not in ('start','cast','status','cancel') then
  return '{"error":"invalid"}';
 end if;
 select phase into election_phase from elections
  where school_id=p_school and id=p_election for share;
 if not found then return '{"error":"denied"}'; end if;
 select * into r from voting_rounds
  where id=p_round and school_id=p_school and election_id=p_election for update;
 if not found then return '{"error":"denied"}'; end if;
 select * into d from voting_devices
  where token_hash=p_token and enabled and school_id=p_school and election_id=p_election for update;
 if not found then return '{"error":"denied"}'; end if;

 if p_action <> 'start' then
  select * into s from voting_sessions
   where id=p_session and device_id=d.id and round_id=r.id for update;
  if not found then return '{"error":"denied"}'; end if;
  -- Um reenvio já gravado devolve a mesma resposta mesmo no limite de cédulas.
  if s.state='recorded' then return '{"recorded":true}'; end if;
  if p_action='status' then return '{"recorded":false}'; end if;
  if p_action='cancel' then
   update voting_sessions set state='void' where id=s.id;
   return '{"recorded":false}';
  end if;
 end if;

 if election_phase<>'open' or r.phase='closed' then return '{"error":"closed"}'; end if;
 if r.phase='paused' then return '{"error":"paused"}'; end if;
 if r.received>=r.eligible then return '{"error":"full"}'; end if;
 if p_action='start' then
  if d.ready_at > clock_timestamp() then return '{"error":"interval"}'; end if;
  update voting_sessions set state='void' where device_id=d.id and state='pending'
    and (round_id<>r.id or revision<>r.revision or expires_at<=clock_timestamp());
  select * into s from voting_sessions where device_id=d.id and state='pending';
  if not found then
   insert into voting_sessions(device_id,round_id,revision,expires_at)
    values(d.id,r.id,r.revision,clock_timestamp()+interval '5 minutes') returning * into s;
  end if;
  return jsonb_build_object('session',s.id,'choices',(
   select jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'label',c.label) order by c.position)
   from round_choices c where c.round_id=r.id
  ));
 end if;

 if s.state<>'pending' or s.revision<>r.revision or s.expires_at<=clock_timestamp() then
  return '{"error":"expired"}';
 end if;
 if not exists(select from round_choices where round_id=r.id and id=p_choice) then
  return '{"error":"choice"}';
 end if;
 update voting_rounds set received=received+1 where id=r.id and received<eligible;
 if not found then return '{"error":"full"}'; end if;
 insert into ballots(round_id,choice_id) values(r.id,p_choice);
 update voting_sessions set state='recorded' where id=s.id;
 update voting_devices set ready_at=clock_timestamp()+interval '8 seconds' where id=d.id;
 return '{"recorded":true}';
end $$;
revoke all on function advance_revision(),end_open_round(),
 vote_request(uuid,uuid,uuid,text,text,uuid,uuid) from public,urna_access;
grant execute on function vote_request(uuid,uuid,uuid,text,text,uuid,uuid) to urna_kiosk;
reset search_path;
