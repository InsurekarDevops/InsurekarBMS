-- 0038: Underwriting requirement checklist + activity timeline
--
-- The Supabase baseline (supabase/migrations/20260903_*.sql) already has these
-- tables; 0013 only created the template/document subset. Every statement here
-- is additive and idempotent so the migration is safe on either database.

-- Requirement status enum (baseline type). Create it for Drizzle-only databases
-- before anything references it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'uw_req_status') THEN
    CREATE TYPE public.uw_req_status AS ENUM (
      'pending',
      'received',
      'not_applicable',
      'rejected',
      'expired'
    );
  END IF;
END $$;

-- ------------------------------------------------------------- documents
-- 0013 created requirement_label/file_url; the upload route and UI use
-- name/doc_type/file_path/status instead.
ALTER TABLE public.underwriting_documents ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.underwriting_documents ADD COLUMN IF NOT EXISTS doc_type text;
ALTER TABLE public.underwriting_documents ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.underwriting_documents ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'received';
ALTER TABLE public.underwriting_documents ADD COLUMN IF NOT EXISTS uploaded_by uuid;

ALTER TABLE public.underwriting_requirement_templates
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'underwriting_documents'
      AND column_name = 'file_url'
  ) THEN
    ALTER TABLE public.underwriting_documents ALTER COLUMN file_url DROP NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'underwriting_documents'
      AND column_name = 'requirement_label'
  ) THEN
    ALTER TABLE public.underwriting_documents ALTER COLUMN requirement_label DROP NOT NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_underwriting_documents_request
  ON public.underwriting_documents(request_id);

-- ------------------------------------------------------------- checklist
CREATE TABLE IF NOT EXISTS public.underwriting_request_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.underwriting_requests(id) ON DELETE CASCADE,
  label text NOT NULL,
  mandatory boolean NOT NULL DEFAULT true,
  status public.uw_req_status NOT NULL DEFAULT 'pending',
  notes text,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.underwriting_request_requirements
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.underwriting_request_requirements
  ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.underwriting_request_requirements
  ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.underwriting_request_requirements
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- The upsert in the checklist actions relies on this exact unique key.
DELETE FROM public.underwriting_request_requirements a
USING public.underwriting_request_requirements b
WHERE a.ctid < b.ctid
  AND a.request_id = b.request_id
  AND a.label = b.label;

CREATE UNIQUE INDEX IF NOT EXISTS uq_underwriting_requirements_request_label
  ON public.underwriting_request_requirements(request_id, label);
CREATE INDEX IF NOT EXISTS idx_underwriting_requirements_request_sort
  ON public.underwriting_request_requirements(request_id, sort_order);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.underwriting_request_requirements TO authenticated;
GRANT ALL ON public.underwriting_request_requirements TO service_role;

-- -------------------------------------------------------------- activity
CREATE TABLE IF NOT EXISTS public.underwriting_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.underwriting_requests(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_underwriting_activity_request
  ON public.underwriting_activity(request_id, created_at DESC);

GRANT SELECT, INSERT ON public.underwriting_activity TO authenticated;
GRANT ALL ON public.underwriting_activity TO service_role;

-- RLS is owned by the Supabase baseline. Add it for fresh databases only when
-- the baseline helper exists; otherwise the app-level RBAC remains authoritative.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'can_view_uw'
  ) THEN
    EXECUTE 'ALTER TABLE public.underwriting_request_requirements ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.underwriting_activity ENABLE ROW LEVEL SECURITY';

    BEGIN
      EXECUTE 'CREATE POLICY uwreq_select ON public.underwriting_request_requirements
        FOR SELECT TO authenticated USING (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY uwreq_insert ON public.underwriting_request_requirements
        FOR INSERT TO authenticated WITH CHECK (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY uwreq_update ON public.underwriting_request_requirements
        FOR UPDATE TO authenticated USING (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY uwreq_delete ON public.underwriting_request_requirements
        FOR DELETE TO authenticated USING (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY uwact_select ON public.underwriting_activity
        FOR SELECT TO authenticated USING (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE 'CREATE POLICY uwact_insert ON public.underwriting_activity
        FOR INSERT TO authenticated WITH CHECK (public.can_view_uw(request_id))';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ---------------------------------------------------- default templates
-- `insurance_class` is an enum (uw_class) on the Supabase baseline and text on
-- 0013-only databases, so choose the cast at runtime. 'misc' is the enum member.
CREATE TEMP TABLE _uw_seed (
  insurance_class text,
  label text,
  mandatory boolean,
  sort_order integer
);

INSERT INTO _uw_seed (insurance_class, label, mandatory, sort_order)
VALUES
  ('motor', 'CNIC of applicant', true, 10),
  ('motor', 'Signed proposal form', true, 20),
  ('motor', 'Vehicle registration book', true, 30),
  ('motor', 'Vehicle photographs', false, 40),
  ('motor', 'Valuation report', false, 50),
  ('health', 'CNIC of applicant', true, 10),
  ('health', 'Signed proposal form', true, 20),
  ('health', 'Medical questionnaire', true, 30),
  ('health', 'Previous policy history', false, 40),
  ('life', 'CNIC of applicant', true, 10),
  ('life', 'Signed proposal form', true, 20),
  ('life', 'Medical examination report', true, 30),
  ('fire', 'CNIC of applicant', true, 10),
  ('fire', 'Property survey report', true, 20),
  ('fire', 'Site photographs', false, 30),
  ('engineering', 'CNIC of applicant', true, 10),
  ('engineering', 'Project / plant details', true, 20),
  ('engineering', 'Site photographs', false, 30),
  ('marine', 'CNIC of applicant', true, 10),
  ('marine', 'Invoice / LC copy', true, 20),
  ('marine', 'Packing list', false, 30),
  ('liability', 'CNIC of applicant', true, 10),
  ('liability', 'Scope of liability cover', true, 20),
  ('guarantee', 'CNIC of applicant', true, 10),
  ('guarantee', 'Financial statements', true, 20),
  ('guarantee', 'Draft bank guarantee', false, 30),
  ('misc', 'CNIC of applicant', true, 10),
  ('misc', 'Signed proposal form', true, 20),
  ('other', 'CNIC of applicant', true, 10),
  ('other', 'Supporting documents', false, 20);

DO $$
DECLARE
  class_type text;
BEGIN
  SELECT c.data_type INTO class_type
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'underwriting_requirement_templates'
    AND c.column_name = 'insurance_class';

  IF class_type = 'USER-DEFINED' THEN
    EXECUTE $sql$
      INSERT INTO public.underwriting_requirement_templates
        (insurance_class, label, mandatory, sort_order)
      SELECT s.insurance_class::public.uw_class, s.label, s.mandatory, s.sort_order
      FROM _uw_seed s
      WHERE NOT EXISTS (
        SELECT 1 FROM public.underwriting_requirement_templates t
        WHERE lower(t.insurance_class::text) = lower(s.insurance_class)
          AND lower(t.label) = lower(s.label)
      )
    $sql$;
  ELSE
    EXECUTE $sql$
      INSERT INTO public.underwriting_requirement_templates
        (insurance_class, label, mandatory, sort_order)
      SELECT s.insurance_class, s.label, s.mandatory, s.sort_order
      FROM _uw_seed s
      WHERE NOT EXISTS (
        SELECT 1 FROM public.underwriting_requirement_templates t
        WHERE lower(t.insurance_class::text) = lower(s.insurance_class)
          AND lower(t.label) = lower(s.label)
      )
    $sql$;
  END IF;
END $$;

DROP TABLE _uw_seed;
