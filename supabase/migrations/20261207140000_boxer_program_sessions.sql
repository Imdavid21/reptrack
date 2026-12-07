-- Allow the five-day boxer programme's session keys in training_state.
-- The retired PPL x2 keys stay valid so existing rows and history keep working.
ALTER TABLE public.training_state DROP CONSTRAINT IF EXISTS training_state_next_session_check;
ALTER TABLE public.training_state ADD CONSTRAINT training_state_next_session_check
  CHECK (next_session IN ('push_a','pull_a','legs_a','push_b','pull_b','legs_b',
                          'boxer_push','boxer_pull','boxer_legs','boxer_upper','boxer_arms','recovery'));
ALTER TABLE public.training_state ALTER COLUMN next_session SET DEFAULT 'boxer_push';
