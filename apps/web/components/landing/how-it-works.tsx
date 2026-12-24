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
    <section id="how" className="scroll-mt-6 bg-cream">
      <div className="mx-auto max-w-7xl px-5 pb-20 md:px-8 md:pb-28">
        <p className="eyebrow text-coral-ink">How it works</p>
        <h2 className="mt-4 max-w-2xl text-4xl font-bold tracking-tight md:text-5xl">
          “Wait, who has Mia?” Now you can just check.
        </h2>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {MOMENTS.map((moment) => (
            <div
              key={moment.lead}
              className="rounded-3xl border border-line-soft bg-white p-7 shadow-soft"
            >
              <p className="text-lg font-bold">{moment.pain}</p>
              <div className="mt-5 border-t border-line-soft pt-5">
                <p className="font-bold text-teal-deep">{moment.lead}</p>
                <p className="mt-1 leading-7 text-ink/75">{moment.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
