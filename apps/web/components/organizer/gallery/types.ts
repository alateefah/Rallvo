import type { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import type Link from 'next/link';

export interface FieldProps {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  hintId?: string;
  labelId?: string;
  children: ReactNode;
}

export type GalleryButtonVariant = 'primary' | 'quiet';

export interface GalleryButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GalleryButtonVariant;
}

export interface GalleryButtonLinkProps
  extends
    Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>,
    Pick<React.ComponentProps<typeof Link>, 'href'> {
  variant?: GalleryButtonVariant;
}

export interface NoticeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'error' | 'success';
}
