# Data retention

What Rallvo keeps, what it deletes and when. This describes what the code and infrastructure do
today. It is not a legal statement; the Privacy page is the public summary. Where a time is
given, deletion normally happens within a minute or two of it, because cleanup runs on a
60-second schedule.

## At a glance

| Data                                                        | Kept until                                                                                                 |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Group data for an outing (see below)                        | 24 hours after the outing closes, or at once if the organizer chooses "Delete report now"                  |
| The outing report (in the app)                              | Same moment as the group data. The report is built on request and never stored                             |
| Downloaded PDF reports                                      | Not under Rallvo's control. The footer of every report says so                                             |
| The organizer's outing record (neutral name, dates, status) | Kept with the organizer's account                                                                          |
| Billing records (payments, refunds, entitlements, webhooks) | Kept for accounting                                                                                        |
| Feedback rating, outing end date and created time           | Kept with the organizer's account                                                                          |
| Feedback comment                                            | Cleared 30 days after it was written                                                                       |
| Contact enquiries                                           | Per the existing contact policy (`CONTACT_RETENTION_MONTHS` in `packages/shared`), then deleted on a timer |
| Database backups                                            | 7 days, then they roll off                                                                                 |
| API logs                                                    | 30 days                                                                                                    |
| Error events (Sentry)                                       | As long as Sentry keeps them under the plan's retention period                                             |
| Sent-email records at the email provider                    | Per the provider's own policy                                                                              |

## What "closes" means

An outing closes when it passes its scheduled end, or when the organizer ends it early. At that
moment Rallvo revokes the invitation, ends every guest session, declines pending join requests
and records open alerts and questions as unresolved. The report and the 24-hour window start
from `closedAt` (the end time that was recorded).

## Group data: deleted 24 hours after closure

A cleanup sweep runs every 60 seconds. It picks up closed outings whose `closedAt` is at least 24
hours old (up to 20 per run) and deletes, for each outing, in one transaction:

- alerts, with their deliveries, recipients and responses
- questions, with their replies and reminders
- child reports and client taps
- push subscriptions for the outing (the organizer's and the members')
- guest sessions
- children, members and invitations

The sweep runs only while `OUTING_CLOSURE_ENABLED` is on (the default). If it is off, the API logs a
warning at boot and ended outings are not closed or purged automatically.

The organizer can start the same cleanup early with "Delete report now" on the report page.

## What is kept at cleanup

- The outing row, which belongs to the organizer: dates, time zone, status and timestamps. The
  outing's free-text name is replaced with a neutral label such as "Outing on 27 Dec" (the start
  date in the outing's time zone). The destination and venue contact are cleared.
- Every payment, refund, entitlement and processed-webhook record, for accounting.
- Feedback ratings, which are linked to the organizer's account and not to the outing. The
  link from a feedback answer to its outing is cleared at cleanup.

After cleanup the organizer's outing page shows the outing as ended with the day the report was
deleted, and "My outings" still lists it. Guests who open an old link see that the link no
longer works.

## Feedback comments

The one-question feedback form on the report page takes an optional comment of up to 500
characters, with a hint not to include children's names. Comments are cleared 30 days after they
were written (answering again with a comment replaces the earlier answer and restarts that
count). The count runs from a dedicated `commentWrittenAt` time, so cleanup touching the row (it
clears the link to the outing) never extends it.

## How deletion is checked

After each cleanup, Rallvo counts the rows that remain for that outing in every table it
deleted from.

- If none remain, it records the cleanup time (`purgedAt`) and logs one line with the outing id
  and counts per table.
- If any remain, it logs `outing.purge_incomplete` at error level (which reaches Sentry), leaves
  `purgedAt` empty and tries again on the next run. Deletes already made stay made.

Logs carry ids, event names and counts. They do not carry names, notes, places, outing names or
tokens.

## Backups and logs

- Database backups are kept for 7 days (`backup_retention_period = 7` in `infra/modules/database`)
  and roll off on that schedule. Deleted group data therefore stays in older backups until they
  roll off. Deletion from backups is not instant.
- If the database is ever deleted, a final snapshot is taken first (`skip_final_snapshot = false`).
  That snapshot is kept until someone removes it by hand.
- API logs are kept 30 days (`infra/modules/api_service`).
- Sentry holds error events for its plan's retention period.
- The report-ready email goes to the organizer's sign-in address through the email provider. It
  holds no group details, not even the outing name, and has no attachment. The provider keeps
  its own sent-email record.

## Exceptions and limits

- Billing records stay, because accounting needs them.
- The organizer's account and the outings list stay until the account is deleted on request.
- Feedback ratings stay (comments do not).
- A PDF the organizer has downloaded is theirs. Rallvo cannot reach or revoke copies.
- Anything a participant copied or screenshotted outside Rallvo is outside these rules.
- Backups, as above, hold older data until they roll off.

For what to do when a specific incident needs its data kept or exported before the 24 hours are
up, see [incident-handoff.md](incident-handoff.md).
