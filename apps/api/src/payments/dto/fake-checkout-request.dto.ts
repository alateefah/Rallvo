import { IsIn } from 'class-validator';

export const FAKE_CHECKOUT_OUTCOMES = ['paid', 'declined', 'cancel'] as const;
export type FakeCheckoutOutcome = (typeof FAKE_CHECKOUT_OUTCOMES)[number];

export class FakeCheckoutRequestDto {
  @IsIn(FAKE_CHECKOUT_OUTCOMES)
  outcome!: FakeCheckoutOutcome;
}
