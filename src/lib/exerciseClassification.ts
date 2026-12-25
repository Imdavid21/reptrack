/**
 * Centralised exercise classification.
 *
 * Single source of truth used by both `useBodyPartsProgress` (detailed bodyPart)
 * and `StrengthOverviewChart` (overview muscleGroup).
 *
 * To add a new exercise, add one entry here - nothing else to change.
 */

import { normalizeExerciseName } from './exerciseMatching';

interface Classification {
  bodyPart: string;   // detailed: Chest, Quads, Triceps, Biceps …
  muscleGroup: string; // overview: chest, back, shoulders, arms, legs, core
}

// ── Lookup map (lowercased keys) ────────────────────────────────────────────
const EXERCISE_CLASSIFICATION: Record<string, Classification> = {
  // ─── CHEST ────────────────────────────────────────────────────────────────
  'barbell bench press':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'dumbbell bench press':       { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat dumbbell bench press':  { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat dumbbell bench':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat barbell bench':         { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat barbell bench press':   { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat db bench':              { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat db bench press':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'db flat bench':              { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline barbell bench press':{ bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline barbell bench':      { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline bb bench':           { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline barbell press':      { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline dumbbell press':     { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline db press':           { bodyPart: 'Chest', muscleGroup: 'chest' },
  'decline bench press':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'decline barbell bench press':{ bodyPart: 'Chest', muscleGroup: 'chest' },
  'decline dumbbell press':     { bodyPart: 'Chest', muscleGroup: 'chest' },
  'smith machine bench press':  { bodyPart: 'Chest', muscleGroup: 'chest' },
  'smith machine incline press':{ bodyPart: 'Chest', muscleGroup: 'chest' },
  'machine chest press':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'cable flyes':                { bodyPart: 'Chest', muscleGroup: 'chest' },
  'cable fly':                  { bodyPart: 'Chest', muscleGroup: 'chest' },
  'cable crossover':            { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline dumbbell flyes':     { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline db fly':             { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline dumbbell fly':       { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat dumbbell flyes':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  'flat dumbbell fly':          { bodyPart: 'Chest', muscleGroup: 'chest' },
  'chest fly':                  { bodyPart: 'Chest', muscleGroup: 'chest' },
  'chest press':                { bodyPart: 'Chest', muscleGroup: 'chest' },
  'pec deck':                   { bodyPart: 'Chest', muscleGroup: 'chest' },
  'push-ups':                   { bodyPart: 'Chest', muscleGroup: 'chest' },
  'pushups':                    { bodyPart: 'Chest', muscleGroup: 'chest' },
  'push ups':                   { bodyPart: 'Chest', muscleGroup: 'chest' },
  'incline push-ups':           { bodyPart: 'Chest', muscleGroup: 'chest' },
  'decline push-ups':           { bodyPart: 'Chest', muscleGroup: 'chest' },
  'close grip push-ups':        { bodyPart: 'Chest', muscleGroup: 'chest' },
  // diamond push-ups classified under Triceps below
  'dips':                       { bodyPart: 'Chest', muscleGroup: 'chest' },
  'weighted dips':              { bodyPart: 'Chest', muscleGroup: 'chest' },
  'close grip chest press':     { bodyPart: 'Chest', muscleGroup: 'chest' },
  'bench press':                { bodyPart: 'Chest', muscleGroup: 'chest' },
  'db bench press':             { bodyPart: 'Chest', muscleGroup: 'chest' },
  'db press':                   { bodyPart: 'Chest', muscleGroup: 'chest' },
  'db bench':                   { bodyPart: 'Chest', muscleGroup: 'chest' },

  // ─── SHOULDERS ────────────────────────────────────────────────────────────
  'overhead press':             { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'barbell overhead press':     { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'barbell ohp':                { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'ohp':                        { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell shoulder press':    { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'seated dumbbell shoulder press': { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'seated db shoulder press':   { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'db shoulder press':          { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'military press':             { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'arnold press':               { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'machine shoulder press':     { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'smith machine overhead press': { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'landmine press':             { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'lateral raises':             { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'lateral raise':              { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell lateral raises':    { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell lateral raise':     { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'cable lateral raise':        { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'cable lateral raises':       { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'lateral raise machine':      { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'machine lateral raise':      { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'db lateral raise':           { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'db lateral raises':          { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'front raises':               { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'front raise':                { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell front raise':       { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'cable front raise':          { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'bent over rear delt flyes':  { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'rear delt fly':              { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'rear delt flyes':            { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'rear delt fly + lat raise':  { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'reverse pec deck':           { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'face pulls':                 { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'face pull':                  { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'reverse flyes':              { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'reverse fly':                { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'upright row':                { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'upright rows':               { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell upright row':       { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'shrugs':                     { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'barbell shrugs':             { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'dumbbell shrugs':            { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'smith machine shrugs':       { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },
  'cable shrugs':               { bodyPart: 'Shoulders', muscleGroup: 'shoulders' },

  // ─── ARMS - Triceps ──────────────────────────────────────────────────────
  'tricep pushdown':            { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep pushdowns':           { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'cable tricep pushdowns':     { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'cable tricep pushdown':      { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'cable pushdown':             { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'rope pushdown':              { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'rope pushdowns':             { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'overhead tricep extension':  { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'overhead cable tricep extension': { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'cable rope overhead tricep extension': { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'dumbbell overhead extension':{ bodyPart: 'Triceps', muscleGroup: 'arms' },
  'overhead extension':         { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep extension':           { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep extensions':          { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'skull crushers':             { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'skull crusher':              { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'close grip bench press':     { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'close-grip bench press':     { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep dips':                { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'bench tricep dips':          { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'bench dips':                 { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'bench dip':                  { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'diamond push-ups':           { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep kickback':            { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'tricep kickbacks':           { bodyPart: 'Triceps', muscleGroup: 'arms' },
  'jm press':                   { bodyPart: 'Triceps', muscleGroup: 'arms' },

  // ─── ARMS - Biceps ───────────────────────────────────────────────────────
  'barbell curl':               { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'barbell curls':              { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'ez bar curl':                { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'ez bar curls':               { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'dumbbell curl':              { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'dumbbell curls':             { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'db bicep curl':              { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'db bicep curls':             { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'db curl':                    { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'db curls':                   { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'bicep curls':                { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'bicep curl':                 { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'hammer curls':               { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'hammer curl':                { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'cross body hammer curl':     { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'cross body hammer curls':    { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'incline dumbbell curl':      { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'incline dumbbell curls':     { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'incline curl':               { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'cable curl':                 { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'cable curls':                { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'ez bar preacher curls':      { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'ez bar preacher curl':       { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'preacher curl':              { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'preacher curls':             { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'machine preacher curl':      { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'machine preacher curls':     { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'concentration curls':        { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'concentration curl':         { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'spider curl':                { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'spider curls':               { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'bayesian curl':              { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'bayesian curls':             { bodyPart: 'Biceps', muscleGroup: 'arms' },
  'reverse curl':               { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'reverse curls':              { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'wrist curl':                 { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'wrist curls':                { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'reverse wrist curls':        { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'reverse wrist curl':         { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'dumbbell wrist curl':        { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'dumbbell wrist curls':       { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'behind-the-back wrist curl': { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'behind-the-back wrist curls':{ bodyPart: 'Forearms', muscleGroup: 'arms' },
  'behind the back wrist curl': { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'behind the back wrist curls':{ bodyPart: 'Forearms', muscleGroup: 'arms' },
  'zottman curl':               { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'zottman curls':              { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'farmer walks':               { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'farmer walk':                { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'farmers walk':               { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'farmers carry':              { bodyPart: 'Forearms', muscleGroup: 'arms' },
  // Grip-endurance hold - no exact/pattern match existed, so this mandatory
  // corrective (ppl6/ppl5/full_body3, "do not skip") was silently invisible
  // to growth tracking, contributing zero volume to any muscle bucket.
  'dead hang':                  { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'dead hangs':                 { bodyPart: 'Forearms', muscleGroup: 'arms' },

  // ─── ARMS - Forearms ──────────────────────────────────────────────────────
  'barbell reverse curls':      { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'barbell reverse curl':       { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'dumbbell reverse curls':     { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'dumbbell reverse curl':      { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'ez bar reverse curls':       { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'ez bar reverse curl':        { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'cable reverse curls':        { bodyPart: 'Forearms', muscleGroup: 'arms' },
  'cable reverse curl':         { bodyPart: 'Forearms', muscleGroup: 'arms' },

  // ─── BACK ─────────────────────────────────────────────────────────────────
  'pull-ups':                   { bodyPart: 'Back', muscleGroup: 'back' },
  'pull ups':                   { bodyPart: 'Back', muscleGroup: 'back' },
  'pullups':                    { bodyPart: 'Back', muscleGroup: 'back' },
  'weighted pull-ups':          { bodyPart: 'Back', muscleGroup: 'back' },
  'weighted pullups':           { bodyPart: 'Back', muscleGroup: 'back' },
  'negative pull-ups':          { bodyPart: 'Back', muscleGroup: 'back' },
  'chin-ups':                   { bodyPart: 'Back', muscleGroup: 'back' },
  'chin ups':                   { bodyPart: 'Back', muscleGroup: 'back' },
  'chinups':                    { bodyPart: 'Back', muscleGroup: 'back' },
  'weighted chin-ups':          { bodyPart: 'Back', muscleGroup: 'back' },
  'lat pulldown':               { bodyPart: 'Back', muscleGroup: 'back' },
  'lat pulldowns':              { bodyPart: 'Back', muscleGroup: 'back' },
  'wide grip lat pulldown':     { bodyPart: 'Back', muscleGroup: 'back' },
  'close grip lat pulldown':    { bodyPart: 'Back', muscleGroup: 'back' },
  'close grip pulldown':        { bodyPart: 'Back', muscleGroup: 'back' },
  'reverse grip pulldown':      { bodyPart: 'Back', muscleGroup: 'back' },
  'straight arm pulldown':      { bodyPart: 'Back', muscleGroup: 'back' },
  'straight arm pulldowns':     { bodyPart: 'Back', muscleGroup: 'back' },
  'barbell row':                { bodyPart: 'Back', muscleGroup: 'back' },
  'barbell rows':               { bodyPart: 'Back', muscleGroup: 'back' },
  'bent over row':              { bodyPart: 'Back', muscleGroup: 'back' },
  'bent over rows':             { bodyPart: 'Back', muscleGroup: 'back' },
  'pendlay row':                { bodyPart: 'Back', muscleGroup: 'back' },
  'pendlay rows':               { bodyPart: 'Back', muscleGroup: 'back' },
  't-bar row':                  { bodyPart: 'Back', muscleGroup: 'back' },
  't-bar rows':                 { bodyPart: 'Back', muscleGroup: 'back' },
  'seated cable row':           { bodyPart: 'Back', muscleGroup: 'back' },
  'seated cable rows':          { bodyPart: 'Back', muscleGroup: 'back' },
  'cable seated row':           { bodyPart: 'Back', muscleGroup: 'back' },
  'cable rows':                 { bodyPart: 'Back', muscleGroup: 'back' },
  'cable row':                  { bodyPart: 'Back', muscleGroup: 'back' },
  'single arm dumbbell row':    { bodyPart: 'Back', muscleGroup: 'back' },
  'single arm dumbbell rows':   { bodyPart: 'Back', muscleGroup: 'back' },
  'single arm db row':          { bodyPart: 'Back', muscleGroup: 'back' },
  'single arm db rows':         { bodyPart: 'Back', muscleGroup: 'back' },
  'dumbbell row':               { bodyPart: 'Back', muscleGroup: 'back' },
  'dumbbell rows':              { bodyPart: 'Back', muscleGroup: 'back' },
  'db row':                     { bodyPart: 'Back', muscleGroup: 'back' },
  'db rows':                    { bodyPart: 'Back', muscleGroup: 'back' },
  'chest supported row':        { bodyPart: 'Back', muscleGroup: 'back' },
  'chest supported rows':       { bodyPart: 'Back', muscleGroup: 'back' },
  'meadows row':                { bodyPart: 'Back', muscleGroup: 'back' },
  'meadows rows':               { bodyPart: 'Back', muscleGroup: 'back' },
  'plate loaded row':           { bodyPart: 'Back', muscleGroup: 'back' },
  'plate loaded rows':          { bodyPart: 'Back', muscleGroup: 'back' },
  'conventional deadlift':      { bodyPart: 'Back', muscleGroup: 'back' },
  'deadlift':                   { bodyPart: 'Back', muscleGroup: 'back' },
  'deadlifts':                  { bodyPart: 'Back', muscleGroup: 'back' },
  'deadlift technique work':    { bodyPart: 'Back', muscleGroup: 'back' },
  'deadlift technique':         { bodyPart: 'Back', muscleGroup: 'back' },
  'sumo deadlift':              { bodyPart: 'Back', muscleGroup: 'back' },
  'rack pull':                  { bodyPart: 'Back', muscleGroup: 'back' },
  'rack pulls':                 { bodyPart: 'Back', muscleGroup: 'back' },
  'back extension 90 degree':   { bodyPart: 'Back', muscleGroup: 'back' },
  'back extension':             { bodyPart: 'Back', muscleGroup: 'back' },
  'back extensions':            { bodyPart: 'Back', muscleGroup: 'back' },
  'hyperextension':             { bodyPart: 'Back', muscleGroup: 'back' },
  'hyperextensions':            { bodyPart: 'Back', muscleGroup: 'back' },
  'back extension machine':     { bodyPart: 'Back', muscleGroup: 'back' },
  'lever seated row machine':   { bodyPart: 'Back', muscleGroup: 'back' },
  'lever seated row':           { bodyPart: 'Back', muscleGroup: 'back' },

  // ─── LEGS - Quads ─────────────────────────────────────────────────────────
  'barbell squat':              { bodyPart: 'Quads', muscleGroup: 'legs' },
  'barbell squats':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'back squat':                 { bodyPart: 'Quads', muscleGroup: 'legs' },
  'back squats':                { bodyPart: 'Quads', muscleGroup: 'legs' },
  'front squat':                { bodyPart: 'Quads', muscleGroup: 'legs' },
  'front squats':               { bodyPart: 'Quads', muscleGroup: 'legs' },
  'bodyweight squats':          { bodyPart: 'Quads', muscleGroup: 'legs' },
  'bodyweight squat':           { bodyPart: 'Quads', muscleGroup: 'legs' },
  'goblet squats':              { bodyPart: 'Quads', muscleGroup: 'legs' },
  'goblet squat':               { bodyPart: 'Quads', muscleGroup: 'legs' },
  'hack squat':                 { bodyPart: 'Quads', muscleGroup: 'legs' },
  'hack squats':                { bodyPart: 'Quads', muscleGroup: 'legs' },
  'leg press':                  { bodyPart: 'Quads', muscleGroup: 'legs' },
  'leg extension':              { bodyPart: 'Quads', muscleGroup: 'legs' },
  'leg extensions':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'sissy squats':               { bodyPart: 'Quads', muscleGroup: 'legs' },
  'sissy squat':                { bodyPart: 'Quads', muscleGroup: 'legs' },
  'bulgarian split squat':      { bodyPart: 'Quads', muscleGroup: 'legs' },
  'bulgarian split squats':     { bodyPart: 'Quads', muscleGroup: 'legs' },
  'walking lunges':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'walking lunge':              { bodyPart: 'Quads', muscleGroup: 'legs' },
  'reverse lunges':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'reverse lunge':              { bodyPart: 'Quads', muscleGroup: 'legs' },
  'lunges':                     { bodyPart: 'Quads', muscleGroup: 'legs' },
  'lunge':                      { bodyPart: 'Quads', muscleGroup: 'legs' },
  'dumbbell lunges':            { bodyPart: 'Quads', muscleGroup: 'legs' },
  'dumbbell lunge':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'squats':                     { bodyPart: 'Quads', muscleGroup: 'legs' },
  'squat':                      { bodyPart: 'Quads', muscleGroup: 'legs' },
  'wall sit':                   { bodyPart: 'Quads', muscleGroup: 'legs' },
  'step ups':                   { bodyPart: 'Quads', muscleGroup: 'legs' },
  'step up':                    { bodyPart: 'Quads', muscleGroup: 'legs' },
  'box squat':                  { bodyPart: 'Quads', muscleGroup: 'legs' },
  'box squats':                 { bodyPart: 'Quads', muscleGroup: 'legs' },
  'smith machine squat':        { bodyPart: 'Quads', muscleGroup: 'legs' },
  'smith machine squats':       { bodyPart: 'Quads', muscleGroup: 'legs' },
  'pendulum squat':             { bodyPart: 'Quads', muscleGroup: 'legs' },
  'pendulum squats':            { bodyPart: 'Quads', muscleGroup: 'legs' },

  // ─── LEGS - Hamstrings ────────────────────────────────────────────────────
  'romanian deadlift':          { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'romanian deadlifts':         { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'rdl':                        { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'dumbbell rdl':               { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'dumbbell romanian deadlift': { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'db rdl':                     { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'single leg romanian deadlifts': { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'single leg romanian deadlift':  { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'single leg rdl':             { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'stiff leg deadlift':         { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'stiff leg deadlifts':        { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'good mornings':              { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'good morning':               { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'leg curl':                   { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'leg curls':                  { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'seated leg curl':            { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'lying leg curl':             { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'nordic curl':                { bodyPart: 'Hamstrings', muscleGroup: 'legs' },
  'nordic curls':               { bodyPart: 'Hamstrings', muscleGroup: 'legs' },

  // ─── LEGS - Glutes ────────────────────────────────────────────────────────
  'hip thrust':                 { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'hip thrusts':                { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'barbell hip thrust':         { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'glute bridge':               { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'glute bridges':              { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'cable kickback':             { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'cable kickbacks':            { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'donkey kick':                { bodyPart: 'Glutes', muscleGroup: 'legs' },
  'donkey kicks':               { bodyPart: 'Glutes', muscleGroup: 'legs' },

  // ─── LEGS - Calves ────────────────────────────────────────────────────────
  'standing calf raise':        { bodyPart: 'Calves', muscleGroup: 'legs' },
  'standing calf raises':       { bodyPart: 'Calves', muscleGroup: 'legs' },
  'seated calf raise':          { bodyPart: 'Calves', muscleGroup: 'legs' },
  'seated calf raises':         { bodyPart: 'Calves', muscleGroup: 'legs' },
  'calf raises':                { bodyPart: 'Calves', muscleGroup: 'legs' },
  'calf raise':                 { bodyPart: 'Calves', muscleGroup: 'legs' },
  'leg press calf raise':       { bodyPart: 'Calves', muscleGroup: 'legs' },
  'leg press calf raises':      { bodyPart: 'Calves', muscleGroup: 'legs' },
  'donkey calf raise':          { bodyPart: 'Calves', muscleGroup: 'legs' },
  'donkey calf raises':         { bodyPart: 'Calves', muscleGroup: 'legs' },

  // ─── CORE ─────────────────────────────────────────────────────────────────
  'ab wheel rollout':           { bodyPart: 'Core', muscleGroup: 'core' },
  'ab wheel':                   { bodyPart: 'Core', muscleGroup: 'core' },
  'plank':                      { bodyPart: 'Core', muscleGroup: 'core' },
  'planks':                     { bodyPart: 'Core', muscleGroup: 'core' },
  'side plank':                 { bodyPart: 'Core', muscleGroup: 'core' },
  'side planks':                { bodyPart: 'Core', muscleGroup: 'core' },
  'crunches':                   { bodyPart: 'Core', muscleGroup: 'core' },
  'sit ups':                    { bodyPart: 'Core', muscleGroup: 'core' },
  'sit-ups':                    { bodyPart: 'Core', muscleGroup: 'core' },
  'hanging leg raise':          { bodyPart: 'Core', muscleGroup: 'core' },
  'hanging leg raises':         { bodyPart: 'Core', muscleGroup: 'core' },
  'hanging knee raise':         { bodyPart: 'Core', muscleGroup: 'core' },
  'hanging knee raises':        { bodyPart: 'Core', muscleGroup: 'core' },
  'cable crunch':               { bodyPart: 'Core', muscleGroup: 'core' },
  'cable crunches':             { bodyPart: 'Core', muscleGroup: 'core' },
  'russian twist':              { bodyPart: 'Core', muscleGroup: 'core' },
  'russian twists':             { bodyPart: 'Core', muscleGroup: 'core' },
  'leg raise':                  { bodyPart: 'Core', muscleGroup: 'core' },
  'leg raises':                 { bodyPart: 'Core', muscleGroup: 'core' },
  'mountain climbers':          { bodyPart: 'Core', muscleGroup: 'core' },
  'mountain climber':           { bodyPart: 'Core', muscleGroup: 'core' },
};

// ── Fallback pattern matching ────────────────────────────────────────────────
// Multi-word patterns MUST come before single-word to avoid false positives.
const FALLBACK_PATTERNS: [string, Classification][] = [
  // Legs multi-word (must precede 'extension', 'curl', 'press')
  ['leg extension',  { bodyPart: 'Quads',      muscleGroup: 'legs' }],
  ['leg press',      { bodyPart: 'Quads',      muscleGroup: 'legs' }],
  ['leg curl',       { bodyPart: 'Hamstrings',  muscleGroup: 'legs' }],
  ['split squat',    { bodyPart: 'Quads',      muscleGroup: 'legs' }],
  ['calf raise',     { bodyPart: 'Calves',     muscleGroup: 'legs' }],
  ['hip thrust',     { bodyPart: 'Glutes',     muscleGroup: 'legs' }],
  ['good morning',   { bodyPart: 'Hamstrings',  muscleGroup: 'legs' }],
  // Back multi-word
  ['back extension',   { bodyPart: 'Back',      muscleGroup: 'back' }],
  ['lever row',        { bodyPart: 'Back',      muscleGroup: 'back' }],
  // Arms multi-word
  ['reverse curl',     { bodyPart: 'Forearms',  muscleGroup: 'arms' }],
  ['tricep extension', { bodyPart: 'Triceps', muscleGroup: 'arms' }],
  ['overhead extension', { bodyPart: 'Triceps', muscleGroup: 'arms' }],
  ['bench press',    { bodyPart: 'Chest',      muscleGroup: 'chest' }],
  ['overhead press', { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['lateral raise',  { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['front raise',    { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['face pull',      { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['rear delt',      { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['rear-delt',      { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['reverse cable fl', { bodyPart: 'Shoulders', muscleGroup: 'shoulders' }],
  ['lat pulldown',   { bodyPart: 'Back',       muscleGroup: 'back' }],
  ['pull-up',        { bodyPart: 'Back',       muscleGroup: 'back' }],
  ['pullup',         { bodyPart: 'Back',       muscleGroup: 'back' }],
  ['chin-up',        { bodyPart: 'Back',       muscleGroup: 'back' }],
  ['deadlift',       { bodyPart: 'Back',       muscleGroup: 'back' }],
  ['shrug',          { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['wrist',          { bodyPart: 'Forearms',   muscleGroup: 'arms' }],
  ['farmer',         { bodyPart: 'Forearms',   muscleGroup: 'arms' }],
  ['kickback',       { bodyPart: 'Triceps',    muscleGroup: 'arms' }],
  ['mountain climb', { bodyPart: 'Core',       muscleGroup: 'core' }],
  ['woodchop',       { bodyPart: 'Core',       muscleGroup: 'core' }],
  ['hip abduction',  { bodyPart: 'Glutes',     muscleGroup: 'legs' }],
  ['pelvic curl',    { bodyPart: 'Glutes',     muscleGroup: 'legs' }],
  ['nordic',         { bodyPart: 'Hamstrings', muscleGroup: 'legs' }],
  // Presses that are NOT chest - matched before the generic 'press' fallback.
  ['pallof',         { bodyPart: 'Core',       muscleGroup: 'core' }],
  ['z press',        { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['behind the neck',{ bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['military',       { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  ['landmine press', { bodyPart: 'Shoulders',  muscleGroup: 'shoulders' }],
  // Single-word fallbacks.
  // ORDER MATTERS: classify() returns the first pattern that `includes()`
  // matches, so specific/disambiguating tokens MUST precede the generic ones.
  // Otherwise generic 'press'/'push' swallow "Tricep Pushdown" (→ Triceps),
  // "Z Press"/"Behind the Neck Press" (→ Shoulders), "Pallof Press" (→ Core),
  // etc. and mislabel them all as Chest - inflating chest volume and starving
  // shoulders/triceps/core in the muscle-balance analytics.
  ['pulldown', { bodyPart: 'Back',      muscleGroup: 'back' }],
  ['pushdown', { bodyPart: 'Triceps',   muscleGroup: 'arms' }],
  ['skull',    { bodyPart: 'Triceps',   muscleGroup: 'arms' }],
  ['tricep',   { bodyPart: 'Triceps',   muscleGroup: 'arms' }],
  ['bicep',    { bodyPart: 'Biceps',    muscleGroup: 'arms' }],
  ['hammer',   { bodyPart: 'Biceps',    muscleGroup: 'arms' }],
  ['shoulder', { bodyPart: 'Shoulders', muscleGroup: 'shoulders' }],
  ['arnold',   { bodyPart: 'Shoulders', muscleGroup: 'shoulders' }],
  ['lateral',  { bodyPart: 'Shoulders', muscleGroup: 'shoulders' }],
  ['squat',    { bodyPart: 'Quads',     muscleGroup: 'legs' }],
  ['lunge',    { bodyPart: 'Quads',     muscleGroup: 'legs' }],
  ['calf',     { bodyPart: 'Calves',    muscleGroup: 'legs' }],
  ['glute',    { bodyPart: 'Glutes',    muscleGroup: 'legs' }],
  ['rdl',      { bodyPart: 'Hamstrings',muscleGroup: 'legs' }],
  ['romanian', { bodyPart: 'Hamstrings',muscleGroup: 'legs' }],
  ['hamstring',{ bodyPart: 'Hamstrings',muscleGroup: 'legs' }],
  ['thrust',   { bodyPart: 'Glutes',    muscleGroup: 'legs' }],
  ['goblet',   { bodyPart: 'Quads',     muscleGroup: 'legs' }],
  ['plank',    { bodyPart: 'Core',      muscleGroup: 'core' }],
  ['crunch',   { bodyPart: 'Core',      muscleGroup: 'core' }],
  ['ab ',      { bodyPart: 'Core',      muscleGroup: 'core' }],
  // Generic catch-alls - keep LAST so the specific tokens above win.
  ['row',      { bodyPart: 'Back',      muscleGroup: 'back' }],
  ['curl',     { bodyPart: 'Biceps',    muscleGroup: 'arms' }],
  ['fly',      { bodyPart: 'Chest',     muscleGroup: 'chest' }],
  ['flye',     { bodyPart: 'Chest',     muscleGroup: 'chest' }],
  ['extension',{ bodyPart: 'Triceps',   muscleGroup: 'arms' }],
  ['press',    { bodyPart: 'Chest',     muscleGroup: 'chest' }],
  ['dip',      { bodyPart: 'Chest',     muscleGroup: 'chest' }],
  ['push',     { bodyPart: 'Chest',     muscleGroup: 'chest' }],
];

// ── Category fallback ────────────────────────────────────────────────────────
const CATEGORY_FALLBACK: Record<string, Classification> = {
  push:  { bodyPart: 'Chest',  muscleGroup: 'chest' },
  pull:  { bodyPart: 'Back',   muscleGroup: 'back' },
  legs:  { bodyPart: 'Quads',  muscleGroup: 'legs' },
  core:  { bodyPart: 'Core',   muscleGroup: 'core' },
};

/** The table above by normalized name. Built once, on first use. */
let byNormalizedName: Map<string, Classification> | null = null;
function findNormalized(name: string): Classification | undefined {
  if (!byNormalizedName) {
    byNormalizedName = new Map();
    for (const [key, value] of Object.entries(EXERCISE_CLASSIFICATION)) {
      const normalized = normalizeExerciseName(key);
      if (!byNormalizedName.has(normalized)) byNormalizedName.set(normalized, value);
    }
  }
  return byNormalizedName.get(normalizeExerciseName(name));
}

// ── Lookup logic ─────────────────────────────────────────────────────────────
function classify(name: string): Classification | undefined {
  const lower = stripSetSuffix(name).toLowerCase().trim();

  // 1 - exact match
  if (EXERCISE_CLASSIFICATION[lower]) return EXERCISE_CLASSIFICATION[lower];

  // 2 - normalized match
  const normalized = findNormalized(name);
  if (normalized) return normalized;

  // 3 - fallback pattern matching (ordered: multi-word first)
  for (const [pattern, cls] of FALLBACK_PATTERNS) {
    if (lower.includes(pattern)) return cls;
  }

  return undefined;
}

/** Detailed body-part label - e.g. Quads, Triceps, Hamstrings */
export function getBodyPart(name: string, fallbackCategory?: string): string {
  const cls = classify(name);
  if (cls) return cls.bodyPart;

  // category fallback - lowercased, since real callers pass Title Case
  // ('Push'/'Pull'/'Legs'/'Core' from AddExerciseSheet's custom-exercise
  // category) and this table's keys are lowercase; the lookup was silently
  // never matching before.
  const fallback = fallbackCategory && CATEGORY_FALLBACK[fallbackCategory.toLowerCase()];
  if (fallback) return fallback.bodyPart;
  return 'Other';
}

/** Overview muscle-group label - chest, back, shoulders, arms, legs, core */
export function getMuscleGroup(name: string): string {
  const cls = classify(name);
  return cls?.muscleGroup ?? 'other';
}

/** Strip "(Set N)" suffix from exercise names for grouping purposes */
export function stripSetSuffix(name: string): string {
  return name.replace(/\s*\(set\s*\d+\)\s*$/i, '').trim();
}

// ── Sub-region split ─────────────────────────────────────────────────────────
// Chest/Back/Shoulders are broad enough that a single "sets/week" number
// hides real imbalances (e.g. all bench, no incline work). This splits those
// three bodyParts into anatomical sub-regions, with each exercise's volume
// distributed across the region(s) it actually trains. Quads/Hamstrings/
// Glutes/Calves/Biceps/Triceps/Forearms/Core are already specific enough at
// the bodyPart level, so they pass through as a single region at fraction 1.

export interface SubRegionSplit {
  region: string;
  fraction: number;
}

// Order matters: first matching pattern wins, so more specific patterns
// (e.g. incline/decline push-ups, which invert vs. incline/decline presses)
// must precede the generic ones.
const CHEST_OVERRIDES: [RegExp, SubRegionSplit[]][] = [
  [/incline push[\s-]?up/, [{ region: 'Lower Chest', fraction: 1 }]],
  [/decline push[\s-]?up/, [{ region: 'Upper Chest', fraction: 1 }]],
  [/incline/, [{ region: 'Upper Chest', fraction: 1 }]],
  [/decline/, [{ region: 'Lower Chest', fraction: 1 }]],
  [/dip/, [{ region: 'Lower Chest', fraction: 0.6 }, { region: 'Mid Chest', fraction: 0.4 }]],
  [/high[\s-]to[\s-]low/, [{ region: 'Lower Chest', fraction: 0.6 }, { region: 'Mid Chest', fraction: 0.4 }]],
  [/low[\s-]to[\s-]high/, [{ region: 'Upper Chest', fraction: 0.6 }, { region: 'Mid Chest', fraction: 0.4 }]],
  [/(crossover|pec deck|cable fly|cable flyes)/, [{ region: 'Mid Chest', fraction: 0.6 }, { region: 'Upper Chest', fraction: 0.4 }]],
];

const BACK_OVERRIDES: [RegExp, SubRegionSplit[]][] = [
  [/straight arm pulldown/, [{ region: 'Lats', fraction: 1 }]],
  [/(pull[\s-]?up|chin[\s-]?up|pulldown)/, [{ region: 'Lats', fraction: 0.8 }, { region: 'Traps', fraction: 0.2 }]],
  [/(back extension|hyperextension|good morning)/, [{ region: 'Lower Back', fraction: 1 }]],
  [/(deadlift|rack pull)/, [{ region: 'Lower Back', fraction: 0.5 }, { region: 'Lats', fraction: 0.2 }, { region: 'Traps', fraction: 0.3 }]],
  [/row/, [{ region: 'Lats', fraction: 0.4 }, { region: 'Traps', fraction: 0.4 }, { region: 'Lower Back', fraction: 0.2 }]],
];

const SHOULDER_OVERRIDES: [RegExp, SubRegionSplit[]][] = [
  [/(shrug|upright row)/, [{ region: 'Traps', fraction: 1 }]],
  [/lateral raise/, [{ region: 'Side Delts', fraction: 1 }]],
  [/front raise/, [{ region: 'Front Delts', fraction: 1 }]],
  [/(rear[\s-]delt|reverse (cable )?fly|reverse pec deck|face pull)/, [{ region: 'Rear Delts', fraction: 1 }]],
  [/(overhead press|\bohp\b|military|arnold|landmine press|z press|behind[\s-]the[\s-]neck|shoulder press)/,
    [{ region: 'Front Delts', fraction: 0.6 }, { region: 'Side Delts', fraction: 0.4 }]],
];

function splitFor(bodyPart: string, lowerName: string): SubRegionSplit[] {
  if (bodyPart === 'Chest') {
    for (const [re, split] of CHEST_OVERRIDES) if (re.test(lowerName)) return split;
    return [{ region: 'Mid Chest', fraction: 1 }];
  }
  if (bodyPart === 'Back') {
    for (const [re, split] of BACK_OVERRIDES) if (re.test(lowerName)) return split;
    return [{ region: 'Lats', fraction: 0.6 }, { region: 'Traps', fraction: 0.4 }];
  }
  if (bodyPart === 'Shoulders') {
    for (const [re, split] of SHOULDER_OVERRIDES) if (re.test(lowerName)) return split;
    return [{ region: 'Front Delts', fraction: 0.34 }, { region: 'Side Delts', fraction: 0.33 }, { region: 'Rear Delts', fraction: 0.33 }];
  }
  return [{ region: bodyPart, fraction: 1 }];
}

/**
 * Anatomical sub-region breakdown for a single exercise, e.g. an incline
 * press returns [{ region: 'Upper Chest', fraction: 1 }] while a barbell row
 * (which loads several back regions at once) returns a fractional split that
 * sums to 1. Used by the muscle-balance engine so "sets/week" reflects which
 * part of a broad group (chest/back/shoulders) is actually getting trained.
 */
export function getMuscleSubRegions(name: string, fallbackCategory?: string): SubRegionSplit[] {
  const bodyPart = getBodyPart(name, fallbackCategory);
  const lowerName = stripSetSuffix(name).toLowerCase().trim();
  return splitFor(bodyPart, lowerName);
}
