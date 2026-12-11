-- WearAbout: comments on friends' looks.
-- Safe to run more than once. Run in Supabase > SQL Editor > New query > paste > Run.

create table if not exists public.comments (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists comments_post on public.comments (post_id, created_at);
alter table public.comments enable row level security;

-- Who sees a comment: anyone who can see the post sees the poster's own comments and their own;
-- the poster sees every comment on their post; everyone else also sees comments from their own mutual friends.
-- (So you never see a comment from a stranger, only from people you know.)
drop policy if exists "see comments" on public.comments;
create policy "see comments" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id
                 and (comments.user_id = auth.uid() or comments.user_id = p.user_id or p.user_id = auth.uid()
                      or public.is_mutual(auth.uid(), comments.user_id))));

-- Comment: only as yourself, on a post you can see, and not if either of you has blocked the other.
drop policy if exists "add a comment" on public.comments;
create policy "add a comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = post_id
              and not public.is_blocked(auth.uid(), p.user_id)));

-- Delete: your own comments, and any comment on your own post.
drop policy if exists "remove a comment" on public.comments;
create policy "remove a comment" on public.comments for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.posts p where p.id = post_id and p.user_id = auth.uid()));

-- Reports can point at a single comment, so a moderator can remove just that comment.
alter table public.reports add column if not exists comment_id bigint references public.comments on delete set null;

-- Tell the poster when a friend comments (at most once per friend per day; follows their "Friend posts" switch).
drop trigger if exists notify_new_comment on public.comments;
create trigger notify_new_comment after insert on public.comments
  for each row execute function public.wa_notify();
