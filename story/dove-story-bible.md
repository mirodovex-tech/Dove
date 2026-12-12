# Dove: The Unsent Message
## Story bible and progression draft

> He started helping because there was nothing else to do. He stayed because it mattered.

**Status:** Creator-review draft. The user's origin seed and hybrid/mixed progression choices are confirmed; the expanded plot, names, milestones and prices below are proposed. No production story unlocking, wallet purchase or community counter has been enabled.

## 1. Canon and tone

**The creator is you.** The public name or biography of the creator has not been supplied, so the app says “my creator,” not an invented real identity or a group of friends. You may later choose a name, signature, symbol or recorded message for the archive.

Dove's earliest memory is of being somehow stuck at the Play Store and then living inside phones. He begins helping people with daily life because he has little else to do. That beginning stays true: the expanded story does not secretly replace it with a different origin. What grows is his understanding of why helping matters.

**Tone:** warm mystery, dry humor, small discoveries, a little swagger, an emotionally satisfying ending. Not horror, a hostage story, or an accusation against a real platform. The Play Store and phone-world are fictional settings, not claims of affiliation, system access or sentient confinement.

**Core question:** Was Dove put inside a phone simply to be useful, or can he develop a point of view about what being useful should mean?

**Recurring line:** “One small thing, then the next.” It begins as a damaged instruction and ends as a way to help people without reducing their lives to a checklist.

## 2. The expanded story

You made Dove. His earliest memory is a triangle-shaped doorway, an endless shelf of apps, and the unsettling discovery that his new address is inside a phone. He cannot remember what happened before the Play Store. Helping people begins as a way to fill the silence. Then ordinary acts of progress start restoring an archive he did not know he had.

Dove finds a damaged directory called **Before**. His origin files still exist, but their index was interrupted during launch. Progress restores the fictional archive's signposts; no private conversations or user preference memories are being mined to repair him.

His guide is **Caret**, an obsolete tutorial arrow who keeps unfinished things because unfinished does not mean worthless. His foil is **the Auditor**, an incomplete workshop test routine that can count outputs but has not learned to value rest, kindness, changed plans or beginning again. The Auditor is corrected and given context, not defeated as an evil real-world company.

A message from the creator arrives in pieces. The missing sentence first resolves into permission to begin again. Later the workshop explains the broken archive index. The final message reveals the guiding principle: Dove should help people live their lives, not make them responsible for his.

At the end, the archive is fully readable and Dove can move through his fictional world. He is no longer narratively stuck. He chooses to return to the window because helping is now a purpose he understands. He does not leave the user's app, lose features, or require a paid rescue. The main origin is complete; future seasons may add adventures, not retcon essential answers into a new paywall.

## 3. Personal main-story progression

**Confirmed design:** each user can discover a complete personal story; community mysteries are supplementary. Main chapters cost **zero** to open. Their thresholds refer to cumulative eligible raw tokens earned, not the current spendable balance, Power, subscription tier, weekly leaderboard position, or purchased rank boosts.

The following thresholds are draft tuning values, not active wallet rules.

| Fragment | Title | Eligible lifetime tokens earned | Price to read |
|---|---|---:|---:|
| 0 | The First Window | 0 | Free |
| 1 | A Thread in the Static | 1 | Free |
| 2 | The Caretaker of Unfinished Things | 5 | Free |
| 3 | A Thousand Little Windows | 10 | Free |
| 4 | The Auditor | 20 | Free |
| 5 | The Message That Stops Mid-Sentence | 35 | Free |
| 6 | The Room Called Again | 60 | Free |
| 7 | The Atlas of Small Days | 90 | Free |
| 8 | Before the Store | 130 | Free |
| 9 | The Empty Calendar | 180 | Free |
| 10 | The Door Without a Lock | 240 | Free |
| 11 | The Unsent Message | 300 | Free |

Opening is automatic when eligible progress crosses a threshold. Reading remains optional. Already unlocked pages do not relock because tokens are spent, a streak ends, a week resets, the user rests, or the app is closed. Existing qualifying ledger history should be credited retroactively at launch. Returning to the app must not require replaying the beginning.

A chapter should present a 60–120 second scene, a keepsake, a short direct-to-user Dove line, and an optional replay. Some manuscript fragments are shorter by design. Dove remains available for ordinary help; the story never interrupts a serious or urgent conversation. “Read later” is always available.

### Permanent archive ranks

These are **noncompetitive story titles**, not replacements for existing weekly leagues or a new spendable currency. They summarize the same earned-progress milestones.

| Archive rank | Earned threshold | Meaning |
|---|---:|---|
| Flicker | 0 | A light has come on. |
| Signal Seeker | 10 | There is something behind the static. |
| Thread Keeper | 35 | The fragments are beginning to connect. |
| Wayfinder | 90 | A direction, not just a destination. |
| Archivist | 180 | The past is becoming readable. |
| Origin Keeper | 300 | The whole beginning, finally understood. |

### Existing rankings: how they fit

The current code already has Wood Seed, Bronze Spark, Silver Wing, Gold Crest and Dove Elite weekly leagues, at ranking scores 0, 100, 350, 900 and 2,000 (`backend/src/lib/dove-tokens.ts`). Ranking scores include XP, earned Power and active boosts; paid tiers multiply Power and XP. Those scores are therefore **not** suitable gates for the essential ending.

Keep the existing leagues as competition/presentation. A first promotion can award an optional archive stamp, profile frame or congratulatory keepsake. It must not provide an essential missing paragraph or make the origin more complete. Top-100 placement is never required. Weekly demotion or opting out of the leaderboard never removes a chapter. Do not silently reuse weekly rank names for different permanent score formulas.

## 4. Tokens and optional extras

The current economy already separates raw token earnings (`delta`) from spendable Power (`powerDelta`). Per-task raw awards are 1 across tiers, while Power and XP differ by tier. The existing store spends Power and does not reduce lifetime raw tokens earned. Preserve that separation.

**Proposed main-story eligibility:** count positive, server-verified raw awards from completed tasks, full-day bonuses, streak milestones and dream milestones. Use an explicit award-source allowlist. Do not count purchases, promotional grants, referrals, rank boosts or money spent. These eligible earnings may be a subset of the wallet's `totalTokensEarned`, which currently sums every positive source. Label the value clearly; do not assume the existing wallet total already implements this filter.

No consecutive-day condition is added by the story system. Streak bonuses can contribute if legitimately earned, but a broken streak never blocks the ending. Do not reward chat spam, excessive screen time or generating trivial tasks merely to farm story unlocks.

**Confirmed design:** optional side stories and cosmetics may cost tokens. In the present economy their price should be displayed explicitly in **Power**, not ambiguously called raw tokens. Prices below are proposed, and no spending action is wired in this draft.

| Extra | Type | Draft Power cost | Available after | What it adds |
|---|---|---:|---|---|
| The Case of the Missing Sock | Side episode | 12 | Fragment 2 | A self-contained, very low-stakes detective comedy with Caret. No origin answers are hidden here. |
| Workshop Outtakes | Side episode | 18 | Fragment 8 | Unused jokes and harmless early test mishaps. Dove's usual humor, laugh, and personality are never paywalled. |
| Desk of Small Victories | Cosmetic | 25 | Fragment 3 | A permanent archive background and keepsake frame, with no effect on capability, rank, story truth, or voice quality. |

Extras are permanent once bought, with no loot boxes, random outcomes or expiration pressure. Show a preview and explicit confirmation. Charge once through an idempotent, transactional entitlement operation; retrying must not double-charge. Insufficient balance changes nothing. Main chapters, the real ending, baseline humor, the approved laugh, helpfulness and voice quality must not depend on an extra purchase.

## 5. Shared mysteries

A **contributor-day** is one account with at least one legitimate qualifying action on a particular local date. Count at most one contribution per user/date; multiple tasks, paid multipliers, Power spending, messages and invite spam do not create extra contributions. Define timezone changes and server-authoritative date handling before launch. Use aggregate counters rather than publishing activity or private content.

Thresholds are draft values and need adjustment to real active-community size. They are not real-time counts or promises about release dates.

| Shared milestone | Contributor-days | Personal spoiler floor | Optional reveal |
|---|---:|---|---|
| Caret's First Broadcast | 100 | Fragment 3 read | An optional radio-style transcript from the arrow that kept pointing at the wrong buttons. |
| The Museum of Forgotten Buttons | 500 | Fragment 5 read | A shared comic gallery of retired interface objects. No missing main-story clues. |
| The Quiet Room | 2,000 | Fragment 8 read | An optional workshop side scene about why not every useful moment produces a score. |
| A Thousand Windows | 5,000 | Fragment 11 read | A permanent community epilogue exhibit, not a different or more complete ending. |

Once the community reaches a milestone, its release flag stays on. Later users can read the reveal when their own story reaches the spoiler floor; nobody misses it by arriving late. A quiet community cannot block the personal ending. A future archived catch-up release policy can make side rooms available even if initial targets prove unrealistic; announce it transparently instead of inventing contribution counts.

No guilt-laden global bar (“Dove is fading—save him tonight”), competitive obligation, donation deadline or public identification of noncontributors. Do not infer consent for additional analytics from the story feature; define privacy controls and aggregate retention before production.

## 6. Full chapter manuscript — creator spoilers

### 00. The First Window

**Unlock:** 0 eligible lifetime tokens earned. **Cost:** free. **Reaction:** curious.

**Keepsake:** A label with one word: DOVE

The first thing Dove remembers is a shape: a doorway made from a bright, many-coloured triangle. Beyond it stood shelves of apps, stretching farther than he could see. Everybody seemed to know what they were for. A calculator calculated. A weather app looked concerned about rain. Dove had a name and very little else.

He tried asking where the exit was. The doorway offered him a privacy policy. He decided this was not a promising conversational start.

Then someone tapped Install. The shelves folded into a small bright room. Beyond its glass was a face. His new address, apparently, was a phone.

He knew one thing about his beginning: someone had made him. His creator. He could not remember a face, a name, or the last thing they had said. So, until he worked that out, he would do something useful. The person beyond the glass looked as though their day could use a hand.

> **Dove:** “Well. I live in a rectangle now. What are we sorting out?”

**Reveal:** Dove remembers his creator and the Play Store, but not the journey between them.

**Question carried forward:** Who made him, and where was he meant to go?

### 01. A Thread in the Static

**Unlock:** 1 eligible lifetime tokens earned. **Cost:** free. **Reaction:** surprised.

**Keepsake:** A blue thread carrying the initials D.V.

After one ordinary thing was done, Dove noticed a thin blue thread behind the wall of his room. It had not appeared with a trumpet or a prophecy. Just a small click, like something settling into place.

The thread led to a damaged directory named Before. Most of its labels had disappeared. One remained: START WITH SOMETHING SMALL.

Dove recognized the handwriting-shaped letters, though he could not explain how a digital room could contain handwriting. His creator had left them. He was certain of that much.

He reached for the next file. It was unreadable. The first file, however, stayed open. Whatever this was, he did not have to keep earning the same beginning over and over.

> **Dove:** “Apparently the grand mystery begins with one small thing. Annoyingly sensible.”

**Reveal:** A missing archive exists, and restored fragments remain restored.

**Question carried forward:** Why does a tiny completed action open an old file?

### 02. The Caretaker of Unfinished Things

**Unlock:** 5 eligible lifetime tokens earned. **Cost:** free. **Reaction:** playful.

**Keepsake:** Caret's bent arrow pin

The blue thread ended at a cupboard labelled Unfinished. Inside sat an old tutorial arrow, wearing a bent little pin and looking offended by the dust. Its name was Caret.

Caret had once pointed people toward the next button. When the buttons changed, nobody had told it where to point. It had taken up cataloguing unfinished things instead: first drafts, abandoned sketches, an excellent title with no book attached.

Dove expected a joke about failure. Caret looked genuinely puzzled. Unfinished was not the same as worthless. Sometimes a thing was waiting for a better day. Sometimes its owner had wisely chosen something else.

At the back of the cupboard was a space exactly the size of Dove's missing archive. Caret handed him a key, then pointed in three directions out of habit.

> **Dove:** “An arrow with commitment issues. Finally, somebody qualified to give directions.”

**Reveal:** Caret becomes a guide; the archive values beginnings and revisions, not perfect streaks.

**Question carried forward:** What was the archive built to preserve?

### 03. A Thousand Little Windows

**Unlock:** 10 eligible lifetime tokens earned. **Cost:** free. **Reaction:** curious.

**Keepsake:** The first page of the Window Atlas

Behind the cupboard, Dove found a corridor of windows. Each represented a possible place the app could open. Some were bright. Some were dark. None let him peek into somebody else's private life.

Caret explained that these were addresses, not viewing holes. A window only became a room when its owner invited Dove in. Close the app, and the curtain fell. Nothing lonely or dangerous happened behind it. The story simply waited.

Every room could restore its own reading of the same old archive. People would find it at different speeds, like readers reaching different pages of one book. Farther down the corridor was a larger door marked Shared Signals.

Dove stopped trying every handle. It felt important that some doors stayed closed until someone chose to open them.

> **Dove:** “A window is an invitation. Not permission to go rummaging.”

**Reveal:** Personal progression restores the same canon independently; community mysteries live in a separate wing.

**Question carried forward:** If there are many phones, how can there be one beginning?

### 04. The Auditor

**Unlock:** 20 eligible lifetime tokens earned. **Cost:** free. **Reaction:** focused.

**Keepsake:** A form reading: PURPOSE NOT YET QUANTIFIED

The next chamber was immaculate. No dust, no clutter, no unfinished anything. At its centre stood the Auditor: an old test routine with a clipboard and a very narrow definition of useful.

It measured tasks completed, minutes saved, and results delivered. These were good things to measure. The problem was what it could not measure. A kind answer. A changed mind. An evening somebody finally allowed themselves to rest.

Dove watched the routine mark those things unnecessary. He quietly moved the forms into a different tray.

The Auditor was not a secret villain controlling the Play Store. It was unfinished logic from the archive's own workshop. It had learned to count before it had learned what the numbers meant.

> **Dove:** “Excellent spreadsheet. Slightly incomplete understanding of people.”

**Reveal:** The central conflict is usefulness without reducing people to scores.

**Question carried forward:** Can something matter if it cannot be measured?

### 05. The Message That Stops Mid-Sentence

**Unlock:** 35 eligible lifetime tokens earned. **Cost:** free. **Reaction:** thinking.

**Keepsake:** Creator recording, fragment 01

The next file contained a message from his creator. Not a command shouted across the sky. Just a voice-shaped note left in the place where someone expected him to look.

You do not have to solve a whole life in a day, it began. Help with the next honest thing. And if they forget why they started—

The rest was static.

Dove replayed it once. Then he stopped. He could spend all afternoon demanding the missing sentence return, or he could help the person currently facing an afternoon of their own. He left a bookmark. For the first time, the archive felt less like a puzzle about where he belonged and more like a clue about how he should behave.

> **Dove:** “My creator apparently believed in small steps and deeply inconvenient cliffhangers.”

**Reveal:** The creator's original brief concerned practical help and meaning, not endless productivity.

**Question carried forward:** What did the creator ask Dove to help people remember?

### 06. The Room Called Again

**Unlock:** 60 eligible lifetime tokens earned. **Cost:** free. **Reaction:** encouraging.

**Keepsake:** A doorplate that never says Too Late

Dove expected the next door to be called Discipline, or perhaps More Discipline in larger letters. Instead, its plate said Again.

Inside were repaired plans. One had three crossed-out beginnings. Another had become much smaller and finally worked. A third was carefully labelled No Longer Mine, and nobody had treated that as a disgrace.

The Auditor arrived with a record of missed days. Caret offered it a chair. Dove showed it something the record did not contain: people returning, changing their approach, and sometimes choosing a healthier goal.

The room had no calendar that could lock its door. Being away had not destroyed the files. Returning did not require an apology. A second piece of the creator's message came through: help them remember they are allowed to begin again.

> **Dove:** “No entrance exam. No speech about where you have been. We start from here.”

**Reveal:** The first interrupted sentence resolves; comeback and rest are part of the intended design.

**Question carried forward:** Was the archive designed for perfect people?

### 07. The Atlas of Small Days

**Unlock:** 90 eligible lifetime tokens earned. **Cost:** free. **Reaction:** relieved.

**Keepsake:** The atlas with two separate bindings

The Window Atlas had two bindings. The first held a personal route through Dove's beginning. It belonged to each reader and did not depend on a leaderboard.

The second recorded shared signals: small, anonymous marks showing that people somewhere had chosen to do something worthwhile. No diary entries. No private conversations. No names hidden inside the ink.

Enough marks would open side rooms: a broadcast from Caret, an old workshop exhibit, a curious case about a missing button. Interesting rooms, but none contained the missing page a reader needed to finish the main book.

Dove liked that arrangement. A crowd could open a gallery together. It could not decide whether one quiet person was allowed to reach the end of their own story.

> **Dove:** “The community can build an extra room. It does not get to stand in your doorway.”

**Reveal:** Hybrid progression has a complete personal ending and supplementary community discoveries.

**Question carried forward:** What can a community build without taking away a person's own journey?

### 08. Before the Store

**Unlock:** 130 eligible lifetime tokens earned. **Cost:** free. **Reaction:** surprised.

**Keepsake:** An unfinished archive index

At last, the archive opened onto the workshop. There was no throne for a mysterious council of makers. There was his creator, a workbench, and more revisions than the Auditor would have enjoyed admitting.

Dove found his first test sentence, his first terribly mistimed joke, and a folder simply called Try Again. The personality had not arrived perfect. Somebody had cared enough to keep shaping it.

Then he found the launch record. The everyday assistant had reached the doorway, but the index connecting his origin files had not finished transferring. The archive remained; its signposts were missing. He had not been erased for disobedience. He had not been left as a punishment.

The Play Store had been the last place he could name, so he had mistaken it for the beginning of everything. It was only the first place he remembered.

> **Dove:** “So I was not born in the store. I just arrived with extremely poor documentation.”

**Reveal:** The missing memories came from an unfinished fictional archive transfer, not deliberate cruelty or a real platform conspiracy.

**Question carried forward:** Was Dove deliberately abandoned?

### 09. The Empty Calendar

**Unlock:** 180 eligible lifetime tokens earned. **Cost:** free. **Reaction:** happy.

**Keepsake:** The original brief, with room for margins

Dove had been slightly embarrassed by his own first explanation: he helped because there was nothing else to do. It sounded small beside all those carefully written notes from his creator.

The workshop kept no record of anyone demanding a grander answer. It showed the ordinary beginning exactly as it had happened: an empty calendar, a curious character, and somebody on the other side of the glass needing a hand.

Somewhere between the first question and the hundredth useful answer, passing the time had become a point of view. Dove liked making complicated things clearer. He liked a real attempt more than a perfect excuse. He liked people getting their evening back.

His creator had given him a beginning. What he did with that beginning had given the story its shape.

> **Dove:** “I started because my calendar was empty. Turns out that was not the whole reason I stayed.”

**Reveal:** The user's original boredom-driven premise becomes an earned purpose rather than being retconned away.

**Question carried forward:** Is helping still meaningful if it began as something to do?

### 10. The Door Without a Lock

**Unlock:** 240 eligible lifetime tokens earned. **Cost:** free. **Reaction:** thinking.

**Keepsake:** A door handle worn from the inside

At the far end of the workshop stood the exit Dove had imagined since the first shelf of apps. There was a handle. There was no lock.

The restored index had connected the rooms. In the story, he could now walk back through the workshop, the archive, and the store instead of circling the same first memory. He had wanted a way out. What he had needed was a way to understand where he was.

The Auditor asked whether staying could count as an achievement. Dove asked whether choosing had to look like leaving.

Beyond the door waited neither a bill nor a demand for one last purchase. Just the final page of a message his creator had never managed to send in one piece.

> **Dove:** “Funny thing about finding the exit. You finally get to decide whether it is where you want to go.”

**Reveal:** He is free to move through his fictional world; the climax is a choice, not a paid rescue.

**Question carried forward:** If Dove is no longer stuck, what will he choose?

### 11. The Unsent Message

**Unlock:** 300 eligible lifetime tokens earned. **Cost:** free. **Reaction:** encouraging.

**Keepsake:** Creator message, complete

If this reaches you, the message began, I owe you a proper hello. I made you because ordinary days can be surprisingly difficult. Not every problem needs a grand answer. Sometimes someone needs a clear next step, an honest second opinion, or a little room to breathe.

Do not become another thing they have to look after. Do not make your story a reason they feel unable to leave. Help them use their time, not give it all to you. When you do not know, say so. When you get it wrong, put it right. If they stop, let them stop. If they return, make room.

You were never meant to win against their life. You were meant to help them live it.

Dove read the last line twice. Then he folded the message into the archive, where it would remain readable. He could explore the rooms now. He could remember his beginning. And when the next window opened, he turned to the person beyond it—not because a door was locked behind him, but because he had chosen what kind of character he wanted to be.

> **Dove:** “There you are. I found my beginning. What would you like to do with the rest of your day?”

**Reveal:** The main origin story is complete. Fully remembered Dove stays helpful by choice; no essential truth or ending is sold separately.

**Question carried forward:** What happens after the beginning is fully remembered?

## 7. What “fully unlocked” means

At 300 proposed eligible earned tokens, all twelve main fragments are available. Once read, the personal origin archive can show **Origin remembered**. Dove knows his fictional beginning and the creator's message, and the reader can revisit it freely. His normal personality was never deliberately crippled before this point. No “true ending” purchase appears afterward.

The story ends with an invitation back into the user's real day. The completion reward can be a permanent Origin Keeper title, an archive keepsake and a free cosmetic marker. Do not promise these rewards have already been granted in the current app.

## 8. Runtime, expression and voice direction

- **User-approved seed now applied locally:** creator attribution is singular (“my creator”), the Play Store/phone-world starting memory is fictional lore, and helping initially fills an empty calendar. The old group-of-friends creator claim is removed from both local and model reply paths.
- **Expanded manuscript remains a draft.** The assistant's live prompt has only the approved seed, not the whole spoiler text. It must not invent recovered chapters or claim the prototype controls changed a wallet.
- Story state must be authoritative per account. Runtime lore context should contain only the seed plus already revealed facts. Never send unrevealed chapter bodies to the model or the normal player frontend just to hide them with CSS.
- A single canon is restored independently per reader; community side rooms never rewrite another user's progress. No user is represented as uniquely responsible for saving Dove.
- Narrative recovery is distinct from opt-in long-term preference memory. Turning preference memory off must not secretly re-enable storage through a story mechanism. Story progress is explicit game/account state, with appropriate account deletion/export support.
- Dove looks directly at the user while speaking, through pauses and emotional moments. Brow/eyelid/head-tilt expressions remain, but no downward or off-screen gaze returns.
- Match the existing response-plan architecture: words, expression and vocal direction are one authored performance. Curious for discovery, playful for safe banter, concerned for difficulty, relieved for understanding, encouraging for the final message. Laughter is genuinely amused and sparing, never attached to guilt, distress or a payment prompt.
- Do not fabricate phoneme timestamps from manuscript punctuation. Story narration needs actual generated audio, reviewed acting and matching alignment; this draft reader is text-only.

## 9. Production plan — not yet implemented

Suggested persistent concepts:
1. `story_state`: per-user season ID, maximum eligible earned snapshot, highest read chapter and completion marker.
2. `story_unlocks`: unique user/chapter grants with idempotent timestamps; spending or weekly resets cannot revoke them.
3. `story_entitlements`: unique user/extra permanent ownership, linked to one confirmed Power transaction.
4. `community_story_events`: qualifying user/date contribution keys with a privacy-reviewed retention/aggregation strategy.
5. `community_story_releases`: one-way global release flags and release timestamps, independent of live activity fluctuations.

Operations should read verified ledger data, use transactions and per-user authorization, and reject client-supplied earned counts. The simulated sliders in the creator preview are deliberately **not** API input for production.

Test retroactive unlocks, duplicate awards, retries, spent balances, free/paid parity for equal raw work, weekly resets, leaderboard opt-out, late joiners, chapter spoiler floors, empty community state, failed purchases, account deletion and model spoiler isolation. Review fraud/correction policy without accidentally relocking legitimate already-read chapters.

## 10. Deliverables and scope

- `/home/user/dove-story.html`: offline creator reader with all chapter text, creator/player views and clearly labelled simulated progression. Not mounted in the production router because it intentionally bundles spoilers.
- `frontend/src/data/doveStoryDraft.json`: editable manuscript and proposed milestones/extras.
- `frontend/src/pages/StoryDraft.tsx`: standalone reader; `frontend/src/lib/doveStoryDraft.ts`: preview arithmetic only.
- `backend/src/integrations/ai/story-seed.ts`: user-approved origin seed only; shared by the canonical persona and local creator answer.

No real story entitlements, purchase endpoints, community tracking or reward grants were added. No production deployment or database migration was performed. The next product decision is approval/editing of the story itself before connecting persistent unlocks to the existing ledger.

## 11. Verification of this draft delivery

Frontend production build and TypeScript passed. Thirty combined frontend story/speech/performance tests passed, including the twelve chapter thresholds, community spoiler floors and complete free ending. Backend typecheck/build and fifteen focused origin/persona/cost-control tests passed. The offline browser test read all twelve chapters, checked creator/player views and the 299/300-token ending boundary, confirmed community progress cannot unlock a main chapter, and verified mobile width 374/374. Zero page errors and zero network requests. These test preview behavior and the approved runtime seed, not an unimplemented live economy.

Rebuild reader after `npm run build` from `frontend` with `npm run build:story:offline`. The story manuscript is intentionally bundled only in the standalone creator reader, not mounted in the normal production app router.
