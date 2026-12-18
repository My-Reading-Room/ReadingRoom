-- Retire exact chapter maps (docs/CATALOG_SPLIT.md, section 8a).
-- Chapter authoring is gone from the app, and on 2026-12-08 neither production
-- nor ReadingRoomDev held a chapter map, a shared map or a chapter-logged
-- session. Removing chapters outright, instead of keeping them for old data,
-- means the catalog split (#19) has no chapter functions to carry over.
--
-- Refuses to run if any chapter data has appeared since, so nothing is lost.

-- The CLI runs a file without a transaction; this one must apply all or nothing.
begin;

do $$
begin
  if exists (select 1 from public.chapter_boundaries)
     or exists (select 1 from public.shared_chapter_maps)
     or exists (select 1 from public.reading_sessions where log_type = 'chapters') then
    raise exception 'Chapter data exists; export and review it before retiring chapter maps.';
  end if;
end;
$$;

drop function public.replace_book_chapter_map(uuid, jsonb);
drop function public.publish_chapter_map(uuid);
drop function public.withdraw_chapter_map(uuid);
drop function public.get_shared_chapter_maps(text);

-- Policies, indexes and the chapter_boundary_validated trigger go with the tables.
drop table public.chapter_boundaries;
drop table public.shared_chapter_maps;
drop function public.validate_chapter_boundary();

-- Still needed: the catalog split matches editions on a normalized ISBN-13.
alter function public.chapter_isbn13(text) rename to normalize_isbn13;
comment on function public.normalize_isbn13(text) is
  'Valid ISBN-13, or an ISBN-10 converted to ISBN-13, with check digits verified; otherwise NULL.';

-- Sessions: only page and audio-position logs remain.
alter table public.reading_sessions drop constraint valid_reading_session_fields;
alter table public.reading_sessions drop column chapter_from, drop column chapter_to;
alter table public.reading_sessions add constraint valid_reading_session_fields check (
  activity_mode in ('reading', 'audiobook', 'read_listen')
  and (
    (log_type = 'pages' and pages_read > 0
      and audio_start_minute is null and audio_end_minute is null)
    or (log_type = 'audio_position' and activity_mode in ('audiobook', 'read_listen')
      and pages_read is null and audio_start_minute >= 0 and audio_end_minute > audio_start_minute)
  )
);
comment on column public.reading_sessions.pages_read is
  'Pages progressed in selected print edition. For audiobook activity: page-equivalents, not physically read pages. NULL when only audio positions are known.';

create or replace function public.validate_reading_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_owner uuid; v_book_pages integer;
begin
  select user_id, page_count into v_owner, v_book_pages
    from public.user_books where id = new.user_book_id;
  if v_owner is null or new.user_id <> v_owner then
    raise exception 'The reading session must belong to the book owner.';
  end if;
  if new.log_type = 'audio_position' then
    new.pages_read := null;
  elsif new.log_type = 'pages' and new.end_page is not null then
    if v_book_pages is not null and new.end_page > v_book_pages then
      raise exception 'Ending page exceeds the selected book edition page count.';
    end if;
  end if;
  return new;
end;
$$;

commit;
