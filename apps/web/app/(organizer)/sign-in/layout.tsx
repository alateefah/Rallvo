import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteNav tone="home" homeLinks />
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col">{children}</div>
      <SiteFooter tone="home" photoCredit={false} />
    </>
  );
}
