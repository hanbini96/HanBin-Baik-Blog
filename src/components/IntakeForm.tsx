import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { CONTACT_EMAIL } from '../lib/contact';
import { BUDGETS, PROJECT_GOALS, SOURCES, TIMELINES, TOOLS } from '../lib/inquiryOptions';
import { buildIntakePayload, validateIntake } from '../lib/intake';
import type { IntakeErrors } from '../lib/intake';

// Project intake form (issue #146). Submits to the `submit-inquiry` Edge
// Function, which verifies Turnstile and writes with the service role.
// Questions are about the visitor's project. Tools and technical requirements
// are only asked of people who say they already have them.

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY as string | undefined;
const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Status = 'idle' | 'sending' | 'sent' | 'error';

const FIELD_LABELS: Record<string, string> = {
  company: 'Company or organization',
  tools: 'Tools',
  budget: 'Budget',
  timeline: 'Timeline',
  links: 'Links',
  source: 'How did you find me?',
};

// 16px text stops iOS zooming into a field when it gets focus.
const input = 'field w-full text-base';
const label = 'mb-1 block font-medium';
const choice =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-ink-muted bg-surface-raised px-3 py-2.5 hover:bg-surface-sunken has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary';
const tick = 'mt-1 h-4 w-4 shrink-0 accent-primary';

const Optional = () => <span className="font-normal text-ink-muted"> (optional)</span>;

const Hint = ({ id, children }: { id: string; children: ReactNode }) => (
  <p id={id} className="mb-2 text-sm text-ink-muted">{children}</p>
);

const FieldError = ({ name, errors }: { name: string; errors: IntakeErrors }) =>
  errors[name] ? (
    <p id={`${name}-error`} className="mb-2 text-sm font-medium text-danger">
      <span className="sr-only">Error: </span>
      {errors[name]}
    </p>
  ) : null;

const ContactLink = () => (
  <a className="inline-link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
);

export default function IntakeForm() {
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [confirmationExpected, setConfirmationExpected] = useState(false);
  const [errors, setErrors] = useState<IntakeErrors>({});
  const [goal, setGoal] = useState('');
  const [stackKnown, setStackKnown] = useState(false);
  const [token, setToken] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const sentRef = useRef<HTMLHeadingElement>(null);
  const startedAt = useRef(Date.now());
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>();

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !widgetRef.current) return;
    const render = () => {
      if (!window.turnstile || !widgetRef.current || widgetId.current) return;
      widgetId.current = window.turnstile.render(widgetRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: (t: string) => {
          setToken(t);
          setErrors(({ verification: _done, ...rest }) => rest);
        },
        'expired-callback': () => setToken(''),
      });
    };
    if (window.turnstile) {
      render();
      return;
    }
    let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = TURNSTILE_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', render);
    return () => script?.removeEventListener('load', render);
  }, []);

  // Pick up choices made before this script loaded, or restored by the browser.
  useEffect(() => {
    if (!formRef.current) return;
    const form = new FormData(formRef.current);
    setGoal(String(form.get('project_type') ?? ''));
    setStackKnown(form.get('stack_known') === 'yes');
  }, []);

  useEffect(() => {
    if (status === 'sent') sentRef.current?.focus();
  }, [status]);

  const showErrors = (next: IntakeErrors) => {
    setErrors(next);
    setStatus('idle');
    // After React has drawn the summary.
    setTimeout(() => summaryRef.current?.focus());
  };

  const clearError = (name: string) =>
    setErrors((prev) => {
      if (!prev[name]) return prev;
      const { [name]: _fixed, ...rest } = prev;
      return rest;
    });

  /** Links a control to its hint and error for screen readers. */
  const describe = (name: string, hint = false) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby':
      [hint && `${name}-hint`, errors[name] && `${name}-error`].filter(Boolean).join(' ') || undefined,
  });

  const focusField = (e: React.MouseEvent, name: string) => {
    const field = formRef.current?.querySelector<HTMLElement>(`[name="${name}"], #${name}`);
    if (!field) return;
    e.preventDefault();
    field.focus();
    field.scrollIntoView({ block: 'center' });
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === 'sending') return;
    const form = new FormData(e.currentTarget);

    const found = validateIntake(form);
    if (TURNSTILE_SITE_KEY && !token) {
      found.verification = 'Complete the verification check above the send button.';
    }
    if (Object.keys(found).length) {
      showErrors(found);
      return;
    }

    setErrors({});
    setStatus('sending');
    setMessage('');

    const payload = {
      ...buildIntakePayload(form),
      startedAt: startedAt.current,
      turnstileToken: token,
    };

    const { data, error } = await supabase.functions.invoke('submit-inquiry', { body: payload });

    if (error) {
      let detail = 'Something went wrong and your request was not sent. Your answers are still here, so please try again.';
      let rejected: IntakeErrors | undefined;
      try {
        const res = (error as { context?: Response }).context;
        const body = await res?.json();
        console.error('[intake] submit-inquiry failed', res?.status, body);
        if (body?.error === 'invalid_fields') {
          const local = validateIntake(form);
          rejected = Object.fromEntries(
            (body.fields as string[]).map((f) => [f, local[f] ?? `Check your answer to "${FIELD_LABELS[f] ?? f}".`]),
          );
        } else if (body?.error === 'captcha_failed') {
          detail = 'Verification failed. Please retry the check.';
        } else if (body?.error === 'origin_not_allowed') {
          detail = 'This site is not yet allowed to submit requests.';
        }
      } catch {
        /* keep generic message */
      }
      if (rejected) {
        showErrors(rejected);
      } else {
        setStatus('error');
        setMessage(detail);
      }
      if (widgetId.current) window.turnstile?.reset(widgetId.current);
      setToken('');
      return;
    }

    // The function says whether email is configured, so we never promise one that can't arrive.
    setConfirmationExpected(data?.confirmation === true);
    setStatus('sent');
  };

  if (status === 'sent') {
    return (
      <div className="card border-success p-6">
        <h2 ref={sentRef} tabIndex={-1} className="mb-2 text-title text-success outline-none">Thanks, I have your request.</h2>
        <p className="text-ink-muted">
          {confirmationExpected && 'You should get a confirmation email in a few minutes (check spam if not). '}
          I reply to every request within one business day. Need to add something? Email <ContactLink />.
        </p>
      </div>
    );
  }

  const example = PROJECT_GOALS.find((g) => g.value === goal)?.example ?? PROJECT_GOALS[0].example;
  const errorList = Object.entries(errors);

  return (
    // method="post" keeps answers out of the address bar if this is sent before the script loads.
    <form
      ref={formRef}
      method="post"
      onSubmit={onSubmit}
      onChange={(e) => clearError((e.target as unknown as HTMLInputElement).name)}
      className="space-y-10"
      noValidate
    >
      {errorList.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="group"
          aria-labelledby="error-summary-title"
          className="card border-danger p-4"
        >
          <h2 id="error-summary-title" className="text-title mb-2">
            {errorList.length === 1 ? 'One answer needs another look' : `${errorList.length} answers need another look`}
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {errorList.map(([name, error]) => (
              <li key={name}>
                <a href={`#${name}`} className="text-danger underline underline-offset-2" onClick={(e) => focusField(e, name)}>
                  {error}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Honeypot: hidden from people, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <section aria-labelledby="project-heading" className="space-y-6">
        <h2 id="project-heading" className="text-title">Your project</h2>

        <fieldset id="project_type" aria-describedby={describe('project_type')['aria-describedby']}>
          <legend className={label}>What do you need help with?</legend>
          <FieldError name="project_type" errors={errors} />
          <div className="grid gap-2">
            {PROJECT_GOALS.map((g) => (
              <label key={g.value} className={choice}>
                <input
                  type="radio"
                  name="project_type"
                  value={g.value}
                  required
                  className={tick}
                  aria-labelledby={`goal-${g.value}`}
                  aria-describedby={`goal-${g.value}-hint`}
                  onChange={() => setGoal(g.value)}
                />
                <span>
                  <span id={`goal-${g.value}`} className="block font-medium">{g.label}</span>
                  <span id={`goal-${g.value}-hint`} className="block text-sm text-ink-muted">{g.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className={label} htmlFor="problem">What's happening now?</label>
          <Hint id="problem-hint">For example: "{example}"</Hint>
          <FieldError name="problem" errors={errors} />
          <textarea id="problem" name="problem" required rows={5} className={input} {...describe('problem', true)} />
        </div>

        <div>
          <label className={label} htmlFor="outcome">What would a good result look like?</label>
          <Hint id="outcome-hint">What would be easier, faster or possible? You don't need to know how to get there.</Hint>
          <FieldError name="outcome" errors={errors} />
          <textarea id="outcome" name="outcome" required rows={4} className={input} {...describe('outcome', true)} />
        </div>

        <div>
          <label className={label} htmlFor="links">Links that would help me understand<Optional /></label>
          <Hint id="links-hint">Your website, a document or a screenshot. Please don't share passwords.</Hint>
          <input id="links" name="links" maxLength={1000} className={input} {...describe('links', true)} />
        </div>
      </section>

      <section aria-labelledby="technical-heading" className="space-y-4">
        <h2 id="technical-heading" className="text-title">Technical details</h2>

        <fieldset aria-describedby="stack-hint">
          <legend className={label}>Do you already have tools or technical requirements?</legend>
          <Hint id="stack-hint">Most people don't, and that's fine. Choosing the right tools is part of my job.</Hint>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={choice}>
              <input
                type="radio"
                name="stack_known"
                value="no"
                defaultChecked
                className={tick}
                onChange={() => setStackKnown(false)}
              />
              No, or not sure
            </label>
            <label className={choice}>
              <input
                type="radio"
                name="stack_known"
                value="yes"
                className={tick}
                onChange={() => setStackKnown(true)}
              />
              Yes, I'll add them
            </label>
          </div>
        </fieldset>

        {/* Hidden, not removed, so answers survive switching back and forth. */}
        <div hidden={!stackKnown} className="space-y-6 border-l-2 border-primary pl-4">
          <fieldset>
            <legend className={label}>Tools you use or want to use<Optional /></legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {TOOLS.map((tool) => (
                <label key={tool} className={choice}>
                  <input type="checkbox" name="tools" value={tool} className={tick} />
                  {tool}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label className={label} htmlFor="other_tool">Another tool<Optional /></label>
            <input id="other_tool" name="other_tool" maxLength={60} className={input} />
          </div>

          <div>
            <label className={label} htmlFor="requirements">Technical requirements<Optional /></label>
            <Hint id="requirements-hint">Languages, hosting, existing systems, security or compliance rules, handoff needs.</Hint>
            <FieldError name="requirements" errors={errors} />
            <textarea id="requirements" name="requirements" rows={4} className={input} {...describe('requirements', true)} />
          </div>
        </div>
      </section>

      <section aria-labelledby="planning-heading" className="space-y-4">
        <h2 id="planning-heading" className="text-title">Budget and timing</h2>
        <p className="text-sm text-ink-muted">A rough idea helps me suggest something that fits. Leave these as they are if you're not sure.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="budget">Budget</label>
            <select id="budget" name="budget" defaultValue="not_sure" className={input}>
              {BUDGETS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="timeline">Timeline</label>
            <select id="timeline" name="timeline" defaultValue="flexible" className={input}>
              {TIMELINES.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section aria-labelledby="contact-heading" className="space-y-4">
        <h2 id="contact-heading" className="text-title">How to reach you</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="name">Name</label>
            <FieldError name="name" errors={errors} />
            <input id="name" name="name" required maxLength={120} className={input} autoComplete="name" {...describe('name')} />
          </div>
          <div>
            <label className={label} htmlFor="email">Email</label>
            <FieldError name="email" errors={errors} />
            <input
              id="email"
              name="email"
              type="email"
              required
              maxLength={254}
              className={input}
              autoComplete="email"
              {...describe('email')}
            />
          </div>
          <div>
            <label className={label} htmlFor="company">Company or organization<Optional /></label>
            <input id="company" name="company" maxLength={160} className={input} autoComplete="organization" />
          </div>
          <div>
            <label className={label} htmlFor="source">How did you find me?<Optional /></label>
            <select id="source" name="source" defaultValue="" className={input}>
              <option value="">Choose one</option>
              {SOURCES.map((o) => (
                <option key={o.value} value={o.value}>{o.value === 'other' ? 'Other' : o.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <FieldError name="consent" errors={errors} />
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <input id="consent" type="checkbox" name="consent" required className={tick} {...describe('consent')} />
            <span>You can contact me about this project.</span>
          </label>
        </div>
      </section>

      <div className="space-y-4">
        {TURNSTILE_SITE_KEY && (
          <div id="verification" tabIndex={-1} role="group" aria-label="Verification check" {...describe('verification')}>
            <FieldError name="verification" errors={errors} />
            <div ref={widgetRef} />
          </div>
        )}

        {status === 'error' && (
          <p className="text-sm text-danger" role="alert">
            {message} You can also email me at <ContactLink />.
          </p>
        )}

        {/* aria-disabled, because `disabled` would drop keyboard focus while sending. */}
        <button
          type="submit"
          aria-disabled={status === 'sending'}
          className="btn btn-accent min-h-11 w-full px-6 text-base aria-disabled:cursor-not-allowed aria-disabled:opacity-60 sm:w-auto"
        >
          {status === 'sending' ? 'Sending…' : 'Send request'}
        </button>

        <p className="text-sm text-ink-muted">
          Your details are stored only to respond to this request and are never shared. Email <ContactLink /> to have them deleted.
        </p>
      </div>
    </form>
  );
}
