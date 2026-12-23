const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';

interface MessageSummary {
  ID: string;
  To: { Address: string }[];
}

/** The sign-in link in the newest message sent to `email`, read from Mailpit's API. */
export async function signInLinkFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=200`);
    const { messages } = (await list.json()) as { messages: MessageSummary[] };
    // Mailpit lists newest first.
    const newest = messages.find((m) => m.To.some((to) => to.Address === email));
    if (newest) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${newest.ID}`);
      const { Text } = (await full.json()) as { Text: string };
      const link = Text.match(/https?:\/\/\S+#token=\S+/)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('No sign-in email arrived in Mailpit');
}
