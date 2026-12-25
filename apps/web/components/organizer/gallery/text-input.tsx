import * as React from 'react';
import { cn } from '@/lib/utils';
import { INPUT_CLASS, LOCKED_INPUT_CLASS } from './gallery-classes';

export const TextInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, disabled, ...props }, ref) => (
  <input
    ref={ref}
    disabled={disabled}
    className={cn(INPUT_CLASS, disabled && LOCKED_INPUT_CLASS, className)}
    {...props}
  />
));
TextInput.displayName = 'TextInput';
