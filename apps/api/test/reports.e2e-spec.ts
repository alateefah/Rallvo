import { PrismaClient } from '@rallvo/database';
import { REPORT_FOOTER } from '../src/reports/domain/report-copy';
import { PurgeService } from '../src/closure/purge.service';
import {
  buildApp,
  coordinationHelpers,
  HOUR,
  T0,
  type Auth,
  type Harness,
} from './support/coordination-harness';

// The harness outing runs T0 + 48 h to T0 + 54 h.
const CLOSED = new Date(T0.getTime() + 54 * HOUR);
const IN_WINDOW = new Date(CLOSED.getTime() + HOUR);
const AFTER_WINDOW = new Date(CLOSED.getTime() + 25 * HOUR);

describe('Reports (integration)', () => {
  const prisma = new PrismaClient();
  let h: Harness;
  let t: ReturnType<typeof coordinationHelpers>;

  beforeAll(async () => {
    h = await buildApp({});
    t = coordinationHelpers(h, prisma);
  });
  afterAll(async () => {
    await h.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.clock.now = new Date(IN_WINDOW);
  });

  const url = (id: string, tail = 'report') => `/v1/outings/${id}/${tail}`;

  /** A closed outing with a guest, a co-organizer, a child, a report and a question. */
  const closedOuting = async (closed = true) => {
    // The API refuses a start in the past, so the outing is created at T0.
    h.clock.now = new Date(T0);
    const s = await t.setup(true);
    h.clock.now = new Date(IN_WINDOW);
    await prisma.outing.update({
      where: { id: s.outingId },
      data: closed
        ? { status: 'completed', closedAt: CLOSED, endedAt: null }
        : { status: 'scheduled' },
    });
    const guest = await t.addMember(s.outingId, { name: 'Sam' });
    const co = await t.addMember(s.outingId, { name: 'Kim', role: 'co_organizer' });
    const child = await t.addChild(s.outingId, 'Ada');
    await t.addReport(s.outingId, child.id, { memberId: guest.member.id, place: 'Pool' });
    await t.addQuestion(s.outingId, child.id, { status: 'unresolved' });
    return { ...s, guest, co, child };
  };

  describe('GET /outings/:id/report', () => {
    it('returns the report JSON to the organizer inside the window', async () => {
      const s = await closedOuting();
      const res = await t.send('get', url(s.outingId), s.org).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toMatchObject({
        header: { name: 'Park day', endedEarly: false },
        footer: REPORT_FOOTER,
        availableUntil: new Date(CLOSED.getTime() + 24 * HOUR).toISOString(),
      });
      const body = res.body as {
        participants: { displayName: string }[];
        children: { name: string }[];
        timeline: { by: string; detail: string | null }[];
      };
      expect(body.participants.map((p) => p.displayName)).toEqual(['Test Organizer', 'Kim', 'Sam']);
      expect(body.children.map((c) => c.name)).toEqual(['Ada']);
      expect(body.timeline.some((e) => e.by === 'Sam' && e.detail === 'Pool')).toBe(true);
    });

    it('is 404 before the outing closes', async () => {
      const s = await closedOuting(false);
      await t.send('get', url(s.outingId), s.org).expect(404);
    });

    it('is 404 once the window is over, even before the purge runs', async () => {
      const s = await closedOuting();
      h.clock.now = new Date(AFTER_WINDOW);
      await t.send('get', url(s.outingId), s.org).expect(404);
    });

    it('is 404 after the purge', async () => {
      const s = await closedOuting();
      await h.app.get(PurgeService).purgeOuting(s.outingId, new Date(IN_WINDOW), { early: true });
      await t.send('get', url(s.outingId), s.org).expect(404);
      await t.send('get', url(s.outingId, 'report.pdf'), s.org).expect(404);
    });

    it('is 404 for another organizer', async () => {
      const s = await closedOuting();
      const other = await t.signedIn();
      await t.send('get', url(s.outingId), { session: other.session }).expect(404);
    });

    it('is 401 without a session', async () => {
      const s = await closedOuting();
      await t.send('get', url(s.outingId)).expect(401);
    });
  });

  describe('updates in the report', () => {
    it('shows updates, replies and notes, with totals', async () => {
      const s = await closedOuting();
      const upd = await prisma.groupUpdate.create({
        data: {
          outingId: s.outingId,
          postedByMemberId: s.co.member.id,
          text: 'Meet at the gate',
          status: 'closed',
          closedAt: new Date(T0.getTime() + HOUR),
          closedByOrganizer: true,
          tappedAt: T0,
          receivedAt: T0,
          late: false,
        },
      });
      await prisma.updateReply.create({
        data: {
          updateId: upd.id,
          memberId: s.guest.member.id,
          kind: 'on_my_way',
          note: 'Five minutes',
          tappedAt: T0,
          receivedAt: T0,
          late: false,
        },
      });
      const res = await t.send('get', url(s.outingId), s.org).expect(200);
      const body = res.body as {
        totals: { updates: number; updateReplies: number };
        timeline: { action: string; detail: string | null }[];
      };
      expect(body.totals).toMatchObject({ updates: 1, updateReplies: 1 });
      const rows = body.timeline.map((e) => [e.action, e.detail]);
      expect(rows).toContainEqual(['Posted an update', 'Meet at the gate']);
      expect(rows).toContainEqual(['On my way', 'Five minutes']);
      expect(rows).toContainEqual(['Closed the update', null]);
    });
  });

  describe('GET /outings/:id/report.pdf', () => {
    it('returns a PDF with the download headers', async () => {
      const s = await closedOuting();
      const res = await t
        .send('get', url(s.outingId, 'report.pdf'), s.org)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toBe('attachment; filename="rallvo-report.pdf"');
      expect(res.headers['cache-control']).toBe('no-store');
      expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('answers errors as JSON, never as a PDF download', async () => {
      const notJsonDownload = (res: { headers: Record<string, string> }) => {
        expect(res.headers['content-type']).toContain('application/json');
        expect(res.headers['content-disposition']).toBeUndefined();
        expect(res.headers['cache-control']).toBe('no-store');
      };
      const open = await closedOuting(false);
      notJsonDownload(await t.send('get', url(open.outingId, 'report.pdf'), open.org).expect(404));
      const s = await closedOuting();
      const other = await t.signedIn();
      notJsonDownload(
        await t.send('get', url(s.outingId, 'report.pdf'), { session: other.session }).expect(404),
      );
      await h.app.get(PurgeService).purgeOuting(s.outingId, new Date(IN_WINDOW), { early: true });
      notJsonDownload(await t.send('get', url(s.outingId, 'report.pdf'), s.org).expect(404));
    });
  });

  describe('co-organizers and guests', () => {
    it('get no data from any of the four routes', async () => {
      const s = await closedOuting();
      const asGuest: Auth = { guest: s.guest.guest };
      const asCo: Auth = { guest: s.co.guest };
      for (const auth of [asGuest, asCo]) {
        for (const [method, tail, body] of [
          ['get', 'report', undefined],
          ['get', 'report.pdf', undefined],
          ['delete', 'report', undefined],
          ['post', 'feedback', { rating: 'mixed' }],
        ] as const) {
          const res = await t.send(method, url(s.outingId, tail), auth, body);
          expect([401, 404]).toContain(res.status);
          expect(JSON.stringify(res.body)).not.toContain('Sam');
        }
      }
      // Nothing changed.
      const row = await prisma.outing.findUniqueOrThrow({ where: { id: s.outingId } });
      expect(row.purgedAt).toBeNull();
      expect(row.reportDeletedEarly).toBe(false);
      expect(await prisma.organizerFeedback.count({ where: { outingRef: s.outingId } })).toBe(0);
    });
  });

  describe('DELETE /outings/:id/report', () => {
    it('deletes now, then answers 204 again; the data is gone', async () => {
      const s = await closedOuting();
      await t.send('delete', url(s.outingId), s.org).expect(204);
      const row = await prisma.outing.findUniqueOrThrow({ where: { id: s.outingId } });
      expect(row.purgedAt).not.toBeNull();
      expect(row.reportDeletedEarly).toBe(true);
      expect(await prisma.member.count({ where: { outingId: s.outingId } })).toBe(0);
      expect(await prisma.child.count({ where: { outingId: s.outingId } })).toBe(0);
      await t.send('delete', url(s.outingId), s.org).expect(204);
      await t.send('get', url(s.outingId), s.org).expect(404);
    });

    it('is 404 before closure and for another organizer', async () => {
      const open = await closedOuting(false);
      await t.send('delete', url(open.outingId), open.org).expect(404);
      const s = await closedOuting();
      const other = await t.signedIn();
      await t.send('delete', url(s.outingId), { session: other.session }).expect(404);
      const row = await prisma.outing.findUniqueOrThrow({ where: { id: s.outingId } });
      expect(row.purgedAt).toBeNull();
    });
  });

  describe('POST /outings/:id/feedback', () => {
    const send = (id: string, auth: Auth, body: object) =>
      t.send('post', url(id, 'feedback'), auth, body);

    it('stores the answer, then replaces it on a second post', async () => {
      const s = await closedOuting();
      await send(s.outingId, s.org, { rating: 'mixed', comment: ' It was ok ' }).expect(204);
      let rows = await prisma.organizerFeedback.findMany({ where: { outingRef: s.outingId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ rating: 'mixed', comment: 'It was ok' });
      // The 30-day clear counts from here (CR2).
      expect(rows[0]?.commentWrittenAt).toBeInstanceOf(Date);
      expect(rows[0]?.outingEndedOn.toISOString()).toBe('2030-06-03T00:00:00.000Z');
      await send(s.outingId, s.org, { rating: 'went_well' }).expect(204);
      rows = await prisma.organizerFeedback.findMany({ where: { outingRef: s.outingId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        rating: 'went_well',
        comment: null,
        commentWrittenAt: null,
      });
    });

    it('validates the rating and the comment length', async () => {
      const s = await closedOuting();
      await send(s.outingId, s.org, { rating: 'great' }).expect(400);
      await send(s.outingId, s.org, {}).expect(400);
      await send(s.outingId, s.org, { rating: 'mixed', comment: 'x'.repeat(501) }).expect(400);
      await send(s.outingId, s.org, { rating: 'mixed', comment: 'x'.repeat(500) }).expect(204);
    });

    it('is 404 before closure, after the window and after deleting', async () => {
      const open = await closedOuting(false);
      await send(open.outingId, open.org, { rating: 'mixed' }).expect(404);
      const late = await closedOuting();
      h.clock.now = new Date(AFTER_WINDOW);
      await send(late.outingId, late.org, { rating: 'mixed' }).expect(404);
      h.clock.now = new Date(IN_WINDOW);
      const gone = await closedOuting();
      await t.send('delete', url(gone.outingId), gone.org).expect(204);
      await send(gone.outingId, gone.org, { rating: 'mixed' }).expect(404);
    });

    it('is 404 for another organizer', async () => {
      const s = await closedOuting();
      const other = await t.signedIn();
      await send(s.outingId, { session: other.session }, { rating: 'mixed' }).expect(404);
    });
  });

  describe('a read racing a purge', () => {
    it('returns the whole report or 404, never a partial one', async () => {
      const purge = h.app.get(PurgeService);
      for (let i = 0; i < 4; i++) {
        const s = await closedOuting();
        const [res] = await Promise.all([
          t.send('get', url(s.outingId), s.org),
          purge.purgeOuting(s.outingId, new Date(IN_WINDOW), { early: true }),
        ]);
        if (res.status === 200) {
          const body = res.body as {
            participants: unknown[];
            children: unknown[];
            timeline: unknown[];
          };
          expect(body.participants).toHaveLength(3);
          expect(body.children).toHaveLength(1);
          expect(body.timeline.length).toBeGreaterThanOrEqual(2);
        } else {
          expect(res.status).toBe(404);
        }
      }
    });
  });
});
