'use client';

import * as Sentry from '@sentry/nextjs';
import NextError from 'next/error';
import { useEffect } from 'react';

/** Last-resort error page: reports render errors the rest of the app did not catch. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        {/* The App Router exposes no status code here, so 0 shows the generic message. */}
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
