create table owner(id int primary key default 1 check(id=1),password text not null,version bigint default 0,data jsonb not null default '{}');
create table sessions(token text primary key,refresh text unique,created timestamptz default now(),expires timestamptz not null);
create table attempts(bucket timestamptz primary key,n bigint default 1);
create table entries(id text primary key,day date not null,amount bigint not null,data jsonb not null,created timestamptz default now(),modified timestamptz default now(),version bigint default 1);
create index entries_by_day on entries(day);
create table audit(version bigint primary key,action text,key text unique,digest text,created timestamptz default now());
create table batches(id text primary key,account text not null,file text not null,data jsonb not null,applied boolean default false,created timestamptz default now());
create unique index applied_files on batches(account,file) where applied;