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
    <section id="how" className="scroll-mt-6 bg-ink font-home-sans">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <h2 className="max-w-[18ch] font-home-display font-normal text-cream text-[clamp(2rem,3.5vw+0.5rem,3.5rem)] leading-[1.1]">
          “Wait, who has Mia?” Now you can just check
        </h2>
        <div className="mt-12 border-t-[1.5px] border-coral">
          {MOMENTS.map((moment) => (
            <div
              key={moment.lead}
              className="grid gap-4 border-b border-ink-rule py-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-12"
            >
              <p className="font-home-display text-2xl text-cream">{moment.pain}</p>
              <div>
                <p className="font-medium text-cream">{moment.lead}</p>
                <p className="mt-1 leading-7 text-mint-ink">{moment.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
