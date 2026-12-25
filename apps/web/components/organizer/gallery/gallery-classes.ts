import { GALLERY_FOCUS } from '@/components/landing/home-styles';

export const INPUT_CLASS = `h-12 w-full rounded border border-line bg-card px-3 text-base text-ink placeholder:text-muted aria-[invalid=true]:border-coral-deep ${GALLERY_FOCUS}`;

export const LOCKED_INPUT_CLASS = 'disabled:bg-sand disabled:text-slate disabled:opacity-100';

export const CARD_CLASS = 'rounded-sm bg-card shadow-lift';

export const BUTTON_DISABLED_CLASS =
  'disabled:bg-mist disabled:text-slate disabled:border-mist disabled:cursor-not-allowed disabled:opacity-100';

export const TITLE_CLASS =
  'font-home-display font-light text-[clamp(1.75rem,1.2vw+1.3rem,2.125rem)] leading-tight text-ink';
