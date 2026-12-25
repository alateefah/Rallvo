import { PageBar } from '@/components/organizer/page-bar';
import { TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { OutingForm } from '@/components/organizer/outing-form';

export default function NewOutingPage() {
  return (
    <>
      <PageBar />
      <div className="flex flex-col gap-4 px-5 py-6">
        <h1 className={TITLE_CLASS}>New outing</h1>
        <OutingForm mode="create" />
      </div>
    </>
  );
}
