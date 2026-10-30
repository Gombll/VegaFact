# VegaFact design system: the Kardex

Operate mode. Office, warehouse and delivery staff of a gas and cylinder distributor, often on a phone in daylight. The interface is a visible-index Kardex: every cylinder, client and document is a card whose edge you read in a tray, and pull to see its ruled history.

## World
- **Rail = drawer edge.** One tab per area (`.k-tab`), grouped. The current tab takes the tray's stock color and crosses the rail border, joining the tray. On phones the rail is a drawer (`.k-shell[data-menu=open]`) and a thumb strip (`.k-strip`) holds the four most used areas plus "Menú".
- **Tray label.** Each page opens with its area name, one line of purpose, and the ledger head rule: `border-bottom: 3px double var(--k-rule-red)`. The same double red rule heads dialogs, the pulled bottle card and entry pages.
- **Index tabs.** Sub-pages (`.page-tabs`) and inner tabs (`[data-slot=tabs-*]`) are card tabs on the top edge; the open one is white with a 2px blue top rule.
- **Ledger tables.** Uppercase 11px column heads over a solid blue rule, faint blue row rules, tabular numerals. Below 640px every table in a card stacks each row as a card edge: the first cell is the title, the rest are labelled from `data-label`. `components/ui/table.tsx` copies headings onto cells automatically.
- **Stamps.** States are rubber stamps (`.status`, `.stamp`): outlined, uppercase Plex Mono. Ink by meaning, via `stampTone()` in `app/home/shared.tsx`.
- **Gas riders.** `<GasRider>` is a solid tab in the gas's own ink, with its symbol. The same ink colors stock bars. Use `gasKey()` and `gasSymbol()`, never ad-hoc colors.
- **Pulled card.** Sheets and dialogs are white cards with the only shadow in the system (`--k-lift`).

## Tokens (`app/globals.css`)
- Light only. There is no dark theme and no theme switch.
- **Base:**
  - Stock `--k-stock #f4f6f2` (page)
  - Tray `--k-tray #e7ebe4` (rail, bars)
  - Card `--k-card #fdfdfb`
  - Ink `--k-ink #1b2430`, with `--k-ink-2` and `--k-ink-3` for secondary text
  - Edges `--k-edge` and `--k-edge-strong`; ruling `--k-rule`
- **Each color keeps one meaning:**
  - Blue `--k-rule-blue #2e62a6`: primary action, selection, focus.
  - Red `--k-rule-red #c2392d`: head rules, danger, loss.
  - Amber `--k-signal #e2b021`: due or pending.
  - Green `--k-settled`: settled.
- **Gas inks:** `--gas-o2` green, `--gas-n2` ink, `--gas-co2` grey, `--gas-ar` teal, `--gas-c2h2` maroon, `--gas-glp` orange, `--gas-he` brown, `--gas-mix` violet. These are the app's own identity colors, not a regulatory color code.
- **Shape:** radii 4px for controls and 6px for cards. Borders, not shadows.

## Type
- IBM Plex Sans, self-hosted in `public/fonts` (OFL), weights 400–700.
- IBM Plex Mono for codes, dates in histories, and stamps.
- Fixed rem scale: h1 1.5rem, h2 1rem, body 0.875rem, labels 0.6875rem uppercase with 0.06em tracking.
- Numerals are tabular everywhere.

## Motion
- Only state changes move:
  - The card pull: sheets at 200ms and the phone drawer at 220ms, both `cubic-bezier(.16,1,.3,1)`.
  - Tab hover at 160ms.
- Reduced motion collapses all of these.

## Rules
- No glass, blur, gradients, glows or pills. Keep emphasis to weight and the ruling.
- The Resumen is a ledger (`.ledger-lines`), not metric tiles. Reports keep figure boxes as one ruled strip.
- Phones get 44px targets, 16px inputs and the thumb strip, and must never scroll horizontally. Tables stack instead.
- New screens reuse `.panel`, `.section-heading`, `.operation-panel`, `.record-form`, `.form-actions`, `.toolbar`, `Badge` and `GasRider`.
