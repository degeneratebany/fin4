# FIN4 Advanced Server Controls

This update is based on the uploaded FIN4 Community Update archive. It preserves the existing tables and adds server categories, per-role category/channel overrides, channel ordering, and ownership transfer.

## Required Supabase migration

Run **only** `supabase/advanced-server-controls.sql` in the existing Supabase project's SQL Editor. It must be run after the already-installed `server-channel-upgrade.sql`, `role-permissions-upgrade.sql`, and `role-chat-permissions-upgrade.sql` migrations.

The migration is additive. It does not drop existing user, server, message, role, or membership rows. It creates `server_categories`, `category_role_permissions`, and `channel_role_permissions`, adds `category_id` and `position` to `channels`, migrates existing text categories, and replaces channel/message read policies so `view_channel` restrictions are enforced by RLS.

Do not run `schema.sql`, `repair.sql`, or the older `upgrade.sql` against the existing production database as part of this update.

## Included client features

- Real category records, create/rename/delete, and drag-and-drop category ordering.
- Drag channels between categories and reorder them within a category.
- Per-role `view_channel` and `send_messages` overrides at category and channel level. Channel overrides take precedence over category overrides; explicit deny takes precedence over allow at the same level. Role-wide restrictions remain the fallback.
- Server ownership transfer to an existing member. The current owner must re-enter their account password before the client calls the owner-only transfer RPC.
- Mention autocomplete inserts `<@user-uuid>` tokens, message rendering resolves them to profile names, and server-wide realtime mention notifications cover channels in the selected server.
- Theme palettes now override the main application surfaces, panels, chat, composer, modal, and controls rather than only changing the theme swatch.

## Deployment

1. Run the migration above in Supabase.
2. Upload the contents of this `fin4` folder to the existing GitHub repository, replacing the previous project files.
3. Keep the existing Vercel environment variables unchanged.
4. Wait for the Vercel deployment, then test category creation, moving a channel, role restrictions, mention delivery, and ownership transfer with a test server/member first.

The ownership transfer requires an account with an email/password login. Accounts that use only an external sign-in provider need a password configured before using this flow.
