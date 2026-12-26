import { URGENT_HELP } from '@/lib/coordination';

const FIRST_SENTENCE_END = URGENT_HELP.indexOf(" Don't wait");

/** The always-shown guidance: ask real people for help first. Rallvo contacts no one. */
export function UrgentHelp({ className = '' }: { className?: string }) {
  return (
    <p data-testid="urgent-help" className={`break-words text-[15px] text-ink ${className}`}>
      <strong className="font-medium">{URGENT_HELP.slice(0, FIRST_SENTENCE_END)}</strong>
      {URGENT_HELP.slice(FIRST_SENTENCE_END)}
    </p>
  );
}
