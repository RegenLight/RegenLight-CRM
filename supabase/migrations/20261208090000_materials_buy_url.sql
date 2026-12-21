-- Where each material is bought, for a "Reorder" button in the running-low email.
alter table public.materials add column if not exists buy_url text;

alter table public.materials drop constraint if exists materials_buy_url_check;
alter table public.materials add constraint materials_buy_url_check
  check (buy_url is null or (buy_url ~* '^https?://[^\s]+$' and length(buy_url) <= 1000));

comment on column public.materials.buy_url is 'The product page to reorder it from (Settings → Inventory). Shown as a Reorder button in the running-low email.';
