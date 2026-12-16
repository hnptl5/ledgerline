-- Mistakes per trade (separate from tags so Reports can show what each one costs).
alter table trade_journal add column mistakes text[] not null default '{}';
