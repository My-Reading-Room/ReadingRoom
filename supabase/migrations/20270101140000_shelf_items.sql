-- Shelf items: a reader picks what stands between their books, and how much of it.
--
-- decor_items is null until they first choose, and the app then follows the older
-- decor column, so nobody's shelf changes until they change it. An empty list
-- means just books. Like profiles.avatar, the database checks only the format
-- (short lowercase names); the list of items lives in src/lib/shelf-decor.ts, so
-- a new item needs no migration.
--
-- The existing policies and table grants on shelf_settings already limit writes to
-- the reader's own row and reads to them and friends with full sharing.

begin;

alter table public.shelf_settings
  add column decor_items text[]
    constraint shelf_settings_decor_items_check check (
      decor_items is null or (
        cardinality(decor_items) <= 100
        and array_position(decor_items, null) is null
        and array_to_string(decor_items, ',') ~ '^([a-z]{1,20}(,[a-z]{1,20})*)?$')),
  add column decor_amount text not null default 'some'
    constraint shelf_settings_decor_amount_check check (decor_amount in ('few', 'some', 'lots'));

commit;
