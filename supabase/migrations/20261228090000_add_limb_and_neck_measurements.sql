-- More optional tape measurements, so the 3D body can match forearms, thighs, neck and wrist as well.
-- Existing check-ins remain valid and untouched.
ALTER TABLE public.physique_checkins
  ADD COLUMN IF NOT EXISTS forearm_left_cm numeric(6,2),
  ADD COLUMN IF NOT EXISTS forearm_right_cm numeric(6,2),
  ADD COLUMN IF NOT EXISTS thigh_left_cm numeric(6,2),
  ADD COLUMN IF NOT EXISTS thigh_right_cm numeric(6,2),
  ADD COLUMN IF NOT EXISTS neck_cm numeric(6,2),
  ADD COLUMN IF NOT EXISTS wrist_cm numeric(6,2);
