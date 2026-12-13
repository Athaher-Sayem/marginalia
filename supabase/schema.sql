-- Marginalia — full-context structured RAG
-- 2 PDFs, 16 sections, Qwen3 embeddings, DeepSeek structured answers.
-- No answer cache. All application access is server-side with the project role.

create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------

create table if not exists documents (
  id         serial primary key,
  slug       text not null unique,
  title      text not null,
  page_count int  not null,
  created_at timestamptz not null default now()
);

create table if not exists chunks (
  id          serial primary key,
  document_id int  not null references documents(id) on delete cascade,
  position    int  not null,
  heading     text not null,
  page_start  int  not null,
  page_end    int  not null,
  content     text not null,
  words       int  not null default 0,
  tokens      int  not null default 0,
  embedding   vector(4096),
  search      tsvector generated always as (
                to_tsvector('english', heading || ' ' || content)
              ) stored,
  unique (document_id, position)
);

alter table chunks add column if not exists embedding vector(4096);

comment on column chunks.embedding is
  'Qwen3-Embedding-8B at 4096 dimensions. Exact cosine scan; pgvector HNSW indexes cap at 2000 dimensions and 16 rows need no index.';

create index if not exists chunks_search_idx on chunks using gin (search);
create index if not exists chunks_content_trgm_idx on chunks using gin (content gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Operational tables
-- ---------------------------------------------------------------------------

create table if not exists queries (
  id               bigserial primary key,
  question         text not null,
  route            text not null,
  scope_score      real,
  sections_used    int not null default 0,
  tokens_in        int not null default 0,
  tokens_out       int not null default 0,
  embedding_tokens int not null default 0,
  latency_ms       int not null default 0,
  created_at       timestamptz not null default now()
);

alter table queries add column if not exists scope_score real;
alter table queries add column if not exists sections_used int not null default 0;
alter table queries add column if not exists embedding_tokens int not null default 0;
alter table queries drop column if exists cache_score;
alter table queries drop column if exists chunks_used;

create index if not exists queries_created_idx on queries (created_at desc);

create table if not exists rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        int not null
);

-- ---------------------------------------------------------------------------
-- Remove the previous cache-first architecture
-- ---------------------------------------------------------------------------

drop table if exists qa_cache cascade;
drop function if exists match_cache(text, text, text[], double precision);
drop function if exists search_chunks(text, integer);
drop function if exists search_chunks_any(text[], integer);
drop function if exists stem_list(text[]);
drop function if exists polarity_ok(text, text);

-- ---------------------------------------------------------------------------
-- Atomic rate limiting (per visitor and global daily)
-- ---------------------------------------------------------------------------

create or replace function consume_rate(
  k text,
  lim int,
  window_seconds int
)
returns table (allowed boolean, used int, reset_at timestamptz)
language plpgsql
as $$
declare
  v_count int;
  v_start timestamptz;
begin
  insert into rate_limits as rl (key, window_start, count)
  values (k, now(), 1)
  on conflict (key) do update
    set count = case
          when rl.window_start < now() - make_interval(secs => window_seconds) then 1
          else rl.count + 1
        end,
        window_start = case
          when rl.window_start < now() - make_interval(secs => window_seconds) then now()
          else rl.window_start
        end
  returning rl.count, rl.window_start into v_count, v_start;

  return query
    select v_count <= lim,
           v_count,
           v_start + make_interval(secs => window_seconds);
end;
$$;

create or replace function consume_limits(
  visitor_key text,
  visitor_limit int,
  visitor_window_seconds int,
  global_limit int,
  global_window_seconds int
)
returns table (scope text, allowed boolean, used int, reset_at timestamptz)
language plpgsql
as $$
declare
  g record;
  v record;
begin
  select * into g
  from consume_rate('global:answers', global_limit, global_window_seconds);

  if not g.allowed then
    return query select 'global'::text, g.allowed, g.used, g.reset_at;
    return;
  end if;

  select * into v
  from consume_rate(visitor_key, visitor_limit, visitor_window_seconds);

  return query
    select 'global'::text, g.allowed, g.used, g.reset_at
    union all
    select 'visitor'::text, v.allowed, v.used, v.reset_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lock down public API roles (the app connects as the project owner)
-- ---------------------------------------------------------------------------

alter table documents  enable row level security;
alter table chunks     enable row level security;
alter table queries    enable row level security;
alter table rate_limits enable row level security;

revoke all on documents, chunks, queries, rate_limits from anon, authenticated;
revoke all on sequence documents_id_seq, chunks_id_seq, queries_id_seq from anon, authenticated;
