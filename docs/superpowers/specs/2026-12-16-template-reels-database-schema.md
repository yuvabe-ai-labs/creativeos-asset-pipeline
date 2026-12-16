# Database schema for Reels from a template (Templates admin, migration 0119)

Companion to [the design spec](2026-12-09-template-reels-design.md) §9 and decisions D649–D656.
It covers slice 1 only, the Templates admin. Later slices (products, ideas, reels) will add their
own tables and get their own section here when they are planned.

The same thing as a picture: https://claude.ai/artifact/5bydtxvb7Y8imgrXCVvE49 (private to Cyril until shared).

The short reference for every table in the app is [docs/database-schema.md](../../database-schema.md);
this page is the longer explanation of the two new ones.

## The change in one paragraph

Migration `0119_reel_templates.sql` adds two tables and seeds one category. A **category** is a kind
of product (Skin first) and the list of things the app asks about every product in it. A **concept**
is a format of reel inside a category, made from one example video. Both are set up once by a super
admin and shared by every agency, so neither has an agency or client on it.

## The tables

```mermaid
erDiagram
    template_categories ||--o{ template_concepts : "has"
    background_jobs }o..o| template_concepts : "a draft, until saved"

    template_categories {
        uuid id PK
        text key UK "skin; never changes"
        text name
        boolean active "false while being set up"
        text_array product_types "Night cream, Serum, ..."
        jsonb fields "ordered list, see below"
        int sort
        uuid updated_by FK "auth.users"
    }
    template_concepts {
        uuid id PK
        uuid category_id FK "deleted with its category"
        text name "unique within a category"
        text idea
        text clip_url "null until a video is added"
        text_array product_types "empty = every type"
        text on_screen "person, hands or none"
        text sound "voice or music"
        int length_seconds "5 to 60; the clip's length"
        jsonb beats "ordered list, see below"
        jsonb variables "list, see below"
        boolean active
        int sort
        uuid updated_by FK "auth.users"
    }
    background_jobs {
        uuid id PK
        text kind "template-concept-draft"
        jsonb result "the draft"
    }
```

Both tables also have `created_at` and `updated_at`.

### What is inside the three JSON columns

**`template_categories.fields`**: what the category asks about a product, in the order shown.

```json
{ "key": "concern", "name": "Concern", "hint": "Each skin concern it answers", "kind": "variable" }
```

- `kind` is `fixed` (the same in every reel of that product, such as the key ingredient) or
  `variable` (what a concept changes from reel to reel, such as the concern or the moment of use).
- `key` is made from the name when the field is first saved and **never changes after**, even if the
  field is renamed. Products will store their answers under it and concepts point at it.

**`template_concepts.beats`**: the shots of the reel, in order.

```json
{ "label": "HOOK", "shot": "close-up, the avatar at the mirror with the product", "at": 0, "variables": ["moment_of_use", "who"] }
```

- `label` is one of HOOK, INTRO, STORY, STEP, BODY, PAYOFF, OUTRO (D653). A label can repeat.
- `at` is seconds into the example video, on a cut the app measured; `null` when there is no video.
- `variables` are field keys: which of the concept's variables this beat shows.

**`template_concepts.variables`**: the category's variable fields this concept uses.

```json
{ "key": "moment_of_use", "example": "Last thing at night, at the bathroom mirror" }
```

- `example` is the value the example video shows. It is empty on the seeded concepts, which have no video yet.

## Why it is shaped this way

- **No agency on either table.** Templates are platform setup, like the list of AI models. Only a
  super admin edits them, and every agency reads the same rows.
- **Fields are a list inside the category, not a table of their own.** They are always loaded,
  ordered and saved together with their category, and there are at most 30. A separate table would
  add joins and an ordering column for nothing.
- **Concepts are a table of their own.** Each one is switched on and off, has its own video and is
  edited on its own page.
- **Beats and variables are lists inside the concept** for the same reason as fields: they only make
  sense together and are saved as one.
- **A draft is not stored in these tables.** When the app reads a video, the result sits on the
  background job until the super admin checks it and presses Save concept (D650). A reading nobody
  saves leaves nothing behind.
- **`length_seconds` is the example clip's length**, not the length of reels made from it. Those are
  about 20 seconds whatever it says (D655).
- **Locked down.** Row level security is on with no policies, so the browser cannot read or write
  either table directly. The app goes through the server, which checks for a super admin first.

## How a concept gets into the table

```mermaid
flowchart TD
    A[Super admin uploads a video] --> B[Video goes straight to storage<br/>template-clips/]
    B --> C[A background job starts<br/>kind: template-concept-draft]
    C --> D[The app measures length and cuts<br/>ffmpeg]
    D --> E[Gemini describes the video<br/>beats snap to the measured cuts]
    E --> F[(background_jobs.result<br/>the draft)]
    F --> G[The concept page shows the draft<br/>the admin corrects it]
    G -->|Save concept| H[(template_concepts)]
    G -->|leaves without saving| I[Nothing is stored]
```

## What the app refuses, to keep the rows consistent

These are checked in code when saving, not by the database:

- Removing a field, or switching it to fixed, while a concept still uses it. The message names the concept.
- Removing a product type a concept still lists.
- Two fields, or two concepts in one category, with the same name.
- A concept variable or beat variable that is not one of the category's variable fields.
- A video address that is not one of the app's own uploaded template clips.

The database itself enforces: the key's format, `on_screen` and `sound` values, length between 5 and
60, a unique key per category, a unique concept name per category, and that the three JSON columns
are lists.

## The seed

Skin arrives **switched off**, with 8 product types, 11 fields (6 fixed, 5 variable) and 6 concepts
without videos: Night routine, Texture close-up, Mirror talk, Ingredient spotlight, Morning routine
and Product hero, no voice. Every seeded concept is 20 seconds.

Running the migration again changes nothing that exists (`on conflict do nothing`). One gap: if a
seeded concept has been renamed, a second run adds the original back.

## Applying and undoing it

Cyril applies it; the steps, the queries that confirm it worked and the rollback are in
[docs/auth-production-migration.md](../../auth-production-migration.md) under Migration 0119.
Nothing else in the app reads these tables yet, so dropping both undoes it cleanly.

## Not here yet

Products and their answers, ideas, and the reels made from a concept belong to slices 2 to 5 and
have no tables yet. There is also no delete for a category or a concept in slice 1.
