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

1. Visit **Configuration** to choose a saved profile and check the city and card catalogues, deck modes, funding, hand sizes, special rules, cube settings and loss conditions against your physical game. The catalogue supplies both decks; no event-card text is embedded.
2. Start in **Guided setup**. Choose the player count and names; the new game inherits the selected configuration profile. The eight initial event names were transcribed from the product owner’s photograph; check selections against your physical cards. The app uses the five-pile setup described below.
3. Select **Begin setup**, then acknowledge each physical or selection step in **Guided setup**, or navigate the manual setup sections. Digital deck preparation is automatic and does not require a separate acknowledgement.
4. Use **Player deck** to record observed draws (or draw from the digital player deck), transfers, spends, discards, and event recovery/removal. Select the recipient before recording or drawing cards. The physical mode records each observed epidemic individually; digital mode draws both player cards together before resolving either epidemic.
5. In physical mode, use **Infection deck** to resolve each pending epidemic. Choose its observed bottom infection card **after applying any relevant physical card effects**; this operation increases the rate and records the shuffled discard as a new top layer. If a permitted event effect occurs after the bottom draw but before the shuffle, select the pause option and record intensify separately. Physical mode does not generate or assume the unseen infection order.
6. Record physical infection draws individually. Digital regular infection draws occur automatically when the guided infection phase begins unless the profile disables automation. Search and color filters work throughout. Use the generic manual event controls only when your physical instructions permit the effect.

## Optional digital infection deck

Digital infection cards are the default for new games. Save your preference in **Configuration → Game defaults → Default infection deck**. Existing physical games stay physical; configuration changes do not switch an active game.

- Keep the physical board and other components. Leave the infection cards in the box; the player deck can independently be physical or digital.
- The app shuffles the configured city catalogue once at the start using browser cryptographic randomness (Web Crypto, Fisher–Yates with rejection sampling). When the initial infection setup step is reached, all initial infection cards are generated automatically. Apply them to the board in displayed order, then confirm the initial infections. Before confirming, use **Regenerate initial infections** to generate a fresh shuffle and replace the results; this resets tracked initial cube counts (including manual cube edits) after an explicit warning.
- During a turn, record or digitally draw both player cards before resolving any observed epidemics. Use **Draw epidemic bottom card**, resolve the infection on the board, record any permitted event effects, then **Shuffle discard onto deck**. Repeat for each pending epidemic.
- Entering the regular guided infection phase automatically reveals the required digital infection cards at once. For paused/manual guidance or when automatic regular draws are disabled, the explicit **Draw N infection cards** control remains available. The displayed cities are numbered in draw order; resolve all their infections and outbreaks before beginning the next turn. Both Guided turn and Infection deck retain the complete result. If resuming a partially recorded phase, only the remaining cards are drawn.
- In **Manual event effects**, choose **Reveal / reorder top** and the number of cards permitted by the physical event. On reveal the actual top cards become known. Reorder them and apply the new order. Discard removal and skipping an infection phase work on the digital deck as well.
- Hidden order is saved separately from the public probability layers; probabilities never use unrevealed positions. Five independent full-catalogue shuffle plans are generated with Web Crypto and saved once. Each epidemic uses only the cards actually in its discard, preserving a uniform random order for that subset. Undo and reload restore the exact deck order and reuse the same plans; Undo reverses the entire regular infection batch (and the preceding hand-review acknowledgement when it initiated that batch), so retrying does not reroll it. The order is not displayed in the app, but local browser storage is not a security boundary. Earlier digital saves retain their existing infection order and recorded observations; future shuffles are upgraded, and previously recorded intensify orders are retained when their before/after snapshots are available.
- The app calculates cube placements and outbreak chains when automatic cube tracking and the connection reference are enabled, but cannot physically place cubes or move markers. It does not automate event eligibility. Follow the displayed instructions and correct special-rule effects. The mode is chosen for each game rather than switched during active play.

## Optional digital player deck

Digital player cards are the default for new games. Save your preference in **Configuration → Game defaults → Default player deck**. This choice is independent of infection deck mode. Existing games with no player-deck mode continue to use physical player cards.

- Set funding and fixed or randomized event selection in the profile. At game creation, the app combines the configured city labels with the selected events and shuffles the ordinary deck using Web Crypto. It does not reproduce card text or artwork.
- When the starting-hand setup step is reached, starting cards are automatically dealt round-robin to the configured players. Every hand is displayed together; no epidemics can be dealt during setup. Use **Regenerate starting hands** before confirmation to replace the deal and shuffle. Review and confirm the starting hands; digital epidemic piles need no additional acknowledgement. If funded events are randomized, optionally regenerate events and hands together before confirming. Physical deck modes still require manually recorded cards.
- On starting tracking, the app divides the undealt ordinary cards into the five configured piles and inserts one epidemic at its independently pre-generated, uniformly random concealed position in each pile. The saved order and epidemic positions are not used for the probability forecasts.
- In Guided turn or Player deck, press **Draw 2 player cards** to reveal the whole pair and add its ordinary cards to the recipient's hand. Both epidemics can appear in a pair across a pile boundary. Resolve each pending epidemic after the pair is drawn, then review the hand limit and proceed to infections.
- Manage cards using the same selection, transfer, discard, removal and recovery controls. Consult your physical materials for the permitted effects; the companion does not enforce or supply card rules.
- Undo restores the exact starting deal, pile order and draw pair. If the deck has too few cards for the required draw, the app warns rather than fabricating cards or consuming a partial pair. The mode is inherited from the profile when the game is created, not switched during active play. Digital deck choices can both be enabled.

## Saved configuration profiles

The **Configuration** tab is available before and during setup and active tracking. The active profile is copied into each new game. Loading or modifying a profile does not change the active game or its undo snapshots.

- **Default**: both digital decks, automatic regular infection draws, automatic cube placements and outbreaks, and randomized events, roles and order. Funding defaults to zero.
- **Four funded events**: Default with four randomly chosen funded events.
- **Physical decks**: Default with both physical card decks.
- Select a profile to load it. Enter a name and use **Save as new profile** to save a copy. **Save configuration** updates a custom profile; saving changes to a built-in profile creates a custom copy instead. Custom profiles can be deleted. Built-ins remain available and unchanged.
- Profiles and the active selection are stored in the local browser, across reloads and game resets. Existing saved configuration is migrated to a custom profile if it differs from Default. Older per-game event funding and special rules are carried over when migrating from the previous configuration format and an active game is available. No campaign definitions are changed.

Deck modes, cube quantities, funding, fixed event selections, initial infection counts, starting-hand sizes by player count, infection rates, hand limit, available role and event catalogues, special notes, extra setup tasks and loss conditions belong to configuration. Player names/count, actual character assignments and turn order are per-game choices.

## Guided setup

Choose the players and select **Begin setup**. Guided setup shows one relevant step at a time. Prepare the physical board and starting markers together with a single acknowledgement, select/confirm characters and pieces, review configured special rules and complete extra tasks if present, apply initial infections, review starting hands and choose the full player order. Physical deck modes retain preparation and pile acknowledgements; digital deck preparation and empty special-rule steps are skipped automatically. The underlying setup-step identifiers remain intact for existing campaign alert definitions.

The manual **Board & players**, **Infection setup**, **Player deck setup**, and **Review & start** tabs share the same confirmations and observations. Return to Guided setup to resume. Pending alerts pause automatic generation. Digital initial infections and starting hands are generated when their relevant steps are reached (including when entering those manual setup sections). They can be explicitly regenerated before confirmation. Funded events are selected from the profile at game creation; random sets can be regenerated before the starting hands are confirmed, replacing the deal in digital mode. Character assignments and order are randomized once if enabled, then editable in setup. Special notes and extra tasks come from Configuration; each actual extra setup task must be acknowledged. Notes are reminders, not an automatic rules engine.

## Guided turn flow

After setup, the **Guided turn** tab opens at the first player in the confirmed order. Save special rules and notes in the configuration profile; they appear in the guided turn, and a configured hand limit is enforced by hand review. It is an optional, persistent observation checklist — not a digital rules engine. It walks through physical actions, both observed or digitally drawn player cards (including up to two epidemics) before resolving any epidemic, each pending epidemic's observed bottom draw and discard shuffle, hand review, the regular infection phase, and then confirmation of the next player. The default hand-review limit is **7**; change it in **Adjust turn** if needed. Existing saves using the former default of 9 are corrected on first reload, including undo snapshots. The guide does not enforce other game actions. The hand panel allows recording any player's card changes. The persistent **Play event** header button opens the events in all players' hands from any gameplay tab. The manual effects panel remains available for physical observations and corrections.

The manual Player deck, Infection deck, and Activity pages remain available at all times. Observations matching the current guided step advance its progress. Inline physical reminder lists cover the rate marker, board effects, outbreaks, and shuffle at the relevant moment. They do not require acknowledgements, track board pieces, or modify deck data. The guided epidemic bottom draw and intensify are recorded separately to allow observed event effects before the shuffle. Existing saves with physical confirmation screens resume at their observed deck position; obsolete acknowledgement-only undo entries are removed while card and deck actions are retained. An incompatible manual observation is still stored — the guide pauses and asks you to realign rather than guessing the current physical turn. For a save created before guided tracking, select the active player and already-observed step on the Guided turn tab without resetting any decks. **Adjust turn** changes guidance only, not cards; enter counts of cards already recorded, never expected hidden cards. End each guided turn explicitly after resolving the last infection; a skip marked after regular infection draws begin is carried to the next phase. A skipped phase is acknowledged without recording any infection draw. Guide counters, last observed infection, hand limit and phase are part of the saved state and are restored by Undo, including turn handoff. During a guided draw, probabilities cover the remaining cards of that draw or infection phase; the top summary remains a rolling next-two-card forecast.

## City connection reference

**Configuration → City connections** comes prefilled with 93 bidirectional connections from the openly licensed third-party diagram for the 48 standard city labels. Select a city and toggle the neighboring cities to adjust the reference to your physical copy. Each pair is stored once; both cities reflect the change. Restore graph defaults to replace custom edits. The diagram includes a starred Bangkok–Ho Chi Minh City link that is absent in the 10th anniversary edition; confirm whether it exists on your board. If a custom catalogue does not match the reference, it starts without guessed links. Renaming or replacing a city clears its former connections on save; reordering or recoloring does not change connections. Older saved configurations get defaults once, while existing games and undo snapshots stay untouched. New games inherit the saved connections. These are the reference for automatic outbreak placement calculations; verify edges against your edition. Older games without connections can explicitly adopt the saved reference from the Cubes tab without changing previously observed cards or cube counts.

## Optional physical cube tracking

Automatic cube placement is enabled by default for new games. **Configuration → Cube tracking** saves whether it is enabled and the cube quantities: 24 cubes of each color, a per-city per-color limit of 3, 1 cube for a regular infection, 3 for an epidemic bottom draw, and the existing nine-card setup sequence of 3, 3, 3, 2, 2, 2, 1, 1, 1. Automatic outbreak resolution is enabled by default and can be disabled in the same saved Configuration section. Edit amounts in Configuration only. Changing the configured initial card count takes the saved placement sequence in order and uses default amounts for additional cards. Confirm the settings against the physical materials. Existing active saves without cube tracking remain unchanged; do not invent an initial board from previously recorded cards.

- Each actual observed or digitally drawn infection card records its direct placement and, when enabled, the calculated overflow chain, reducing the source color's available supply. The guided/setup and manual infection sections display a numbered list of cities, colors and quantities to place **on the physical board**, in draw order, including before → after cube counts for each placement. Older historical entries without recorded transitions omit these counts. A reveal or shuffle does not place cubes. Digital multi-card draws still reveal the whole batch together.
- **Cubes** is available in setup and play. Search/select any city and record observed additions or removals with the +/− buttons, including different cube colors in the same city. The supply totals and city counts update together. The outbreak marker is tracked from zero for new games; existing untracked markers must be entered from the physical board. Treating, disease protections, special rules, untracked event effects and other changes must still be recorded manually.
- If a placement exceeds the configured per-city color limit, the automatic resolver fills any remaining space and propagates one cube of the original color to each connected city. It follows the configured connections in a deterministic order, stops each city spreading a second time within the same source-card chain, and advances the tracked outbreak marker for every outbreak. Separate source cards start independent chains. The full ordered physical instruction list is displayed, including each propagation placement and marker increment. Apply the calculated placements once; do not propagate them again on the physical board. If resolution is off, the graph has an unconnected city, or there are insufficient cubes to finish the calculation, the tracker pauses instead of inventing an outcome. A failed projection commits no partial changes for that card, and subsequent cards in the same batch are deferred. Resolve those physical infections, enter actual counts and the outbreak marker using the inline **Reconcile cubes here** editor or the Cubes tab, and confirm before continuing. The tracker does not determine disease status or assume special character/rule effects. Configurable loss detection is described below. When cube tracking is enabled, physical epidemic bottom draws and intensify are separate actions so players receive placement instructions before the shuffle.
- Cube counts, supply, placement lists and reconciliation state are part of game saves and undo snapshots. Numeric alert conditions include the outbreak marker count, total cubes, occupied cities, supply by color, and a named city's cube count by color. Cube and outbreak conditions do not match when tracking is disabled or a reconciliation is pending; unknown legacy marker values do not match either.

## Loss conditions

**Configuration → Loss conditions** enables or disables cube shortage and player-deck shortage detection, and sets the maximum outbreak marker (default 8; zero disables that condition). With tracking enabled, the app opens a required-acknowledgement game-over popup (enabled by default) when a required placement exceeds the remaining supply, when the known outbreak marker reaches the limit, or when the guided player draw cannot be completed with the remaining cards. Using the last available cube or successfully drawing the final card is not itself a loss: the required placement or draw must fail. Acknowledging the notification does not reverse the loss. The app stops further automatic draws and, after acknowledgement, keeps Undo, manual correction, inspection and Reset available. A shortage from an inaccurate board observation should be undone and corrected before retrying. Untracked board effects and a paused/manual turn may require the players to determine the outcome themselves. Loss detection evaluates the completed recorded batch; it is not a full game-rules engine.

## Required alerts and campaign reminders

Open **Alerts** before setup, during setup or during play. Campaign alerts are a separate, permanent version-controlled catalogue in `src/campaignAlerts.ts`. It starts empty: add stable-ID definitions only from the owner's already revealed physical instructions. No later campaign content is preloaded. The app does not open, interpret or advance the campaign deck itself.

- **Trigger conditions:** manual activation; before setup/during setup/game started; next or confirmed setup step; guided turn phase including pending epidemic and intensify; tracked counts and values (including turn, current player, cards drawn/remaining, epidemics drawn/resolved, infection rate, discard sizes, hand sizes, setup counts and cube supply/counts); specific named cards in observed hands/discards/removed areas; game conditions such as loss, cube reconciliation, pending epidemic, excess hand size during review and paused guidance. Combine conditions using **All** (AND) or **Any** (OR), with at-least, exactly or at-most comparisons for numeric conditions. New observations can be added to the typed condition system in `src/alerts.ts` without changing the stored definitions of existing alerts.
- **Custom alerts:** create, edit, manually trigger, delete or re-arm them from Alerts. Choose **This game only** or **Every game**. Custom definitions are stored locally and never enter the permanent campaign catalogue. Reusable definitions are re-armed on game reset.
- **Required acknowledgement:** a matching alert interrupts the entire app and must be explicitly acknowledged before another setup, gameplay, navigation, undo or reset action. Multiple matching alerts and built-in notifications are shown in the same modal queue, one at a time (campaign first, then custom, then system). Escape and clicking outside cannot dismiss a required notification. Acknowledgement only records that you have read the instruction; perform any physical or rule changes yourself. If saving acknowledgement fails, the alert remains blocking.
- **Persistence:** campaign acknowledgements survive game reset, reload and app updates in a separate localStorage record. A custom alert persists through reload and is acknowledged once per game unless re-armed; game-only definitions are cleared on reset. Acknowledgements are intentionally independent of card undo/rewind, because reversing an observation cannot undo reading a campaign instruction. Explicit **Re-arm** is available for mistakes. System acknowledgements persist through reload while the condition remains active; when the condition clears, the next occurrence opens a new popup. Clearing site data loses local alert progress, including campaign acknowledgements and custom definitions; the campaign definitions in the repository remain.
- Conditions are evaluated against the latest committed, public tracker state. No concealed card order is exposed. A batch draw is atomic, so choose **At least** instead of **Exactly** if a counter can skip a value. Guided-turn counters are not evaluated while guidance is paused. Conditions involving untracked board facts, campaign outcomes or other physical events must be manually triggered until the relevant tracking capability is added.

- **Configuration → Notification settings** enables or disables each built-in popup and edits its title and message. These preferences are saved in the profile and copied into new games. Loss detection is configured independently: disabling its notification does not disable the rule. Loss and cube reconciliation popups default to on; epidemic, hand review and paused-guide notifications default to off because their guided screens already explain the required actions. Ordinary inline instructions and storage/validation errors are not interrupting gameplay notifications.

## Playing and recording events

The sticky **Play event** button lists events held by every player, not only the active player. Select an event and confirm its recorded effect; the card moves to player discard together with the supported tracker changes. The button is available on gameplay tabs. The tracker disallows spending events before setup finishes, after a tracked loss, during unresolved epidemic resolution (except the observed Resilient Population window between the bottom draw and intensify), while cube reconciliation is required, or while another event is incomplete. A card with no eligible recorded target is unavailable. Use the physical materials to check any additional timing restrictions that are not tracked.

For the events already provided, the companion can record an infection phase skip, remove a chosen infection discard card, record a Forecast reorder, spend selected city cards, or remove selected cubes. Forecast in digital mode spends the card before revealing the permitted top sequence, then saves the pending reorder until confirmed, including across reload. Other known or custom events whose effects involve untracked board positions, buildings or action counts are recorded as spent, with the remaining effect performed physically.

The manual effects controls are also available for separately recorded observations and corrections:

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

Undo restores the complete previous state, including both decks, hands, known ordering, digital infection order and saved shuffle plans, digital player order and epidemic positions, and probability constraints. Activity / corrections allows rewinding to immediately before an earlier action. Re-enter subsequent observations in their physical order. Reset asks for confirmation, removes the current game and its undo history, and opens Guided setup for a fresh game. Saved profiles, including funding and special rules, are retained; actual event selections, character assignments, per-game overrides, turn order and acknowledgements are cleared. Previous player names are prefilled when resetting in the same session; you can change them before confirming.

A single game and its undo snapshots are saved in localStorage. Only use one tab for recording to avoid independent tabs overwriting the save. Clearing site data, switching origins, changing browser profiles, or private browsing may lose access to the save. Storage failures are reported, and unreadable saves are not overwritten without confirmation.

## Implementation and tests

- React, TypeScript, Vite and Vitest; responsive CSS without external assets.
- `src/engine.ts`: observations, optional persisted digital infection deck, card conservation validation, exact probabilities, undo and serialization.
- `src/main.tsx`: local UI.
- `src/connections.ts`, `src/connectionCatalogue.ts`, `src/ConnectionEditor.tsx`: saved undirected connection reference, defaults and editor.
- `src/cubes.ts`, `src/CubePanel.tsx`: optional cube counts, configurable supply and placements, physical placement lists and reconciliation.
- `src/cubes.test.ts`, `src/cubes-ui.test.tsx`: placement, undo, supply, trigger and UI tests.
- `src/alerts.ts`, `src/campaignAlerts.ts`, `src/AlertPanel.tsx`: extensible conditions, permanent revealed-only catalogue, independent alert persistence and acknowledgement UI.
- `src/alerts.test.ts`, `src/alerts-ui.test.tsx`, `src/notifications-events.test.ts`, `src/notifications-events-ui.test.tsx`: triggers, modal gates, configuration, persistence, recurring notifications, event timing and effect tracking tests.
- `src/engine.test.ts`: mathematical and state tests, including exhaustive enumeration of a small independent known-pile example, secure integer rejection, digital deck order conservation, starting deals, paired player draws, epidemic shuffling, legacy save migration, reveal/reorder and replay.
- `src/app.test.tsx`: DOM-mode integration tests for setup, draws, epidemic resolution, undo, reset, restoration and corrupt save behavior.

## Known limitations

- There is no complete board or rules engine, preloaded campaign content, or strategic advice. Optional cube tracking records direct placements, connection-based outbreak chains, marker counts and manual corrections, but not disease protections or special rule effects. Loss detection depends on reliable tracked counts and guided draw requirements. Campaign alerts support only the currently tracked observations or manual triggers. The digital infection deck uses the configured city catalogue and the supported generic effects. The editable city catalogue comes from a third-party graph, not a verified inventory of your edition.
- One local game, one recording tab. No sharing, sync, accounts, network access, backup export or multiple save slots.
- Corrections are replay-based; a non-latest correction rewinds history rather than silently editing later observations.
- The app models the five-pile structure, not other player deck layouts, optional or future rules. The configurable setup values must match the actual physical instructions.
- There has not yet been a real tabletop playtest; feedback on recording speed and mobile layout is the next milestone. Automated DOM tests do not substitute for checking the layout on a physical phone.

## City catalogue attribution

The geographical labels and color groups in `src/cityCatalogue.ts` and the informational connection pairs in `src/connectionCatalogue.ts` are adapted from [Pandemic game graph.svg](https://commons.wikimedia.org/wiki/File:Pandemic_game_graph.svg) by Cmglee, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted catalogue data is provided under the same license. Changes: normalized line wrapping and whitespace, sorted names alphabetically, mapped gray nodes to Black, and chose Montreal from the graph's Toronto / Montreal label. Connection pairs were transcribed from the diagram and stored once per undirected pair, including its starred edition-dependent link. No graph artwork, geometry, or proprietary card images are included. Verify terminology against your physical edition.
