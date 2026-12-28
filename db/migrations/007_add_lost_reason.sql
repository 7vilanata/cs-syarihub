ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS lost_reason TEXT CHECK (
    lost_reason IS NULL OR (
      status = 'closed' AND lost_reason IN (
        'no_initial_response', 'no_further_response', 'price_objection', 'other_reasons'
      )
    )
  ),
  ADD COLUMN IF NOT EXISTS lost_reason_detail TEXT CHECK (
    CASE WHEN lost_reason = 'other_reasons'
      THEN lost_reason_detail IS NOT NULL AND lost_reason_detail ~ '[^[:space:]]'
      ELSE lost_reason_detail IS NULL
    END
  );
