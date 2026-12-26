import { BANNED_COPY } from '@/lib/demo/copy-rules';
import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GroupChild, ManagedAdult } from '@rallvo/shared';
import { ApiError } from '@/lib/api';
import { makeGroup } from '@/testing/group';
import { ChildrenSection } from './children-section';

const call = jest.fn();
const onChanged = jest.fn();
beforeEach(() => {
  call.mockReset();
  call.mockResolvedValue(makeGroup());
  onChanged.mockReset();
});

const adults: ManagedAdult[] = [
  {
    id: 'a',
    displayName: 'Sam',
    role: 'guest',
    approvedAt: '2026-12-26T10:00:00.000Z',
    notifyStatus: 'not_confirmed',
  },
];
const EXPLAIN =
  "Add each child's first name or a nickname. An age range is optional. Add a child only with their parent or guardian's agreement. Approved adults in this group see these names; the end-of-outing report is for you only.";

const renderSection = (children: GroupChild[] = [], overrides = {}) =>
  render(
    <ChildrenSection
      outingId="out-1"
      group={makeGroup({ adults, children, ...overrides })}
      call={call}
      onChanged={onChanged}
    />,
  );

describe('ChildrenSection', () => {
  it('shows the explanation panel verbatim only before the first child', () => {
    const empty = renderSection();
    expect(screen.getByText(EXPLAIN)).toBeInTheDocument();
    empty.unmount();
    renderSection([{ id: 'c1', name: 'Ola', ageRange: null, guardian: { kind: 'organizer' } }]);
    expect(screen.queryByText(EXPLAIN)).not.toBeInTheDocument();
  });

  it('lists name, age range and guardian, and "Choose a guardian" when none', () => {
    renderSection([
      {
        id: 'c1',
        name: 'Ola',
        ageRange: 'age_6_8',
        guardian: { kind: 'member', memberId: 'a', displayName: 'Sam' },
      },
      { id: 'c2', name: 'Bayo', ageRange: null, guardian: null },
      { id: 'c3', name: 'Zed', ageRange: null, guardian: { kind: 'organizer' } },
    ]);
    expect(screen.getByText('6–8')).toHaveClass('font-home-mono');
    expect(screen.getByText('Guardian: Sam')).toBeInTheDocument();
    expect(screen.getByText('Choose a guardian')).toHaveClass('text-coral-deep');
    expect(screen.getByText('Guardian: You')).toBeInTheDocument();
  });

  it('keeps Save disabled until name and checkbox are filled, with the organizer wording', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('Name'), 'Ola');
    expect(save).toBeDisabled();
    await user.click(
      screen.getByLabelText("I'm this child's guardian or have their guardian's agreement"),
    );
    expect(save).toBeEnabled();
  });

  it('uses "<name> agreed to add this child" when an adult is the guardian and resets the box', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    await user.click(
      screen.getByLabelText("I'm this child's guardian or have their guardian's agreement"),
    );
    await user.selectOptions(screen.getByLabelText('Guardian'), 'a');
    expect(screen.getByLabelText('Sam agreed to add this child')).not.toBeChecked();
  });

  it('offers Not given then the age ranges, and "You" then approved adults as guardians', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    const age = screen.getByLabelText('Age range (optional)');
    expect(
      within(age)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Not given', 'Under 3', '3–5', '6–8', '9–12', '13+']);
    expect(
      within(screen.getByLabelText('Guardian'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['You', 'Sam']);
  });

  it('posts a new child', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    await user.type(screen.getByLabelText('Name'), '  Ola ');
    await user.selectOptions(screen.getByLabelText('Age range (optional)'), 'age_3_5');
    await user.click(
      screen.getByLabelText("I'm this child's guardian or have their guardian's agreement"),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/children', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Ola',
        ageRange: 'age_3_5',
        guardianMemberId: null,
        guardianConfirmed: true,
      }),
    });
  });

  it('rejects a name over 40 characters by code points, without calling the API', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    await user.type(screen.getByLabelText('Name'), 'x'.repeat(41));
    await user.click(
      screen.getByLabelText("I'm this child's guardian or have their guardian's agreement"),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use 1 to 40 characters.');
    expect(call).not.toHaveBeenCalled();
  });

  it('edits a child with a PATCH and removes one after a confirm', async () => {
    const user = userEvent.setup();
    renderSection([{ id: 'c2', name: 'Bayo', ageRange: null, guardian: null }]);
    await user.click(screen.getByRole('button', { name: 'Edit Bayo' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Bayo');
    await user.selectOptions(screen.getByLabelText('Guardian'), 'a');
    await user.click(screen.getByLabelText('Sam agreed to add this child'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/children/c2', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Bayo',
        ageRange: null,
        guardianMemberId: 'a',
        guardianConfirmed: true,
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Remove Bayo' }));
    await user.click(within(screen.getByRole('group')).getByRole('button', { name: 'Remove' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/children/c2', { method: 'DELETE' });
  });

  it('says to close the alert first when removing a child with an open alert is refused', async () => {
    const user = userEvent.setup();
    call.mockRejectedValue(
      new ApiError(
        409,
        'This child has an urgent alert open. Close the alert first.',
        'child_has_open_alert',
      ),
    );
    renderSection([{ id: 'c2', name: 'Bayo', ageRange: null, guardian: null }]);
    await user.click(screen.getByRole('button', { name: 'Remove Bayo' }));
    await user.click(within(screen.getByRole('group')).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This child has an urgent alert open. Close the alert first.',
    );
  });

  it('is read-only when the group has ended', () => {
    renderSection([{ id: 'c1', name: 'Ola', ageRange: null, guardian: { kind: 'organizer' } }], {
      open: false,
      canEditChildren: false,
      canManage: false,
      closedReason: 'ended',
    });
    expect(screen.getByText('Ola')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('ChildrenSection report disclosure', () => {
  const text = 'Activity about this child may appear in your end-of-outing report.';

  it('the add form says activity may appear in the report', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Add a child' }));
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(text).not.toMatch(BANNED_COPY);
    expect(document.body.textContent).not.toMatch(BANNED_COPY);
  });

  it('the edit form does not repeat it, and has no banned copy', async () => {
    const user = userEvent.setup();
    renderSection([{ id: 'c2', name: 'Bayo', ageRange: null, guardian: null }]);
    await user.click(screen.getByRole('button', { name: 'Edit Bayo' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Bayo');
    expect(screen.queryByText(text)).toBeNull();
    expect(document.body.textContent).not.toMatch(BANNED_COPY);
  });
});
