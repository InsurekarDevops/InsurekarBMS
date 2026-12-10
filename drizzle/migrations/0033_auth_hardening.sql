-- 0033_auth_hardening.sql
--
-- Why: `requireSession()` picks a single effective role, and role changes used
-- to `ON CONFLICT (user_id)` even though no unique constraint on `user_id`
-- existed — so every "change user role" action failed with "no unique or
-- exclusion constraint matching the ON CONFLICT specification". On top of that,
-- two role rows for one user meant the effective role was whichever row
-- Postgres happened to return first.
--
-- This migration:
--   1. collapses duplicate role rows, keeping the highest-privilege one
--      (admin > management > team_lead > do);
--   2. enforces one role per user so RBAC decisions are deterministic.
--
-- Safe to re-run.

begin;

with ranked as (
  select
    id,
    row_number() over (
      partition by user_id
      order by
        case role::text
          when 'admin' then 1
          when 'management' then 2
          when 'team_lead' then 3
          else 4
        end,
        created_at,
        id
    ) as rn
  from user_roles
)
delete from user_roles
where id in (select id from ranked where rn > 1);

create unique index if not exists uq_user_roles_user_id
  on user_roles (user_id);

commit;
