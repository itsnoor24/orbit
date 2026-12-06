-- Demo population for hackai-2026: four full groups (4 seats each) per character type.
-- Every demo person is an auth user tagged raw_app_meta_data.orbit_demo = true.
-- Re-runnable: ids are derived from the seed key, so rerunning updates instead of duplicating.
-- Also removes every non-demo attendee from hackai-2026 so only demo people stand in the world.
-- Their profiles and accounts stay; they can re-enter by picking a character again.
-- Cleanup: delete from auth.users where raw_app_meta_data ->> 'orbit_demo' = 'true';
--   (profiles and attendance cascade).

begin;

create temp table demo_people (
  key text, full_name text, occupation text, bio text,
  archetype text, slot integer, offering text[], seeking text[]
) on commit drop;

insert into demo_people values
-- Explorers (telescopes). Badr sits at the first telescope.
('badr-abbas', 'Badr Abbas', 'Chemical Engineering Student @ UofT', 'Chemical engineering student at the University of Toronto, curious about process design, energy, and where engineering meets software.', 'explorer', 37, '{scientific-research,hardware-robotics}', '{mentorship,job-opportunities}'),
('ex-02', 'Maya Chen', 'CS Student @ Waterloo', 'Third-year CS student looking for a summer internship in ML infrastructure.', 'explorer', 38, '{software-development,data-science}', '{job-opportunities,mentorship}'),
('ex-03', 'Liam O''Connor', 'Mechatronics Student @ McMaster', 'Building a robotic arm in my dorm. Looking for people who have shipped hardware.', 'explorer', 39, '{hardware-robotics}', '{mentorship,co-founding-collaboration}'),
('ex-04', 'Aisha Rahman', 'Biomedical Researcher @ SickKids', 'Researching pediatric diagnostics and curious how AI can speed up lab work.', 'explorer', 40, '{scientific-research}', '{ai-machine-learning,co-founding-collaboration}'),
('ex-05', 'Diego Morales', 'Data Science Student @ UBC', 'Kaggle addict exploring how to turn notebooks into real products.', 'explorer', 41, '{data-science}', '{freelance-opportunities,mentorship}'),
('ex-06', 'Hannah Kim', 'Physics PhD Candidate @ UofT', 'Quantum optics by day, curious about startups by night.', 'explorer', 42, '{scientific-research}', '{entrepreneurial-experience,job-opportunities}'),
('ex-07', 'Omar Haddad', 'Software Engineering Student @ TMU', 'First hackathon! Here to learn and meet people building cool things.', 'explorer', 43, '{software-development}', '{mentorship,co-founding-collaboration}'),
('ex-08', 'Sofia Rossi', 'Cognitive Science Student @ McGill', 'Interested in how people learn and how products can teach better.', 'explorer', 44, '{scientific-research,content-creation}', '{job-opportunities,mentorship}'),
('ex-09', 'Ethan Brooks', 'Aerospace Engineering Student @ Carleton', 'Rocketry team lead exploring drones and autonomy.', 'explorer', 45, '{hardware-robotics}', '{professional-talent,mentorship}'),
('ex-10', 'Priya Nair', 'Climate Research Analyst', 'Modelling carbon capture economics. Looking for builders who care about climate.', 'explorer', 46, '{data-science,scientific-research}', '{co-founding-collaboration,investment-funding}'),
('ex-11', 'Noah Fischer', 'Math Student @ Waterloo', 'Pure math nerd getting into cryptography and security.', 'explorer', 47, '{scientific-research}', '{cybersecurity,job-opportunities}'),
('ex-12', 'Zara Ahmed', 'Design Student @ OCAD', 'Exploring the line between art and interfaces.', 'explorer', 48, '{graphic-design}', '{mentorship,freelance-opportunities}'),
('ex-13', 'Lucas Martin', 'Bootcamp Grad, Career Switcher', 'Ex-chef turned web developer. Hungry for my first dev role.', 'explorer', 49, '{software-development}', '{job-opportunities,mentorship}'),
('ex-14', 'Mei Tanaka', 'Neuroscience Researcher', 'Brain-computer interfaces and signal processing.', 'explorer', 50, '{scientific-research,data-science}', '{hardware-robotics,co-founding-collaboration}'),
('ex-15', 'Arjun Patel', 'Electrical Engineering Student @ UofT', 'Working on low-power sensors for smart agriculture.', 'explorer', 51, '{hardware-robotics}', '{investment-funding,mentorship}'),
('ex-16', 'Chloe Dubois', 'Economics Student @ Queen''s', 'Curious about fintech and venture. Learning to code on the side.', 'explorer', 52, '{marketing-growth}', '{entrepreneurial-experience,job-opportunities}'),
-- Builders (workbenches)
('bu-01', 'Alex Novak', 'Senior Software Engineer @ Shopify', 'Ten years of backend and payments. Happy to review your architecture.', 'builder', 37, '{software-development,cloud-devops,mentorship}', '{co-founding-collaboration}'),
('bu-02', 'Jordan Lee', 'ML Engineer @ Cohere', 'Training and serving LLMs. Ask me about evals.', 'builder', 38, '{ai-machine-learning,mentorship}', '{product-design,co-founding-collaboration}'),
('bu-03', 'Fatima Zahra', 'Full-Stack Developer', 'Freelance React and Node dev who ships MVPs fast.', 'builder', 39, '{software-development,freelance-services}', '{freelance-opportunities,ui-ux-design}'),
('bu-04', 'Ben Carter', 'Robotics Engineer @ Clearpath', 'Autonomous ground robots and ROS.', 'builder', 40, '{hardware-robotics,software-development}', '{professional-talent,investment-funding}'),
('bu-05', 'Nina Petrova', 'Security Engineer', 'Pentester turned defender. I break things so you do not have to.', 'builder', 41, '{cybersecurity}', '{co-founding-collaboration,freelance-opportunities}'),
('bu-06', 'Kenji Watanabe', 'DevOps Lead @ Wealthsimple', 'Kubernetes, Terraform, and keeping pagers quiet.', 'builder', 42, '{cloud-devops,mentorship}', '{professional-talent}'),
('bu-07', 'Grace Mensah', 'Data Engineer @ RBC', 'Pipelines, warehouses, and making data trustworthy.', 'builder', 43, '{data-science,software-development}', '{entrepreneurial-experience,mentorship}'),
('bu-08', 'Ravi Shankar', 'Founding Engineer, Stealth AI', 'Building agents for supply chains. Hiring soon.', 'builder', 44, '{ai-machine-learning,job-opportunities}', '{professional-talent,investment-funding}'),
('bu-09', 'Tom Becker', 'iOS Developer', 'Swift and SwiftUI. Shipped twelve apps to the App Store.', 'builder', 45, '{software-development,freelance-services}', '{ui-ux-design,co-founding-collaboration}'),
('bu-10', 'Leila Haddad', 'Computer Vision Engineer', 'Medical imaging models that doctors actually trust.', 'builder', 46, '{ai-machine-learning,data-science}', '{scientific-research,investment-funding}'),
('bu-11', 'Marcus Johnson', 'Hardware Engineer @ Tesla', 'Battery management systems and embedded firmware.', 'builder', 47, '{hardware-robotics,mentorship}', '{co-founding-collaboration}'),
('bu-12', 'Ana Silva', 'Backend Engineer @ Wattpad', 'Go, Postgres, and scaling to millions of readers.', 'builder', 48, '{software-development,cloud-devops}', '{product-management,job-opportunities}'),
('bu-13', 'Daniel Cohen', 'CTO @ LedgerLoop', 'Second-time CTO building open banking infrastructure.', 'builder', 49, '{software-development,entrepreneurial-experience,job-opportunities}', '{professional-talent,investment-funding}'),
('bu-14', 'Sara Lindqvist', 'AI Research Engineer', 'Small models, big results. Working on on-device inference.', 'builder', 50, '{ai-machine-learning,scientific-research}', '{co-founding-collaboration,product-management}'),
('bu-15', 'Kwame Asante', 'Blockchain Developer', 'Smart contracts and security audits.', 'builder', 51, '{software-development,cybersecurity}', '{freelance-opportunities,marketing-growth}'),
('bu-16', 'Julia Novak', 'Platform Engineer @ Google', 'Developer tooling and internal platforms.', 'builder', 52, '{cloud-devops,software-development}', '{mentorship,entrepreneurial-experience}'),
-- Artists (easels)
('ar-01', 'Camille Laurent', 'Product Designer @ Figma', 'Design systems and delightful micro-interactions.', 'artist', 37, '{product-design,ui-ux-design,mentorship}', '{software-development}'),
('ar-02', 'Jamal Wright', 'Brand Designer', 'Logos and identities for early-stage startups.', 'artist', 38, '{graphic-design,freelance-services}', '{freelance-opportunities}'),
('ar-03', 'Elena Vargas', 'UX Researcher @ Microsoft', 'Turning interviews into insight.', 'artist', 39, '{ui-ux-design}', '{product-management,co-founding-collaboration}'),
('ar-04', 'Tyler Nguyen', 'Content Creator, 200K on YouTube', 'Tech explainers and startup stories.', 'artist', 40, '{content-creation,marketing-growth}', '{entrepreneurial-experience,software-development}'),
('ar-05', 'Sana Malik', 'Photographer & Videographer', 'Event and product shoots. Happy to film your launch.', 'artist', 41, '{photography-videography,freelance-services}', '{freelance-opportunities}'),
('ar-06', 'Oscar Lindgren', 'Motion Designer', 'After Effects and Rive animations for apps.', 'artist', 42, '{graphic-design,content-creation}', '{freelance-opportunities,co-founding-collaboration}'),
('ar-07', 'Ruby Thompson', 'Senior UI Designer @ Spotify', 'Interfaces with personality.', 'artist', 43, '{ui-ux-design,product-design}', '{mentorship,job-opportunities}'),
('ar-08', 'Mateo Fernandez', '3D Artist', 'Blender, low-poly worlds, and stylized characters.', 'artist', 44, '{graphic-design}', '{software-development,freelance-opportunities}'),
('ar-09', 'Aaliyah Davis', 'Creative Director', 'Building brands for consumer apps for eight years.', 'artist', 45, '{graphic-design,marketing-growth,mentorship}', '{entrepreneurial-experience}'),
('ar-10', 'Felix Wagner', 'Illustrator', 'Editorial illustration and children''s books.', 'artist', 46, '{graphic-design,freelance-services}', '{content-creation,freelance-opportunities}'),
('ar-11', 'Ines Moreau', 'Product Designer @ Ada', 'Conversational AI design.', 'artist', 47, '{product-design,ui-ux-design}', '{ai-machine-learning,co-founding-collaboration}'),
('ar-12', 'Kofi Boateng', 'Documentary Filmmaker', 'Stories about founders in emerging markets.', 'artist', 48, '{photography-videography,content-creation}', '{investment-funding,entrepreneurial-experience}'),
('ar-13', 'Hana Yoshida', 'UX Designer', 'Accessibility-first design for health apps.', 'artist', 49, '{ui-ux-design}', '{job-opportunities,mentorship}'),
('ar-14', 'Gabriel Santos', 'TikTok Creator & Strategist', 'Short-form growth for consumer startups.', 'artist', 50, '{content-creation,marketing-growth}', '{freelance-opportunities}'),
('ar-15', 'Mila Kowalski', 'Design Lead @ Shopify', 'Commerce design and growing design teams.', 'artist', 51, '{product-design,mentorship,professional-talent}', '{ui-ux-design}'),
('ar-16', 'Andre Baptiste', 'Podcast Host', 'Interviewing builders every week.', 'artist', 52, '{content-creation}', '{entrepreneurial-experience,software-development}'),
-- Connectors (campfires)
('co-01', 'Rachel Goldberg', 'Partner @ Inovia Capital', 'Seed and Series A in AI and fintech.', 'connector', 37, '{investment-funding,mentorship}', '{startup-investment-opportunities}'),
('co-02', 'David Osei', 'Founder & CEO @ Kinfolk', 'Second-time founder. Exited my first company in 2023.', 'connector', 38, '{entrepreneurial-experience,mentorship}', '{software-development,professional-talent}'),
('co-03', 'Sophie Tremblay', 'Product Manager @ Shopify', 'Shipping merchant tools used by millions.', 'connector', 39, '{product-management,job-opportunities}', '{ui-ux-design,professional-talent}'),
('co-04', 'Michael Chen', 'Angel Investor', 'Writing first cheques into student founders.', 'connector', 40, '{investment-funding,entrepreneurial-experience}', '{startup-investment-opportunities}'),
('co-05', 'Laura Bianchi', 'Head of Growth @ Clearco', 'Zero to one growth playbooks.', 'connector', 41, '{marketing-growth,mentorship}', '{co-founding-collaboration}'),
('co-06', 'Ahmed Siddiqui', 'Technical Recruiter @ Microsoft', 'Hiring new grads and interns across Canada.', 'connector', 42, '{job-opportunities}', '{professional-talent}'),
('co-07', 'Natalie Ross', 'Startup Lawyer', 'Incorporation, equity, and term sheets for founders.', 'connector', 43, '{legal,freelance-services}', '{entrepreneurial-experience}'),
('co-08', 'Chris Adeyemi', 'Sales Lead @ Ramp', 'B2B sales from first customer to enterprise.', 'connector', 44, '{sales-development,mentorship}', '{co-founding-collaboration}'),
('co-09', 'Emma Johansson', 'Program Director @ CDL', 'Running the Creative Destruction Lab AI stream.', 'connector', 45, '{mentorship,startup-investment-opportunities}', '{entrepreneurial-experience}'),
('co-10', 'Raj Malhotra', 'Founder @ Stealth Health', 'Looking for a technical co-founder in health AI.', 'connector', 46, '{entrepreneurial-experience,product-management}', '{co-founding-collaboration,ai-machine-learning}'),
('co-11', 'Victoria Hughes', 'VC Associate @ Golden Ventures', 'Sourcing pre-seed deals in developer tools.', 'connector', 47, '{investment-funding}', '{startup-investment-opportunities}'),
('co-12', 'Kevin Tran', 'Community Lead @ Hack the North', 'Connecting hackers with sponsors and mentors.', 'connector', 48, '{job-opportunities,mentorship}', '{professional-talent}'),
('co-13', 'Amara Obi', 'Marketing Manager @ Hootsuite', 'Social strategy and brand launches.', 'connector', 49, '{marketing-growth,freelance-opportunities}', '{content-creation,graphic-design}'),
('co-14', 'Patrick Murphy', 'Founder @ BuildCo', 'Construction tech. Hiring engineers now.', 'connector', 50, '{job-opportunities,entrepreneurial-experience}', '{software-development,professional-talent}'),
('co-15', 'Lucia Romero', 'Group PM @ Wealthsimple', 'Product strategy and mentoring new PMs.', 'connector', 51, '{product-management,mentorship}', '{ui-ux-design}'),
('co-16', 'Tariq Hussain', 'BD Lead @ Cohere', 'Enterprise partnerships for AI products.', 'connector', 52, '{sales-development,job-opportunities}', '{ai-machine-learning}');


do $$
declare
  v_event uuid := (select id from public.events where slug = 'hackai-2026');
  v_demo uuid[];
  p record;
  v_id uuid;
begin
  if v_event is null then
    raise exception 'hackai-2026 not found';
  end if;

  -- Clear the event so seats 37-56 are free for every character type.
  update public.recommendations set active = false, updated_at = now()
  where event_id = v_event and active;
  delete from public.event_attendees where event_id = v_event;

  for p in select * from demo_people loop
    v_id := md5('orbit-demo:' || p.key)::uuid;

    insert into auth.users (id, instance_id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true,
            jsonb_build_object('orbit_demo', true), '{}'::jsonb, now(), now())
    on conflict (id) do nothing;

    insert into public.profiles (id, full_name, occupation, bio, linkedin_url)
    values (v_id, p.full_name, p.occupation, p.bio, 'https://www.linkedin.com/in/badr-abbas/')
    on conflict (id) do update
      set full_name = excluded.full_name, occupation = excluded.occupation,
          bio = excluded.bio, linkedin_url = excluded.linkedin_url;

    -- The attendance guard only lets people join as themselves.
    perform set_config('request.jwt.claim.sub', v_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
    insert into public.event_attendees (event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id)
    values (v_event, v_id, p.archetype, public.normalize_topics(p.offering), public.normalize_topics(p.seeking),
            p.archetype, p.archetype || '-' || p.slot);
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

commit;

select archetype, count(*) as people, min(spawn_slot_id), max(spawn_slot_id)
from public.event_attendees a join public.events e on e.id = a.event_id
where e.slug = 'hackai-2026' group by archetype order by archetype;
