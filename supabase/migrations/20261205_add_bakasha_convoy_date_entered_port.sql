-- Add bakasha_number (رقم البكاشة), convoy_date (تاريخ البوصلة المرجعي),
-- and entered_port (حالة دخول المنفذ / علامة صح المندوب) to public.convoys

ALTER TABLE public.convoys
  ADD COLUMN IF NOT EXISTS bakasha_number TEXT,
  ADD COLUMN IF NOT EXISTS convoy_date DATE,
  ADD COLUMN IF NOT EXISTS entered_port BOOLEAN NOT NULL DEFAULT false;
