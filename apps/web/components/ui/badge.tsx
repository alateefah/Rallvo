import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// Variants follow the status table in docs/DESIGN.md §5.
const badgeVariants = cva('inline-flex items-center rounded px-2 py-1 text-[13px] font-medium', {
  variants: {
    variant: {
      neutral: 'bg-mist text-slate',
      success: 'bg-teal-tint text-teal-deep',
      attention: 'bg-coral-tint text-coral-deep',
      stale: 'border border-dashed border-stale-border bg-stale-tint text-stale',
    },
  },
  defaultVariants: { variant: 'neutral' },
});

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {variant === 'stale' && (
        // DESIGN §5: the out-of-date state always carries a clock icon.
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="mr-1 shrink-0"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      )}
      {children}
    </span>
  );
}

export { Badge, badgeVariants };
