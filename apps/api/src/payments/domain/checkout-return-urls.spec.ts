import { checkoutReturnUrls } from './checkout-return-urls';

describe('checkoutReturnUrls', () => {
  it('builds the success and cancelled pages of the outing', () => {
    expect(checkoutReturnUrls('https://web.test', 'o1')).toEqual({
      successUrl: 'https://web.test/outings/o1/checkout/success',
      cancelUrl: 'https://web.test/outings/o1/checkout/cancelled',
    });
  });
});
