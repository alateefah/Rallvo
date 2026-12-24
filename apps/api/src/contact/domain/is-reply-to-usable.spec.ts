import { isReplyToUsable } from './is-reply-to-usable';

describe('isReplyToUsable', () => {
  it.each(['pilot@example.com', 'first.last+tag@mail.example.co.uk', "o'neil@x-y.ca"])(
    'accepts %s',
    (address) => expect(isReplyToUsable(address)).toBe(true),
  );

  it.each([
    'josé@resort.ca',
    'a,b@x.com',
    '"q"@x.com',
    '<a@x.com>',
    'a@b@c.com',
    'a b@x.com',
    'a(b)@x.com',
    'a;b@x.com',
    'a:b@x.com',
    'a\\b@x.com',
    'a@localhost',
    '@x.com',
    'a@.com',
    'a@x.com\n',
    '',
  ])('rejects %j', (address) => expect(isReplyToUsable(address)).toBe(false));
});
