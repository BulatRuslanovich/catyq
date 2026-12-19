-- Existing timestamps have no associated file. The scheduler will take a new snapshot.
alter table backup_status
    add column filename text,
    add column file_size bigint,
    add column verified_at timestamptz;
