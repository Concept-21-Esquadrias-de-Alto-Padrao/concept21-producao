-- Older general-edit forms submit empty integration fields. Preserve the established link.
create or replace function public.production_preserve_technical_reference()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.external_id is null and new.external_source is null then
    new.external_source := old.external_source;
    new.external_id := old.external_id;
  elsif (new.external_source,new.external_id) is distinct from (old.external_source,old.external_id) then
    raise exception 'A PROD já possui outra referência técnica';
  end if;
  new.technical_order_received_on := coalesce(new.technical_order_received_on, old.technical_order_received_on);
  return new;
end $$;
create trigger production_preserve_technical_reference
before update of external_source,external_id,technical_order_received_on on public.production_prods
for each row when (old.external_source like 'tecnico:%' and old.external_id is not null)
execute function public.production_preserve_technical_reference();
