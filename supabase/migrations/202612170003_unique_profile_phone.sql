-- Siloka Migration 0008: Enforce unique WhatsApp/phone number per account
-- Normalizes digits and leading 62 -> 0 so 08xxx, +628xxx, and 628xxx are treated identically.

-- 1. Clean up any pre-existing duplicate phone numbers (keep earliest created account)
WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY regexp_replace(regexp_replace(phone, '\D', '', 'g'), '^62', '0')
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.profiles
  WHERE phone IS NOT NULL AND length(trim(phone)) > 0
)
UPDATE public.profiles p
SET phone = NULL
FROM ranked r
WHERE p.id = r.id
  AND r.rn > 1;

-- 2. Enforce uniqueness at database level
CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_unique_idx
  ON public.profiles ((regexp_replace(regexp_replace(phone, '\D', '', 'g'), '^62', '0')))
  WHERE phone IS NOT NULL AND length(trim(phone)) > 0;
