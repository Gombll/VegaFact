-- Technical work on cylinders: checklist, hydrostatic measurements, rejection
-- disposition and separate due dates for hydrostatic tests and periodic inspections.
-- bottle.date keeps its meaning: next hydrostatic test due date.
ALTER TABLE vega.bottle
  ADD COLUMN last_test text NOT NULL DEFAULT '',
  ADD COLUMN next_inspection text NOT NULL DEFAULT '';

ALTER TABLE vega.service_order
  ADD COLUMN checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN test_pressure numeric,
  ADD COLUMN permanent_expansion numeric,
  ADD COLUMN disposition text NOT NULL DEFAULT '',
  ADD COLUMN completed_date text NOT NULL DEFAULT '',
  ADD CONSTRAINT service_order_checks_array CHECK (jsonb_typeof(checks) = 'array'),
  ADD CONSTRAINT service_order_test_pressure_positive CHECK (test_pressure IS NULL OR test_pressure > 0),
  ADD CONSTRAINT service_order_expansion_range CHECK (permanent_expansion IS NULL OR permanent_expansion BETWEEN 0 AND 100),
  ADD CONSTRAINT service_order_disposition_valid CHECK (disposition IN ('', 'Reparar', 'Retirar de servicio'));

-- Last approved hydrostatic test recorded before this migration.
UPDATE vega.bottle b SET last_test = o.last_date
FROM (
  SELECT company_id, bottle_id, max(date) AS last_date FROM vega.service_order
  WHERE type = 'Prueba hidrostática' AND state = 'Completada' AND result LIKE 'Aprobado%'
  GROUP BY company_id, bottle_id
) o
WHERE o.company_id = b.company_id AND o.bottle_id = b.id;

-- A cylinder withdrawn from service is final: it cannot return to operation.
CREATE FUNCTION vega.bottle_withdrawn_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'Retirada de servicio' AND NEW.state <> OLD.state THEN
    RAISE EXCEPTION 'bottle_withdrawn';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bottle_withdrawn_final BEFORE UPDATE OF state ON vega.bottle
  FOR EACH ROW EXECUTE FUNCTION vega.bottle_withdrawn_final();
