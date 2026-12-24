// Shared class strings for the homepage "Day sheet" sections.
export const HOME_FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-light focus-visible:ring-0 focus-visible:ring-offset-0';

const BUTTON_BASE = `min-h-12 rounded px-6 font-bold transition-colors duration-200 motion-reduce:transition-none motion-reduce:duration-0 disabled:opacity-50 ${HOME_FOCUS}`;
const PRESS = 'active:scale-[0.98] motion-reduce:active:scale-100';

export const HOME_BUTTON_PRIMARY = `bg-coral text-ink hover:bg-coral-light ${PRESS} ${BUTTON_BASE}`;

export const HOME_BUTTON_SECONDARY = `border border-sage bg-transparent text-cream hover:bg-ink-3 ${BUTTON_BASE}`;

export const HOME_BUTTON_ON_SAND = `bg-ink text-cream hover:bg-ink-3 ${PRESS} ${BUTTON_BASE}`;

export const HOME_LINK = `text-cream underline decoration-coral underline-offset-4 ${HOME_FOCUS}`;

// Light "Gallery" styles. The HOME_* strings above stay until the dark build is removed.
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
