import { GuestStatus } from '@/components/guest/guest-status';

export const metadata = { title: { absolute: 'Rallvo' } };

export default async function GuestOutingPage({
  params,
}: {
  params: Promise<{ outingId: string }>;
}) {
  const { outingId } = await params;
  return <GuestStatus outingId={outingId} />;
}
