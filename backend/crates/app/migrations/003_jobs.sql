create table import_jobs (
 id text primary key,
 created timestamptz not null default now(),
 finished boolean not null default false,
 batch text,
 error text
);