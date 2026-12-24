export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sand text-sm font-medium text-ink"
    >
      {name === 'You' ? 'Y' : name.replace(/^(Aunt|Uncle) /, '')[0]}
    </span>
  );
}
