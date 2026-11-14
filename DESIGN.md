# Madrid Rain — visual system

## Direction
A meteorological atlas: a midnight-blue binding beside twelve compact calendars, a rainfall key and an inspection strip. Operate mode. Used casually in ordinary daylight, so the reading surface is cool and light; blue is the data ink, not decoration.

## Contract
- THESIS: A whole year of rain, readable as one visual record rather than generic dashboard cards.
- OWN-WORLD: Cool paper, blue binding, small squared daily marks, precise calendar spacing, system sans.
- STORY: Count → distribution → a specific day → transparent methodology.
- FIRST VIEWPORT: Masthead and year control above a summary rail and annual atlas.
- FORM: Meteorological atlas, candidate 4, seed `3edad988`; a persistent legend and detail strip preserve context.

## Derivation
Grounded candidates: municipal climate bulletin, park rain gauge, metro service history, meteorological atlas, garden diary, reservoir ledger, street weather noticeboard. The atlas carries temporal distribution directly. A type specimen challenger obscures date semantics; a boarding-pass board suggests departures rather than historical continuity; a bitmap specimen sacrifices small-cell clarity. The user delegated decisions and requested no tests: no approval interview, generated mockups, or browser review was performed. No imagery is necessary; the data grid is the main visual artifact.

## Tokens
Paper #f5f7f8; surface #ffffff; text #19384a; secondary #596b77; rule #dbe3e8; binding #173d58; inverse secondary #bfd2df. Rain scale: #e8edf0, #b4d5e6, #74abc9, #397b9f, #173d58. Missing records have dashed outlines; future days have faint solid outlines. System sans throughout; tabular numeric metrics. Main heading 42px desktop / 32px narrow; count 88px / 72px. Surface radius 12px, small controls 8px, date marks 3px. No external fonts, imagery, decorative gradients or card shadows.

## Behaviour
Year selector with previous/next controls; native threshold selector; day inspection with pointer, focus and arrow keys; Home/End inside months. One tab stop per month; visible day numbers and month-local inspection copy. Loading placeholders, explicit request errors with retry, stale-cache label, missing/empty and future states. Ratio changes through a transform over 220ms; reduced motion removes transitions.

## Adaptation
At 1100px, the calendar uses two columns. At 760px, the summary becomes a two-column band above the calendar. Below 600px the calendar uses one column with readable day targets; at 430px the monthly chart wraps into six columns. No horizontal scrolling is required by design; rendered acceptance remains pending at user request.

## Expanded explorer
Preserve the annual atlas and add a distinct hourly workbench between it and monthly totals. A date toolbar leads into interval bars and a cumulative trace; geographic model samples share a day/hour selector and an accessible table. Real geographic geometry is neutral context, and data markers are the only rainfall claims. Missing values use explicit empty states rather than blue zero values. Labels retain dates, model, units, coverage and resolution. Annual patterns use a continuous cumulative chart alongside a ranked list, not a generic card grid. Tables remain horizontally scrollable on small screens while controls stack. No external map tiles or dependencies.
