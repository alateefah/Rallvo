# Incident handoff (draft)

A short draft procedure for when an urgent alert is open at, or close to, the end of an outing,
or when an incident needs its records kept after the group data would be deleted. For the founder
to review before urgent alerts go live (FR-302). Nothing here is an emergency service: if a child
is missing or in danger, the people on site call the local emergency number first.

## What Rallvo does at the end

- When an outing closes, open alerts and questions are recorded as unresolved ("Recorded as
  unresolved when the outing closed"). No push goes out at closure, and guests see "This outing
  has ended. The group is closed."
- The organizer has the report in the app for 24 hours after closure, as a page and as a PDF
  (`rallvo-report.pdf`). After that the group data is deleted (see
  [data-retention.md](data-retention.md)). Rallvo has no hold or pause on that deletion.

## 1. Organizer, within the 24 hours

1. Open the outing, then "View report". Download the PDF and store it where the organization
   keeps incident records.
2. Do not use "Delete report now" until the PDF is saved and the incident is dealt with.
3. Send the founder the link to the outing's page in Rallvo (it contains the outing id), and the
   approximate time of the incident. Do not identify the outing by email address or name. The
   link still opens after cleanup, because the outing stays in "My outings".

## 2. Founder, if a copy is needed beyond the PDF

Only the founder runs these steps. They are never run against the production database: every
query runs on the restored temporary copy, and nowhere else.

1. Decide whether the incident needs a record beyond the PDF. If the organizer has the PDF, that
   is normally enough.
2. If more is needed, work from a copy, not the live database. Backups are kept for 7 days, so a
   point-in-time copy is available only inside that window (and group data is already gone from
   the live database after 24 hours). Restore the nearest backup from before the cleanup to a
   separate, temporary database that only the founder can reach.
3. Take a manual snapshot of that restored copy now, before anything is deleted. A snapshot of the
   live database would not hold the group data, because cleanup has already removed it there. The
   snapshot is kept until removed by hand, so note it and remove it when the incident is closed.
4. In the temporary copy, run read-only queries for the one outing id taken from the organizer's
   link. Export only that outing's records (alerts and their responses, questions and replies,
   child reports, participants). Search by outing id, never by names or email.
5. Store the export where incident records are kept, with access limited to the people who need
   it.
6. Write down what was exported, when, by whom and where it is stored. Keep that note with the
   incident record, and keep names and contact details out of any ticket or chat.
7. Only when the export and the snapshot are in place, delete the temporary database.

## 3. After

- Let the organizer know the report window and what was kept.
- Remove temporary databases and snapshots that are no longer needed.
- Add anything learned to this page.
