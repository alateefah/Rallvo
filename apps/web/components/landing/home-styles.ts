// Shared class strings for the homepage "Day sheet" sections.
export const HOME_FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-light focus-visible:ring-0 focus-visible:ring-offset-0';

const BUTTON_BASE = `min-h-12 rounded px-6 font-bold transition-colors duration-200 motion-reduce:transition-none motion-reduce:duration-0 disabled:opacity-50 ${HOME_FOCUS}`;
const PRESS = 'active:scale-[0.98] motion-reduce:active:scale-100';

export const HOME_BUTTON_PRIMARY = `bg-coral text-ink hover:bg-coral-light ${PRESS} ${BUTTON_BASE}`;

export const HOME_BUTTON_SECONDARY = `border border-sage bg-transparent text-cream hover:bg-ink-3 ${BUTTON_BASE}`;

export const HOME_BUTTON_ON_SAND = `bg-ink text-cream hover:bg-ink-3 ${PRESS} ${BUTTON_BASE}`;

export const HOME_LINK = `text-cream underline decoration-coral underline-offset-4 ${HOME_FOCUS}`;
