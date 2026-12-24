// Shared class strings for the homepage "Gallery" sections.
const PRESS = 'active:scale-[0.98] motion-reduce:active:scale-100';

const GALLERY_FOCUS_BASE =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:ring-0 focus-visible:ring-offset-0';

export const GALLERY_FOCUS = `${GALLERY_FOCUS_BASE} focus-visible:outline-coral-ink`;

export const GALLERY_FOCUS_ON_INK = `${GALLERY_FOCUS_BASE} focus-visible:outline-coral-light`;

const GALLERY_BUTTON_BASE = `min-h-12 rounded px-6 font-medium transition-colors duration-200 motion-reduce:transition-none motion-reduce:duration-0 ${GALLERY_FOCUS}`;

export const GALLERY_BUTTON_PRIMARY = `bg-ink text-cream hover:bg-ink-soft ${PRESS} disabled:opacity-50 ${GALLERY_BUTTON_BASE}`;

export const GALLERY_BUTTON_QUIET = `border border-ink bg-transparent text-ink hover:bg-sand ${GALLERY_BUTTON_BASE}`;

export const GALLERY_BUTTON_QUIET_ON_SAND = `border border-ink bg-transparent text-ink hover:bg-card ${GALLERY_BUTTON_BASE}`;

export const GALLERY_LINK = `text-ink underline decoration-coral-ink underline-offset-4 ${GALLERY_FOCUS}`;

export const GALLERY_LINK_ON_INK = `text-cream underline decoration-coral-light underline-offset-4 ${GALLERY_FOCUS_ON_INK}`;
