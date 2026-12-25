const MOMENTS = [
  {
    pain: 'Five adults, three kids, one water park, and the updates are spread across four group chats.',
    lead: 'One outing for the whole group.',
    body: "Invite the adults you're with, and every update lands in one place.",
  },
  {
    pain: 'You need two minutes for the bathroom with Theo, but someone has to stay with Mia.',
    lead: 'Ask the group.',
    body: "See who said yes, and know nobody has answered yet when they haven't.",
  },
  {
    pain: '“I saw her by the slides.” That was forty minutes ago.',
    lead: 'Every update shows who and when.',
    body: 'Old ones are marked out of date, so nobody mistakes them for now.',
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-28 border-t border-rule bg-cream font-home-sans">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <h2 className="max-w-[16ch] font-home-display font-light text-ink text-[clamp(2rem,2.5vw+1rem,3.5rem)] leading-[1.1]">
          “Wait, who has Mia?” Now you can just check
        </h2>
        <div className="mt-12 border-t border-ink">
          {MOMENTS.map((moment, i) => (
            <div
              key={moment.lead}
              className="grid gap-4 border-b border-rule py-8 md:grid-cols-[3rem_minmax(0,7fr)_minmax(0,5fr)] md:gap-12"
            >
              <p aria-hidden="true" className="text-sm text-muted">
                {String(i + 1).padStart(2, '0')}
              </p>
              <p className="font-home-display font-light text-2xl text-ink">{moment.pain}</p>
              <div>
                <p className="font-medium text-ink">{moment.lead}</p>
                <p className="mt-1 leading-7 text-ink-soft">{moment.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
