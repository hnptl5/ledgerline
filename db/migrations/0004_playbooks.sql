-- Playbooks: the user's named setups with entry criteria. Trades link to one.
create table playbook (
  id           text primary key,
  user_id      text not null references app_user(id) on delete cascade,
  name         text not null check (length(name) between 1 and 80),
  description  text not null default '' check (length(description) <= 5000),
  criteria     jsonb not null default '[]'::jsonb,  -- [{ "id": "...", "text": "..." }]
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index playbook_user_idx on playbook(user_id);

alter table trade_journal
  add column playbook_id     text references playbook(id) on delete set null,
  add column playbook_checks text[] not null default '{}';
