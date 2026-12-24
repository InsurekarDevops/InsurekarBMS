-- Migration 0065: Phase 1 — Explicit Tag Month on deals & Payment Proof on travel_transfers
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS tagged_month integer,
  ADD COLUMN IF NOT EXISTS tagged_year integer;

ALTER TABLE public.travel_transfers
  ADD COLUMN IF NOT EXISTS payment_proof_url text;
