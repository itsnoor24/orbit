export const taxonomyCategories = {
  technology: 'Technology & Engineering',
  design: 'Design & Creative',
  business: 'Business & Operations',
  entrepreneurship: 'Entrepreneurship & Investment',
  career: 'Career & Professional Development',
} as const

export type TaxonomyCategory = keyof typeof taxonomyCategories

export const coFoundingCollaboration = {
  id: 'co-founding-collaboration',
  category: 'entrepreneurship',
  offering: 'Co-founding & collaboration',
  seeking: 'Co-founders & collaborators',
} as const

// Offering and seeking labels are mirrored by public.taxonomy_catalog().
export const taxonomy = [
  { id: 'software-development', category: 'technology', offering: 'Software development', seeking: 'Software developers' },
  { id: 'ai-machine-learning', category: 'technology', offering: 'AI & machine learning', seeking: 'AI & ML specialists' },
  { id: 'data-science', category: 'technology', offering: 'Data science', seeking: 'Data specialists' },
  { id: 'cloud-devops', category: 'technology', offering: 'Cloud & DevOps', seeking: 'Cloud & DevOps specialists' },
  { id: 'cybersecurity', category: 'technology', offering: 'Cybersecurity', seeking: 'Cybersecurity specialists' },
  { id: 'hardware-robotics', category: 'technology', offering: 'Hardware & robotics', seeking: 'Hardware & robotics engineers' },
  { id: 'scientific-research', category: 'technology', offering: 'Research', seeking: 'Researchers' },

  { id: 'ui-ux-design', category: 'design', offering: 'UI/UX design', seeking: 'UI/UX designers' },
  { id: 'graphic-design', category: 'design', offering: 'Graphic design', seeking: 'Graphic designers' },
  { id: 'product-design', category: 'design', offering: 'Product design', seeking: 'Product designers' },
  { id: 'content-creation', category: 'design', offering: 'Content creation', seeking: 'Content creators' },
  { id: 'photography-videography', category: 'design', offering: 'Photography & videography', seeking: 'Photographers & videographers' },

  { id: 'product-management', category: 'business', offering: 'Product management', seeking: 'Product managers' },
  { id: 'marketing-growth', category: 'business', offering: 'Marketing & growth', seeking: 'Marketing specialists' },
  { id: 'sales-development', category: 'business', offering: 'Sales & business development', seeking: 'Sales specialists' },
  { id: 'legal', category: 'business', offering: 'Legal', seeking: 'Legal professionals' },

  { id: 'investment-funding', category: 'entrepreneurship', offering: 'Investment & funding', seeking: 'Investors & funding' },
  { id: 'startup-investment-opportunities', category: 'entrepreneurship', offering: 'Startup investment opportunities', seeking: 'Startups to invest in' },
  { id: 'entrepreneurial-experience', category: 'entrepreneurship', offering: 'Entrepreneurial experience', seeking: 'Entrepreneurs' },
  coFoundingCollaboration,

  { id: 'job-opportunities', category: 'career', offering: 'Job opportunities', seeking: 'Job opportunities' },
  { id: 'professional-talent', category: 'career', offering: 'Professional talent', seeking: 'Talent to hire' },
  { id: 'mentorship', category: 'career', offering: 'Mentorship', seeking: 'A mentor' },
  { id: 'freelance-services', category: 'career', offering: 'Freelance services', seeking: 'Freelancers' },
  { id: 'freelance-opportunities', category: 'career', offering: 'Freelance opportunities', seeking: 'Freelance work' },
] as const satisfies readonly { id: string; category: TaxonomyCategory; offering: string; seeking: string }[]

export type TaxonomyId = typeof taxonomy[number]['id']

const legacyAliases = new Map<string, TaxonomyId>([
  ['co-founding', coFoundingCollaboration.id],
  ['project-collaboration', coFoundingCollaboration.id],
])

// Retired ids stay in older attendance rows and onboarding drafts. They are not choices.
const retiredTopics = new Set(['finance'])

export function normalizeTaxonomySelections(value: unknown): TaxonomyId[] {
  if (!Array.isArray(value)) return []
  const selected = new Set<string>()
  for (const id of value) {
    if (typeof id !== 'string' || retiredTopics.has(id)) continue
    selected.add(legacyAliases.get(id) ?? id)
  }
  return taxonomy.flatMap(({ id }) => selected.has(id) ? [id] : [])
}

export const taxonomyGroups = (Object.keys(taxonomyCategories) as TaxonomyCategory[]).map((category) => ({
  id: category,
  label: taxonomyCategories[category],
  options: taxonomy.filter((option) => option.category === category),
}))
