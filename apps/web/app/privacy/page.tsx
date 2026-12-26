import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/components/legal-page';
import { LEGAL } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'How Rallvo handles your information.',
  openGraph: {
    title: 'Privacy policy',
    description: 'How Rallvo handles your information.',
    url: '/privacy',
    siteName: 'Rallvo',
    type: 'website',
  },
};

const EMAIL = (
  <a className="font-semibold text-teal underline" href="mailto:hello@rallvo.com">
    hello@rallvo.com
  </a>
);

// While a value is blank the sentence drops that part instead of showing a gap.
const runBy = [
  LEGAL.businessName,
  LEGAL.businessName && LEGAL.province,
  LEGAL.businessName && LEGAL.province && 'Canada',
]
  .filter(Boolean)
  .join(', ');

const sections: LegalSection[] = [
  {
    id: 'who-we-are',
    heading: 'Who we are',
    body: (
      <p>
        {runBy ? `Rallvo is run by ${runBy}. ` : ''}Questions about privacy go to {EMAIL}.
      </p>
    ),
  },
  {
    id: 'what-we-collect',
    heading: 'What we collect',
    body: (
      <ul className="list-disc space-y-3 pl-5">
        <li>
          <strong>When you contact us through the resort form:</strong> your name, work email, the
          resort or attraction you represent, and your message.
        </li>
        <li>
          <strong>When you try the demo:</strong> nothing. The demo uses fictional people and runs
          in your browser.
        </li>
        <li>
          <strong>When an organizer sets up an outing group:</strong> the organizer&apos;s email
          address, used to sign in, the organizer&apos;s and each adult&apos;s name, each
          child&apos;s first name or nickname with an optional age range and a guardian, and what
          participants report during the outing, such as questions, alerts, replies and places. The
          website doesn&apos;t ask for an email or phone number from group members.
        </li>
        <li>
          <strong>When something goes wrong:</strong> error reports with technical details about the
          problem, and performance data from a sample of visits. We have switched off IP-address
          storage, and we don&apos;t record your screen or what you type.
        </li>
      </ul>
    ),
  },
  {
    id: 'why-we-use-it',
    heading: 'Why we use it',
    body: (
      <p>
        To reply to your enquiry and set up a call about a pilot, and to fix problems with the site.
        We don&apos;t sell your information or use it for advertising.
      </p>
    ),
  },
  {
    id: 'who-we-share-it-with',
    heading: 'Who we share it with',
    body: (
      <>
        <p>
          Only the services that run Rallvo: our website is hosted by Vercel, and our API and
          database are hosted by Amazon Web Services. Our email delivery service sends your enquiry
          to our inbox, so the Rallvo inbox also receives it, and we use it to reply to you. Sentry
          receives error reports and performance data from a sample of visits.
        </p>
        <p>Enquiries are stored on servers in the United States (Amazon Web Services).</p>
      </>
    ),
  },
  {
    id: 'how-long-we-keep-it',
    heading: 'How long we keep it',
    body: (
      <p>
        {LEGAL.contactRetention
          ? `Contact enquiries: ${LEGAL.contactRetention}, then they are deleted automatically. The emails about them in our inbox are deleted on the same schedule. `
          : ''}
        Error reports: as long as Sentry keeps them under our plan&apos;s retention period.
      </p>
    ),
  },
  {
    id: 'outing-groups',
    heading: 'Outing groups',
    body: (
      <p>
        When an organizer ends an outing, or it reaches its end time, the organizer can open and
        download an end-of-outing report for 24 hours. It lists the adults, the children and what
        participants reported in the group. Rallvo deletes the group&apos;s details 24 hours after
        the outing ends. Copies the organizer downloads are not affected.
      </p>
    ),
  },
  {
    id: 'children',
    heading: 'Children',
    body: (
      <p>
        The organizer can add a child to an outing group, with a first name or nickname, an optional
        age range and a guardian from the group. Adults in the group see these details so the group
        can coordinate during the outing. Rallvo deletes them with the group&apos;s details 24 hours
        after the outing ends. The website doesn&apos;t ask children themselves for information.
      </p>
    ),
  },
  {
    id: 'your-choices',
    heading: 'Your choices',
    body: <p>You can ask to see, correct or delete your information by emailing {EMAIL}.</p>,
  },
  {
    id: 'changes',
    heading: 'Changes',
    body: (
      <p>
        {LEGAL.lastUpdated
          ? "If we change this policy, we'll update the date above."
          : "If we change this policy, we'll update this page."}
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Privacy policy"
      title="How Rallvo handles your information"
      sections={sections}
    />
  );
}
