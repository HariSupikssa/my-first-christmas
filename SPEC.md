# My First Christmas: MVP spec

Event: Winter Hacks (WeMakeDevs x AWS). Deadline: Sunday, Dec 20, 2026, midnight IST.

## Problem

In India, plenty of people enjoy Christmas from the outside. They like the lights, cake and carols, but they didn't grow up with it, nobody has invited them, and they don't know how to start. Suggesting it to friends feels a bit awkward, and plans die in the group chat.

**Persona:** a college student who doesn't celebrate Christmas, has three or four friends around on Dec 24, a small budget and no idea what to do.

**One line:** For friends who didn't grow up with Christmas but want in on the fun.

## User journey

1. Start a group and share the link.
2. Everyone privately taps yes or no. The third yes unlocks the evening.
3. Each person adds budget, free hours and limits.
4. The app builds one evening, with a role for each person.
5. A mission falls through. Someone taps "This failed" and the rest rearranges.
6. Everyone draws a friend, then uses the spy poll to find out what they'd like.

## Feature 1: Secret "I'm in"

- Before unlocking, the app shows only "waiting for enough people". It never shows a count.
- A "no" is never shown. After unlocking, that person looks the same as someone who hasn't answered.
- The server enforces this: the API never sends another person's answer to the browser.

**Done when:** three phones say yes and all three unlock, and a fourth person's "no" appears nowhere in the API response.

## Feature 2: The plan that fixes itself (the star)

- About 20 handwritten missions. Each has a phase (warm-up, food, make, go out, finale), duration, cost per person, roles and tags such as `egg`, `church`, `outdoors`.
- **Must hold:** lowest budget in the group, hours everyone shares, everyone's limits.
- **Scored:** covers more phases, variety, fits the time well.
- **On failure:** keep finished missions, drop the failed one, use the time and money left, and change as little else as possible.
- The screen says what changed and why.
- If nothing fits, say which limit is blocking it.

**Done when:** failing a mission gives a valid new plan, and tests cover budget, time, limits and "nothing fits".

## Feature 3: Santa's Spy

- Nobody draws themselves. Two people may draw each other, because ruling that out would give people a clue.
- It needs three people, but with only three you can work out your Santa. Four or more keeps it secret.
- Each Santa picks or writes one question. These are shuffled with decoy questions.
- Everyone answers every question about themselves.
- Each Santa sees only their own person's answer to their own question.

**Done when:** each answer reaches the right Santa, and the API never reveals who asked or who drew whom.

## Out of scope

Accounts, scrapbook, maps, shop listings, payments, chat, push notifications.

## Architecture

```
Browser (React, hosted on Amplify)
   |  HTTPS, refreshes every 2-3 seconds
API Gateway (HTTP API)
   |
Lambda (Node.js): groups, planner, Santa's Spy
   |                         \
DynamoDB (groups, members)    Bedrock (optional)
```

| Piece | Why |
|---|---|
| Amplify Hosting | Public link for the site |
| API Gateway + Lambda | Runs the rules on the server, where secrets stay hidden |
| DynamoDB | Stores groups. Conditional writes stop simultaneous taps from clashing |
| Bedrock (optional) | Rewrites mission text to suit the group. It never picks missions or invents places, and the handwritten text is the fallback |
| AWS SAM | One file describes the backend, one command deploys it |

Refreshing every few seconds is simpler than WebSockets and fast enough here. Each person's private link contains a random token that identifies them.

## Similar products (quick web search, Dec 19)

- Anonymous questions to your Secret Santa match already exist, for example in Elfster. Ours hides the question in a poll the whole group answers.
- AnySync keeps your interest hidden if only you tap. Planlark needs a minimum number of people. We combine secrecy with a minimum.
- Scavify runs photo-challenge scavenger hunts.
- We didn't find one product that combines all three features. That is not proof that none exists, so don't claim "first" or "only".

## Build order

| Step | Target (IST) |
|---|---|
| 1. Create and join a group, live on AWS | Sat 4 PM |
| 2. Secret "I'm in" | Sat 5:30 PM |
| 3. Plan and replan | Sat 9 PM |
| 4. Santa's Spy | Sat 11 PM |
| 5. Design polish, test with friends | Sun 1 PM, then no new features |
| 6. Video (under 3 minutes) and writeup | Sun 6 PM |
| 7. Submit | Sun 9 PM |

If we fall behind, Bedrock goes first, then Santa's Spy is simplified to preset questions.

## Submission checklist

- [ ] Checked in on the event page
- [ ] Student status verified on AWS Builder Center
- [ ] Public repo, commits within the event dates
- [ ] YouTube video under 3 minutes, showing AWS, opens when signed out
- [ ] Writeup: problem, build, where AWS fits, AI tools used (Claude Code)
