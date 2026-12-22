// Option lists for the project intake form (issue #146).
// Keep values in sync with the CHECK constraints in
// supabase/migrations/20261116000000_inquiries.sql and supabase/functions/submit-inquiry.

// `label` and `phrase` are for the owner: the inbox, and "your … project" in replies.
export const PROJECT_TYPES = [
  { value: 'automation', label: 'Workflow automation', phrase: 'workflow automation project' },
  { value: 'crm_integration', label: 'Connecting tools', phrase: 'integration project' },
  // No longer offered on /hire. Kept so older inquiries stay readable.
  { value: 'apps_script', label: 'Google Apps Script', phrase: 'Google Apps Script project' },
  { value: 'web_app', label: 'Website or app', phrase: 'website or app project' },
  { value: 'data_pipeline', label: 'Data and reporting', phrase: 'data project' },
  { value: 'other', label: 'Something else / not sure', phrase: 'project' },
] as const;

// What visitors choose from on /hire. Plain words only: no product or tool names.
export const PROJECT_GOALS = [
  {
    value: 'automation',
    label: 'Save time on repetitive work',
    hint: 'Tasks you or your team do by hand, over and over.',
    example: 'Every Friday we copy orders from emails into a spreadsheet. It takes half a day and we miss some.',
  },
  {
    value: 'crm_integration',
    label: 'Get my tools working together',
    hint: "Customer lists, bookings, forms or payments that don't share information.",
    example: 'New bookings arrive in one place and our customer list is in another, so we type everything twice.',
  },
  {
    value: 'web_app',
    label: 'Build or improve a website or app',
    hint: 'Something your customers or your team can use online.',
    example: 'Customers phone us to check on a repair. We would like them to look it up themselves.',
  },
  {
    value: 'data_pipeline',
    label: 'Make sense of my data',
    hint: 'Collect, clean up or report on information in one place.',
    example: 'Our sales numbers are spread over five files, and nobody trusts the monthly report.',
  },
  {
    value: 'other',
    label: 'Something else, or not sure yet',
    hint: "Describe it in your own words and I'll help work out where to start.",
    example: 'Our enquiries have doubled and we are struggling to keep up. We are not sure what would help.',
  },
] as const;

export const TOOLS = [
  'HubSpot',
  'Google Workspace',
  'Salesforce',
  'Field service (FSM)',
  'Airtable',
  'Slack',
  'Stripe',
] as const;

export const BUDGETS = [
  { value: 'not_sure', label: 'Not sure yet' },
  { value: 'lt_500', label: 'Under $500' },
  { value: '500_2k', label: '$500 – $2k' },
  { value: '2k_5k', label: '$2k – $5k' },
  { value: '5k_plus', label: '$5k+' },
] as const;

export const TIMELINES = [
  { value: 'flexible', label: 'Flexible, or not sure yet' },
  { value: 'asap', label: 'As soon as possible' },
  { value: '2_4_weeks', label: '2–4 weeks' },
  { value: '1_3_months', label: '1–3 months' },
] as const;

export const SOURCES = [
  { value: 'fiverr', label: 'Fiverr' },
  { value: 'upwork', label: 'Upwork' },
  { value: 'contra', label: 'Contra' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'github', label: 'GitHub' },
  { value: 'referral', label: 'Referral' },
  { value: 'search', label: 'Web search' },
  { value: 'other', label: 'Other or not given' },
] as const;

export const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'replied', label: 'Replied' },
  { value: 'call_booked', label: 'Call booked' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
  { value: 'spam', label: 'Spam' },
] as const;

export function labelFor(list: readonly { value: string; label: string }[], value: string): string {
  return list.find((o) => o.value === value)?.label ?? value;
}
