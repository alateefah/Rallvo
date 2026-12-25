import { cn } from '@/lib/utils';
import type { NoticeProps } from './types';

const VARIANT_CLASS = {
  error: 'bg-coral-tint text-coral-deep',
  success: 'bg-teal-tint text-teal-deep',
} as const;

// The caller sets role: "alert" for errors, "status" for confirmations.
export function Notice({ variant = 'error', className, ...props }: NoticeProps) {
  return (
    <div
      className={cn('rounded px-4 py-3 text-sm', VARIANT_CLASS[variant], className)}
      {...props}
    />
  );
}
