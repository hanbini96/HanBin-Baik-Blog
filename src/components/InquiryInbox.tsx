import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/useAuth';
import {
  BUDGETS,
  PROJECT_TYPES,
  SOURCES,
  STATUSES,
  TIMELINES,
  labelFor,
} from '../lib/inquiryOptions';
import { TEMPLATES, isBookingLink, replyMailto } from '../lib/inquiryReplies';
import type { TemplateKey } from '../lib/inquiryReplies';

// Owner inbox for project inquiries (issue #146). Rendered inside
// ProtectedLayout; RLS (public.is_owner()) decides what is visible.

interface Inquiry {
  id: string;
  name: string;
  email: string;
  company: string | null;
  project_type: string;
  tools: string[];
  problem: string;
  outcome: string;
  budget: string;
  timeline: string;
  links: string | null;
  source: string;
  status: string;
  notes: string | null;
  replied_at: string | null;
  created_at: string;
}

// Kept in this browser only: the repository and the site's code are public.
const BOOKING_LINK_KEY = 'inbox-booking-link';

function fmt(ts: string) {
  return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function InquiryInbox() {
  const { session } = useAuth();
  const [owner, setOwner] = useState<boolean | null>(null);
  const [items, setItems] = useState<Inquiry[]>([]);
  const [filter, setFilter] = useState<string>('open');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [template, setTemplate] = useState<TemplateKey>('good_fit');
  const [bookingLink, setBookingLink] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      setBookingLink(localStorage.getItem(BOOKING_LINK_KEY) ?? '');
    } catch {
      /* storage blocked: the link has to be entered each time */
    }
  }, []);

  const saveBookingLink = (link: string) => {
    setBookingLink(link);
    try {
      localStorage.setItem(BOOKING_LINK_KEY, link);
    } catch {
      /* used until the page is closed */
    }
  };

  useEffect(() => {
    if (!session) return;
    (async () => {
      const { data: isOwner, error: rpcError } = await supabase.rpc('is_owner');
      if (rpcError) {
        setError(rpcError.message);
        setLoading(false);
        return;
      }
      setOwner(Boolean(isOwner));
      if (!isOwner) {
        setLoading(false);
        return;
      }
      const { data, error: qError } = await supabase
        .from('inquiries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (qError) setError(qError.message);
      setItems((data as Inquiry[]) ?? []);
      setLoading(false);
    })();
  }, [session]);

  const visible = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'open') return items.filter((i) => ['new', 'replied', 'call_booked'].includes(i.status));
    return items.filter((i) => i.status === filter);
  }, [items, filter]);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  useEffect(() => {
    setNotesDraft(selected?.notes ?? '');
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (id: string, changes: Partial<Pick<Inquiry, 'status' | 'notes' | 'replied_at'>>) => {
    const { error: uError } = await supabase.from('inquiries').update(changes).eq('id', id);
    if (uError) {
      setError(uError.message);
      return;
    }
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)));
  };

  const reply = (q: Inquiry) => {
    window.location.href = replyMailto(q, template, bookingLink);
    if (q.status === 'new') {
      patch(q.id, { status: 'replied', replied_at: new Date().toISOString() });
    }
  };

  if (loading) return <p className="text-ink-muted">Loading inquiries…</p>;
  if (error) return <p className="text-danger" role="alert">{error}</p>;
  if (owner === false) {
    return <p className="text-ink-muted">This account isn't authorized to view inquiries.</p>;
  }

  const linkInvalid = bookingLink !== '' && !isBookingLink(bookingLink);
  const newCount = items.filter((i) => i.status === 'new').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">
          Inbox {newCount > 0 && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 font-sans text-xs text-primary-on">{newCount} new</span>}
        </h1>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="field"
          aria-label="Filter by status"
        >
          <option value="open">Open</option>
          <option value="all">All</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {visible.length === 0 && <p className="text-ink-muted">No inquiries here yet.</p>}

      <ul className="card divide-y divide-border overflow-hidden">
        {visible.map((q) => (
          <li key={q.id}>
            <button
              onClick={() => setSelectedId(q.id === selectedId ? null : q.id)}
              className={'w-full px-4 py-3 text-left hover:bg-surface-sunken ' + (q.id === selectedId ? 'bg-surface-sunken' : '')}
            >
              <div className="flex items-center justify-between gap-3">
                <span className={'font-medium ' + (q.status === 'new' ? 'text-ink' : 'text-ink-muted')}>
                  {q.name}{q.company ? ` · ${q.company}` : ''}
                </span>
                <span className="text-xs text-ink-muted">{fmt(q.created_at)}</span>
              </div>
              <div className="mt-1 text-xs text-ink-muted">
                {labelFor(PROJECT_TYPES, q.project_type)} · {labelFor(BUDGETS, q.budget)} · {labelFor(STATUSES, q.status)}
              </div>
            </button>

            {q.id === selectedId && selected && (
              <div className="space-y-4 border-t px-4 py-4 text-sm">
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
                  <dt className="text-ink-muted">Email</dt>
                  <dd><a className="inline-link" href={`mailto:${selected.email}`}>{selected.email}</a></dd>
                  <dt className="text-ink-muted">Timeline</dt>
                  <dd>{labelFor(TIMELINES, selected.timeline)}</dd>
                  <dt className="text-ink-muted">Source</dt>
                  <dd>{labelFor(SOURCES, selected.source)}</dd>
                  <dt className="text-ink-muted">Tools</dt>
                  <dd>{selected.tools.length ? selected.tools.join(', ') : '—'}</dd>
                  {selected.links && (
                    <>
                      <dt className="text-ink-muted">Links</dt>
                      <dd className="break-all">{selected.links}</dd>
                    </>
                  )}
                  {selected.replied_at && (
                    <>
                      <dt className="text-ink-muted">Replied</dt>
                      <dd>{fmt(selected.replied_at)}</dd>
                    </>
                  )}
                </dl>

                <div>
                  <h2 className="mb-1 font-semibold">Problem</h2>
                  <p className="whitespace-pre-wrap">{selected.problem}</p>
                </div>
                <div>
                  <h2 className="mb-1 font-semibold">Desired outcome</h2>
                  <p className="whitespace-pre-wrap">{selected.outcome}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={template}
                    onChange={(e) => setTemplate(e.target.value as TemplateKey)}
                    className="field"
                    aria-label="Reply template"
                  >
                    {(Object.keys(TEMPLATES) as TemplateKey[]).map((k) => (
                      <option key={k} value={k}>{TEMPLATES[k].label}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => reply(selected)}
                    className="btn btn-primary"
                  >
                    Reply by email
                  </button>
                  <select
                    value={selected.status}
                    onChange={(e) => patch(selected.id, { status: e.target.value })}
                    className="field"
                    aria-label="Status"
                  >
                    {STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>

                {template === 'good_fit' && (
                  <div>
                    <label htmlFor="booking-link" className="mb-1 block font-semibold">Booking link</label>
                    <input
                      id="booking-link"
                      type="url"
                      value={bookingLink}
                      onChange={(e) => saveBookingLink(e.target.value.trim())}
                      placeholder="https://calendar.app.google/…"
                      aria-describedby="booking-link-hint"
                      aria-invalid={linkInvalid || undefined}
                      className="field w-full"
                    />
                    <p id="booking-link-hint" className={'mt-1 text-xs ' + (linkInvalid ? 'text-danger' : 'text-ink-muted')}>
                      {linkInvalid
                        ? 'This needs to be a full https:// link. Until then, the reply asks for times instead.'
                        : 'Added to "Good fit" replies. Leave it empty to ask for times instead. Saved in this browser only.'}
                    </p>
                  </div>
                )}

                <div>
                  <label htmlFor="notes" className="mb-1 block font-semibold">Notes</label>
                  <textarea
                    id="notes"
                    rows={3}
                    maxLength={4000}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    className="field w-full"
                  />
                  <button
                    onClick={() => patch(selected.id, { notes: notesDraft || null })}
                    disabled={notesDraft === (selected.notes ?? '')}
                    className="btn btn-outline mt-2 px-3 py-1 text-xs"
                  >
                    Save notes
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
