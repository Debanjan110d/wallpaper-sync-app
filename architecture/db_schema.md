# Supabase Database Schema & Relations

This document details the database schema and normalization rules used by the Wallpaper Sync Server API (`web/`). 

---

## Entity Relationship Diagram

```mermaid
erDiagram
    categories ||--|{ collections : "has many"
    collections ||--|{ collection_keywords : "has many keywords"
    collections ||--|{ wallpaper_collections : "groups via"
    wallpapers ||--|{ wallpaper_collections : "linked to"
    wallpapers ||--|{ wallpaper_tags : "has tags"
    tags ||--|{ wallpaper_tags : "linked to"

    categories {
        bigint id PK
        text name
        text cover_image
        timestamp created_at
    }

    collections {
        bigint id PK
        bigint category_id FK
        text name
        text slug
        integer wallpaper_count
        timestamp created_at
    }

    collection_keywords {
        bigint id PK
        bigint collection_id FK
        text kewords
        double_precision weight
    }

    wallpapers {
        uuid id PK
        text file_name
        text storage_path
        text hash
        text status
        timestamp created_at
        double_precision confidence
        timestamp indexed_at
        text title
        text description
        text_array characters
        text_array franchises
        text_array styles
        text_array moods
        text_array other_attributes
        text primary_color
        text quality
    }

    wallpaper_collections {
        bigint id PK
        uuid wallpaper_id FK
        bigint collection_id FK
        integer match_score
        text assigned_by
    }

    wallpaper_tags {
        bigint id PK
        uuid wallpaper_id FK
        bigint tag_id FK
    }

    tags {
        bigint id PK
        text name
        text slug
        timestamp created_at
    }
```

---

## Database Tables

### 1. `categories`
Stores the high-level classifications for wallpapers.
* `id` (bigint, Primary Key): Unique category identifier.
* `name` (text, Unique): Human-readable name (e.g. "Anime", "Landscapes", "Space").
* `cover_image` (text, Nullable): URL path to the cover image representing the category.
* `created_at` (timestamp with time zone): Creation timestamp.

### 2. `collections`
Groups wallpapers under specific categories.
* `id` (bigint, Primary Key): Unique collection identifier.
* `category_id` (bigint, Foreign Key -> `categories.id`): Nested category mapping.
* `name` (text): Collection title (e.g., "Naruto", "Cyberpunk 2077").
* `slug` (text): URL-friendly string representing the collection.
* `wallpaper_count` (integer): Cached total count of matched wallpapers.
* `created_at` (timestamp with time zone): Creation timestamp.

### 3. `collection_keywords`
Keyword tags used by the AI/matching engine to map wallpapers to collections.
* `id` (bigint, Primary Key): Unique keyword record identifier.
* `collection_id` (bigint, Foreign Key -> `collections.id`): Mapped collection.
* `kewords` (text): The search keyword string (e.g. "naruto", "spacecraft").
* `weight` (double precision, Default: 1.0): Scoring weight (e.g. matching a rare word adds a higher confidence score).

### 4. `wallpapers`
Stores wallpaper files and AI-generated visual properties.
* `id` (uuid, Primary Key): Unique wallpaper identifier.
* `file_name` (text): Original file name.
* `storage_path` (text, Unique): Hashed name (SHA256 + extension) in Supabase Storage.
* `hash` (text, Unique): SHA256 checksum used to prevent uploading duplicates.
* `status` (text): Publication pipeline status: `'uploaded'`, `'pending_ai'`, `'indexed'`, `'published'`.
* `created_at` (timestamp with time zone): Creation timestamp.
* `confidence` (double precision): AI metadata confidence rating.
* `indexed_at` (timestamp with time zone): Timestamp of successful AI tagging.
* `title` (text, Nullable): Title.
* `description` (text, Nullable): Description.
* `characters` (text[]): AI-extracted characters names list.
* `franchises` (text[]): Mapped franchises (e.g. "Marvel", "Star Wars").
* `styles` (text[]): Mapped visual styles (e.g. "Minimalist", "3D Render", "Pixel Art").
* `moods` (text[]): Extracted moods (e.g. "Calm", "Gloomy").
* `other_attributes` (text[]): General descriptor metadata.
* `primary_color` (text, Nullable): Dominant color family (e.g. "Blue", "Black").
* `quality` (text, Nullable): Quality assessment rating (e.g., "4K", "HD").

### 5. `wallpaper_collections`
Many-to-many junction mapping wallpapers to collections.
* `id` (bigint, Primary Key): Unique record identifier.
* `wallpaper_id` (uuid, Foreign Key -> `wallpapers.id` ON DELETE CASCADE): Target wallpaper.
* `collection_id` (bigint, Foreign Key -> `collections.id` ON DELETE CASCADE): Target collection.
* `match_score` (integer, Default: 100): Calculated assignment score percentage (0-100).
* `assigned_by` (text): Mapped method (e.g., `"manual_upload"`, `"keyword_engine"`).

### 6. `wallpaper_tags`
Many-to-many junction mapping wallpapers to tags.
* `id` (bigint, Primary Key): Unique record identifier.
* `wallpaper_id` (uuid, Foreign Key -> `wallpapers.id` ON DELETE CASCADE): Target wallpaper.
* `tag_id` (bigint, Foreign Key -> `tags.id` ON DELETE CASCADE): Target tag.

### 7. `tags`
Normalized search tags.
* `id` (bigint, Primary Key): Unique tag identifier.
* `name` (text, Unique): Raw tag string (e.g. "neon", "sunset").
* `slug` (text, Unique): Slugified string used for case-insensitive lookup.
* `created_at` (timestamp with time zone): Creation timestamp.

### 3. `reviews` Storage Blobs & v6.0.0 CloudStore Extensions
To preserve existing database table schemas and UUIDs with zero downtime, v6.0.0 stores curated overrides, audit logs, and starter-pack manifests in Supabase Storage (`reviews` bucket) via `web/utils/cloudStore.ts`:
* `metadata_overrides.json`: Per-wallpaper overrides (`primary_category`, `orientation`, `quality`, `quality_score`).
* `starter_pack.json`: Remotely configurable onboarding pack rules (`universal_limit`, `per_category_limit`, `max_total`, `universal_hashes`, category quotas).
* `metadata_audit_log.json`: Resumable append-only audit log tracking bulk metadata changes.
* `remote_config.json` & `broadcasts.json`: OTA banners, seasonal themes, and push broadcasts.

## Provider Abstraction & Status Notes
- `/api/wallpapers` emits provider-independent references (`storage_provider`, `object_key`, `content_hash`, `file_size`, `media_type`, `thumb_url`, `primary_category`, `quality_score`) so clients are decoupled from any single CDN/bucket host.
- Automated AI indexing (`pending_ai` / `indexed`) has been retired in favor of deterministic category inference plus manual admin curation.
