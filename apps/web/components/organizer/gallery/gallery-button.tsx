import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { GALLERY_BUTTON_PRIMARY, GALLERY_BUTTON_QUIET } from '@/components/landing/home-styles';
import { BUTTON_DISABLED_CLASS } from './gallery-classes';
import type { GalleryButtonLinkProps, GalleryButtonProps, GalleryButtonVariant } from './types';

const VARIANT_CLASS: Record<GalleryButtonVariant, string> = {
  primary: GALLERY_BUTTON_PRIMARY,
  quiet: GALLERY_BUTTON_QUIET,
};

export const GalleryButton = React.forwardRef<HTMLButtonElement, GalleryButtonProps>(
  ({ variant = 'primary', className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(VARIANT_CLASS[variant], BUTTON_DISABLED_CLASS, className)}
      {...props}
    />
  ),
);
GalleryButton.displayName = 'GalleryButton';

export const GalleryButtonLink = React.forwardRef<HTMLAnchorElement, GalleryButtonLinkProps>(
  ({ variant = 'primary', className, ...props }, ref) => (
    <Link
      ref={ref}
      className={cn('inline-flex items-center justify-center', VARIANT_CLASS[variant], className)}
      {...props}
    />
  ),
);
GalleryButtonLink.displayName = 'GalleryButtonLink';
