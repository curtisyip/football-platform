-- Structures stored for "4 pools of 4, then Cup and Plate" before matches had sections
-- (decision 0012): its matches are shown as the Cup and the Plate, by code.
UPDATE "age_groups"
SET "structure" = jsonb_set(
  "structure",
  '{stages}',
  (
    SELECT jsonb_agg(
      jsonb_set(
        st,
        '{matches}',
        COALESCE(
          (
            SELECT jsonb_agg(
              CASE
                WHEN m ? 'section' THEN m
                WHEN m ->> 'code' LIKE 'PLATE-%' THEN m || '{"section": "Plate"}'
                ELSE m || '{"section": "Cup"}'
              END
              ORDER BY mi
            )
            FROM jsonb_array_elements(st -> 'matches') WITH ORDINALITY AS x (m, mi)
          ),
          '[]'::jsonb
        )
      )
      ORDER BY si
    )
    FROM jsonb_array_elements("structure" -> 'stages') WITH ORDINALITY AS y (st, si)
  )
)
WHERE "structure" IS NOT NULL
  AND "format" = 'POOLS_4X4_CUP8_PLATE8'
  AND NOT "custom_structure";
