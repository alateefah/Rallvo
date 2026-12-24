export function Brand({
  inverse = false,
  weight = 'bold',
}: {
  inverse?: boolean;
  weight?: 'bold' | 'medium';
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 ${weight === 'medium' ? 'font-medium' : 'font-bold'} tracking-tight`}
    >
      <span
        className={`grid h-9 w-9 place-items-center rounded-full ${
          inverse ? 'bg-cream text-ink' : 'bg-ink text-cream'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none">
          <circle cx="16" cy="9" r="4" fill="currentColor" opacity=".45" />
          <path d="M7 24c0-7 4-11 9-11s9 4 9 11H7Z" fill="currentColor" />
          <circle cx="12" cy="22" r="1.5" fill={inverse ? '#17352F' : '#FBFAF6'} />
          <circle cx="20" cy="22" r="1.5" fill={inverse ? '#17352F' : '#FBFAF6'} />
        </svg>
      </span>
      <span className="text-xl">Rallvo</span>
    </span>
  );
}
