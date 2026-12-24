import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CONTACT_LIMITS } from '@rallvo/shared';
import { ContactForm } from './contact-form';
import { submitContactRequest } from '@/lib/contact-api';

jest.mock('@/lib/contact-api', () => ({ submitContactRequest: jest.fn() }));
const submit = submitContactRequest as jest.MockedFunction<typeof submitContactRequest>;

beforeEach(() => submit.mockReset());

async function fillAll(user: ReturnType<typeof userEvent.setup>, name = 'Sam Lee') {
  await user.type(screen.getByLabelText('Your name'), name);
  await user.type(screen.getByLabelText('Work email'), 'sam@example.com');
  await user.type(screen.getByLabelText('Resort or attraction'), 'Example Resort');
}

describe('ContactForm', () => {
  it('client errors show inline with role=alert and focus the first invalid field', async () => {
    const user = userEvent.setup();
    render(<ContactForm apiUrl="https://api.example.com" />);
    await user.type(screen.getByLabelText('Your name'), 'Sam');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const email = screen.getByLabelText('Work email');
    expect(email).toHaveFocus();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain(
      'Enter your email so we can reply.',
    );
    expect(email).toHaveAccessibleDescription('Enter your email so we can reply.');
    expect(submit).not.toHaveBeenCalled();
  });

  it('sending disables the button and a second submit sends nothing', async () => {
    const user = userEvent.setup();
    submit.mockReturnValue(new Promise(() => {}));
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    const form = container.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(submit).toHaveBeenCalledTimes(1);
    const button = screen.getByRole('button', { name: 'Sending…' });
    expect(button).toBeDisabled();
    expect(screen.getByLabelText('Your name')).toBeEnabled();
  });

  it('sent replaces the form with a status panel showing the typed name and email as text', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'sent' });
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user, '<b>Test</b>');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveFocus();
    expect(status).toHaveTextContent('Thanks, <b>Test</b>. Your message is with us.');
    expect(status).toHaveTextContent("We'll reply by email to sam@example.com.");
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('form')).toBeNull();
  });

  it('server field errors show inline', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({
      kind: 'invalid',
      fields: { organisation: 'Enter your resort or attraction.' },
    });
    render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your resort or attraction.');
    expect(screen.getByLabelText('Resort or attraction')).toHaveFocus();
    expect(screen.getByLabelText('Resort or attraction')).toHaveAttribute('aria-invalid', 'true');
  });

  it("failed keeps the fields' values and shows the alert", async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'failed' });
    render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "That didn't go through. Try again, or email hello@rallvo.com.",
    );
    expect(alert).toHaveFocus();
    expect(screen.getByRole('link', { name: 'hello@rallvo.com' })).toHaveAttribute(
      'href',
      'mailto:hello@rallvo.com',
    );
    expect(screen.getByLabelText('Your name')).toHaveValue('Sam Lee');
    expect(screen.getByLabelText('Work email')).toHaveValue('sam@example.com');
  });

  it('rate_limited shows the email-instead message with a mailto link and keeps the values', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'rate_limited' });
    render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many messages. Please email hello@rallvo.com instead.');
    expect(alert).toHaveFocus();
    expect(screen.getByRole('link', { name: 'hello@rallvo.com' })).toHaveAttribute(
      'href',
      'mailto:hello@rallvo.com',
    );
    expect(screen.getByLabelText('Your name')).toHaveValue('Sam Lee');
    expect(screen.getByLabelText('Work email')).toHaveValue('sam@example.com');
  });

  it('failed, then retry, then success', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValueOnce({ kind: 'failed' }).mockResolvedValueOnce({ kind: 'sent' });
    render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your message is with us.');
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('sends the honeypot value and the apiUrl', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'sent' });
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.type(container.querySelector('input[name="hp_field"]') as HTMLInputElement, 'x');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(submit).toHaveBeenCalledWith(
      'https://api.example.com',
      expect.objectContaining({ website: 'x', name: 'Sam Lee' }),
    );
  });

  it('the honeypot is not focusable', async () => {
    const user = userEvent.setup();
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    expect(container.querySelector('input[name="website"]')).toBeNull();
    const hp = container.querySelector('input[name="hp_field"]') as HTMLInputElement;
    expect(hp).toHaveAttribute('id', 'hp_field');
    expect(hp).toHaveAttribute('tabindex', '-1');
    expect(hp).toHaveAttribute('autocomplete', 'off');
    expect(hp.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(hp.style.display).not.toBe('none');
    for (let i = 0; i < 8; i++) {
      await user.tab();
      expect(hp).not.toHaveFocus();
    }
  });

  it('every input has a visible label and the CONTACT_LIMITS maxLength', () => {
    render(<ContactForm apiUrl="https://api.example.com" />);
    expect(screen.getByLabelText('Your name')).toHaveAttribute(
      'maxlength',
      `${CONTACT_LIMITS.name}`,
    );
    expect(screen.getByLabelText('Work email')).toHaveAttribute(
      'maxlength',
      `${CONTACT_LIMITS.email}`,
    );
    expect(screen.getByLabelText('Resort or attraction')).toHaveAttribute(
      'maxlength',
      `${CONTACT_LIMITS.organisation}`,
    );
    expect(screen.getByLabelText('Message (optional)')).toHaveAttribute(
      'maxlength',
      `${CONTACT_LIMITS.message}`,
    );
  });

  it('links the privacy note to /privacy', () => {
    render(<ContactForm apiUrl="https://api.example.com" />);
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });

  it('field errors use the light error style with role alert', async () => {
    const user = userEvent.setup();
    render(<ContactForm apiUrl="https://api.example.com" />);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    const alert = screen.getAllByRole('alert')[0];
    expect(alert).toHaveClass('text-coral-deep', 'bg-coral-tint', 'rounded');
  });

  it('a 429 shows the same light style', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'rate_limited' });
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('alert');
    const failed = container.querySelector('#contact-failed') as HTMLElement;
    expect(failed).toHaveClass('text-coral-deep', 'bg-coral-tint', 'rounded');
    expect(screen.getByRole('link', { name: 'hello@rallvo.com' })).toHaveAttribute(
      'href',
      'mailto:hello@rallvo.com',
    );
  });

  it('the sent message is a light status panel that wraps long names', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'sent' });
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user, 'A'.repeat(CONTACT_LIMITS.name));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('status');
    const sent = container.querySelector('#contact-sent') as HTMLElement;
    expect(sent).toHaveAttribute('role', 'status');
    expect(sent).toHaveClass('break-words', 'text-teal-deep', 'bg-teal-tint', 'rounded');
    const first = sent.querySelector('p') as HTMLElement;
    expect(first).toHaveClass('font-medium');
    expect(first).not.toHaveClass('font-bold');
    expect(first).not.toHaveClass('font-semibold');
  });

  it('controls use the coral-ink outline and no ring', () => {
    render(<ContactForm apiUrl="https://api.example.com" />);
    const controls = [
      screen.getByLabelText('Your name'),
      screen.getByLabelText('Message (optional)'),
      screen.getByRole('button', { name: 'Send' }),
    ];
    for (const el of controls) {
      expect(el).toHaveClass('focus-visible:ring-0', 'focus-visible:outline-coral-ink');
      expect(el).toHaveClass('disabled:opacity-50');
      expect(el).not.toHaveClass('focus-visible:ring-2');
    }
    expect(controls[2]).toHaveClass('bg-ink');
  });

  it('fields are underlined light inputs', () => {
    render(<ContactForm apiUrl="https://api.example.com" />);
    for (const label of ['Your name', 'Message (optional)']) {
      expect(screen.getByLabelText(label)).toHaveClass(
        'rounded-none',
        'border-0',
        'border-b',
        'border-line',
        'bg-transparent',
        'text-ink',
      );
    }
  });

  it('the privacy line is muted with a coral-ink underlined link', () => {
    render(<ContactForm apiUrl="https://api.example.com" />);
    const link = screen.getByRole('link', { name: 'Privacy policy' });
    expect(link).toHaveClass('decoration-coral-ink');
    expect(link.parentElement).toHaveClass('text-muted');
  });

  it('uses no bold weights anywhere in the form', async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ kind: 'failed' });
    const { container } = render(<ContactForm apiUrl="https://api.example.com" />);
    await fillAll(user);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('alert');
    expect(container.querySelector('.font-bold, .font-semibold')).toBeNull();
  });
});
