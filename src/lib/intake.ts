// Validation and payload for the /hire form. The `submit-inquiry` Edge Function
// checks everything again: keep the limits here within its limits.

const PROBLEM_MAX = 4000;
// Requirements are stored under the outcome, so together they must fit in its 4000.
const OUTCOME_MAX = 2500;
const REQUIREMENTS_MAX = 1400;
const REQUIREMENTS_HEADING = 'Technical requirements:';

const EMAIL = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;

export type IntakeErrors = Record<string, string>;

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const knowsStack = (form: FormData) => form.get('stack_known') === 'yes';

function tooLong(value: string, max: number): string | undefined {
  if (value.length <= max) return;
  return `Shorten this to ${max.toLocaleString('en-US')} characters or fewer. It is ${value.length.toLocaleString('en-US')} now.`;
}

function answer(value: string, max: number, missing: string): string | undefined {
  return value.length < 10 ? missing : tooLong(value, max);
}

/** Errors by field name, in the order the questions appear. Empty when valid. */
export function validateIntake(form: FormData): IntakeErrors {
  const errors: IntakeErrors = {};
  const add = (name: string, error: string | undefined) => {
    if (error) errors[name] = error;
  };

  if (!form.get('project_type')) add('project_type', 'Choose what you need help with. "Not sure yet" is fine.');
  add('problem', answer(text(form, 'problem'), PROBLEM_MAX, "Tell me a little about what's happening now. One sentence is enough."));
  add('outcome', answer(text(form, 'outcome'), OUTCOME_MAX, 'Describe what a good result would look like. One sentence is enough.'));
  if (knowsStack(form)) add('requirements', tooLong(text(form, 'requirements'), REQUIREMENTS_MAX));
  if (!text(form, 'name')) add('name', 'Enter your name.');
  if (!EMAIL.test(text(form, 'email'))) add('email', 'Enter an email address I can reply to, like name@example.com.');
  if (form.get('consent') !== 'on') add('consent', 'Tick the box so I can reply to you.');
  return errors;
}

/** The fields `submit-inquiry` accepts. */
export function buildIntakePayload(form: FormData) {
  const requirements = knowsStack(form) ? text(form, 'requirements') : '';
  const outcome = text(form, 'outcome');
  return {
    name: text(form, 'name'),
    email: text(form, 'email'),
    company: text(form, 'company'),
    project_type: text(form, 'project_type'),
    tools: knowsStack(form) ? [...form.getAll('tools').map(String), text(form, 'other_tool')].filter(Boolean) : [],
    problem: text(form, 'problem'),
    outcome: requirements ? `${outcome}\n\n${REQUIREMENTS_HEADING}\n${requirements}` : outcome,
    budget: text(form, 'budget') || 'not_sure',
    timeline: text(form, 'timeline') || 'flexible',
    links: text(form, 'links'),
    source: text(form, 'source') || 'other',
    consent: form.get('consent') === 'on',
    website: String(form.get('website') ?? ''),
  };
}
