import type { Metadata } from 'next';
import { GuestStatus } from '@/components/guest/guest-status';
import { isOutingId } from '@/lib/manifest';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ outingId: string }>;
}): Promise<Metadata> {
  const { outingId } = await params;
  return {
    title: { absolute: 'Rallvo' },
    manifest: isOutingId(outingId) ? `/g/${outingId}/manifest.webmanifest` : undefined,
  };
}

export default async function GuestOutingPage({
  params,
}: {
  params: Promise<{ outingId: string }>;
}) {
  const { outingId } = await params;
  return <GuestStatus outingId={outingId} />;
}
