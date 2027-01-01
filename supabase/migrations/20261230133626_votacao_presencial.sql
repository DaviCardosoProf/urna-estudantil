-- Papel do dispositivo separado das operações da equipe.
set search_path=urna,pg_catalog;
create table pairing_codes(
 token_hash text primary key check(length(token_hash)=64),
 code text not null unique check(length(code)=8),
 expires_at timestamptz not null default clock_timestamp()+interval '5 minutes'
);
create index on pairing_codes(expires_at);
alter table pairing_codes enable row level security;
alter table voting_devices add column label text not null default 'Urna' check(length(trim(label)) between 1 and 48),
 add column last_seen timestamptz;
alter table voting_rounds add column number integer not null default 1 check(number>0),
 add column question text,add unique(school_id,election_id,id);
alter table round_choices drop constraint round_choices_kind_check,
 add constraint round_choices_kind_check check(kind in ('slate','blank','null','approve','reject')),
 add column slate_id uuid references slates(id);
create index on round_choices(slate_id);

-- A primeira chamada é a cópia fixa do cadastro na abertura, sem referência à cédula.
alter table attendance add column student_id uuid,
 add column classroom text not null default '',add column registration text not null default '',
 add column call_no text not null default '',add column round_id uuid,
 add column revision integer not null default 1,
 add foreign key(school_id,election_id,round_id) references voting_rounds(school_id,election_id,id),
 add foreign key(school_id,student_id) references students(school_id,id),
 add unique(round_id,student_id);
create index on attendance(school_id,student_id);
create table election_snapshot(
 school_id uuid not null,election_id uuid primary key,
 title text not null, election_year integer not null, rules jsonb not null, slates jsonb not null,
 opened_at timestamptz not null default clock_timestamp(),
 foreign key(school_id,election_id) references elections(school_id,id)
);
alter table election_snapshot enable row level security;
revoke all on election_snapshot,pairing_codes from public,urna_access,urna_kiosk;

-- O código é descartável. A chave secreta só está no cookie HttpOnly do navegador.
create function terminal_state(t text,proposal text) returns jsonb language plpgsql security definer
set search_path=pg_catalog,urna,pg_temp as $$
declare d voting_devices; e elections; r voting_rounds; p pairing_codes; school_name text;
begin
 if t is null or length(t)<>64 then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(t,2));
 select * into d from voting_devices where token_hash=t;
 if not found then
   delete from pairing_codes where expires_at<=clock_timestamp();
   insert into pairing_codes(token_hash,code) values(t,proposal) on conflict(token_hash) do nothing;
   select * into p from pairing_codes where token_hash=t;
   return jsonb_build_object('state','new','code',p.code,'expires',ceil(extract(epoch from p.expires_at-clock_timestamp())));
 end if;
 if not d.enabled then return '{"state":"blocked"}'; end if;
 select * into e from elections where school_id=d.school_id and id=d.election_id;
 if e.phase='archived' then return '{"state":"blocked"}'; end if;
 if d.last_seen is null or d.last_seen < clock_timestamp()-interval '5 seconds' then
    update voting_devices set last_seen=clock_timestamp() where id=d.id and enabled;
 end if;
 select name into school_name from schools where id=d.school_id;
 select * into r from voting_rounds where school_id=d.school_id and election_id=d.election_id order by number desc limit 1;
 return jsonb_build_object('state',case when e.phase='draft' then 'draft'
       when e.phase<>'open' or r.id is null then 'closed'
       when r.phase='open' and r.received>=r.eligible then 'full' else r.phase end,
    'school',e.school_id,'election',e.id,'round',r.id,'number',r.number,'revision',r.revision,
    'name',school_name,'title',e.title,'device',d.label,'question',r.question,
    'wait',greatest(0,ceil(extract(epoch from d.ready_at-clock_timestamp()))));
end $$;

create function manage_terminal(sid uuid,eid uuid,code_input text,device_name text,block_id uuid)
returns text language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare key_hash text; next_label text;
begin
 perform 1 from elections where id=eid and school_id=sid and phase<>'archived' for update;
 if not found or not permitted(sid,eid,'devices') then raise insufficient_privilege; end if;
 if block_id is not null then
   update voting_devices set enabled=false where id=block_id and school_id=sid and election_id=eid;
   if not found then return 'unknown'; end if;
   update voting_sessions set state='void' where device_id=block_id and state='pending';
 else
   select token_hash into key_hash from pairing_codes where code=code_input and expires_at>clock_timestamp();
   if not found then return 'code'; end if;
   perform pg_advisory_xact_lock(hashtextextended(key_hash,2));
   delete from pairing_codes where token_hash=key_hash and code=code_input and expires_at>clock_timestamp();
   if not found then return 'code'; end if;
   select coalesce(nullif(trim(device_name),''),'Urna '||(count(*)+1)::text) into next_label
      from voting_devices where school_id=sid and election_id=eid;
   if exists(select from voting_devices where school_id=sid and election_id=eid and enabled and lower(label)=lower(next_label))
    then return 'name'; end if;
   insert into voting_devices(school_id,election_id,token_hash,label,last_seen)
    values(sid,eid,key_hash,next_label,clock_timestamp());
 end if;
 return 'ok';
end $$;

-- Esta função privada e a abertura usam exatamente a mesma lista filtrada.
create function selected_voters(sid uuid,eid uuid)
 returns table(id uuid,name text,classroom text,registration text,call_no text,missing boolean)
 language sql stable set search_path=pg_catalog,urna,pg_temp as $$
 select s.id,s.name,s.classroom,s.registration,s.call_no,sc.registration_required and s.registration=''
 from students s join schools sc on sc.id=s.school_id
 join elections e on e.school_id=s.school_id and e.id=eid
 left join voter_exceptions x on x.school_id=s.school_id and x.student_id=s.id and x.election_id=eid
 where s.school_id=sid and s.active and coalesce(x.included,e.classrooms is null or e.classrooms ? s.classroom)
$$;

create function readiness(sid uuid,eid uuid) returns jsonb language sql stable
set search_path=pg_catalog,urna,pg_temp as $$
 select jsonb_build_object(
  'version',md5(coalesce(string_agg(row_to_json(v)::text,',' order by v.id),'')),
  'eligible',count(*) filter(where not missing),'missing',count(*) filter(where missing),
  'approved',(select count(*) from slates where school_id=sid and election_id=eid and approved),
  'pending',(select count(*) from slates where school_id=sid and election_id=eid and not approved),
  'devices',(select count(*) from voting_devices where school_id=sid and election_id=eid and enabled),
  'occupied',exists(select from elections where school_id=sid and id<>eid and phase='open'))
 from selected_voters(sid,eid) v
$$;

create function conduct(sid uuid,eid uuid,operation text,expected integer,roll text,rid uuid)
 returns text language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare e elections; r voting_rounds; state jsonb; entries jsonb; single_approval boolean;
begin
 if not permitted(sid,eid,'run') then raise insufficient_privilege; end if;
 -- Mesma trava por escola usada pela importação. Pausa não libera a vaga da escola.
 if operation='open' then perform pg_advisory_xact_lock(hashtextextended(sid::text,0)); end if;
 select * into e from elections where school_id=sid and id=eid for update;
 if not found or not permitted(sid,eid,'run') then raise insufficient_privilege; end if;
 if operation='open' then
   if e.phase<>'draft' or e.revision is distinct from expected then return 'changed'; end if;
   state:=readiness(sid,eid);
   if (state->>'occupied')::boolean then return 'occupied'; end if;
   if (state->>'approved')::int=0 or (state->>'pending')::int>0 then return 'slates'; end if;
   if (state->>'eligible')::int=0 or (state->>'missing')::int>0 then return 'roster'; end if;
   if (state->>'devices')::int=0 then return 'devices'; end if;
   if state->>'version' is distinct from roll then return 'changed'; end if;
   select jsonb_agg(jsonb_build_object('id',id,'name',name,'number',number) order by number)
     into entries from slates where school_id=sid and election_id=eid and approved;
   single_approval:=jsonb_array_length(entries)=1 and e.rules->>'single'='approval';
   insert into election_snapshot(school_id,election_id,title,election_year,rules,slates)
    values(sid,eid,e.title,e.election_year,e.rules,entries);
   insert into voting_rounds(school_id,election_id,phase,eligible,question)
     values(sid,eid,'open',(state->>'eligible')::int,
       case when single_approval then 'Você aprova a chapa '||(entries->0->>'name')||'?' end) returning * into r;
   insert into attendance(school_id,election_id,round_id,student_id,name,classroom,registration,call_no)
      select sid,eid,r.id,id,name,classroom,registration,call_no from selected_voters(sid,eid);
   if single_approval then
     insert into round_choices(round_id,position,kind,label,slate_id) values
       (r.id,1,'approve','Aprovo',(entries->0->>'id')::uuid),(r.id,2,'reject','Rejeito',(entries->0->>'id')::uuid);
   else
     insert into round_choices(round_id,position,kind,label,slate_id)
       select r.id,row_number() over(order by number),'slate',
         case when number<10 then '0' else '' end||number::text||' · '||name,id
       from slates where school_id=sid and election_id=eid and approved;
   end if;
   insert into round_choices(round_id,position,kind,label) values (r.id,10000,'blank','Branco'),(r.id,10001,'null','Nulo');
   update elections set phase='open' where id=eid and school_id=sid;
   return 'ok';
 end if;
 select * into r from voting_rounds where id=rid and school_id=sid and election_id=eid for update;
 if not found or e.phase<>'open' or r.revision is distinct from expected then return 'changed'; end if;
 if operation='pause' and r.phase='open' then
   update voting_rounds set phase='paused' where id=rid;
 elsif operation='resume' and r.phase='paused' then
   update voting_rounds set phase='open' where id=rid;
 elsif operation='close' and r.phase in ('open','paused') then
   update elections set phase='closed' where id=eid and school_id=sid;
 else return 'changed'; end if;
 update voting_sessions set state='void' where round_id=rid and voting_sessions.state='pending';
 return 'ok';
end $$;

-- A consulta de totais não lê a lista nominal. Só "partial" recebe a distribuição.
create function station(sid uuid,eid uuid) returns jsonb
 language plpgsql stable security definer set search_path=pg_catalog,urna,pg_temp as $$
declare e elections; r voting_rounds; result jsonb; totals boolean; devices boolean; runner boolean;
 clerk boolean; partials boolean; setup boolean;
begin
 select * into e from elections where school_id=sid and id=eid;
 if not found or e.phase='archived' or not permitted(sid,eid,null) then raise insufficient_privilege; end if;
 setup:=permitted(sid,eid,'setup');
 devices:=permitted(sid,eid,'devices');
 runner:=permitted(sid,eid,'run');
 partials:=permitted(sid,eid,'partial');
 clerk:=case when e.phase='closed' then permitted(sid,eid,'reconcile') else permitted(sid,eid,'checkin') end;
 totals:=clerk or runner or partials or permitted(sid,eid,'turnout') or (e.phase='closed' and permitted(sid,eid,'count'));
 if e.phase='draft' and not(setup or devices or runner) then raise insufficient_privilege; end if;
 if e.phase<>'draft' and not(totals or devices) then raise insufficient_privilege; end if;
 result:=jsonb_build_object('school',sid,'id',eid,'title',e.title,'name',(select name from schools where id=sid),
   'phase',e.phase,'revision',e.revision,'run',runner,'manage',devices,'setup',setup,'clerk',clerk);
 if devices then
   result:=result||jsonb_build_object('terminals',coalesce((
    select jsonb_agg(jsonb_build_object('id',id,'label',label,'enabled',enabled,
      'online',coalesce(enabled and last_seen>clock_timestamp()-interval '20 seconds',false)) order by enabled desc,label,id)
      from voting_devices where school_id=sid and election_id=eid),'[]'::jsonb));
 end if;
 if e.phase='draft' then
   if runner or setup then result:=result||jsonb_build_object('ready',readiness(sid,eid)); end if;
   return result;
 end if;
 select * into r from voting_rounds where school_id=sid and election_id=eid order by number desc limit 1;
 if not found then return result; end if;
 result:=result||jsonb_build_object('phase',r.phase,'revision',r.revision,'round',r.id,'number',r.number);
 if totals then
  result:=result||jsonb_build_object('totals',jsonb_build_object('eligible',r.eligible,'received',r.received,
    'present',(select count(*) from attendance where round_id=r.id and present)));
 end if;
 if partials then
   result:=result||jsonb_build_object('scores',(select jsonb_agg(jsonb_build_object('label',t.label,
     'votes',t.votes,'kind',t.kind) order by t.position) from (
     select c.label,c.kind,c.position,count(b.id) votes from round_choices c
     left join ballots b on b.choice_id=c.id and b.round_id=r.id where c.round_id=r.id
     group by c.id) t));
 end if;
 return result;
end $$;
-- A revisão muda somente quando o valor realmente muda. Um reenvio não soma outra presença.
create function attendance_revision() returns trigger language plpgsql
 set search_path=pg_catalog,urna,pg_temp as $$
begin
 if old.present is distinct from new.present then new.revision:=old.revision+1; end if;
 return new;
end $$;
create trigger attendance_change before update of present on attendance
 for each row execute function attendance_revision();
drop policy view_attendance on attendance;
create policy view_attendance on attendance for select to urna_access using(
 exists(select from elections e where e.id=election_id and e.school_id=attendance.school_id and
  ((e.phase='open' and permitted(e.school_id,e.id,'checkin')) or
   (e.phase='closed' and permitted(e.school_id,e.id,'reconcile')))));
revoke all on function selected_voters(uuid,uuid),readiness(uuid,uuid),attendance_revision(),
 terminal_state(text,text),manage_terminal(uuid,uuid,text,text,uuid),
 station(uuid,uuid),conduct(uuid,uuid,text,integer,text,uuid) from public,urna_access,urna_kiosk;
grant execute on function station(uuid,uuid),manage_terminal(uuid,uuid,text,text,uuid),
 conduct(uuid,uuid,text,integer,text,uuid) to urna_access;
grant execute on function terminal_state(text,text) to urna_kiosk;
reset search_path;
