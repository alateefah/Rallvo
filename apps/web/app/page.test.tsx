import { render, screen, within } from '@testing-library/react';
import { formatCad, GROUP_PASS } from '@rallvo/shared';
import ReactDOM from 'react-dom';
import HomePage, { metadata, viewport } from './page';
import { metadata as rootMetadata, viewport as rootViewport } from './layout';
import * as styles from '../components/landing/home-styles';
import PrivacyPage from './privacy/page';
import TermsPage from './terms/page';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../tailwind.config';

jest.mock('react-dom', () => ({
  ...jest.requireActual('react-dom'),
  preload: jest.fn(),
}));

const ALLOWED = [
  '/demo',
  '#contact',
  '#how',
  '#families',
  '#partners',
  '#pricing',
  '/privacy',
  '/terms',
  '/',
  'mailto:hello@rallvo.com',
  'https://commons.wikimedia.org/wiki/File:Swimming_Pool_in_a_hotel_in_Tamil_Nadu_03.jpg',
  'https://creativecommons.org/licenses/by-sa/4.0/',
];
const original = process.env.NEXT_PUBLIC_API_URL;

afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = original;
});

describe('HomePage with the API configured', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com';
  });

  it('every link goes somewhere that works', () => {
    const { container } = render(<HomePage />);
    const hrefs = [...container.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')!);
    expect(hrefs.length).toBeGreaterThan(10);
    for (const href of hrefs) {
      expect(ALLOWED).toContain(href);
      expect(href).not.toContain('subject=');
    }
  });

  it('styles the contact band as ink with a light form card', () => {
    const { container } = render(<HomePage />);
    const contact = container.querySelector('#contact') as HTMLElement;
    expect(contact).toHaveClass('bg-ink');
    const mail = within(contact)
      .getAllByRole('link', { name: 'hello@rallvo.com' })
      .find((a) => !a.closest('.bg-card')) as HTMLElement;
    expect(mail.className).toContain('decoration-coral-light');
    const card = contact.querySelector('form')?.closest('.bg-card') as HTMLElement;
    expect(card).toHaveClass('shadow-lift');
  });

  it('every in-page anchor has a matching id', () => {
    const { container } = render(<HomePage />);
    const anchors = [...container.querySelectorAll('a[href^="#"]')].map((a) =>
      a.getAttribute('href')!.slice(1),
    );
    expect(anchors.length).toBeGreaterThan(0);
    for (const id of anchors) expect(container.querySelector(`#${id}`)).not.toBeNull();
  });

  it('spot-checks the approved copy', () => {
    const { container } = render(<HomePage />);
    for (const heading of [
      'Who has the kids, and since when',
      'For families',
      '“Wait, who has Mia?” Now you can just check',
      'Bring Rallvo to your guests',
      'Questions',
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(
      within(container.querySelector('#partners') as HTMLElement).getByRole('heading', {
        level: 2,
        name: 'For resorts & attractions',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('For resorts & attractions', { selector: '#contact p' })).toBeNull();
    for (const lead of [
      'Everyone on the trip knows who has the kids',
      'A calmer day for families, and for your staff',
    ]) {
      expect(screen.getByText(lead)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: lead })).toBeNull();
    }
    expect(screen.queryByText('How it works', { selector: 'p' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'How it works' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Explore the demo' })).toHaveLength(3);
    expect(
      screen.getByText(
        'Adults on your trip share who has each child, and when, without giving children another device.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Built for families on a trip, and for the resorts and attractions that host them.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Stay close. Stay in the moment.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Resorts: talk to us' })).toHaveAttribute(
      'href',
      '#contact',
    );
    expect(screen.getByRole('link', { name: 'Talk to us about a pilot' })).toHaveAttribute(
      'href',
      '#contact',
    );
    expect(screen.getByRole('link', { name: 'Try the demo' })).toHaveAttribute('href', '/demo');
    expect(
      screen.getByText(/One payment of C\$14\.99 covers the whole group for up to 7 days\./),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Available when sign-up opens.')).toHaveLength(1);
    expect(screen.getByText('+ applicable taxes')).toBeInTheDocument();
    expect(screen.getByText(/© \d{4} Rallvo\. All rights reserved\./)).toBeInTheDocument();
  });

  it('how it works says each update shows when it was shared', () => {
    render(<HomePage />);
    expect(
      screen.getByText(
        'Each update shows when it was shared, so nobody mistakes an old one for now.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps every family and resort point', () => {
    render(<HomePage />);
    for (const point of [
      "Start an outing for your trip and invite the adults you're travelling with.",
      'Ask “Can someone watch Mia?” and see who said yes, and when.',
      'Every update says who shared it and how long ago.',
      "Children don't need a phone or an account.",
      `One payment of ${formatCad(GROUP_PASS.amountMinor)} covers the whole group for up to ${GROUP_PASS.maxDurationDays} days.`,
      'Families who split up between pools, dining and activities stay coordinated in one place.',
      "Works alongside your kids' club, lifeguards and staff procedures, never instead of them.",
      'Nothing to install or hand out: guests use their own phones.',
      "We're choosing a few pilot partners. Start with one property.",
    ]) {
      expect(screen.getByText(point)).toBeInTheDocument();
    }
  });

  it('styles the audience split and How it works for the gallery look', () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector('#partners')).toHaveClass('bg-sand');
    expect(screen.getByRole('link', { name: 'Talk to us about a pilot' }).className).toContain(
      'hover:bg-card',
    );
    const nums = [
      ...(container.querySelector('#how') as HTMLElement).querySelectorAll('[aria-hidden="true"]'),
    ];
    expect(nums.map((n) => n.textContent)).toEqual(['01', '02', '03']);
    for (const text of [
      'Five adults, three kids, one water park, and the updates are spread across four group chats.',
      'You need two minutes for the bathroom with Theo, but someone has to stay with Mia.',
      '“I saw her by the slides.” That was forty minutes ago.',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('keeps the sections in the approved order', () => {
    const { container } = render(<HomePage />);
    const ids = [...container.querySelectorAll('#families,#partners,#how,#pricing,#contact')].map(
      (el) => el.id,
    );
    expect(ids).toEqual(['families', 'partners', 'how', 'pricing', 'contact']);
  });

  it('has the footer outside the main landmark', () => {
    render(<HomePage />);
    const footer = screen.getByRole('contentinfo');
    expect(screen.getByRole('main')).not.toContainElement(footer);
    expect(screen.getByRole('main')).not.toContainElement(
      screen.getByRole('navigation', { name: 'Site' }),
    );
  });

  it('the removed sections are gone', () => {
    const { container } = render(<HomePage />);
    const text = container.textContent ?? '';
    for (const gone of [
      'The coordination gap',
      'See the group view in action',
      'Join early access',
      'Early access',
    ]) {
      expect(text).not.toContain(gone);
    }
  });

  it('uses no banned word in the page text', () => {
    const { container } = render(<HomePage />);
    expect(container.textContent ?? '').not.toMatch(
      /\b(safe|tracked|guaranteed|found|monitor|monitoring)\b/i,
    );
  });

  it('renders the form', () => {
    render(<HomePage />);
    for (const label of ['Your name', 'Work email', 'Resort or attraction', 'Message (optional)']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });
});

describe('HomePage page-wide rules', () => {
  it('has no arrow, no heading ending in a full stop, no eyebrow, no bold', () => {
    const { container } = render(<HomePage />);
    expect(container.textContent ?? '').not.toContain('→');
    for (const h of container.querySelectorAll('h1,h2,h3')) {
      expect((h.textContent ?? '').trim().endsWith('.')).toBe(false);
    }
    expect(container.querySelector('.eyebrow')).toBeNull();
    expect(container.querySelectorAll('.font-bold,.font-semibold')).toHaveLength(0);
    for (const el of container.querySelectorAll('.font-home-display')) {
      expect(el.querySelector('strong')).toBeNull();
    }
  });

  it('keeps the Questions copy word for word', () => {
    render(<HomePage />);
    const questions: [string, string][] = [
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
    for (const [q, a] of questions) {
      expect(screen.getByText(q, { selector: 'summary' })).toBeInTheDocument();
      expect(screen.getByText(a)).toBeInTheDocument();
    }
  });
});

describe('HomePage hero', () => {
  it('has a decorative photo and no Palm Cove outside the outing card', () => {
    const { container } = render(<HomePage />);
    const img = container.querySelector('img[src*="/images/pool.jpg"]');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
    expect(img!.closest('[aria-hidden="true"]')).not.toBeNull();
    const region = screen.getByRole('region', { name: 'Example outing (fictional)' });
    const outside = [...container.querySelectorAll('*')].filter(
      (el) =>
        !region.contains(el) &&
        [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.includes('Palm Cove'),
        ),
    );
    expect(outside).toHaveLength(0);
  });
});

describe('HomePage without an API', () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
  });

  it('every link goes somewhere that works', () => {
    const { container } = render(<HomePage />);
    const hrefs = [...container.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')!);
    expect(hrefs.length).toBeGreaterThan(10);
    for (const href of hrefs) {
      expect(ALLOWED).toContain(href);
      expect(href).not.toContain('subject=');
    }
  });

  it('puts the no-API line in the light card', () => {
    const { container } = render(<HomePage />);
    const card = container.querySelector('#contact .bg-card') as HTMLElement;
    expect(card).toHaveClass('shadow-lift');
    expect(within(card).getByRole('link', { name: 'hello@rallvo.com' }).className).toContain(
      'decoration-coral-ink',
    );
  });

  it('renders the no-API line and no form', () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector('form')).toBeNull();
    const mailLinks = screen.getAllByRole('link', { name: 'hello@rallvo.com' });
    expect(mailLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of mailLinks) expect(link).toHaveAttribute('href', 'mailto:hello@rallvo.com');
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'P' &&
          el.textContent ===
            "Tell us about your property at hello@rallvo.com and we'll set up a short call about a pilot.",
      ),
    ).toBeInTheDocument();
  });
});

describe('LegalPage landmarks', () => {
  it('has the footer outside the main landmark', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('main')).not.toContainElement(screen.getByRole('contentinfo'));
  });

  it.each([
    ['Privacy', PrivacyPage],
    ['Terms', TermsPage],
  ])('%s keeps the default footer with the tagline', (_name, Page) => {
    render(<Page />);
    expect(screen.getByText('Better experiences, together.')).toBeInTheDocument();
  });
});

describe('HomePage metadata', () => {
  it('has its own title, description and theme colour', () => {
    const title = 'Rallvo: who has the kids, and since when';
    const description =
      'Families on a trip share which adult has each child, and when. Built for travelling families and the resorts that host them.';
    expect(metadata.title).toEqual({ absolute: title });
    expect(metadata.description).toBe(description);
    expect(metadata.openGraph).toMatchObject({
      title,
      description,
      url: '/',
      siteName: 'Rallvo',
      type: 'website',
    });
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', title, description });
    expect(viewport.themeColor).toBe('#FBFAF6');
  });

  it('leaves the root layout metadata alone, so Privacy and Terms keep their titles', () => {
    expect(rootMetadata.title).toEqual({
      default: 'Rallvo — Better experiences, together',
      template: '%s | Rallvo',
    });
    expect(rootViewport.themeColor).toBe('#FBFAF6');
  });

  it('preloads Sentient Light for the homepage only', () => {
    const preload = ReactDOM.preload as jest.Mock;
    preload.mockClear();
    render(<HomePage />);
    expect(preload).toHaveBeenCalledWith('/fonts/sentient/Sentient-Light.woff2', {
      as: 'font',
      type: 'font/woff2',
      crossOrigin: 'anonymous',
    });
    preload.mockClear();
    render(<PrivacyPage />);
    render(<TermsPage />);
    expect(preload).not.toHaveBeenCalled();
  });

  it('puts the font variables on the homepage wrapper, not on body', () => {
    render(<HomePage />);
    const home = screen.getByTestId('home');
    expect(home.className).toContain('font-home-sans');
    expect(home).toHaveClass('bg-cream', 'text-ink-soft');
    expect(home).not.toHaveClass('bg-ink');
    expect(home.className).not.toContain('text-mint-ink');
    for (const v of ['Hanken_Grotesk-var', 'IBM_Plex_Mono-var']) {
      expect(home.className).toContain(v);
    }
    expect(home).toContainElement(screen.getByRole('main'));
    expect(home).toContainElement(screen.getByRole('contentinfo'));
  });
});

describe('gallery styles', () => {
  const gallery = Object.entries(styles).filter(([name]) => name.startsWith('GALLERY_'));

  it('never use bold', () => {
    expect(gallery.length).toBeGreaterThan(0);
    for (const [, value] of gallery) {
      expect(value).not.toContain('font-bold');
      expect(value).not.toContain('font-semibold');
    }
  });

  it('uses the right hover and focus colours', () => {
    expect(styles.GALLERY_BUTTON_QUIET_ON_SAND).toContain('hover:bg-card');
    expect(styles.GALLERY_FOCUS).toContain('outline-coral-ink');
    expect(styles.GALLERY_FOCUS_ON_INK).toContain('outline-coral-light');
  });
});

describe('dark leftovers', () => {
  it('the dark tokens are gone', () => {
    const source = readFileSync(join(__dirname, '../tailwind.config.ts'), 'utf8');
    for (const token of ['ink-2', 'ink-3', 'ink-rule', 'mint-ink', 'sage', 'stale-dark']) {
      expect(source).not.toMatch(new RegExp(`\\b${token}\\b`));
    }
    expect(Object.keys(styles).filter((n) => n.startsWith('HOME_'))).toEqual([]);
  });
});

describe('tailwind theme', () => {
  it('has no key in both colors and boxShadow (shadow-x would also set a shadow colour)', () => {
    const extend = (config.theme?.extend ?? {}) as {
      colors?: Record<string, unknown>;
      boxShadow?: Record<string, unknown>;
    };
    const shared = Object.keys(extend.colors ?? {}).filter((k) => k in (extend.boxShadow ?? {}));
    expect(shared).toEqual([]);
  });
});

describe('homepage section anchors', () => {
  it.each(['how', 'families', 'partners', 'pricing', 'contact'])(
    // The html scroll-padding-top in globals.css clears the sticky header; a section margin on top
    // of it would double the gap.
    '#%s has no scroll margin of its own',
    (id) => {
      const { container } = render(<HomePage />);
      expect(container.querySelector(`#${id}`)?.className).not.toMatch(/scroll-mt-/);
    },
  );
});
