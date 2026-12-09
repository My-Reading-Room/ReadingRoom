-- Summary after the rehearsal migration; ends with ROLLBACK so nothing is kept.
select json_build_object(
 'books', (select count(*) from public.user_books),
 'editions', (select count(*) from public.editions),
 'shared_editions', (select count(*) from (select edition_id from public.user_books group by 1 having count(distinct user_id) > 1) x),
 'works', (select count(*) from public.works),
 'works_spanning_editions', (select count(*) from (select work_id from public.editions group by 1 having count(*) > 1) x),
 'external_ids', (select json_object_agg(source, c) from (select source, count(*) c from public.external_ids group by 1) x),
 'isbn10_merged_into_shared', (select count(*) from public.user_books b where b.user_id = 'dddddddd-0000-4000-8000-000000000004' and exists (select 1 from public.user_books b2 where b2.edition_id = b.edition_id and b2.user_id = 'dddddddd-0000-4000-8000-000000000001')),
 'books_with_any_override', (select count(*) from public.user_books where num_nonnulls(title_override, author_override, page_count_override, publisher_override, binding_override, cover_url_override, edition_year_override, series_name_override, series_number_override, description_override) > 0),
 'override_cover_hosts', (select json_agg(distinct substring(cover_url_override from '//([^/]+)')) from public.user_books where cover_url_override is not null),
 'invalid_isbn_book_isbn', (select json_agg(isbn) from public.library_books where title = 'Title 42'),
 'formats', (select json_object_agg(coalesce(format,'(null)'), c) from (select format, count(*) c from public.editions group by 1) x),
 'sessions_on_book_edition', (select count(*) from public.reading_sessions s join public.user_books b on b.id = s.user_book_id where s.edition_id = b.edition_id)
) result;
rollback;
