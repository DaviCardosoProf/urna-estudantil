-- A chamada de trabalho segue protegida por current_roll. Estas leituras não
-- concedem acesso direto aos relatórios internos nem a tabelas de votos.
create function urna.report_index(sid uuid, eid uuid)
returns table (id uuid, number int, mode text, eligible int, present int, received int, confirmed text, outcome text)
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select rr.round_id, rr.number, rr.body->>'mode', (rr.body->>'eligible')::int,
         (rr.body->>'present')::int, (rr.body->>'received')::int, rr.body->>'at', rr.body->>'outcome'
    from urna.round_reports rr
    join urna.schools s on s.id=rr.school_id and s.owner_id=urna.person()
   where rr.school_id=sid and rr.election_id=eid
   order by rr.number
$$;

create function urna.historical_roll(sid uuid, eid uuid, rid uuid)
returns table (name text, classroom text, registration text, call_no text, present boolean)
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
  select a.name, a.classroom, a.registration, a.call_no, a.present
    from urna.attendance a
    join urna.schools s on s.id=a.school_id and s.owner_id=urna.person()
    join urna.round_reports rr on rr.round_id=a.round_id and rr.election_id=a.election_id
                             and rr.school_id=a.school_id
   where a.school_id=sid and a.election_id=eid and a.round_id=rid
   order by a.classroom, a.name, a.call_no, a.registration, a.id
$$;
revoke all on function urna.historical_roll(uuid,uuid,uuid), urna.report_index(uuid,uuid)
  from public, urna_kiosk;
grant execute on function urna.historical_roll(uuid,uuid,uuid), urna.report_index(uuid,uuid)
  to urna_access;
