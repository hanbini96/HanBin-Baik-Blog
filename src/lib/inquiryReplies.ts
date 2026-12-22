import { PROJECT_TYPES } from './inquiryOptions';

// Reply templates for the owner's inbox.

type Recipient = { name: string; email: string; project_type: string };

const projectPhrase = (type: string) => PROJECT_TYPES.find((t) => t.value === type)?.phrase ?? 'project';

export function isBookingLink(link: string): boolean {
  try {
    return new URL(link).protocol === 'https:';
  } catch {
    return false;
  }
}

export const TEMPLATES = {
  good_fit: {
    label: 'Good fit → book a call',
    body: (q: Recipient, bookingLink: string) =>
      `Hi ${q.name},\n\nThanks for reaching out about your ${projectPhrase(q.project_type)}. ` +
      `From what you described, this is a good fit for what I do.\n\n` +
      (isBookingLink(bookingLink)
        ? `The next step is a free 20-minute call to talk through the scope, budget and timing. Pick a time that works for you:\n${bookingLink}\n\n` +
          `If none of those times work, reply with a couple that do.\n\n`
        : `Could we do a free 20-minute call this week to talk through the scope, budget and timing? ` +
          `Reply with a couple of times that work and I'll send an invite.\n\n`) +
      `Best,\nHanBin`,
  },
  need_info: {
    label: 'Need more info',
    body: (q: Recipient) =>
      `Hi ${q.name},\n\nThanks for the details on your project. A few questions so I can scope it accurately:\n\n` +
      `1. How do you handle this today, and which apps or accounts are involved, if any?\n2. Roughly how often does it come up, and how many people would use the result?\n3. Who would look after it once it's finished?\n\n` +
      `Best,\nHanBin`,
  },
  not_fit: {
    label: 'Not a fit → refer',
    body: (q: Recipient) =>
      `Hi ${q.name},\n\nThank you for considering me. This project is outside what I can take on right now, ` +
      `so I don't want to slow you down. I'd suggest looking for a specialist in this area, and I'm happy to point you to someone if helpful.\n\n` +
      `Best of luck,\nHanBin`,
  },
} as const;

export type TemplateKey = keyof typeof TEMPLATES;

/** Opens a prefilled email in the owner's mail app. */
export function replyMailto(q: Recipient, template: TemplateKey, bookingLink: string): string {
  const subject = `Re: your ${projectPhrase(q.project_type)}`;
  const body = TEMPLATES[template].body(q, bookingLink);
  return `mailto:${encodeURIComponent(q.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
