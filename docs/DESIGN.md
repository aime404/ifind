# iFind Design System & Tokens

Shared visual tokens for iFind Web (`/web`) and Mobile (`/mobile`). Built on soft airy surfaces, frosted translucent glass, crisp typography, warm amber match/reunion accents, and an accessible dark theme.

---

## 1. Typography

| Role | Family | Weights | Usage |
|------|--------|---------|-------|
| **Headings & Brand** | `Plus Jakarta Sans Variable` (`@fontsource-variable/plus-jakarta-sans`) | `600`, `700`, `800` | Page titles (`-0.025em` tracking), card titles, section headers, stats |
| **Body & UI** | `Inter Variable` (`@fontsource-variable/inter`) | `400`, `500`, `600`, `700` | Body copy, inputs, metadata lines, navigation links, badges |
| **Monospace** | `ui-monospace, SFMono-Regular, Menlo, monospace` | `400`, `600` | IDs, JSON audit payloads, codes |

---

## 2. Color Tokens

### Light Theme (`:root`)

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-page` | `#F8FAFC` | Primary page canvas (warm slate-tinted off-white `#FAF9F6` / `#F8FAFC`) |
| `--bg-card` | `#FFFFFF` | Card, modal, table, and input surfaces |
| `--bg-glass` | `rgba(255, 255, 255, 0.78)` | Sticky glass navbar, floating segmented bars, backdrop-blur overlays |
| `--bg-subtle` | `#F1F5F9` | Secondary buttons, segmented tracks, skeleton base |
| `--bg-hover` | `#E2E8F0` | Interactive hover surfaces |
| `--hero-gradient` | `linear-gradient(180deg, rgba(219, 234, 254, 0.65) 0%, rgba(248, 250, 252, 0) 100%)` | Browse & Landing top hero mesh |
| `--text-main` | `#0F172A` | Primary headings & copy |
| `--text-muted` | `#475569` | Subtitles, metadata, timestamps |
| `--text-subtle` | `#94A3B8` | Placeholders, disabled labels |
| `--border-color` | `rgba(15, 23, 42, 0.09)` | Hairline borders on cards and inputs |
| `--border-subtle` | `rgba(15, 23, 42, 0.05)` | Inner dividers |
| `--primary` | `#2563EB` | Brand blue, links, active tabs, category eyebrows |
| `--primary-hover` | `#1D4ED8` | Primary hover |
| `--primary-gradient` | `linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)` | Primary CTA pills ("Report an Item") |
| `--primary-light` | `#EFF6FF` | Active nav background, focus tint |
| `--primary-border` | `#BFDBFE` | Primary pill border |
| `--primary-text` | `#1E40AF` | Text on `--primary-light` |
| `--amber` | `#D97706` | Match found highlights, high match scores, "Reunited!" accents |
| `--amber-bg` | `rgba(245, 158, 11, 0.16)` | Amber pill background |
| `--amber-text` | `#B45309` | Amber badge label |

### Dark Theme (`[data-theme="dark"]`)

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-page` | `#0B1020` | Deep navy canvas |
| `--bg-card` | `#121A2F` | Elevated card & sheet surfaces |
| `--bg-elevated` | `#1A2440` | Popovers, dropdowns, modals, elevated controls |
| `--bg-glass` | `rgba(18, 26, 47, 0.78)` | Sticky glass navbar & overlaid chips |
| `--bg-subtle` | `#1A2440` | Secondary buttons & tracks |
| `--bg-hover` | `#233054` | Hover state |
| `--hero-gradient` | `linear-gradient(180deg, rgba(37, 99, 235, 0.18) 0%, rgba(11, 16, 32, 0) 100%)` | Dark hero ambient glow |
| `--text-main` | `#F8FAFC` | Primary text |
| `--text-muted` | `#94A3B8` | Secondary copy |
| `--text-subtle` | `#64748B` | Muted placeholders |
| `--border-color` | `rgba(255, 255, 255, 0.08)` | Hairline borders |
| `--border-subtle` | `rgba(255, 255, 255, 0.05)` | Row dividers |
| `--primary` | `#3B82F6` | Primary blue accent |
| `--primary-hover` | `#60A5FA` | Primary hover |
| `--primary-gradient` | `linear-gradient(135deg, #60A5FA 0%, #2563EB 100%)` | Primary CTA gradient |
| `--primary-light` | `rgba(59, 130, 246, 0.16)` | Active pill tint |
| `--primary-border` | `rgba(96, 165, 250, 0.3)` | Active border |
| `--primary-text` | `#93C5FD` | Text on `--primary-light` |
| `--amber` | `#F59E0B` | High-match ring & celebration accent |
| `--amber-bg` | `rgba(245, 158, 11, 0.18)` | Dark amber pill |
| `--amber-text` | `#FCD34D` | Dark amber text |

### Frosted Status & Type Badges

| Semantic Badge | Light BG / Text | Dark BG / Text |
|----------------|-----------------|----------------|
| **Lost** (rose) | `rgba(244, 63, 94, 0.22)` / `#9F1239` (frosted light `rgba(225,29,72,0.16)` + white/blur backdrop) | `rgba(244, 63, 94, 0.25)` / `#FDA4AF` |
| **Found** (emerald) | `rgba(16, 185, 129, 0.22)` / `#065F46` | `rgba(16, 185, 129, 0.24)` / `#6EE7B7` |
| **Submitted** (sky) | `#E0F2FE` / `#0369A1` | `rgba(14, 165, 233, 0.2)` / `#7DD3FC` |
| **Under Review** (indigo) | `#EEF2FF` / `#4338CA` | `rgba(99, 102, 241, 0.2)` / `#A5B4FC` |
| **Match Found** (amber) | `rgba(245, 158, 11, 0.88)` / `#78350F` | `rgba(245, 158, 11, 0.28)` / `#FDE68A` |
| **Resolved** (emerald) | `rgba(16, 185, 129, 0.88)` / `#FFFFFF` | `rgba(16, 185, 129, 0.28)` / `#6EE7B7` |

---

## 3. Radii, Elevation & Spacing

- **Border Radii:**
  - `--radius-sm`: `8px` (compact chips, inputs inner)
  - `--radius-md`: `12px` (buttons, form fields)
  - `--radius-lg`: `18px` (report cards, panels, drawers)
  - `--radius-xl`: `24px` (search bar glass shell, hero cards, modals)
  - `--radius-full`: `9999px` (pills, segmented controls, avatars, primary CTAs)
- **Layered Shadows:**
  - `--shadow-sm`: `0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.03)`
  - `--shadow-md`: `0 6px 16px -4px rgba(15, 23, 42, 0.07), 0 2px 6px -2px rgba(15, 23, 42, 0.04)`
  - `--shadow-lg`: `0 16px 32px -8px rgba(15, 23, 42, 0.10), 0 4px 12px -4px rgba(15, 23, 42, 0.05)`
  - `--shadow-xl`: `0 24px 48px -12px rgba(15, 23, 42, 0.14)`
- **Responsive Breakpoints:**
  - `< 640px` (Phone): 1-column grids, mobile bottom tab bar (`< 768px`) with floating `+` FAB
  - `640px – 1023px` (Tablet): 2-column browse grid
  - `1024px – 1599px` (Desktop): 3-column browse grid, top glass navbar
  - `>= 1600px` (Wide Desktop): 4-column browse grid

---

## 4. Motion Guidelines

- Duration: `150ms–300ms` (`cubic-bezier(0.22, 1, 0.36, 1)`)
- Respect `prefers-reduced-motion` globally (`<MotionConfig reducedMotion="user">`)
- Page transitions: opacity `0 -> 1` + `y: 8 -> 0` (`220ms`)
- List/grid stagger: `35ms` per item (capped so lists never lag)
- Tactile button press: `scale(0.97)`
- Card hover: `translateY(-3px)`, shadow elevation, image `scale(1.04)` (`250ms`)
- Popovers/modals/toasts: `scale(0.96) + opacity` entrance
- Notification bell: gentle rotation wiggle on unread updates
- Stat numbers: smooth count-up animation without layout shift (`tabular-nums`)
