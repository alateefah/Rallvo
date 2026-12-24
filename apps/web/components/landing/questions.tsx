import { GALLERY_FOCUS } from './home-styles';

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
    <section className="border-t border-rule bg-cream">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:px-8 md:py-28">
        <h2 className="font-home-display text-4xl font-light text-ink">Questions</h2>
        <div className="border-t border-ink">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="group border-b border-rule py-5">
              <summary
                className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-home-display text-xl font-light text-ink ${GALLERY_FOCUS}`}
              >
                {question}
                <span className="text-coral-ink" aria-hidden="true">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">–</span>
                </span>
              </summary>
              <p className="max-w-[56ch] pt-3 leading-7 text-ink-soft">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
