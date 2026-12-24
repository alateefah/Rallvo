const QUESTIONS = [
  [
    'Does Rallvo track children?',
    "No. Adults share updates by choice. Rallvo doesn't collect device locations, and children don't need accounts or phones.",
  ],
  [
    'Does Rallvo replace an adult or venue staff?',
    "No. Rallvo helps adults communicate. It doesn't replace supervision, emergency response or venue safety procedures.",
  ],
  [
    'Who can use it?',
    'Families travelling together, and the trusted adults with them: parents, grandparents, relatives and friends.',
  ],
];

export function Questions() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
      <div className="grid gap-10 lg:grid-cols-[.55fr_1.45fr]">
        <h2 className="text-4xl font-bold">Questions</h2>
        <div className="divide-y divide-line-soft border-y border-line-soft">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="group py-5">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-bold">
                {question}
                <span className="text-coral-ink transition group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="max-w-2xl pt-3 leading-7 text-ink/75">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
