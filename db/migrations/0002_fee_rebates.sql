-- Maker rebates make a fill's fee negative (money back), so allow it.
alter table fill drop constraint if exists fill_fee_check;
