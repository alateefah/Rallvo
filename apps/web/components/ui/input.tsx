import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        'h-12 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink placeholder:text-slate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:opacity-60 aria-[invalid=true]:border-coral-deep',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export { Input };
