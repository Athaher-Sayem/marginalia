-- Marginalia schema
-- Keyword-only RAG over two machine learning PDFs.
-- All application access is server-side with the project's Postgres role;
-- Row Level Security is enabled with no policies so the public API roles see nothing.

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Sources and retrievable sections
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
  search      tsvector generated always as (
                to_tsvector('english', heading || ' ' || content)
              ) stored,
  unique (document_id, position)
);

create index if not exists chunks_search_idx on chunks using gin (search);
create index if not exists chunks_content_trgm_idx on chunks using gin (content gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Pre-generated answer cache (200 fixed entries: canonical + paraphrases)
-- ---------------------------------------------------------------------------

create table if not exists qa_cache (
  id           bigserial primary key,
  canonical_id bigint references qa_cache(id) on delete cascade,
  code         text unique,
  question     text not null,
  question_norm text not null unique,
  question_tsv tsvector generated always as (
                 to_tsvector('english', question_norm)
               ) stored,
  stems      text[] generated always as (
                 tsvector_to_array(to_tsvector('english', question_norm))
               ) stored,
  answer       text not null,
  citations    jsonb not null default '[]'::jsonb,
  is_canonical boolean not null default true,
  created_at   timestamptz not null default now()
);

create index if not exists qa_cache_trgm_idx on qa_cache using gin (question_norm gin_trgm_ops);
create index if not exists qa_cache_tsv_idx on qa_cache using gin (question_tsv);

-- Migration for projects created before the stems column existed.
alter table qa_cache add column if not exists stems text[] generated always as (
  tsvector_to_array(to_tsvector('english', question_norm))
) stored;

create index if not exists qa_cache_stems_idx on qa_cache using gin (stems);

-- ---------------------------------------------------------------------------
-- Operational tables
-- ---------------------------------------------------------------------------

create table if not exists queries (
  id          bigserial primary key,
  question    text not null,
  route       text not null,
  cache_score real,
  chunks_used int not null default 0,
  tokens_in   int not null default 0,
  tokens_out  int not null default 0,
  latency_ms  int not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists queries_created_idx on queries (created_at desc);

create table if not exists rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        int not null
);

-- ---------------------------------------------------------------------------
-- Helper: keep "supervised" questions away from "unsupervised" answers
-- (trigram similarity alone cannot see the negation prefix).
-- ---------------------------------------------------------------------------

create or replace function polarity_ok(q text, c text)
returns boolean
language sql
immutable
as $$
  select
    -- Only reject when the question names one family and the answer names the other.
    not (
      (q ~ '\munsupervised\M' and not (q ~ '\msupervised\M')
        and c ~ '\msupervised\M' and not (c ~ '\munsupervised\M'))
      or
      (q ~ '\msupervised\M' and not (q ~ '\munsupervised\M')
        and c ~ '\munsupervised\M' and not (c ~ '\msupervised\M'))
    )
    and not (
      (q ~ '\madvantages?\M' and not (q ~ '\mdisadvantages?\M')
        and c ~ '\mdisadvantages?\M')
      or
      (q ~ '\mdisadvantages?\M' and not (q ~ '\madvantages?\M')
        and c ~ '\madvantages?\M')
    );
$$;

-- ---------------------------------------------------------------------------
-- Cache lookup
-- score = 40% trigram similarity + 45% query-stem coverage + 15% precision
-- Stem coverage stops filler words ("meaning", "machine learning") from
-- diluting an otherwise exact match.
-- ---------------------------------------------------------------------------

create or replace function stem_list(words text[])
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct lexeme), '{}'::text[])
  from unnest(words) as w
  cross join lateral unnest(tsvector_to_array(to_tsvector('english', w))) as lexeme;
$$;

drop function if exists match_cache(text, text, double precision);

create or replace function match_cache(
  q_norm  text,
  q_raw   text,
  q_terms text[],
  min_score double precision default 0.52
)
returns table (
  id bigint,
  question text,
  answer text,
  citations jsonb,
  is_canonical boolean,
  score double precision
)
language sql
stable
as $$
  with q as (
    select stem_list(q_terms) as stems
  ),
  scored as (
    select
      c.id,
      c.question,
      c.answer,
      c.citations,
      c.is_canonical,
      similarity(c.question_norm, q_norm)::double precision as sim,
      (
        select count(*)::double precision
        from (
          select unnest(q.stems)
          intersect
          select unnest(c.stems)
        ) as matched
      ) as overlap,
      cardinality(q.stems) as query_stems,
      cardinality(c.stems) as cached_stems
    from qa_cache c, q
    where polarity_ok(q_norm, c.question_norm)
      and c.stems && q.stems
  )
  select
    id,
    question,
    answer,
    citations,
    is_canonical,
    (
      0.40 * sim
      + 0.45 * (overlap / greatest(query_stems, 1)::double precision)
      + 0.15 * (overlap / greatest(cached_stems, 1)::double precision)
    )::double precision as score
  from scored
  where (
      0.40 * sim
      + 0.45 * (overlap / greatest(query_stems, 1)::double precision)
      + 0.15 * (overlap / greatest(cached_stems, 1)::double precision)
    ) >= min_score
  order by score desc, is_canonical desc, id asc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Section retrieval (full-text rank)
-- ---------------------------------------------------------------------------

create or replace function search_chunks(q text, k int default 5)
returns table (
  id int,
  document_slug text,
  document_title text,
  heading text,
  page_start int,
  page_end int,
  content text,
  rank real
)
language sql
stable
as $$
  select
    c.id,
    d.slug,
    d.title,
    c.heading,
    c.page_start,
    c.page_end,
    c.content,
    ts_rank_cd(c.search, plainto_tsquery('english', q)) as rank
  from chunks c
  join documents d on d.id = c.document_id
  where c.search @@ plainto_tsquery('english', q)
  order by rank desc, c.id asc
  limit k;
$$;

-- Any-term fallback: ranks sections that contain at least one significant
-- query word, used when the AND search returns nothing.
create or replace function search_chunks_any(terms text[], k int default 6)
returns table (
  id int,
  document_slug text,
  document_title text,
  heading text,
  page_start int,
  page_end int,
  content text,
  rank real
)
language sql
stable
as $$
  with q as (
    select
      case
        when cardinality(terms) = 0 then null
        else stem_list(terms)
      end as stems
  ),
  scored as (
    select
      c.id,
      d.slug as document_slug,
      d.title as document_title,
      c.heading,
      c.page_start,
      c.page_end,
      c.content,
      ts_rank_cd(
        c.search,
        to_tsquery('english', array_to_string(q.stems, ' | '))
      ) as rank,
      (
        select count(*)
        from unnest(q.stems) as stem
        where c.search @@ to_tsquery('english', stem)
      ) as hits,
      cardinality(q.stems) as total
    from chunks c
    join documents d on d.id = c.document_id
    cross join q
    where q.stems is not null
  )
  select id, document_slug, document_title, heading, page_start, page_end, content, rank
  from scored
  where rank > 0
    and hits >= least(2, total)
  order by rank desc, id asc
  limit k;
$$;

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

-- One round trip for both limits (matters on a distant database).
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
alter table qa_cache   enable row level security;
alter table queries    enable row level security;
alter table rate_limits enable row level security;

revoke all on documents, chunks, qa_cache, queries, rate_limits from anon, authenticated;
revoke all on sequence qa_cache_id_seq, queries_id_seq from anon, authenticated;
