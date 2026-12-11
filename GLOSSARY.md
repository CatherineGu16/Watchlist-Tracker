# Watchlist Tracker

A personal tracker for what you've watched across the Marvel catalog: which movies, shows and seasons, when, and how many times.

## Catalog

**Catalog**:
The public, shipped facts about every Title and Season. Knows nothing about the viewer.

**Title**:
A movie, show or special in the Catalog, or one the viewer added.
_Avoid_: item, entry (except a Browse list entry)

**Season**:
A numbered season of a show, with its own premiere date and episode count.

**Custom title / custom season**:
A Title or Season the viewer added themselves.

**Universe**:
Which tab a Title appears under: MCU or Other Marvel.

**Collection**:
Who made a set of Titles (e.g. Netflix, Fox X-Men), so they can be moved between Universes together. Shown to the viewer as a "group".
_Avoid_: studio, group (in code)

**Group placement**:
The viewer's choice of Universe for a Collection, overriding the recommended one.

**Saga**:
A named, coloured display grouping of Titles (e.g. Infinity Saga, Defenders Saga).

**Phase**:
An MCU phase number.

**Story order**:
Titles ordered by in-universe chronology rather than release.

## Watching

**PrivateData**:
The viewer's own synced record: their Watches, custom titles and seasons, title overrides and Group placement.
_Avoid_: user data, state

**Watch**:
One viewing of a movie, special or Season, from a start date to an end date.
_Avoid_: view, viewing, log

**Open watch**:
A Watch that has started and not finished.
_Avoid_: in progress (that's a status), active

**Finished watch**:
A Watch with an end date, or with no dates at all ("watched, date unknown").

**Dated watch**:
A Finished watch with at least one date. Once a movie or Season has one, a tap can't remove it.

**Rewatch**:
Any Watch of a movie or Season after its first Finished watch.

**Current season**:
The Season of a show's most recently updated Open watch.
_Avoid_: first open season

**Next season**:
The first released, unwatched Season after the highest one the viewer has watched, or the first unwatched one if they haven't watched any. A skipped earlier Season is not the Next season.

**Upcoming season**:
The first Season of a show that hasn't premiered yet.

**Watch progress**:
What the viewer's Watches add up to for one movie or Season: whether it's open, finished or upcoming, episodes done, and when it was last watched.
_Avoid_: status (that's the four-way watched / in-progress / unwatched / upcoming)

**Check-off**:
Marking a movie or Season watched with a single tap.

**Check-off decision**:
What a tap on a checkmark does: check off, uncheck, or open the Title instead.

**Locked**:
A checkmark that a tap can't undo, because the movie or Season has a Dated watch.
