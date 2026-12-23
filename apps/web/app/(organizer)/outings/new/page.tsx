import { PageBar } from '@/components/organizer/page-bar';
import { OutingForm } from '@/components/organizer/outing-form';

export default function NewOutingPage() {
  return (
    <>
      <PageBar />
      <div className="flex flex-col gap-4 px-5 py-6">
        <h1 className="text-[26px] font-bold">New outing</h1>
        <OutingForm mode="create" />
      </div>
    </>
  );
}
