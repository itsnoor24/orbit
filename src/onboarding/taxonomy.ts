export const taxonomyCategories = {
  technology: 'Technology & Engineering',
  design: 'Design & Creative',
  business: 'Business & Operations',
  entrepreneurship: 'Entrepreneurship & Investment',
  career: 'Career & Professional Development',
  research: 'Research & Specialized Industries',
} as const

export type TaxonomyCategory = keyof typeof taxonomyCategories

export const taxonomy = [
  { id: 'software-development', category: 'technology', offering: 'Software development', seeking: 'Software developers' },
  { id: 'ai-machine-learning', category: 'technology', offering: 'AI & machine learning expertise', seeking: 'AI & ML specialists' },
  { id: 'data-science', category: 'technology', offering: 'Data science & analytics', seeking: 'Data specialists' },
  { id: 'cloud-devops', category: 'technology', offering: 'Cloud & DevOps expertise', seeking: 'Cloud & DevOps specialists' },
  { id: 'cybersecurity', category: 'technology', offering: 'Cybersecurity expertise', seeking: 'Cybersecurity specialists' },
  { id: 'hardware-robotics', category: 'technology', offering: 'Hardware & robotics expertise', seeking: 'Hardware & robotics engineers' },

  { id: 'ui-ux-design', category: 'design', offering: 'UI/UX design', seeking: 'UI/UX designers' },
  { id: 'graphic-design', category: 'design', offering: 'Graphic design', seeking: 'Graphic designers' },
  { id: 'product-design', category: 'design', offering: 'Product design', seeking: 'Product designers' },
  { id: 'branding', category: 'design', offering: 'Branding & creative direction', seeking: 'Branding specialists' },
  { id: 'content-creation', category: 'design', offering: 'Content creation', seeking: 'Content creators' },
  { id: 'photography-videography', category: 'design', offering: 'Photography & videography', seeking: 'Photographers & videographers' },

  { id: 'product-management', category: 'business', offering: 'Product management', seeking: 'Product managers' },
  { id: 'business-strategy', category: 'business', offering: 'Business strategy', seeking: 'Business strategists' },
  { id: 'marketing-growth', category: 'business', offering: 'Marketing & growth', seeking: 'Marketing specialists' },
  { id: 'sales-development', category: 'business', offering: 'Sales & business development', seeking: 'Sales specialists' },
  { id: 'operations', category: 'business', offering: 'Operations & project management', seeking: 'Operations specialists' },
  { id: 'finance', category: 'business', offering: 'Financial expertise', seeking: 'Financial specialists' },
  { id: 'legal', category: 'business', offering: 'Legal expertise', seeking: 'Legal professionals' },
  { id: 'consulting', category: 'business', offering: 'Consulting expertise', seeking: 'Consultants' },

  { id: 'investment-funding', category: 'entrepreneurship', offering: 'Investment & funding', seeking: 'Investors & funding' },
  { id: 'startup-investment-opportunities', category: 'entrepreneurship', offering: 'Startup investment opportunities', seeking: 'Startups to invest in' },
  { id: 'entrepreneurial-experience', category: 'entrepreneurship', offering: 'Entrepreneurial experience', seeking: 'Experienced entrepreneurs' },
  { id: 'co-founding', category: 'entrepreneurship', offering: 'Co-founder commitment', seeking: 'A co-founder' },
  { id: 'project-collaboration', category: 'entrepreneurship', offering: 'Project collaboration', seeking: 'Project collaborators' },
  { id: 'business-partnerships', category: 'entrepreneurship', offering: 'Business partnerships', seeking: 'Business partners' },
  { id: 'products-services', category: 'entrepreneurship', offering: 'Products & services', seeking: 'Products & service providers' },

  { id: 'job-opportunities', category: 'career', offering: 'Job opportunities', seeking: 'Job opportunities' },
  { id: 'professional-talent', category: 'career', offering: 'Professional talent', seeking: 'Talent to hire' },
  { id: 'mentorship', category: 'career', offering: 'Mentorship', seeking: 'A mentor' },
  { id: 'mentees', category: 'career', offering: 'Willingness to be mentored', seeking: 'Mentees' },
  { id: 'professional-introductions', category: 'career', offering: 'Professional introductions', seeking: 'Professional introductions' },
  { id: 'freelance-services', category: 'career', offering: 'Freelance services', seeking: 'Freelancers' },
  { id: 'freelance-opportunities', category: 'career', offering: 'Freelance opportunities', seeking: 'Freelance work' },

  { id: 'scientific-research', category: 'research', offering: 'Scientific research', seeking: 'Research specialists' },
  { id: 'healthcare', category: 'research', offering: 'Healthcare expertise', seeking: 'Healthcare professionals' },
  { id: 'education', category: 'research', offering: 'Education & teaching', seeking: 'Educators' },
  { id: 'sustainability', category: 'research', offering: 'Sustainability expertise', seeking: 'Sustainability specialists' },
  { id: 'social-impact', category: 'research', offering: 'Social impact expertise', seeking: 'Social impact professionals' },
] as const satisfies readonly { id: string; category: TaxonomyCategory; offering: string; seeking: string }[]

export type TaxonomyId = typeof taxonomy[number]['id']
