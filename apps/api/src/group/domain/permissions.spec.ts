import { GroupActor } from '../dto/group-actor.dto';
import { canRemoveMember } from './permissions';

const org: GroupActor = { kind: 'organizer', organizerId: 'o1' };
const co: GroupActor = { kind: 'co_organizer', memberId: 'm1' };

describe('canRemoveMember', () => {
  it('organizer removes co-organizer', () =>
    expect(canRemoveMember(org, { id: 'm2', role: 'co_organizer' })).toBe(true));
  it('organizer removes guest', () =>
    expect(canRemoveMember(org, { id: 'm3', role: 'guest' })).toBe(true));
  it('co-organizer removes guest', () =>
    expect(canRemoveMember(co, { id: 'm3', role: 'guest' })).toBe(true));
  it('co-organizer cannot remove self', () =>
    expect(canRemoveMember(co, { id: 'm1', role: 'co_organizer' })).toBe(false));
  it('co-organizer cannot remove other co-organizer', () =>
    expect(canRemoveMember(co, { id: 'm2', role: 'co_organizer' })).toBe(false));
});
