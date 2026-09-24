# Content facts

Site copy has to stay consistent with these. Editable content lives in
`src/data/guild.json`.

## The guild

Blood Oath is a Horde guild for *World of Warcraft: Forever*, Blizzard's new
"Classic+"-style realm set. Beta opened **Sep 17, 2026**; launch is
**November 4, 2026**. The site is at bloodoathguild.com.

## Raiding

10 and 20-player raids from the start, **40-player raids as they open**.
**Raid days and times are TBD.** Loot rules are TBD, to be settled with the
roster.

## Dungeons

**Not scheduled.** Members run them together as people need them, coordinated
in Discord.

## Still unset

Realm, Discord invite URL, member count (currently 0).

## Officers

Arron is Guild Master. The other officers are placeholders.

## Classes

Warrior, Shaman, Priest, Paladin, Druid, Mage, Warlock, Hunter, Rogue — Forever
allows Horde Paladins. Icons are in `prototype/assets/icons/` as 160px webp,
alongside the `source-*.png` originals.

Each class carries a recruiting status (`open`, `limited`, `closed`) and a list
of specs, each with its own role and status:

| Class | Specs |
| --- | --- |
| Warrior | Arms, Fury, Protection |
| Shaman | Elemental, Enhancement, Restoration |
| Priest | Shadow, Discipline, Holy |
| Paladin | Retribution, Protection, Holy |
| Druid | Balance, Feral DPS, Feral Tank, Restoration |
| Mage | Arcane, Fire, Frost |
| Warlock | Affliction, Demonology, Destruction |
| Hunter | Beast Mastery, Marksmanship |
| Rogue | Assassination, Combat, Subtlety |

27 specs. A class's roles are **derived** from its specs rather than stored, so
the filter chips and the card contents cannot drift apart. Specs were seeded at
their class's status and are meant to be tuned individually in the admin panel —
a guild usually wants Protection Warriors without wanting more Arms.

This list is also the intended spine for per-spec class guides.

## FAQ

Covers raid experience, the (undecided) raid schedule, joining as a
leveling/dungeon-only member, loot, and that the guild is **18+**.
