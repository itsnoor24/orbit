-- Recommendation copy introduces someone as "a builder" or "an explorer",
-- rather than "the Builder". Existing notes are rewritten from the same function.
create or replace function public.character_phrase(p_archetype text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_archetype
    when 'builder' then 'a builder'
    when 'artist' then 'an artist'
    when 'explorer' then 'an explorer'
    when 'connector' then 'a connector'
    else null
  end
$$;

update public.orbit_messages message
set body = refreshed.body
from public.recommendations recommendation
join lateral (
  select public.recommendation_body(
    recommendation.kind,
    recommendation.subject_name,
    recommendation.subject_archetype,
    recommendation.counterpart_name,
    recommendation.offering_topic,
    recommendation.seeking_topic
  ) as body
) refreshed on true
where message.recommendation_id = recommendation.id
  and message.kind = 'recommendation'
  and refreshed.body is not null
  and message.body is distinct from refreshed.body;
