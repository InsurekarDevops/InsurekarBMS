-- Decouple public.profiles and dependent public tables from Supabase auth.users
-- so Clerk-authenticated users (provisioned JIT or via Svix webhook) can be
-- inserted into public.profiles without requiring a row in auth.users.

DO $$
DECLARE
  rec RECORD;
  cols TEXT;
  del_action TEXT;
BEGIN
  FOR rec IN
    SELECT
      c.oid,
      c.conname,
      c.conrelid,
      c.conrelid::regclass::text AS table_name,
      c.conkey,
      c.confdeltype
    FROM pg_constraint c
    JOIN pg_class tbl ON tbl.oid = c.conrelid
    WHERE c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
      AND tbl.relnamespace = 'public'::regnamespace
  LOOP
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord)
    INTO cols
    FROM unnest(rec.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = rec.conrelid AND a.attnum = k.attnum;

    del_action := CASE rec.confdeltype
      WHEN 'c' THEN ' ON DELETE CASCADE'
      WHEN 'n' THEN ' ON DELETE SET NULL'
      WHEN 'r' THEN ' ON DELETE RESTRICT'
      WHEN 'd' THEN ' ON DELETE SET DEFAULT'
      ELSE ''
    END;

    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', rec.table_name, rec.conname);

    IF rec.conrelid <> 'public.profiles'::regclass THEN
      EXECUTE format(
        'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES public.profiles(id)%s',
        rec.table_name,
        rec.conname,
        cols,
        del_action
      );
    END IF;
  END LOOP;
END $$;
