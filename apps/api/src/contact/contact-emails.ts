import type { ContactNotificationInput } from './dto/contact-notification-input.dto';
import { singleLine } from './domain/single-line';

/** Plain-text only; markup in user input stays literal. Never returns html/replyTo. */
export function contactNotificationEmail(input: ContactNotificationInput): {
  subject: string;
  text: string;
} {
  const messageLines = input.message === null ? ['Message: (none)'] : ['Message:', input.message];
  return {
    subject: 'New pilot enquiry',
    text: [
      'New pilot enquiry',
      '',
      `Name: ${singleLine(input.name)}`,
      `Organisation: ${singleLine(input.organisation)}`,
      `Email: ${singleLine(input.email)}`,
      ...messageLines,
      '',
      `Enquiry id: ${input.id}`,
    ].join('\n'),
  };
}
