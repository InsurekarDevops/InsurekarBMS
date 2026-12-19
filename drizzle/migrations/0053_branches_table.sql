-- Branches table for multi-branch management (and future attendance geofencing).
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  city text,
  address text,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  radius_meters integer NOT NULL DEFAULT 175,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed primary Lahore Branch with provided coordinates.
INSERT INTO public.branches (name, city, latitude, longitude, radius_meters, is_active)
VALUES ('Lahore Branch', 'Lahore', 31.5085891252755, 74.31512045771622, 175, true)
ON CONFLICT (name) DO NOTHING;
