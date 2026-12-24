import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/components/legal-page';
import { LEGAL } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Terms of use',
  description: 'The terms for using the Rallvo website.',
  openGraph: {
    title: 'Terms of use',
    description: 'The terms for using the Rallvo website.',
    url: '/terms',
    siteName: 'Rallvo',
    type: 'website',
  },
};

const EMAIL = (
  <a className="font-semibold text-teal underline" href="mailto:hello@rallvo.com">
    hello@rallvo.com
  </a>
);

const sections: LegalSection[] = [
  {
    id: 'what-rallvo-is',
    heading: "What Rallvo is and isn't",
    body: (
      <p>
        Rallvo helps travelling families coordinate: adults share updates about who is with a child
        and when. It is not supervision, a way to locate a child, or an emergency service. Always
        follow venue procedures and call local emergency services in an emergency.
      </p>
    ),
  },
  {
    id: 'the-demo',
    heading: 'The demo',
    body: (
      <p>
        The demo shows fictional outings so you can see how Rallvo works. Nothing you do in it is
        saved.
      </p>
    ),
  },
  {
    id: 'contact-form',
    heading: 'Using the contact form',
    body: (
      <p>
        Use the form to tell us about your resort or attraction. Please don&apos;t send information
        about children or anyone else&apos;s personal details.
      </p>
    ),
  },
  {
    id: 'liability',
    heading: 'Liability',
    body: (
      <p>
        The website is provided as it is. To the extent the law allows, Rallvo isn&apos;t liable for
        losses from using it.
      </p>
    ),
  },
  {
    id: 'governing-law',
    heading: 'Governing law',
    body: (
      <p>
        These terms are governed by the laws of{' '}
        {LEGAL.province || 'the province where Rallvo is based'} and the federal laws of Canada that
        apply there.
      </p>
    ),
  },
  {
    id: 'contact',
    heading: 'Contact',
    body: <p>Questions about these terms go to {EMAIL}.</p>,
  },
];

export default function TermsPage() {
  return <LegalPage eyebrow="Terms of use" title="Using the Rallvo website" sections={sections} />;
}
