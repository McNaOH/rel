-- REL security hardening, 2026-12-19 (from the full audit)
-- Every change here is reversible with a GRANT / the previous function body.

-- C1. RSVPs: only real, open events can give points (stops unlimited fake points)
create table if not exists public.rsvp_events (event_key text primary key, closes_at timestamptz not null);
alter table public.rsvp_events enable row level security;
revoke all on public.rsvp_events from anon, authenticated;
insert into public.rsvp_events values ('bodylanguage-2026-12-17', '2026-12-18 00:00+02') on conflict do nothing;

create or replace function public.rsvp_save(p_event text, p_name text, p_phone text, p_year text, p_major text, p_ref text, p_quiz integer, p_vibe text)
returns json language plpgsql security definer set search_path to 'public' as $function$
declare rid text; ph text; pts int := 0; new_row boolean; total int; refrid text; refn int;
begin
  ph := regexp_replace(coalesce(p_phone,''), '[^0-9+]', '', 'g');
  if p_event is null or length(p_event) > 40 or length(trim(coalesce(p_name,''))) < 2 or length(p_name) > 80
     or length(regexp_replace(ph,'\D','','g')) < 7 or length(ph) > 16 then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  if not exists (select 1 from public.rsvp_events e where e.event_key = p_event and now() < e.closes_at) then
    return json_build_object('ok', false, 'error', 'closed');
  end if;
  if (select count(*) from public.event_rsvps where event_key = p_event) >= 1000 then
    return json_build_object('ok', false, 'error', 'full');
  end if;
  select rel_id::text into rid from public.members where user_id = auth.uid() limit 1;
  insert into public.event_rsvps(event_key, name, phone, year, major, rel_id, user_id, ref, quiz, vibe)
  values (p_event, trim(p_name), ph, left(p_year,30), left(p_major,80), rid, auth.uid(),
          nullif(left(p_ref,20),''), greatest(0, least(3, coalesce(p_quiz,0))), left(p_vibe,30))
  on conflict (event_key, phone) do update set
     quiz = greatest(event_rsvps.quiz, excluded.quiz),
     rel_id = coalesce(event_rsvps.rel_id, excluded.rel_id),
     user_id = coalesce(event_rsvps.user_id, excluded.user_id),
     vibe = coalesce(excluded.vibe, event_rsvps.vibe)
  returning (xmax = 0) into new_row;
  if rid is not null and not exists (select 1 from public.points where rel_id = rid and reason = 'RSVP: ' || p_event) then
    pts := 3 + greatest(0, least(3, coalesce(p_quiz,0)));
    insert into public.points(rel_id, points, reason, source) values (rid, pts, 'RSVP: ' || p_event, 'event');
  end if;
  if new_row and p_ref is not null then
    select rel_id::text into refrid from public.members where rel_id::text = p_ref limit 1;
    if refrid is not null and refrid is distinct from rid then
      select count(*) into refn from public.points where rel_id = refrid and reason = 'Brought a friend: ' || p_event;
      if refn < 5 then
        insert into public.points(rel_id, points, reason, source) values (refrid, 1, 'Brought a friend: ' || p_event, 'event');
      end if;
    end if;
  end if;
  select count(*) into total from public.event_rsvps where event_key = p_event;
  return json_build_object('ok', true, 'member', rid is not null, 'rel_id', rid, 'points', pts, 'total', total, 'new', new_row);
end $function$;

-- H1/H2 + leftovers: internal helpers and unused old game endpoints are no longer callable from the internet
do $$ declare f text; begin
  foreach f in array array[
    'public.next_rel_id()','public.fg_clues_unl_out(public.arcade_runs)','public.fg_unl_out(public.arcade_runs,jsonb)',
    'public.flappy_start()','public.flappy_submit(uuid,integer)','public.u2048_start()','public.u2048_submit(uuid,text)',
    'public.dive_endless_start()','public.dive_endless_answer(uuid,text,boolean)','public.dive_endless_end(uuid)','public.dive_endless_skip(uuid)',
    'public.submit_arcade_score(text,integer)','public.fermi_day_ids_old(date)','public.fg_dive_judge(integer,text,jsonb)',
    'public.fg_dive_log_miss(integer,text)','public.fg_dive_pick_day(date)']
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
revoke all on sequence public.rel_id_seq from anon, authenticated;

-- M4: admin functions need a login (they also check permissions inside)
do $$ declare f text; begin
  foreach f in array array[
    'public.add_team_member(text,text,text,text,text[])','public.change_team_email(text,text)','public.decide_ambassador(uuid,boolean,text)',
    'public.decide_application(uuid,boolean,text)','public.dive_miss_decide(integer,text,integer,text)','public.dive_miss_list()',
    'public.merge_team_duplicate(text,text)','public.promote_member_to_team(text,text,text,text[])','public.remove_team_member(text)',
    'public.set_idea_status(uuid,boolean)','public.set_member_role(text,text)','public.set_team_member(text,text,text,text[])',
    'public.rsvp_admin_list(text)','public.team_archive_list()','public.letters_pending_count()',
    'public.enforce_signup_rules()','public.rel_require_lu_email()','public.submit_daily_game(text,integer)',
    'public.submit_game_result(text,integer,boolean)']
  loop execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
revoke select on public.team_member_list from anon;

-- H3: members who chose "don't list me" stay off public game boards
create or replace function public.arcade_board(p_game text)
returns table(full_name text, photo_path text, rel_id text, best integer)
language sql stable security definer set search_path to 'public' as $$
  select m.full_name::text, m.photo_path::text, m.rel_id::text, a.best
  from public.arcade_scores a join public.members m on m.user_id = a.user_id
  where a.game = p_game and m.listed
  order by a.best desc, a.updated_at asc limit 10; $$;

create or replace function public.daily_game_board(p_game text)
returns table(full_name text, photo_path text, rel_id text, seconds integer)
language sql stable security definer set search_path to 'public' as $$
  select m.full_name::text, m.photo_path::text, m.rel_id::text, p.seconds
  from public.daily_game_plays p join public.members m on m.user_id = p.user_id
  where p.game = p_game and p.day = (now() at time zone 'Asia/Beirut')::date and m.listed
  order by p.seconds asc, p.created_at asc limit 10; $$;

create or replace function public.fermi_day_board()
returns table(full_name text, photo_path text, rel_id text, total integer, played integer, avgx numeric)
language sql stable security definer set search_path to 'public' as $$
  select m.full_name::text, m.photo_path::text, m.rel_id::text, sum(p.pts)::int, count(*)::int, round(avg(p.x), 2)
  from public.fermi_plays p join public.members m on m.user_id = p.user_id
  where p.day = public.fermi_today_date() and m.listed
  group by m.full_name, m.photo_path, m.rel_id, p.user_id
  having count(*) = 3
  order by avg(p.x) asc, max(p.created_at) asc limit 10 $$;

create or replace function public.games_month_board()
returns table(full_name text, photo_path text, rel_id text, solved integer)
language sql stable security definer set search_path to 'public' as $$
  select m.full_name::text, m.photo_path::text, m.rel_id::text, count(*)::int
  from public.daily_game_plays p join public.members m on m.user_id = p.user_id
  where p.day >= date_trunc('month', now() at time zone 'Asia/Beirut')::date and m.listed
  group by m.full_name, m.photo_path, m.rel_id
  order by count(*) desc, min(p.created_at) asc limit 25; $$;

create or replace function public.games_total_board()
returns table(full_name text, photo_path text, rel_id text, solved integer)
language sql stable security definer set search_path to 'public' as $$
  select m.full_name::text, m.photo_path::text, m.rel_id::text, count(*)::int
  from public.daily_game_plays p join public.members m on m.user_id = p.user_id
  where m.listed
  group by m.full_name, m.photo_path, m.rel_id
  order by count(*) desc, min(p.created_at) asc limit 25; $$;

-- H4: the public startup ideas list works for visitors again (view only shows published ideas)
alter view public.ideas_public set (security_invoker = false);
revoke all on public.ideas_public from anon, authenticated;
grant select on public.ideas_public to anon, authenticated;

-- M2: nobody can list every uploaded file; public links keep working
drop policy if exists avatars_read on storage.objects;
drop policy if exists media_read on storage.objects;
create policy avatars_read_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_perm('members')));
create policy media_read_staff on storage.objects for select to authenticated
  using (bucket_id = 'media' and (public.has_perm('content') or public.has_perm('events') or public.has_perm('announcements') or public.has_perm('honors') or public.has_perm('team')));

-- M6: the http extension can't be used through the API
do $$ declare f oid; begin
  for f in select p.oid from pg_proc p join pg_depend d on d.objid=p.oid and d.deptype='e' join pg_extension e on e.oid=d.refobjid and e.extname='http'
  loop execute format('revoke execute on function %s from public, anon, authenticated', f::regprocedure); end loop;
end $$;

-- L4: views can't be written to
revoke insert, update, delete, truncate, references, trigger on public.public_board, public.public_profiles, public.leaderboard_all, public.leaderboard_month, public.games_today, public.games_totals, public.honors_public, public.ideas_public, public.team_member_list from anon, authenticated;
