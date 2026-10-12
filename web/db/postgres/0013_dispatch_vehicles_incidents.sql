-- Dispatch: registered vehicles with capacity, delivery incidents during a route, and the
-- adjustments to the route/stop guards so a failed stop closes the route and frees the delivery.

CREATE TABLE vega.vehicle (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  plate text NOT NULL,
  description text NOT NULL DEFAULT '',
  capacity integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT vehicle_capacity_range CHECK (capacity BETWEEN 1 AND 500),
  PRIMARY KEY (company_id, id)
);
CREATE UNIQUE INDEX vehicle_plate_unique ON vega.vehicle (company_id, plate);

CREATE TABLE vega.dispatch_incident (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  route_id text NOT NULL,
  delivery_id text NOT NULL,
  reason text NOT NULL,
  note text NOT NULL DEFAULT '',
  rescheduled_date text NOT NULL DEFAULT '',
  created_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT dispatch_incident_reason CHECK (reason IN ('Cliente ausente', 'Dirección incorrecta', 'Rechazo del cliente', 'Acceso restringido', 'Falla del vehículo', 'Otro')),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, route_id) REFERENCES vega.dispatch_route(company_id, id),
  FOREIGN KEY (company_id, delivery_id) REFERENCES vega.delivery(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);
-- One incident per stop: the stop is resolved as not delivered.
CREATE UNIQUE INDEX dispatch_incident_stop ON vega.dispatch_incident (company_id, route_id, delivery_id);

ALTER TABLE vega.dispatch_route ADD COLUMN vehicle_id text;
ALTER TABLE vega.dispatch_route ADD FOREIGN KEY (company_id, vehicle_id) REFERENCES vega.vehicle(company_id, id);
CREATE UNIQUE INDEX vehicle_one_active_route ON vega.dispatch_route (company_id, vehicle_id) WHERE state = 'En reparto' AND vehicle_id IS NOT NULL;

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['vehicle', 'dispatch_incident'] LOOP
  EXECUTE format('ALTER TABLE vega.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE vega.%I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format($p$CREATE POLICY company_isolation ON vega.%1$I USING (
   company_id = current_setting('vega.company_id', true)
   AND EXISTS (SELECT 1 FROM vega.company_membership m
   JOIN vega.account a ON a.id=m.account_id
   JOIN vega.company_registry c ON c.id=m.company_id
   WHERE m.company_id=%1$I.company_id AND m.active AND a.active AND c.active)
  ) WITH CHECK (
   company_id = current_setting('vega.company_id', true)
   AND EXISTS (SELECT 1 FROM vega.company_membership m
   JOIN vega.account a ON a.id=m.account_id
   JOIN vega.company_registry c ON c.id=m.company_id
   WHERE m.company_id=%1$I.company_id AND m.active AND a.active AND c.active)
  )$p$, t);
 END LOOP;
END $$;

-- Route guard: as before, plus an immutable vehicle and stops with an incident count as resolved.
CREATE OR REPLACE FUNCTION vega.dispatch_route_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 IF NOT ((OLD.state='Planificada' AND NEW.state IN ('En reparto','Cancelada')) OR (OLD.state='En reparto' AND NEW.state='Finalizada')) THEN RAISE EXCEPTION 'dispatch_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.driver_id<>OLD.driver_id OR NEW.date<>OLD.date OR NEW.vehicle<>OLD.vehicle OR NEW.note<>OLD.note OR NEW.actor_id<>OLD.actor_id
    OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id THEN RAISE EXCEPTION 'dispatch_history_immutable'; END IF;
 IF NEW.state='Finalizada' AND EXISTS(
   SELECT 1 FROM (SELECT * FROM vega.dispatch_stop WHERE company_id=NEW.company_id) AS s
   JOIN (SELECT * FROM vega.delivery WHERE company_id=NEW.company_id) AS d ON d.id=s.delivery_id
   WHERE s.route_id=NEW.id AND d.state NOT IN ('Entregada','Cerrada')
     AND NOT EXISTS(SELECT 1 FROM vega.dispatch_incident i WHERE i.company_id=NEW.company_id AND i.route_id=NEW.id AND i.delivery_id=s.delivery_id))
 THEN RAISE EXCEPTION 'dispatch_incomplete'; END IF;
 RETURN NEW;
END $$;

-- Stop guard: as before, but a delivery that failed on a route (incident) may be assigned again.
CREATE OR REPLACE FUNCTION vega.dispatch_stop_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 IF NOT EXISTS(SELECT 1 FROM (SELECT * FROM vega.dispatch_route WHERE company_id=NEW.company_id) AS dispatch_route WHERE id=NEW.route_id AND state='Planificada')
  OR NOT EXISTS(SELECT 1 FROM (SELECT * FROM vega.delivery WHERE company_id=NEW.company_id) AS delivery WHERE id=NEW.delivery_id AND state='Programada')
  OR EXISTS(SELECT 1 FROM (SELECT * FROM vega.dispatch_stop WHERE company_id=NEW.company_id) AS s
   JOIN (SELECT * FROM vega.dispatch_route WHERE company_id=NEW.company_id) AS r ON r.id=s.route_id
   WHERE s.delivery_id=NEW.delivery_id AND r.state<>'Cancelada'
     AND NOT EXISTS(SELECT 1 FROM vega.dispatch_incident i WHERE i.company_id=NEW.company_id AND i.route_id=r.id AND i.delivery_id=s.delivery_id))
 THEN RAISE EXCEPTION 'dispatch_assignment_invalid'; END IF;
 RETURN NEW;
END $$;

-- Incidents: only for a pending stop of a route in progress; never edited or deleted.
CREATE FUNCTION vega.dispatch_incident_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'dispatch_history_immutable'; END IF;
 PERFORM vega.lock_company(NEW.company_id);
 IF NOT EXISTS(SELECT 1 FROM vega.dispatch_route r JOIN vega.dispatch_stop s ON s.company_id=r.company_id AND s.route_id=r.id
     WHERE r.company_id=NEW.company_id AND r.id=NEW.route_id AND r.state='En reparto' AND s.delivery_id=NEW.delivery_id)
  OR NOT EXISTS(SELECT 1 FROM vega.delivery d WHERE d.company_id=NEW.company_id AND d.id=NEW.delivery_id AND d.state='Programada')
 THEN RAISE EXCEPTION 'dispatch_incident_invalid'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER dispatch_incident_guard BEFORE INSERT OR UPDATE OR DELETE ON vega.dispatch_incident
 FOR EACH ROW EXECUTE FUNCTION vega.dispatch_incident_guard_fn();
