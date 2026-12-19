create table if not exists owner (
    id integer primary key check (id = 1),
    password text not null,
    version integer not null default 0,
    data text not null default '{}'
);

create table if not exists sessions (
    token text primary key,
    refresh text unique,
    created integer not null default (unixepoch()),
    expires integer not null
);
create table if not exists attempts (
    bucket integer primary key,
    n integer not null default 1
);

create table if not exists entries (
    id text primary key,
    day text not null,
    search_name text not null,
    data text not null
);
create index if not exists entries_by_day on entries(day);

create table if not exists audit (
    version integer primary key,
    action text not null,
    key text unique,
    digest text not null
);
create table if not exists revisions (
    section text not null,
    entity text not null,
    version integer not null,
    modified text not null default (strftime('%FT%H:%M:%fZ','now')),
    previous text,
    current_data text,
    primary key(section, entity, version)
);
create index if not exists revisions_by_version on revisions(version desc);
create table if not exists closed_months (
    month text not null,
    version integer not null,
    snapshot text not null,
    primary key(month, version)
);

create table if not exists batches (
    id text primary key,
    account text not null,
    file text not null,
    data text not null,
    applied integer not null default 0,
    created text not null default current_timestamp
);
create unique index if not exists applied_files on batches(account, file) where applied;
create table if not exists import_jobs (
    id text primary key,
    created text not null default current_timestamp,
    finished integer not null default 0,
    batch text,
    error text
);
create table if not exists reactions (
    id text primary key,
    mood integer not null,
    created text not null default current_timestamp,
    seen integer not null default 0
);

-- The owner row excludes transactions. Their previous values are in revisions.
create table if not exists last_change (
    id integer primary key check (id = 1),
    version integer not null,
    book text not null,
    batch text,
    reaction_row integer not null,
    preview text
);
