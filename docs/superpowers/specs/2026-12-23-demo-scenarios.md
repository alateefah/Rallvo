# Demo scenarios: scripts for `/demo`

Status: **APPROVED by the founder 2026-12-23** and built (`apps/web/lib/demo/`, `components/demo-player.tsx`).
The founder skipped the separate mockup step and reviews the implementation instead. Earlier note: the next steps were a
mockup of the page, then a spec and plan for the build.

## Purpose

Anyone who opens `/demo` should understand in under a minute what Rallvo is for, and recognise a
moment from their own outings. It is also the reference the "during the outing" build (Phase 3) is
checked against.

The page is a fictional, scripted story. It never calls the API and stores nothing.

## Decisions so far (founder, 2026-12-23)

- **Tabs are outings, not features** (founder, 2026-12-23, after seeing it locally). People pay for an
  outing at a venue, so each tab is a made-up venue: **Splash Bay Resort** (family weekend) plays
  scenarios 1 and 2 as two moments of one continuous day, with one timeline. **Riverside Festival**
  (friends' night out) plays scenario 3. The page says one Group Pass covers the whole outing.
- **Riverside Festival also has two moments** (founder, 2026-12-23): first "Fireworks at 9:15, who's
  coming?" (8:50 pm, main stage), then later that night the cab share (10:40 pm, main gate). Each new
  moment starts with no update on screen and everyone back to "At the festival".
- **No "request" wording anywhere on the page** (founder, 2026-12-23). It should read as a structured
  chat, not a formal process. A question is "asked", and the asker taps "Thanks, all sorted" when it's
  answered. The structure (one-tap replies, cards, who hasn't replied) is what beats a group chat, not
  formal wording. A test checks that no rendered step says "request".
- The demo shows **only the "during the outing" part**. Setup and closing are left out.
- **Three scenarios**, one at a time. Scenario 1 opens first.
- Each scenario plays as a short sequence. The **children's cards** update as each step plays, and
  the **activity timeline** on the right keeps every update with its time and the adult who reported it.
- Urgent alerts (FR-206) are **not** in the demo for now.
- Group updates for teenagers and adults (scenario 3) are **added to the MVP scope**. See
  "New requirement" below.
- Which scenario opens first is an **experiment**. See "Testing the scenarios" below.

## Rules every script follows

- **Tap a quick reply, or type.** (Founder, 2026-12-23: typing must stay possible.) An adult answers a
  request by tapping one of: With me now · I can see them · Saw them earlier · Not with me · Checking ·
  Unable to check, and can type a few words too ("On the bench by the steps"). Only the tapped reply, plus
  an optional structured place ("By the steps"), changes a child's card. Typed words are shown as a note, never read as a status, so the cards stay
  honest. Suggested typing (possibly AI-assisted) is a later idea.
- **"Waiting for a reply" is never a "no".** An adult who hasn't answered appears as "No reply
  yet".
- Every card and timeline entry says **who** reported it and **when**.
- Copy rules come from `docs/DESIGN.md` §6: never "safe", "tracked", "monitoring", "guaranteed" or
  "found". Use "watch", "with", "can see".
- No real people's names or numbers.

## Cast

**Family group "Saturday at Splash Bay" (scenarios 1 and 2).** Splash Bay is a made-up water park,
with a hotel for the evening.

| Adults               | Children |
| -------------------- | -------- |
| You (Ellie's parent) | Ellie, 8 |
| Aunt Maya            | Mia, 6   |
| Uncle Daniel         | Theo, 4  |
| Grandma              |          |

**Friends group "Sam's birthday at Riverside Festival" (scenario 3).** Adults only: You, Priya,
Jordan, Sam, Lee.

---

## Scenario 1: "Can someone watch Mia?" (opens first)

**The moment:** you have to take one child out of view, and the other child can't be left on her own.

**Starting state, 2:10 pm**

- Mia: With you · outdoor pool, by the steps
- Theo: With you · outdoor pool
- Ellie: With Uncle Daniel · wave pool · 5 min ago

| #   | What happens                                                                                       | Mia's card                                          | Timeline entry                                   | Caption under the demo                                                     |
| --- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------- |
| 1   | You tap **Mia** and ask: "Taking Theo to the bathroom. Can someone watch Mia? She's by the steps." | With you · **1 request open**                       | 2:10 You asked: Can someone watch Mia?           | "Ask the whole group at once."                                             |
| 2   | Uncle Daniel taps **Not with me**, adding "At the wave pool with Ellie"                            | unchanged · 1 of 3 replied                          | 2:10 Uncle Daniel: Not with me (wave pool)       | "Everyone answers with one tap."                                           |
| 3   | Aunt Maya taps **I can see them**, adding "On the bench by the steps"                              | **Aunt Maya can see her** · by the steps · just now | 2:11 Aunt Maya: I can see Mia (by the steps)     | "Seeing her is different from being with her. Rallvo keeps the two apart." |
| 4   | Aunt Maya taps **With me now**                                                                     | **With Aunt Maya** · by the steps                   | 2:11 Aunt Maya: Mia is with me now               | "Now everyone knows who has Mia."                                          |
| 5   | You tap **No longer with me** for Mia and close the request                                        | With Aunt Maya                                      | 2:11 You: Mia no longer with me · request closed | "You go. Mia isn't left on her own."                                       |
| 6   | Grandma still hasn't replied                                                                       | n/a                                                 | (Grandma shown as "No reply yet")                | "No reply is never treated as a no."                                       |

**End line:** "One question, one answer, and the whole group can see who has Mia."

## Scenario 2: "Where is Ellie?"

**The moment:** you've lost track of a child and don't want to go from adult to adult asking.

**Starting state, 6:40 pm at the hotel**

- Ellie: With Uncle Daniel · courtyard · **25 min ago** (out of date)
- Mia: With Aunt Maya · courtyard · 10 min ago
- Theo: With Grandma · room 214 · just now

| #   | What happens                                                                           | Ellie's card                                           | Timeline entry                                          | Caption                                          |
| --- | -------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------ |
| 1   | You notice Ellie's card is out of date. You tap **Ellie** and then **Where is Ellie?** | **Out of date · 25 min** · 1 request open              | 6:40 You asked: Where is Ellie?                         | "The last report is 25 minutes old, so you ask." |
| 2   | Grandma taps **Not with me**, adding "In the room with Theo"                           | unchanged · 1 of 3 replied                             | 6:40 Grandma: Not with me                               | "No need to call round one by one."              |
| 3   | Uncle Daniel taps **Saw them earlier**, adding "Courtyard, about 6:15"                 | still out of date · 2 of 3                             | 6:41 Uncle Daniel: saw Ellie earlier (courtyard, ~6:15) | "An earlier sighting doesn't count as now."      |
| 4   | Aunt Maya taps **I can see them**, adding "By the fountain with Mia"                   | **Aunt Maya can see her** · by the fountain · just now | 6:41 Aunt Maya: I can see Ellie (by the fountain)       | "Someone can see her right now."                 |
| 5   | You close the request: answered                                                        | Aunt Maya can see her                                  | 6:42 You closed the request                             | "Ask once. Whoever can see her answers."         |

**End line:** "Ask once. Whoever can see her answers."

## Scenario 3: "Leaving early, anyone sharing a cab?"

**The moment:** a group of friends at a night out. Someone wants to leave and doesn't want to go
alone or text everyone separately. It shows Rallvo is for any group, not only families. This
needs the new **group update** requirement (below).

**Starting state, 10:40 pm.** Five friends. The cards show **people** (who's staying, who's leaving)
instead of children.

| #   | What happens                                                                       | Group update card                          | Timeline entry                                  | Caption                              |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------- | ------------------------------------ |
| 1   | You post a group update: "Leaving at 11 from the main gate. Anyone sharing a cab?" | **Cab at 11 · main gate** · no replies yet | 10:40 You: Leaving at 11, anyone sharing a cab? | "Tell the whole group in one go."    |
| 2   | Priya taps **I'm in**                                                              | Leaving: You, Priya                        | 10:41 Priya: I'm in                             | "Replies collect in one place."      |
| 3   | Jordan taps **Not me**, adding "Staying till the end"                              | Staying: Jordan                            | 10:42 Jordan: Not me                            | "No scrolling back through a chat."  |
| 4   | Sam and Lee haven't replied                                                        | No reply yet: Sam, Lee                     | (shown on the card)                             | "You can see who hasn't seen it."    |
| 5   | 10:58: You tap **At the meeting point**. Priya taps **On my way**                  | You: at the main gate · Priya: on her way  | 10:58 You: at the main gate · Priya: on my way  | "Everyone knows who left with whom." |

**End line:** "Plans change. Your group stays in the loop."

---

## New requirement (proposed): group updates

Added to the MVP scope by the founder on 2026-12-23. It is **not** in the MVP requirements PDF. Proposed
wording, for founder approval:

> **Group update.** Any approved adult can post a short update to the whole group (for example "Leaving
> at 11, anyone sharing a cab?"), optionally with a time and a meeting place. Other adults reply with
> one tap: I'm in · Not me · On my way · At the meeting point. The card shows who replied what and
> who hasn't replied yet. No reply is never shown as a no. Adults can add typed words to any reply.

Decided 2026-12-23: groups with **no children** are allowed, and **every group pays the same flat
C$14.99**, whatever its size or make-up, while the MVP tests whether people will pay at all. Still open:
which phase (proposed: right after Phase 3, since it reuses the request and timeline model).

## Changes the build will need (for the later spec)

- `docs/DESIGN.md` §5 still uses the old labels ("Confirmed with…", "Last reported sighting"). It needs
  the FR-202 wording: With me now · I can see them · Saw them earlier · No longer with me.
- The current `/demo` buttons ("Request update", "Simulate adult response", "Confirm accompaniment",
  "Report last sighting") go away. The scripted steps replace them.

## Testing the scenarios

1. **Now, at no cost:** show the demo to about 5 people (parents and non-parents). Ask only "What does this app
   do?". A scenario works if they can answer in one sentence without help.
2. **Once the site has visitors:** count, per scenario, how often it's played, how often it's watched to the end,
   and how often the viewer then clicks Pricing. Change which scenario opens first every few weeks
   and keep the best one. This needs a visitor analytics tool, which is still an open decision.
