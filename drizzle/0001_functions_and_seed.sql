-- Database functions (called by the API through rpc), permissions, and starter settings row.
-- Every statement is idempotent and safe to run on a fresh Supabase Postgres database.

-- tracker: one manual usage update, logged
create or replace function set_usage(p_account uuid, p_pct int, p_actor uuid, p_old int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_pct < 0 or p_pct > 100 then
    raise exception 'usage must be between 0 and 100' using errcode = '22023';
  end if;

  update accounts
     set usage_pct = p_pct, usage_updated_at = now(), usage_updated_by = p_actor, usage_source = 'manual'
   where id = p_account and not archived;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;

  insert into activity_log (account_id, member_id, action, details)
  values (p_account, p_actor, 'usage_update', jsonb_build_object('old', p_old, 'new', p_pct));
end;
$$;
--> statement-breakpoint
-- tracker: move a member between accounts in one transaction
create or replace function reassign_member(
  p_from uuid,
  p_to uuid,
  p_member uuid,
  p_actor uuid,
  p_remove_old boolean,
  p_mark_old_full boolean
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_name text;
  v_rows int;
  v_old smallint;
begin
  select name into v_name from members where id = p_member;
  if not found then
    raise exception 'member not found' using errcode = 'P0002';
  end if;

  perform 1 from accounts where id = p_to and not archived;
  if not found then
    raise exception 'target account not found' using errcode = 'P0002';
  end if;

  insert into account_members (account_id, member_id)
  values (p_to, p_member)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into activity_log (account_id, member_id, action, details)
    values (p_to, p_actor, 'assign',
            jsonb_build_object('member_id', p_member, 'member_name', v_name, 'via', 'reassign', 'from_account_id', p_from));
  end if;

  if p_from is not null and p_from <> p_to then
    if p_remove_old then
      delete from account_members where account_id = p_from and member_id = p_member;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        insert into activity_log (account_id, member_id, action, details)
        values (p_from, p_actor, 'unassign',
                jsonb_build_object('member_id', p_member, 'member_name', v_name, 'via', 'reassign', 'to_account_id', p_to));
      end if;
    end if;

    if p_mark_old_full then
      select usage_pct into v_old from accounts where id = p_from for update;
      if found then
        -- Always write: refreshes usage_updated_at so a post-reset account shows 100%, not 0%.
        update accounts
           set usage_pct = 100, usage_updated_at = now(), usage_updated_by = p_actor
         where id = p_from;
        if v_old <> 100 then
          insert into activity_log (account_id, member_id, action, details)
          values (p_from, p_actor, 'usage_update', jsonb_build_object('old', v_old, 'new', 100, 'via', 'reassign'));
        end if;
      end if;
    end if;
  end if;
end;
$$;
--> statement-breakpoint
-- Only the server (service_role) may call these; the anon key cannot reach them through the API.
revoke execute on function set_usage(uuid, int, uuid, int) from public, anon, authenticated;
grant execute on function set_usage(uuid, int, uuid, int) to service_role;
revoke execute on function reassign_member(uuid, uuid, uuid, uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function reassign_member(uuid, uuid, uuid, uuid, boolean, boolean) to service_role;
--> statement-breakpoint
-- Default tracker alert thresholds (one row, id = 1).
insert into settings (id, renewal_warn_days) values (1, 5) on conflict (id) do nothing;
