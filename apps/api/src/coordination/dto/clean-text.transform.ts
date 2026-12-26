import { Transform } from 'class-transformer';
import { cleanText } from '../domain/clean-text';

/**
 * Strips control characters and trims a string field; an empty result becomes absent. The length
 * limit is left to `@MaxLength` so an over-long value fails with the global validation shape.
 * Non-strings pass through untouched so `@IsString` rejects them.
 */
export const CleanedText = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? (cleanText(value, Number.MAX_SAFE_INTEGER) ?? undefined) : value,
  );
