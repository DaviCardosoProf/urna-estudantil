-- A assinatura representa os cabeçalhos ordenados. Cada campo aponta para uma posição.
create table urna.import_formats (
 school_id uuid not null references urna.schools(id) on delete cascade,
 signature text not null check (signature ~ '^[a-f0-9]{64}$'),
 columns jsonb not null check (jsonb_typeof(columns)='object' and octet_length(columns::text)<256),
 primary key(school_id,signature)
);
alter table urna.import_formats enable row level security;
revoke all on urna.import_formats from public,urna_kiosk,urna_access;
grant select,insert,update(columns) on urna.import_formats to urna_access;
create policy format_roster on urna.import_formats for all to urna_access
 using (urna.permitted(school_id,null,'roster'))
 with check (urna.permitted(school_id,null,'roster'));
