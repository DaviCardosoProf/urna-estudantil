-- Histórico fechado por rodada. A cédula continua sem referência à chamada.
set search_path=urna,pg_catalog;
alter table slates add column avatar text check (length(avatar)<=90000 and
 (avatar ~ '^icon:[0-9]$' or avatar ~ '^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$'));
grant insert(avatar),update(avatar) on slates to urna_access;
alter table elections add column finished_at timestamptz,add column archived_at timestamptz;
alter table voting_rounds add column mode text not null default 'first'
 check(mode in ('first','runoff','qualifier','decider')),
 add column reserved uuid[] not null default '{}',
 add unique(election_id,number);

create table round_reports(
 school_id uuid not null,election_id uuid not null,round_id uuid primary key,
 number int not null,body jsonb not null,unique(election_id,number),
 foreign key(school_id,election_id,round_id) references voting_rounds(school_id,election_id,id)
);
alter table round_reports enable row level security;
revoke all on round_reports from public,urna_access,urna_kiosk;

-- Só a sessão de votação recebe os emblemas das opções da própria rodada.
alter function vote_request(uuid,uuid,uuid,text,text,uuid,uuid) rename to vote_core;
revoke all on function vote_core(uuid,uuid,uuid,text,text,uuid,uuid) from urna_kiosk;
create function vote_request(sid uuid,eid uuid,rid uuid,token text,op text,session_id uuid default null,choice uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare reply jsonb;
begin
 reply:=vote_core(sid,eid,rid,token,op,session_id,choice);
 if op='start' and reply ? 'session' then
   return reply||jsonb_build_object('choices',(
     select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',c.id,'label',c.label,'kind',c.kind,
       'avatar',s.avatar,'number',s.number)) order by c.position)
     from round_choices c left join slates s on s.id=c.slate_id and s.school_id=sid and s.election_id=eid
     where c.round_id=rid));
 end if;
 return reply;
end $$;

alter function terminal_state(text,text) rename to terminal_core;
revoke all on function terminal_core(text,text) from urna_kiosk;
create function terminal_state(t text,proposal text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare reply jsonb;
begin
 reply:=terminal_core(t,proposal);
 if reply->>'round' is not null then
   reply:=reply||jsonb_build_object('mode',(select mode from voting_rounds where id=(reply->>'round')::uuid));
 end if;
 return reply;
end $$;

-- O eleitor pode constar em várias rodadas. Somente a chamada atual fica editável.
create function current_roll(eid uuid,rid uuid) returns boolean language sql stable security definer
set search_path=pg_catalog,urna,pg_temp as $$
 select rid is null or (rid=(select id from voting_rounds where election_id=eid order by number desc limit 1)
      and not exists(select from round_reports where round_id=rid))
$$;
create policy current_attendance on attendance as restrictive for all to urna_access
 using(current_roll(election_id,round_id)) with check(current_roll(election_id,round_id));
create function protect_roll() returns trigger language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare p text;
begin
 if old.round_id is null then return new; end if;
 select phase into p from elections where id=old.election_id for share;
 if p not in ('open','closed') or not current_roll(old.election_id,old.round_id)
   then raise insufficient_privilege; end if;
 if person() is not null and not permitted(old.school_id,old.election_id,
   (case when p='open' then 'checkin' else 'reconcile' end)::permission)
   then raise insufficient_privilege; end if;
 return new;
end $$;
create trigger protect_history before update on attendance for each row execute function protect_roll();

-- O cálculo é o mesmo na prévia da comissão e na gravação. Nunca recebe totais do navegador.
create function tally_plan(rules jsonb,mode text,reserved uuid[],scores jsonb)
 returns jsonb language plpgsql immutable set search_path=pg_catalog,urna,pg_temp as $$
declare
 ids uuid[]; votes int[]; valid int; yes int; no int; slots int; cutoff int; ahead uuid[]; tied uuid[];
 qualify boolean; approved uuid; decision text;
begin
 select coalesce(sum(n),0),max(n) filter(where kind='approve'),max(n) filter(where kind='reject'),
   array_agg(id order by n desc,id) filter(where kind='slate'),
   array_agg(n order by n desc,id) filter(where kind='slate')
 into valid,yes,no,ids,votes
 from (select (item->>'slate')::uuid id,item->>'kind' kind,(item->>'votes')::int n
       from jsonb_array_elements(scores) item where item->>'kind' in ('approve','reject','slate')) x;
 if valid=0 then return '{"kind":"empty"}'; end if;
 if yes is not null then
   if yes=no then return '{"kind":"equal"}'; end if;
   if yes<no then return '{"kind":"rejected"}'; end if;
   select (x->>'slate')::uuid into approved from jsonb_array_elements(scores) x where x->>'kind'='approve';
   return jsonb_build_object('kind','winner','winner',approved);
 end if;
 qualify:=mode='qualifier' or (mode='first' and rules->>'victory'='absolute' and votes[1]*2<=valid);
 slots:=case when qualify then 2-cardinality(reserved) else 1 end;
 cutoff:=votes[slots];
 select coalesce(array_agg(ids[i] order by i) filter(where votes[i]>cutoff),'{}'),
        array_agg(ids[i] order by i) filter(where votes[i]=cutoff)
   into ahead,tied from generate_subscripts(ids,1) i;
 if cardinality(ahead)+cardinality(tied)=slots then
   if qualify then return jsonb_build_object('kind','runoff','candidates',reserved||ahead||tied); end if;
   return jsonb_build_object('kind','winner','winner',ids[1]);
 end if;
 decision:=case when rules->>'tie'='school' or mode in ('qualifier','decider') then 'choose' else 'tie' end;
 return jsonb_build_object('kind',decision,'qualify',qualify,'reserved',reserved||ahead,
   'candidates',tied,'slots',slots-cardinality(ahead));
end $$;

create function tally_round(r voting_rounds, rules jsonb) returns jsonb
 language plpgsql stable set search_path=pg_catalog,urna,pg_temp as $$
declare scores jsonb; present_count int; received_count int; valid_count int; plan jsonb;
begin
 select jsonb_agg(jsonb_build_object('slate',s.slate_id,'kind',s.kind,'label',s.label,'votes',s.votes)
    order by s.position),sum(s.votes),coalesce(sum(s.votes) filter(where s.kind not in ('blank','null')),0)
 into scores,received_count,valid_count from (
   select c.*,count(b.id) votes from round_choices c left join ballots b on b.round_id=r.id and b.choice_id=c.id
   where c.round_id=r.id group by c.id) s;
 select count(*) into present_count from attendance where round_id=r.id and present;
 if received_count is distinct from r.received then raise exception 'Contagem inconsistente'; end if;
 if present_count<>r.received then plan:='{"kind":"mismatch"}';
 else plan:=tally_plan(rules,r.mode,r.reserved,scores); end if;
 return jsonb_build_object('id',r.id,'number',r.number,'mode',r.mode,'scores',scores,
   'received',r.received,'present',present_count,'eligible',r.eligible,'valid',valid_count,'plan',plan);
end $$;

-- O próximo turno usa as chapas classificadas e uma cópia da lista inicial sem presenças.
create function launch_round(e elections,r voting_rounds,upcoming jsonb)
 returns text language plpgsql set search_path=pg_catalog,urna,pg_temp as $$
declare rid uuid; participants uuid[]; carry uuid[]; copied int;
begin
 if exists(select from elections where school_id=e.school_id and phase='open') then return 'occupied'; end if;
 if not exists(select from voting_devices where election_id=e.id and enabled) then return 'devices'; end if;
 participants:=array(select x::uuid from jsonb_array_elements_text(upcoming->'ids') x);
 carry:=array(select x::uuid from jsonb_array_elements_text(upcoming->'reserved') x);
 insert into voting_rounds(school_id,election_id,phase,number,eligible,mode,reserved,question)
 values(e.school_id,e.id,'open',r.number+1,r.eligible,upcoming->>'mode',carry,r.question) returning id into rid;
 insert into attendance(school_id,election_id,round_id,student_id,name,classroom,registration,call_no)
   select a.school_id,a.election_id,rid,a.student_id,a.name,a.classroom,a.registration,a.call_no
   from attendance a join voting_rounds initial on initial.id=a.round_id
   where initial.election_id=e.id and initial.number=1;
 get diagnostics copied=row_count;
 if copied<>r.eligible then raise exception 'Lista inicial inconsistente'; end if;
 insert into round_choices(round_id,position,kind,label,slate_id)
   select rid,c.position,c.kind,c.label,c.slate_id
   from round_choices c join voting_rounds initial on initial.id=c.round_id
   where initial.election_id=e.id and initial.number=1 and (c.slate_id is null or c.slate_id=any(participants));
 if not exists(select from round_choices where round_id=rid and slate_id is not null)
    then raise exception 'Opções ausentes'; end if;
 update elections set phase='open' where id=e.id;
 return 'ok';
end $$;

create function settle(sid uuid,eid uuid,rid uuid,op text,selected uuid[],expected_present int)
 returns text language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
declare e elections; r voting_rounds; report jsonb; previous jsonb; plan jsonb; upcoming jsonb;
 kind text; chosen uuid; candidates uuid[]; carry uuid[]; outcome text; status text;
begin
 if not permitted(sid,eid,null) then raise insufficient_privilege; end if;
 if op in ('advance','launch') then perform pg_advisory_xact_lock(hashtextextended(sid::text,0)); end if;
 select * into e from elections where id=eid and school_id=sid for update;
 if not found or not permitted(sid,eid,null) then raise insufficient_privilege; end if;
 if op not in ('advance','prepare','launch','confirm','finish','archive','inconclusive') or op is null
    or selected is null or array_position(selected,null) is not null then return 'invalid'; end if;
 if (op in ('advance','prepare','confirm','finish') and not permitted(sid,eid,'count'))
   or (op in ('archive','finish','inconclusive') and not permitted(sid,eid,'archive'))
   or (op in ('advance','launch') and not permitted(sid,eid,'run')) then raise insufficient_privilege; end if;
 select * into r from voting_rounds where election_id=eid order by number desc limit 1 for update;
 if not found or r.id<>rid or rid is null or r.phase<>'closed' then return 'changed'; end if;
 select body into previous from round_reports where round_id=rid;
 if previous is not null and previous->>'action'=op and previous->'selected'=to_jsonb(selected) then return 'ok'; end if;
 if op='archive' then
   if e.finished_at is null or previous is null or cardinality(selected)<>0 then return 'changed'; end if;
   if e.phase='closed' then update elections set phase='archived',archived_at=clock_timestamp() where id=eid; end if;
   return 'ok';
 end if;
 if e.phase<>'closed' or e.finished_at is not null then return 'changed'; end if;
 if op='launch' then
   if previous->'next' is null or cardinality(selected)<>0 then return 'changed'; end if;
   return launch_round(e,r,previous->'next');
 end if;
 if previous is not null then return 'changed'; end if;
 select tally_round(r,s.rules) into report from election_snapshot s where s.election_id=eid;
 if report is null or (report->>'present')::int is distinct from expected_present then return 'changed'; end if;
 plan:=report->'plan';
 kind:=plan->>'kind';
 if (kind='mismatch')<>(op='inconclusive') then return 'difference'; end if;
 candidates:=array(select x::uuid from jsonb_array_elements_text(plan->'candidates') x);
 carry:=array(select x::uuid from jsonb_array_elements_text(plan->'reserved') x);
 if kind='choose' then
    if cardinality(selected)<>(plan->>'slots')::int or not selected<@candidates or
       cardinality(selected)<>(select count(distinct x) from unnest(selected) x) then return 'selection'; end if;
 elsif cardinality(selected)>0 then return 'selection'; end if;
 if kind in ('empty','equal') and op in ('advance','prepare') then
   upcoming:=jsonb_build_object('mode',r.mode,'reserved',r.reserved,'ids',
      array(select distinct slate_id from round_choices where round_id=rid and slate_id is not null));
   outcome:='repeat';
 elsif kind='runoff' or (kind='choose' and (plan->>'qualify')::boolean) then
   upcoming:=jsonb_build_object('mode','runoff','ids',case when kind='runoff' then candidates else carry||selected end);
   outcome:='runoff';
 elsif kind='tie' then
   outcome:=case when (plan->>'qualify')::boolean then 'qualifier' else 'decider' end;
   upcoming:=jsonb_build_object('mode',outcome,'ids',candidates,'reserved',carry);
 elsif kind in ('winner','choose') then
   chosen:=coalesce((plan->>'winner')::uuid,selected[1]);
   outcome:=case when kind='choose' then 'external' else 'winner' end;
 elsif kind in ('empty','equal','rejected','mismatch') then outcome:=kind;
 else return 'invalid'; end if;
 if (upcoming is not null)<>(op in ('advance','prepare')) then return 'invalid'; end if;
 if op='advance' then
   status:=launch_round(e,r,upcoming);
   if status<>'ok' then return status; end if;
 end if;
 report:=report||jsonb_strip_nulls(jsonb_build_object('selected',selected,'action',op,'winner',chosen,
     'outcome',outcome,'next',upcoming,'at',clock_timestamp()));
 insert into round_reports(school_id,election_id,round_id,number,body) values(sid,eid,rid,r.number,report);
 if upcoming is null then
   update elections set finished_at=clock_timestamp(),
     phase=case when op in ('finish','inconclusive') then 'archived' else 'closed' end,
     archived_at=case when op in ('finish','inconclusive') then clock_timestamp() end
   where id=eid;
 end if;
 return 'ok';
end $$;

-- As rotas de votação só podem operar uma disputa ainda não concluída.
alter function manage_terminal(uuid,uuid,text,text,uuid) rename to manage_core;
revoke all on function manage_core(uuid,uuid,text,text,uuid) from urna_access;
create function manage_terminal(sid uuid,eid uuid,code_input text,device_name text,block_id uuid)
 returns text language plpgsql security definer set search_path=pg_catalog,urna,pg_temp as $$
begin
 perform 1 from elections where school_id=sid and id=eid and finished_at is null for update;
 if not found then return 'changed'; end if;
 return manage_core(sid,eid,code_input,device_name,block_id);
end $$;

alter function station(uuid,uuid) rename to live_station;
revoke all on function live_station(uuid,uuid) from urna_access;
create function station(sid uuid,eid uuid) returns jsonb language plpgsql stable security definer
 set search_path=pg_catalog,urna,pg_temp as $$
declare e elections; r voting_rounds; s election_snapshot; result jsonb; report jsonb; history jsonb;
 counter boolean; publisher boolean; archiver boolean; runner boolean; completed boolean; manager boolean;
 review boolean; previous jsonb; show_details boolean; next_step jsonb; present_count int;
begin
 select * into e from elections where id=eid and school_id=sid;
 if not found or not permitted(sid,eid,null) then raise insufficient_privilege; end if;
 if e.phase='draft' then return live_station(sid,eid); end if;
 select * into r from voting_rounds where election_id=eid order by number desc limit 1;
 if not found then return live_station(sid,eid); end if;
 if e.phase='open' then return live_station(sid,eid)||jsonb_build_object('mode',r.mode); end if;
 select * into s from election_snapshot where election_id=eid;
 if not found then return live_station(sid,eid); end if;
 counter:=permitted(sid,eid,'count');
 publisher:=permitted(sid,eid,'published');
 archiver:=permitted(sid,eid,'archive');
 runner:=permitted(sid,eid,'run');
 completed:=e.finished_at is not null;
 manager:=not completed and permitted(sid,eid,'devices');
 select body into previous from round_reports where round_id=r.id;
 next_step:=previous->'next';
 review:=not completed and previous is null and permitted(sid,eid,'reconcile');
 show_details:=counter or (publisher and completed);
 if completed and not (show_details or (archiver and e.phase='closed')) then raise insufficient_privilege; end if;
 if not completed and not (counter or archiver or runner or review or manager or permitted(sid,eid,'turnout')
    or permitted(sid,eid,'partial') or publisher) then raise insufficient_privilege; end if;
 result:=jsonb_build_object('id',eid,'school',sid,'name',(select name from schools where id=sid),'title',s.title,
    'phase',e.phase,'round',r.id,'mode',r.mode,'number',r.number,'revision',r.revision,
    'manage',manager,'clerk',review,'run',runner,'setup',false,'count',counter,'archive',archiver,
    'finished',completed,'archivedAt',e.archived_at,'year',s.election_year,'waiting',next_step is not null);
 if manager then result:=result||jsonb_build_object('terminals',live_station(sid,eid)->'terminals'); end if;
 if not completed and (counter or runner or review or archiver or permitted(sid,eid,'turnout') or permitted(sid,eid,'partial')) then
   select count(*) into present_count from attendance where round_id=r.id and present;
   result:=result||jsonb_build_object('totals',jsonb_build_object('eligible',r.eligible,'received',r.received,'present',present_count));
   if previous is null and counter then
      report:=tally_round(r,s.rules);
      if report->'plan'->>'kind'='mismatch' then report:=report-'scores'-'valid'; end if;
      result:=result||jsonb_build_object('tally',report);
   end if;
   if runner or counter then
     result:=result||jsonb_build_object('canLaunch',
       exists(select from voting_devices where election_id=eid and enabled)
       and not exists(select from elections where school_id=sid and phase='open'),
       'occupied',exists(select from elections where school_id=sid and phase='open'),
       'nextMode',next_step->>'mode');
   end if;
 end if;
 if show_details then
   select coalesce(jsonb_agg(body order by number),'[]') into history from round_reports where election_id=eid;
   result:=result||jsonb_build_object('reports',history,'rules',s.rules,
    'slates',(select jsonb_agg(x||jsonb_build_object('avatar',sl.avatar) order by sl.number)
      from jsonb_array_elements(s.slates) x join slates sl on sl.id=(x->>'id')::uuid and sl.election_id=eid));
 end if;
 return result;
end $$;

revoke all on function current_roll(uuid,uuid),protect_roll(),tally_plan(jsonb,text,uuid[],jsonb),
 tally_round(voting_rounds,jsonb),launch_round(elections,voting_rounds,jsonb),settle(uuid,uuid,uuid,text,uuid[],integer),
 station(uuid,uuid),manage_terminal(uuid,uuid,text,text,uuid),vote_request(uuid,uuid,uuid,text,text,uuid,uuid),
 terminal_state(text,text) from public,urna_access,urna_kiosk;
grant execute on function current_roll(uuid,uuid),station(uuid,uuid),manage_terminal(uuid,uuid,text,text,uuid),
 settle(uuid,uuid,uuid,text,uuid[],integer) to urna_access;
grant execute on function vote_request(uuid,uuid,uuid,text,text,uuid,uuid),terminal_state(text,text) to urna_kiosk;
reset search_path;
