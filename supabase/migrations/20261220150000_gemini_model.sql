-- Allow Gemini as a slip model alongside Claude and ChatGPT.

alter table public.parlays
  drop constraint if exists parlays_model_check,
  add constraint parlays_model_check check (model in ('claude', 'chatgpt', 'gemini'));
