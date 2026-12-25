import { OrganizerNav } from '@/components/organizer/organizer-nav';

export default function OutingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrganizerNav />
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col">{children}</div>
    </>
  );
}
