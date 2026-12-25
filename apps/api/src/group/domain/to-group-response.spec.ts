import { toGroupResponse, type GroupResponseInput } from './to-group-response';

const T = new Date('2030-06-01T12:00:00Z');
const base = (over: Partial<GroupResponseInput> = {}): GroupResponseInput => ({
  organizerName: 'Org',
  state: { open: true, closedReason: null },
  actor: { kind: 'organizer', organizerId: 'o1' },
  invitation: { token: 'tok', expiresAt: T },
  members: [],
  children: [],
  organizerNotifyStatus: 'not_confirmed',
  self: null,
  ...over,
});

describe('toGroupResponse', () => {
  it('gives the organizer full rights while open', () => {
    expect(toGroupResponse(base())).toMatchObject({
      canManage: true,
      canEditChildren: true,
      canSetCoOrganizer: true,
      invitation: { token: 'tok' },
    });
  });

  it('limits a co-organizer to managing', () => {
    const r = toGroupResponse(base({ actor: { kind: 'co_organizer', memberId: 'm1' } }));
    expect(r).toMatchObject({
      canManage: true,
      canEditChildren: false,
      canSetCoOrganizer: false,
    });
  });

  it('is read-only and hides the link when closed', () => {
    const r = toGroupResponse(base({ state: { open: false, closedReason: 'ended' } }));
    expect(r).toMatchObject({ canManage: false, canEditChildren: false, invitation: null });
  });

  it('flags same names across pending and approved, ignoring case and spacing', () => {
    const m = (id: string, displayName: string, status: 'pending' | 'approved') => ({
      id,
      displayName,
      status,
      role: 'guest' as const,
      requestedAt: T,
      decidedAt: status === 'approved' ? T : null,
    });
    const r = toGroupResponse(
      base({
        members: [
          m('a', 'Sam  Lee', 'approved'),
          m('b', 'sam lee', 'pending'),
          m('c', 'X', 'pending'),
        ],
      }),
    );
    expect(r.requests.map((x) => x.sameNameAsOther)).toEqual([true, false]);
  });

  it('shows a guardian only while confirmed and approved', () => {
    const child = (id: string, guardianMemberId: string | null, confirmed: boolean) => ({
      id,
      name: id,
      ageRange: null,
      guardianMemberId,
      guardianConfirmedAt: confirmed ? T : null,
      createdAt: T,
    });
    const r = toGroupResponse(
      base({
        members: [
          {
            id: 'm1',
            displayName: 'G',
            status: 'approved',
            role: 'guest',
            requestedAt: T,
            decidedAt: T,
          },
        ],
        children: [
          child('org', null, true),
          child('mem', 'm1', true),
          child('need', null, false),
          child('gone', 'zz', true),
        ],
      }),
    );
    expect(r.children.map((c) => c.guardian)).toEqual([
      { kind: 'organizer' },
      { kind: 'member', memberId: 'm1', displayName: 'G' },
      null,
      null,
    ]);
  });

  describe('notification status', () => {
    const member = (id: string, notifyStatus: 'ready' | 'unavailable' | 'not_confirmed') => ({
      id,
      displayName: id,
      status: 'approved' as const,
      role: 'guest' as const,
      requestedAt: T,
      decidedAt: T,
      notifyStatus,
    });

    it('gives a manager every adult status and the organizer status', () => {
      const r = toGroupResponse(
        base({ members: [member('a', 'ready')], organizerNotifyStatus: 'unavailable' }),
      );
      expect(r.adults[0]?.notifyStatus).toBe('ready');
      expect(r.organizerNotifyStatus).toBe('unavailable');
    });

    it('gives a co-organizer the statuses too', () => {
      const r = toGroupResponse(
        base({
          actor: { kind: 'co_organizer', memberId: 'x' },
          members: [member('a', 'unavailable')],
        }),
      );
      expect(r.adults[0]?.notifyStatus).toBe('unavailable');
    });

    it('leaves the statuses out when there is no manager', () => {
      const r = toGroupResponse(
        base({
          actor: null,
          members: [member('a', 'ready')],
          organizerNotifyStatus: 'ready',
        }),
      );
      expect(JSON.stringify(r)).not.toContain('notifyStatus');
      expect(JSON.stringify(r)).not.toContain('NotifyStatus');
    });
  });
});
