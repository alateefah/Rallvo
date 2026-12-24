import { Allow } from 'class-validator';

/**
 * The checkout request has no fields: the server decides the product, price and currency. Because
 * the global pipe uses `forbidNonWhitelisted`, a body that carries an amount or a Price ID is a 400.
 */
export class CheckoutRequestDto {
  // class-validator refuses a class with no rules at all, so this marker is `undefined` in practice.
  @Allow()
  private readonly _none?: never;
}
