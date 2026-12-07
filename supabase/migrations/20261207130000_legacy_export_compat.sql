-- Lets an export from the original backend import with no data loss. Legacy columns/tables are nullable and unused by the app.
ALTER TABLE public.workouts
  ADD COLUMN IF NOT EXISTS pre_energy integer, ADD COLUMN IF NOT EXISTS pre_motivation integer, ADD COLUMN IF NOT EXISTS pre_soreness integer,
  ADD COLUMN IF NOT EXISTS post_difficulty integer, ADD COLUMN IF NOT EXISTS post_satisfaction integer;
ALTER TABLE public.daily_metrics
  ADD COLUMN IF NOT EXISTS energy_level integer, ADD COLUMN IF NOT EXISTS is_rest_day boolean DEFAULT false, ADD COLUMN IF NOT EXISTS supplements jsonb;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS energy_level integer, ADD COLUMN IF NOT EXISTS supplements jsonb;
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS activity_level text, ADD COLUMN IF NOT EXISTS dietary_preferences text[];
ALTER TABLE public.advanced_settings ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid(), ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

CREATE TABLE IF NOT EXISTS public.exercise_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES public.workouts(id) ON DELETE CASCADE,
  exercise_name text NOT NULL,
  exercise_category text NOT NULL,
  set_number integer NOT NULL,
  target_weight numeric, target_reps integer, actual_weight numeric, actual_reps integer,
  completed boolean DEFAULT false,
  movement_pattern text, primary_muscles text[], template_id uuid, template_snapshot jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.exercise_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  canonical_name text, category text, default_reps text, default_weight text, deprecated_at timestamptz,
  equipment text, movement_pattern text, name text, primary_muscles text[], secondary_muscles text[],
  version integer, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.deload_weeks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  completed boolean, fatigue_indicators jsonb, intensity_reduction_percent numeric, notes text, trigger_reason text,
  volume_reduction_percent numeric, week_end date, week_start date, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.recovery_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date date, deload_recommended boolean, fatigue_level numeric, hrv_ms numeric, muscle_soreness numeric, notes text,
  recovery_score numeric, resting_hr numeric, sleep_quality numeric, stress_level numeric, workout_readiness numeric,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
ALTER TABLE public.exercise_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deload_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_metrics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own exercise sets" ON public.exercise_sets FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.workouts w WHERE w.id = workout_id AND w.user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.workouts w WHERE w.id = workout_id AND w.user_id = auth.uid()));
CREATE POLICY "Own exercise templates" ON public.exercise_templates FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own deload weeks" ON public.deload_weeks FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own recovery metrics" ON public.recovery_metrics FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exercise_sets, public.exercise_templates, public.deload_weeks, public.recovery_metrics TO authenticated;
GRANT ALL ON public.exercise_sets, public.exercise_templates, public.deload_weeks, public.recovery_metrics TO service_role;
