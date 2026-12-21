-- A booking staff make in the CRM ("+" → New appointment) can name who's going. Then it's saved
-- straight away as a confirmed appointment with that person on it, instead of as a request.
--   p_booking.assignedTo   a team member's user id (staff only; ignored from the website)
-- They must be free for the whole block (staff_block_status = 'available'), or the answer is
-- { ok: false, error: 'tech_unavailable' } and nothing is saved.
do $$
declare
  v_def text := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  v_new text;
  v_parts text[] := array[
    E'  v_free boolean;\nbegin',
    E'    return jsonb_build_object(''ok'', false, ''error'', ''slot_taken'');\n  end if;',
    'request_id, source, status, customer_id,',
    E'v_request_id, v_source, ''scheduled'','
  ];
  p text;
begin
  foreach p in array v_parts loop
    if (length(v_def) - length(replace(v_def, p, ''))) / length(p) <> 1 then
      raise exception 'create_booking: expected text not found once: %', p;
    end if;
  end loop;
  v_new := replace(v_def, v_parts[1], E'  v_free boolean;\n  v_tech uuid;\nbegin');
  v_new := replace(v_new, v_parts[2], v_parts[2] || $add$

  -- Booked in the CRM with someone picked: they have to be free for the whole block.
  if v_staff and nullif(b ->> 'assignedTo', '') is not null then
    begin
      v_tech := (b ->> 'assignedTo')::uuid;
    exception when others then
      raise exception 'invalid_booking: assignedTo' using errcode = '22023';
    end;
    if not exists (
      select 1 from public.staff_block_status(v_start, v_duration, null) x
      where x.user_id = v_tech and x.status = 'available'
    ) then
      return jsonb_build_object('ok', false, 'error', 'tech_unavailable');
    end if;
  end if;$add$);
  v_new := replace(v_new, v_parts[3], 'request_id, source, status, assigned_to, customer_id,');
  v_new := replace(v_new, v_parts[4],
    E'v_request_id, v_source, case when v_tech is null then ''scheduled'' else ''confirmed'' end, v_tech,');
  execute v_new;
end $$;
