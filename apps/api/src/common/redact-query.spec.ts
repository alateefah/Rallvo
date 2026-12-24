import { buildQueryRedactor } from './redact-query';

describe('buildQueryRedactor', () => {
  it('replaces the full URL with the path, encoded or decoded', () => {
    const { replaceUrl, redactForLog } = buildQueryRedactor('/x?token=a%20b', '/x');
    expect(replaceUrl('Cannot GET /x?token=a%20b')).toBe('Cannot GET /x');
    expect(replaceUrl('Cannot GET /x?token=a b')).toBe('Cannot GET /x');
    expect(redactForLog('Cannot GET /x?token=a%20b')).toBe('Cannot GET /x');
  });

  it('leaves the words of client messages alone', () => {
    const { replaceUrl } = buildQueryRedactor('/items?status=active', '/items');
    expect(replaceUrl('status must be one of active, archived')).toBe(
      'status must be one of active, archived',
    );
  });

  it('redacts every key=value pair in logs, however short', () => {
    const { redactForLog } = buildQueryRedactor('/x?pin=123&e=1', '/x');
    expect(redactForLog('lookup failed for pin=123 and e=1')).toBe(
      'lookup failed for [redacted] and [redacted]',
    );
  });

  it('redacts bare values of sensitive keys in logs, encoded or decoded', () => {
    const { redactForLog } = buildQueryRedactor('/x?token=a%20b%20c&phone=%2B15550100', '/x');
    expect(redactForLog('bad token a b c')).toBe('bad token [redacted]');
    expect(redactForLog('raw a%20b%20c')).toBe('raw [redacted]');
    expect(redactForLog('phone +15550100 invalid')).toBe('phone [redacted] invalid');
  });

  it('does not mangle logs with ordinary or short values', () => {
    const { redactForLog } = buildQueryRedactor('/x?type=Error&env=node&e=1', '/x');
    expect(redactForLog('Error: boom\n    at node_modules/x.js:1:10')).toBe(
      'Error: boom\n    at node_modules/x.js:1:10',
    );
    expect(redactForLog('email must be an email')).toBe('email must be an email');
  });

  it('leaves text alone when there is no query string', () => {
    const { replaceUrl, redactForLog } = buildQueryRedactor('/x', '/x');
    expect(replaceUrl('email must be an email')).toBe('email must be an email');
    expect(redactForLog('email must be an email')).toBe('email must be an email');
  });

  it('copes with malformed encoding', () => {
    const { redactForLog } = buildQueryRedactor('/x?code=%E0%A4%A', '/x');
    expect(redactForLog('value %E0%A4%A here')).toBe('value [redacted] here');
  });

  it('redacts route parameter values from logged text, in every encoding', () => {
    const redactor = buildQueryRedactor(
      '/v1/outings/parent%40example.com',
      '/v1/outings/parent%40example.com',
      ['parent@example.com'],
    );
    expect(redactor.redactForLog('no outing for parent@example.com')).toBe(
      'no outing for [redacted]',
    );
    expect(redactor.redactForLog('GET /v1/outings/parent%40example.com')).toBe(
      'GET /v1/outings/[redacted]',
    );
  });

  it('leaves short parameter values alone so ids like "42" do not mangle stacks', () => {
    const redactor = buildQueryRedactor('/v1/outings/42', '/v1/outings/42', ['42']);
    expect(redactor.redactForLog('at line 42')).toBe('at line 42');
  });

  it('redacts submitted body values (and their trimmed, lower-cased forms) from logs only', () => {
    const redactor = buildQueryRedactor(
      '/v1/contact',
      '/v1/contact',
      [],
      ['  Leaky Larry ', ' Larry@Example.com', 'ab'],
    );
    const text = 'insert failed for Leaky Larry <larry@example.com> ab';
    expect(redactor.redactForLog(text)).toBe('insert failed for [redacted] <[redacted]> ab');
    // Client-facing messages keep their words.
    expect(redactor.replaceUrl(text)).toBe(text);
  });

  it('redacts the JSON-escaped form of a body value holding a quote or newline', () => {
    const value = 'He said "hi"\nthen left';
    const redactor = buildQueryRedactor('/x', '/x', [], [value]);
    const quoted = JSON.stringify(value).slice(1, -1);
    expect(quoted).not.toBe(value);
    expect(redactor.redactForLog(`bad argument message: ${quoted}!`)).toBe(
      'bad argument message: [redacted]!',
    );
  });
});
