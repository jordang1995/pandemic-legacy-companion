# Pamdemic — v0.1.0

An independent, spoiler-free, local observation tracker for a physical game with a 48-city infection deck and five epidemic-separated player piles. The two independently optional digital decks replace physical infection cards and/or physical player cards while the board and rules remain physical. It is not a digital version of a board game, not affiliated with a publisher, and does not include proprietary card content, art, maps, or campaign material.

## Run locally (Windows)

Install a current Node.js LTS release (Node 22.12+ or Node 24+) and Git. In PowerShell:

```powershell
git clone https://github.com/jordang1995/pandemic-legacy-companion.git
cd pandemic-legacy-companion
npm install
npm run dev
```

Open the locally printed URL (normally http://127.0.0.1:5173). Keep using that exact origin/port and browser profile so the saved game is available. Vite binds only to loopback, so the app is not shared with other devices. Stop the server with Ctrl+C; the saved state remains in the browser.

```powershell
npm test
npm run build
npm run preview
```

The last command serves the production build on a different origin by default, so it will not see the development origin's game save. No server, login, cloud storage, analytics, or runtime API calls are needed.

## First game

1. Optionally visit **Configuration** once to check the prefilled city catalogue, available character and event names, default infection and player deck modes, infection count, hand limit and infection rate track against your physical game. Settings are stored separately from games, and reused until you change them. The catalogue supplies both decks; no event-card text is embedded.
2. Start in **Game details** each game. Select the player count, names, starting hand size, funding, funded events, both deck modes and initial infection count for that game. The eight initial event names were transcribed from the product owner’s photograph; confirm selections against your physical deck. The app always uses the five-pile setup described below.
3. Confirm game details, then follow **Guided setup** step by step or navigate the manual setup sections. Confirm all setup steps before **Start tracking**.
4. Use **Player deck** to record observed draws (or draw from the digital player deck), transfers, spends, discards, and event recovery/removal. Select the recipient before recording or drawing cards. The physical mode records each observed epidemic individually; digital mode draws both player cards together before resolving either epidemic.
5. In physical mode, use **Infection deck** to resolve each pending epidemic. Choose its observed bottom infection card **after applying any relevant physical card effects**; this operation increases the rate and records the shuffled discard as a new top layer. If a permitted event effect occurs after the bottom draw but before the shuffle, select the pause option and record intensify separately. Physical mode does not generate or assume the unseen infection order.
6. Record regular infection draws individually, or use the digital draw buttons if you selected digital mode. Search and color filters work throughout. Use the generic manual event controls only when your physical instructions permit the effect.

## Optional digital infection deck

Digital infection cards are the default for new games. Save your preference in **Configuration → Game defaults → Default infection deck** or override the mode in **Game details → Infection deck**. Existing physical games stay physical; configuration changes do not switch an active game.

- Keep the physical board and other components. Leave the infection cards in the box; the player deck can independently be physical or digital.
- The app shuffles the configured city catalogue once at the start using browser cryptographic randomness (Web Crypto, Fisher–Yates with rejection sampling). After confirming the infection deck setup, all initial infection cards are generated automatically. Apply them to the board in displayed order, then confirm the initial infections. Before confirming, use **Regenerate initial infections** to generate a fresh shuffle and replace the results; this resets tracked initial cube counts (including manual cube edits) after an explicit warning.
- During a turn, record or digitally draw both player cards before resolving any observed epidemics. Use **Draw epidemic bottom card**, resolve the infection on the board, record any permitted event effects, then **Shuffle discard onto deck**. Repeat for each pending epidemic.
- Use **Draw N infection cards** to reveal all cards required for the regular infection phase at once. The displayed cities are numbered in draw order; resolve all their infections and outbreaks before beginning the next turn. Both Guided turn and Infection deck support digital batch draws and retain the complete result. If resuming a partially recorded phase, only the remaining cards are drawn.
- In **Manual event effects**, choose **Reveal / reorder top** and the number of cards permitted by the physical event. On reveal the actual top cards become known. Reorder them and apply the new order. Discard removal and skipping an infection phase work on the digital deck as well.
- Hidden order is saved separately from the public probability layers; probabilities never use unrevealed positions. Five independent full-catalogue shuffle plans are generated with Web Crypto and saved once. Each epidemic uses only the cards actually in its discard, preserving a uniform random order for that subset. Undo and reload restore the exact deck order and reuse the same plans; a single Undo reverses the entire regular infection batch, so retrying the draw does not reroll it. The order is not displayed in the app, but local browser storage is not a security boundary. Earlier digital saves retain their existing infection order and recorded observations; future shuffles are upgraded, and previously recorded intensify orders are retained when their before/after snapshots are available.
- The app does not place cubes, move markers, resolve outbreaks or automate event eligibility. Follow the current physical instructions. The mode is chosen for each game rather than switched during active play.

## Optional digital player deck

Digital player cards are the default for new games. Save your preference in **Configuration → Game defaults → Default player deck** or override it in **Game details → Player deck**. This choice is independent of infection deck mode. Existing games with no player-deck mode continue to use physical player cards.

- Confirm the funded events during setup. The app combines the configured city labels with those selected events and shuffles the ordinary deck using Web Crypto. Changing the actual funded event selection before hands are dealt creates a new shuffle; catalogue-only edits do not. It does not reproduce card text or artwork.
- After confirming the player deck and funded events, starting cards are automatically dealt round-robin to the configured players. Every hand is displayed together; no epidemics can be dealt during setup. Use **Regenerate starting hands** before confirmation to replace the deal and shuffle. Confirm the starting hands and the displayed pile sizes as usual. Physical deck modes still require manually recorded cards.
- On starting tracking, the app divides the undealt ordinary cards into the five configured piles and inserts one epidemic at its independently pre-generated, uniformly random concealed position in each pile. The saved order and epidemic positions are not used for the probability forecasts.
- In Guided turn or Player deck, press **Draw 2 player cards** to reveal the whole pair and add its ordinary cards to the recipient's hand. Both epidemics can appear in a pair across a pile boundary. Resolve each pending epidemic after the pair is drawn, then review the hand limit and proceed to infections.
- Manage cards using the same selection, transfer, discard, removal and recovery controls. Consult your physical materials for the permitted effects; the companion does not enforce or supply card rules.
- Undo restores the exact starting deal, pile order and draw pair. If the deck has too few cards for the required draw, the app warns rather than fabricating cards or consuming a partial pair. The mode is selected during setup, not switched during active play. Digital deck choices can both be enabled.

## Saved automatic defaults

On first upgrade from an older configuration, both digital decks, automatic cube placement, and the three automatic setup choices are enabled for future games as requested. Existing custom cube quantities and other catalogues/settings are preserved. This is a one-time upgrade; subsequent explicit preferences (including disabling tracking or choosing physical decks) persist across reloads and resets. Current games and undo snapshots are not changed. Cube quantities belong to Configuration rather than individual game setup.

## Guided setup

After confirming game details, **Guided setup** presents one step at a time: prepare board, review special rules and custom setup tasks, set starting markers, assign characters and prepare player pieces, shuffle the infection deck, record and apply initial infections, choose funded events and prepare the player deck, record starting hands, prepare the five epidemic piles, and choose the complete turn order. Each step requires an explicit confirmation. Recording initial infections and starting hands must be complete before their steps can be confirmed; epidemic pile sizes are calculated from the remaining ordinary player cards after the deal. The physical reminders do not track or enforce board pieces or campaign-specific changes; use the physical instructions you have already revealed.

The **Configuration** tab is available before and during setup and during active tracking. Saving changed configuration affects future games, not the active or in-progress game. Change per-game settings under **Game details** instead; changing these details after setup progress has been recorded requires confirmation before restarting setup. Temporary catalogue overrides made in setup apply only to that game. The manual **Board & players**, **Infection setup**, **Player deck setup**, and **Review & start** tabs are always available during setup. They share the same confirmations and observations; return to Guided setup to resume the first unconfirmed step. You can reopen any confirmed step from its manual page. **Start tracking** becomes available only when all setup steps are confirmed. Select every player in sequence or use **Randomize order**; the confirmed order determines the first player and the recurring turn sequence independently of player name-entry order. All setup acknowledgements and saved choices are undoable. Existing unfinished saves retain recorded cards and acknowledgements; a previously selected first player is retained as a partial order. Existing active games retain their original turn sequence.

**Setup choices:** the saved defaults automatically randomize the specified number of funded events when funding changes, assign distinct available characters and choose the full turn order once when a game is created. Disable any of these independently under **Configuration → Game defaults → Automatic setup choices**. Random choices are saved with the game, not regenerated on navigation or reload. Digital setup card results are generated once their prerequisite deck step is confirmed, including unfinished older saves waiting for those results. Pending alerts pause automatic generation. Regeneration is explicit, requires a confirmation, and is undoable; the normal setup checklist still requires each acknowledgement. Changing the available character roster fills any vacant assignments when sufficient roles remain; existing valid assignments are kept. You can override or rerandomize any choice and still confirm every setup step. Funding and player names are entered by the user. Choose funded events from the photographed names and any additional names you enter. Event choices may be revised in the player deck setup section until starting hands are recorded. In the player preparation step, select the starting character role labels directly or randomize unique assignments. Use the available-character editor to exclude unavailable roles or add names from your physical copy; an empty roster leaves character tracking optional. Only initial role labels are included, without card text, artwork, abilities, or later campaign content. In the special rules step, save notes, an optional list of extra physical setup tasks (each must be acknowledged), and the hand limit. Rules and extra tasks are user-entered reminders, not an automatic rules engine. Setup randomizers choose visible options only, using the same cryptographic Fisher–Yates shuffle. Either deck can be drawn digitally only if that mode is selected for the game.

## Guided turn flow

After setup, the **Guided turn** tab opens at the first player in the confirmed order. Add special rules and notes in setup; they appear in the guided turn, and a configured hand limit is enforced by hand review. It is an optional, persistent observation checklist — not a digital rules engine. It walks through physical actions, both observed or digitally drawn player cards (including up to two epidemics) before resolving any epidemic, each pending epidemic's observed bottom draw and discard shuffle, hand review, the regular infection phase, and then confirmation of the next player. The default hand-review limit is **7**; change it in **Adjust turn** if needed. Existing saves using the former default of 9 are corrected on first reload, including undo snapshots. The guide does not enforce other game actions. The hand panel allows recording any player's card changes and the manual event effects panel remains available throughout. Event-card spending and effects are separate observed actions.

The manual Player deck, Infection deck, and Activity pages remain available at all times. Observations matching the current guided step advance its progress. Inline physical reminder lists cover the rate marker, board effects, outbreaks, and shuffle at the relevant moment. They do not require acknowledgements, track board pieces, or modify deck data. The guided epidemic bottom draw and intensify are recorded separately to allow observed event effects before the shuffle. Existing saves with physical confirmation screens resume at their observed deck position; obsolete acknowledgement-only undo entries are removed while card and deck actions are retained. An incompatible manual observation is still stored — the guide pauses and asks you to realign rather than guessing the current physical turn. For a save created before guided tracking, select the active player and already-observed step on the Guided turn tab without resetting any decks. **Adjust turn** changes guidance only, not cards; enter counts of cards already recorded, never expected hidden cards. End each guided turn explicitly after resolving the last infection; a skip marked after regular infection draws begin is carried to the next phase. A skipped phase is acknowledged without recording any infection draw. Guide counters, last observed infection, hand limit and phase are part of the saved state and are restored by Undo, including turn handoff. During a guided draw, probabilities cover the remaining cards of that draw or infection phase; the top summary remains a rolling next-two-card forecast.

## City connection reference

**Configuration → City connections** comes prefilled with 93 bidirectional connections from the openly licensed third-party diagram for the 48 standard city labels. Select a city and toggle the neighboring cities to adjust the reference to your physical copy. Each pair is stored once; both cities reflect the change. Restore graph defaults to replace custom edits. The diagram includes a starred Bangkok–Ho Chi Minh City link that is absent in the 10th anniversary edition; confirm whether it exists on your board. If a custom catalogue does not match the reference, it starts without guessed links. Renaming or replacing a city clears its former connections on save; reordering or recoloring does not change connections. Older saved configurations get defaults once, while existing games and undo snapshots stay untouched. New games inherit the saved connections. These are informational adjacency records only: outbreak propagation and the physical board remain manual.

## Optional physical cube tracking

Automatic cube placement is enabled by default for new games. **Configuration → Cube tracking** saves whether it is enabled and the cube quantities: 24 cubes of each color, a per-city per-color limit of 3, 1 cube for a regular infection, 3 for an epidemic bottom draw, and the existing nine-card setup sequence of 3, 3, 3, 2, 2, 2, 1, 1, 1. Edit amounts in Configuration only. Game details shows the inherited settings; a different initial card count takes the saved placement sequence in order and uses default amounts for additional cards. Confirm the settings against the physical materials. Existing active saves without cube tracking remain unchanged; do not invent an initial board from previously recorded cards.

- Each actual observed or digitally drawn infection card records an unambiguous direct placement in the tracked city and reduces that color's available supply. The guided/setup and manual infection sections display a numbered list of cities, colors and quantities to place **on the physical board**, in draw order. A reveal or shuffle does not place cubes. Digital multi-card draws still reveal the whole batch together.
- **Cubes** is available in setup and play. Search/select any city and record observed additions or removals with the +/− buttons, including different cube colors in the same city. The supply totals and city counts update together. Treating, special rules, event effects and other changes must still be recorded manually.
- If a placement would exceed its configured city limit or supply, the tracker does not invent the outcome or partially apply that placement. The remaining cards of a digital batch are revealed but their placements are deferred. Resolve those physical infections, enter the actual counts for all affected cities using the inline **Reconcile cubes here** editor or the Cubes tab, and explicitly confirm reconciliation before further draws, intensify or turn advancement. It does not simulate outbreak propagation, count outbreaks, determine disease status, or assume special character/rule effects. When cube tracking is enabled, physical epidemic bottom draws and intensify are separate actions so players receive placement instructions before the shuffle.
- Cube counts, supply, placement lists and reconciliation state are part of game saves and undo snapshots. Numeric alert conditions include total cubes, occupied cities, supply by color, and a named city's cube count by color. Cube conditions do not match when tracking is disabled or a reconciliation is pending.

## Required alerts and campaign reminders

Open **Alerts** before setup, during setup or during play. Campaign alerts are a separate, permanent version-controlled catalogue in `src/campaignAlerts.ts`. It starts empty: add stable-ID definitions only from the owner's already revealed physical instructions. No later campaign content is preloaded. The app does not open, interpret or advance the campaign deck itself.

- **Trigger conditions:** manual activation; before setup/during setup/game started; next or confirmed setup step; guided turn phase including pending epidemic and intensify; tracked counts and values (including turn, current player, cards drawn/remaining, epidemics drawn/resolved, infection rate, discard sizes, hand sizes, setup counts and cube supply/counts); specific named cards in observed hands/discards/removed areas. Combine conditions using **All** (AND) or **Any** (OR), with at-least, exactly or at-most comparisons for numeric conditions. New observations can be added to the typed condition system in `src/alerts.ts` without changing the stored definitions of existing alerts.
- **Custom alerts:** create, edit, manually trigger, delete or re-arm them from Alerts. Choose **This game only** or **Every game**. Custom definitions are stored locally and never enter the permanent campaign catalogue. Reusable definitions are re-armed on game reset.
- **Required acknowledgement:** a matching alert interrupts the entire app and must be explicitly acknowledged before another setup, gameplay, navigation, undo or reset action. Multiple matching alerts are shown one at a time (campaign first). Acknowledgement only records that you have read the instruction; perform any physical or rule changes yourself. If saving acknowledgement fails, the alert remains blocking.
- **Persistence:** campaign acknowledgements survive game reset, reload and app updates in a separate localStorage record. A custom alert persists through reload and is acknowledged once per game unless re-armed; game-only definitions are cleared on reset. Acknowledgements are intentionally independent of card undo/rewind, because reversing an observation cannot undo reading a campaign instruction. Explicit **Re-arm** is available for mistakes. Clearing site data loses local alert progress, including campaign acknowledgements and custom definitions; the campaign definitions in the repository remain.
- Conditions are evaluated against the latest committed, public tracker state. No concealed card order is exposed. A batch draw is atomic, so choose **At least** instead of **Exactly** if a counter can skip a value. Guided-turn counters are not evaluated while guidance is paused. Conditions involving untracked board facts, campaign outcomes or other physical events must be manually triggered until the relevant tracking capability is added.

## Manual event effects

Actions that do not alter tracked cards need no extra recording beyond the player card being spent. The following controls are independent of specific card names or text:

- Move the event from its player's hand to discard, another player, or the removed area as appropriate.
- Recover a card from player discard into the selected hand; later move it to the removed area if required.
- Remove a specified observed infection discard card.
- Record a legitimately revealed top sequence (or reveal from the digital deck), then set its observed new order. The app validates the original sequence against known layers and, in digital mode, the actual digital order. The unobserved cards remain in their original layers.
- Mark the next regular infection phase skipped; acknowledge that phase when it occurs. Epidemic bottom draws remain available while a skip is marked.

Apply effects in actual chronological order. The tracker is not a rules engine and does not grant permission to take actions or reveal cards. It never looks ahead into campaign content. Specific named event rules were **not** independently checked against a game manual; use the physical cards as authority. An event requiring a new type of deck manipulation should be reported before relying on the probabilities.

## Probability assumptions

### Infection deck

A layer contains a known set of distinct cards in either unknown uniformly random order or a completely observed order. Layers are arranged from top to bottom. Regular draws consume the top layer; epidemic resolution consumes the actual bottom card and puts the entire observed discard into a new uniformly shuffled top layer. Underlying layers are preserved.

For a random layer of size N reached by k regular draws, a particular card in that layer has probability k/N of appearing. For a known-order layer, it is 1 or 0 depending on whether the position is reached. Draws consume preceding layers before reaching a deeper layer. Discarded and removed cards have probability zero until returned to the deck, if applicable. The phase forecast is a **full** upcoming phase at the current rate, with no intervening epidemic; it is zero if a skip is pending. During an ongoing phase, use the next-card column, not the full-phase column to infer the remaining draws. Infection probabilities are hidden while epidemic resolution is pending. These are card-draw probabilities, not outbreak probabilities.

### Player deck

With N ordinary cards after dealing opening hands, divide them into five groups of size floor(N/5), with the first N mod 5 groups one card larger; then add one epidemic to each pile. The larger piles are on top. The app tracks each pile's remaining card slots and whether its single epidemic is still present.

For k draws reaching r slots in a pile with an unseen epidemic, the chance of that epidemic appearing is r / remaining pile size. Epidemic positions in different piles are independent given fair shuffles and the recorded observations. The distribution of the number of epidemic cards in a draw is obtained by convolving those Bernoulli probabilities across all reached piles. This handles a draw crossing a pile boundary, consecutive epidemics and two epidemics within one draw.

Given e epidemics among k available upcoming slots, k-e ordinary cards are a uniform sample without replacement from N remaining ordinary cards. For any target set of t remaining ordinary cards, the conditional probability of missing all targets is the ratio C(N-t, k-e)/C(N, k-e). The target draw probability is one minus the weighted sum of miss probabilities over the epidemic count distribution. The exact same formula covers a single city, a selected event or at least one city of a color. The number of available draw slots is capped at the actual deck length; a deck shortage is not simulated as a physical game outcome.

Forecasts refer to the next one or two _remaining_ cards, not a turn prediction. After recording one of a pair, choose the one-card forecast. The top summary always displays the rolling next-two-card chance.

Assumptions: all initial and subsequent prescribed shuffles are fair, no unseen player cards are observed or arranged, all observations are recorded accurately, and no unmodeled deck manipulation has occurred. Unknown physical order is never invented; digital mode creates its own concealed shuffled order. Exact combinatorial calculations use floating-point arithmetic, not simulations; displayed percentages are rounded.

## Corrections, saving, reset

Undo restores the complete previous state, including both decks, hands, known ordering, digital infection order and saved shuffle plans, digital player order and epidemic positions, and probability constraints. Activity / corrections allows rewinding to immediately before an earlier action. Re-enter subsequent observations in their physical order. Reset asks for confirmation, removes the current game and its undo history, and opens Game details for a fresh setup. Saved configuration is retained; funded events, character assignments, special rules, per-game overrides, turn order and acknowledgements are cleared. Previous player names are prefilled when resetting in the same session; you can change them before confirming.

A single game and its undo snapshots are saved in localStorage. Only use one tab for recording to avoid independent tabs overwriting the save. Clearing site data, switching origins, changing browser profiles, or private browsing may lose access to the save. Storage failures are reported, and unreadable saves are not overwritten without confirmation.

## Implementation and tests

- React, TypeScript, Vite and Vitest; responsive CSS without external assets.
- `src/engine.ts`: observations, optional persisted digital infection deck, card conservation validation, exact probabilities, undo and serialization.
- `src/main.tsx`: local UI.
- `src/connections.ts`, `src/connectionCatalogue.ts`, `src/ConnectionEditor.tsx`: saved undirected connection reference, defaults and editor.
- `src/cubes.ts`, `src/CubePanel.tsx`: optional cube counts, configurable supply and placements, physical placement lists and reconciliation.
- `src/cubes.test.ts`, `src/cubes-ui.test.tsx`: placement, undo, supply, trigger and UI tests.
- `src/alerts.ts`, `src/campaignAlerts.ts`, `src/AlertPanel.tsx`: extensible conditions, permanent revealed-only catalogue, independent alert persistence and acknowledgement UI.
- `src/alerts.test.ts`, `src/alerts-ui.test.tsx`: trigger, persistence, acknowledgement, failure and navigation-gate tests.
- `src/engine.test.ts`: mathematical and state tests, including exhaustive enumeration of a small independent known-pile example, secure integer rejection, digital deck order conservation, starting deals, paired player draws, epidemic shuffling, legacy save migration, reveal/reorder and replay.
- `src/app.test.tsx`: DOM-mode integration tests for setup, draws, epidemic resolution, undo, reset, restoration and corrupt save behavior.

## Known limitations

- There is no named event mapping, complete board or rules engine, preloaded campaign content, or strategic advice. Optional cube tracking records direct placements and manual corrections, not outbreak propagation or special rule effects. Campaign alerts support only the currently tracked observations or manual triggers. The digital infection deck uses the configured city catalogue and the supported generic effects. The editable city catalogue comes from a third-party graph, not a verified inventory of your edition.
- One local game, one recording tab. No sharing, sync, accounts, network access, backup export or multiple save slots.
- Corrections are replay-based; a non-latest correction rewinds history rather than silently editing later observations.
- The app models the five-pile structure, not other player deck layouts, optional or future rules. The configurable setup values must match the actual physical instructions.
- There has not yet been a real tabletop playtest; feedback on recording speed and mobile layout is the next milestone. Automated DOM tests do not substitute for checking the layout on a physical phone.

## City catalogue attribution

The geographical labels and color groups in `src/cityCatalogue.ts` and the informational connection pairs in `src/connectionCatalogue.ts` are adapted from [Pandemic game graph.svg](https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg) by Cmglee, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted catalogue data is provided under the same license. Changes: normalized line wrapping and whitespace, sorted names alphabetically, mapped gray nodes to Black, and chose Montreal from the graph's Toronto / Montreal label. Connection pairs were transcribed from the diagram and stored once per undirected pair, including its starred edition-dependent link. No graph artwork, geometry, or proprietary card images are included. Verify terminology against your physical edition.
