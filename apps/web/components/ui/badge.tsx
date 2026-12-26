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
    },
  },
  defaultVariants: { variant: 'neutral' },
});

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {children}
    </span>
  );
}

export { Badge, badgeVariants };
