---
name: get-started
description: Open and explore the v10r.dev 3D Product Browser and the other v10r experiences in development, an illustrative heat-pump product hierarchy shown as original 3D glyph models.
---

# v10r Lab: get started

Use this when the person wants to open, see or explore the v10r.dev (Velociraptor) 3D Product
Browser, or asks about the heat-pump classes it shows.

1. Call `open_product_browser` with no arguments to open the entry, or with `classId` (from
   `find_product_class`) to open a class, or with `address` to continue from a v10r.dev
   product-browser URL someone shared.
2. The view renders the classes as 3D models. The person selects a model to unfold it into its
   kinds, steps back with the trail, Up or Back, and turns or zooms the view. Each move is
   reported to the conversation, so answer about the class the view says is current.
3. Use `find_product_class` to look a class up by name ("split outdoor unit", "brine").
4. `list_experiences`, `open_experience` and `act_on_experience` reach the other reference
   experiences. They are in development: say so when you show one.

Everything is read-only. The hierarchy is illustrative and incomplete on purpose:
do not present it as an industry classification and do not invent kinds it does not list.
