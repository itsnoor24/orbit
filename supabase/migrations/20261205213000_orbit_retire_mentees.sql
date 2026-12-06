create or replace function public.taxonomy_ids()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array[
    'software-development', 'ai-machine-learning', 'data-science', 'cloud-devops', 'cybersecurity', 'hardware-robotics', 'scientific-research',
    'ui-ux-design', 'graphic-design', 'product-design', 'content-creation', 'photography-videography',
    'product-management', 'marketing-growth', 'sales-development', 'finance', 'legal',
    'investment-funding', 'startup-investment-opportunities', 'entrepreneurial-experience', 'co-founding-collaboration',
    'job-opportunities', 'professional-talent', 'mentorship', 'freelance-services', 'freelance-opportunities'
  ]::text[]
$$;

-- Ignore the retired ID in older submissions before join_event validates the remaining topics.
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
      group by id
    ) topic
  ), '{}'::text[])
$$;
