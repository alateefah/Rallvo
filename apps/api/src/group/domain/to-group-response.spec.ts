import { toGroupResponse, type GroupResponseInput } from './to-group-response';

const T = new Date('2030-06-01T12:00:00Z');
const base = (over: Partial<GroupResponseInput> = {}): GroupResponseInput => ({
  organizerName: 'Org',
  state: { open: true, closedReason: null },
  actor: { kind: 'organizer', organizerId: 'o1' },
  invitation: { token: 'tok', expiresAt: T },
  members: [],
  children: [],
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
});
