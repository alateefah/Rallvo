import * as React from 'react';
import { cn } from '@/lib/utils';
import { INPUT_CLASS, LOCKED_INPUT_CLASS } from './gallery-classes';

export const SelectInput = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, disabled, ...props }, ref) => (
  <select
    ref={ref}
    disabled={disabled}
    className={cn(INPUT_CLASS, disabled && LOCKED_INPUT_CLASS, className)}
    {...props}
  />
));
SelectInput.displayName = 'SelectInput';
