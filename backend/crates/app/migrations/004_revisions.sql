create table revisions (
 section text not null, entity text not null, version bigint not null,
 modified timestamptz not null default now(), previous jsonb, current_data jsonb,
 primary key(section,entity,version)
);
create index revisions_by_version on revisions(version desc);
create table closed_months (
 month text not null, version bigint not null, snapshot jsonb not null,
 primary key(month,version)
);