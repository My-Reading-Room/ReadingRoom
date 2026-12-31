-- The reading modes logged for each book, one row per book (#88).
-- Every book used to load every session just to work out which modes a book
-- has, so the rows sent grew with years of reading. security_invoker keeps
-- reading_sessions' own RLS: you see your own books' modes and accepted
-- friends', nobody else's.

begin;

create view public.library_book_modes with (security_invoker = true) as
select
  s.user_book_id,
  s.user_id,
  pg_catalog.array_agg(distinct s.activity_mode order by s.activity_mode) as modes
from public.reading_sessions s
group by s.user_book_id, s.user_id;

comment on view public.library_book_modes is
  'Distinct activity modes per book. RLS of reading_sessions applies (security_invoker).';

revoke all on public.library_book_modes from anon, authenticated;
grant select on public.library_book_modes to authenticated;
grant select on public.library_book_modes to service_role;

commit;
