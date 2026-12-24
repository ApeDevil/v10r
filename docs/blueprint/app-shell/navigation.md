# Navigation

**Progressive Disclosure** with hierarchical navigation. Users land on pages with a single click; subpages/sections are revealed via dropdown.

---

## Compound Nav Button

The main click zone always navigates. How the children open depends on the sidebar:

| Where | Component | Children open by |
|-------|-----------|------------------|
| **Desktop rail** | `NavFlyout` | Hover, or `→` from the focused link; `Enter` navigates |
| **Mobile drawer** | `NavAccordion` | A separate chevron button (`aria-expanded`); Escape closes it and returns to the chevron |

These are links in a navigation landmark, so neither uses `role="menu"`.

---

## Navigation Hierarchy

```
Level 0: Nav Item (top-level page)
└── Level 1: Dropdown Menu
    ├── Subpage link
    ├── Subpage link
    └── Section anchor (#section)
```

---

## Nav Item States

| State | Visual |
|-------|--------|
| **Default** | Muted text, no background |
| **Hover** | Subtle background highlight |
| **Active (current page)** | Accent background, bold text |
| **Expanded (dropdown open)** | Chevron rotated, menu visible |

---

## Example Nav Structure

`NavItem` takes a `children` array of `{ href, label }` entries. It renders the submenu through `NavFlyout` (hover-triggered portal, the default) or `NavAccordion` (inline expand, used in the mobile drawer when `useFlyout={false}`).

```svelte
<!-- Sidebar nav structure -->
<nav>
  <NavItem href="/dashboard" icon="i-lucide-home" label={m.nav_dashboard} />

  <NavItem
    href="/projects"
    icon="i-lucide-folder"
    label={m.nav_projects}
    children={[
      { href: '/projects/active', label: m.nav_projects_active },
      { href: '/projects/archived', label: m.nav_projects_archived },
    ]}
  />

  <NavItem
    href="/settings"
    icon="i-lucide-settings"
    label={m.nav_settings}
    useFlyout={false}
    children={[
      { href: '/settings#profile', label: m.nav_settings_profile },
      { href: '/settings#billing', label: m.nav_settings_billing },
    ]}
  />
</nav>
```
