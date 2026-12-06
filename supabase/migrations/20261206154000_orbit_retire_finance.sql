-- Retire the finance pairing and rename the entrepreneur seeking label.
-- Existing attendance arrays stay stored. Reads, matching, and new submissions ignore finance.
-- entrepreneurial-experience keeps its id so current selections and matches remain valid.

create or replace function public.taxonomy_ids()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array[
    'software-development', 'ai-machine-learning', 'data-science', 'cloud-devops', 'cybersecurity', 'hardware-robotics', 'scientific-research',
    'ui-ux-design', 'graphic-design', 'product-design', 'content-creation', 'photography-videography',
    'product-management', 'marketing-growth', 'sales-development', 'legal',
    'investment-funding', 'startup-investment-opportunities', 'entrepreneurial-experience', 'co-founding-collaboration',
    'job-opportunities', 'professional-talent', 'mentorship', 'freelance-services', 'freelance-opportunities'
  ]::text[]
$$;

create or replace function public.normalize_topics(ids text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce((
    select array_agg(topic.id order by topic.ord)
    from (
      select id, min(ord) as ord
      from unnest(array_replace(
        array_replace(ids, 'co-founding', 'co-founding-collaboration'),
        'project-collaboration', 'co-founding-collaboration'
      )) with ordinality as input(id, ord)
      where id is distinct from 'mentees'
        and id is distinct from 'finance'
      group by id
    ) topic
  ), '{}'::text[])
$$;

create or replace function public.taxonomy_catalog()
returns table (id text, rank integer, offering text, seeking text)
language sql
immutable
set search_path = public
as $$
  select * from (values
    ('software-development', 1, 'Software development', 'Software developers'),
    ('ai-machine-learning', 2, 'AI & machine learning', 'AI & ML specialists'),
    ('data-science', 3, 'Data science', 'Data specialists'),
    ('cloud-devops', 4, 'Cloud & DevOps', 'Cloud & DevOps specialists'),
    ('cybersecurity', 5, 'Cybersecurity', 'Cybersecurity specialists'),
    ('hardware-robotics', 6, 'Hardware & robotics', 'Hardware & robotics engineers'),
    ('scientific-research', 7, 'Research', 'Researchers'),
    ('ui-ux-design', 8, 'UI/UX design', 'UI/UX designers'),
    ('graphic-design', 9, 'Graphic design', 'Graphic designers'),
    ('product-design', 10, 'Product design', 'Product designers'),
    ('content-creation', 11, 'Content creation', 'Content creators'),
    ('photography-videography', 12, 'Photography & videography', 'Photographers & videographers'),
    ('product-management', 13, 'Product management', 'Product managers'),
    ('marketing-growth', 14, 'Marketing & growth', 'Marketing specialists'),
    ('sales-development', 15, 'Sales & business development', 'Sales specialists'),
    ('legal', 17, 'Legal', 'Legal professionals'),
    ('investment-funding', 18, 'Investment & funding', 'Investors & funding'),
    ('startup-investment-opportunities', 19, 'Startup investment opportunities', 'Startups to invest in'),
    ('entrepreneurial-experience', 20, 'Entrepreneurial experience', 'Entrepreneurs'),
    ('co-founding-collaboration', 21, 'Co-founding & collaboration', 'Co-founders & collaborators'),
    ('job-opportunities', 22, 'Job opportunities', 'Job opportunities'),
    ('professional-talent', 23, 'Professional talent', 'Talent to hire'),
    ('mentorship', 24, 'Mentorship', 'A mentor'),
    ('freelance-services', 25, 'Freelance services', 'Freelancers'),
    ('freelance-opportunities', 26, 'Freelance opportunities', 'Freelance work')
  ) as catalog(id, rank, offering, seeking)
$$;

create or replace function public.canonical_topics(p_ids text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce((
    select array_agg(catalog.id order by catalog.rank)
    from (
      select distinct case
        when input.id in ('co-founding', 'project-collaboration') then 'co-founding-collaboration'
        else input.id
      end as id
      from unnest(coalesce(p_ids, '{}'::text[])) as input(id)
      where input.id is distinct from 'mentees'
        and input.id is distinct from 'finance'
    ) mapped
    join public.taxonomy_catalog() catalog on catalog.id = mapped.id
  ), '{}'::text[])
$$;

-- Recommendations whose stored reason depends on the removed topic are no longer shown.
-- Attendance rows are not rewritten.
update public.recommendations
set active = false, updated_at = now()
where active
  and (offering_topic = 'finance' or seeking_topic = 'finance');

update public.orbit_messages message
set body = replace(message.body, 'Experienced entrepreneurs', 'Entrepreneurs')
where message.body like '%Experienced entrepreneurs%'
  and (
    exists (
      select 1 from public.recommendations recommendation
      where recommendation.id = message.recommendation_id
        and (
          recommendation.offering_topic = 'entrepreneurial-experience'
          or recommendation.seeking_topic = 'entrepreneurial-experience'
        )
    )
    or exists (
      select 1 from public.introduction_requests intro
      where intro.id = message.introduction_id
        and (
          intro.offering_topic = 'entrepreneurial-experience'
          or intro.seeking_topic = 'entrepreneurial-experience'
        )
    )
  );

update public.introduction_requests
set reason = replace(reason, 'Experienced entrepreneurs', 'Entrepreneurs')
where reason like '%Experienced entrepreneurs%'
  and (
    offering_topic = 'entrepreneurial-experience'
    or seeking_topic = 'entrepreneurial-experience'
  );
