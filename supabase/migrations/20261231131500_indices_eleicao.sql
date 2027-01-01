-- As consultas e as três referências compostas incluem a escola.
create index attendance_school_round on urna.attendance(school_id,election_id,round_id);
create index snapshot_school_election on urna.election_snapshot(school_id,election_id);
create index reports_school_round on urna.round_reports(school_id,election_id,round_id);
