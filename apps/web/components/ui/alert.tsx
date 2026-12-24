import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const alertVariants = cva('rounded-xl px-4 py-3 text-sm', {
  variants: {
    variant: {
      // Errors: coral-deep on coral-tint (docs/DESIGN.md §4).
      error: 'bg-coral-tint text-coral-deep',
      success: 'bg-teal-tint text-teal-deep',
    },
  },
  defaultVariants: { variant: 'error' },
});

// The caller sets role: "alert" for errors, "status" for confirmations.
const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div ref={ref} className={cn(alertVariants({ variant }), className)} {...props} />
));
Alert.displayName = 'Alert';

export { Alert };
