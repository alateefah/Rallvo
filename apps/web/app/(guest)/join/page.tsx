import { JoinForm } from '@/components/guest/join-form';

// Never the organizer's or outing's name: a child's name can be in it.
export const metadata = { title: { absolute: 'Rallvo' } };

export default function JoinPage() {
  return <JoinForm />;
}
