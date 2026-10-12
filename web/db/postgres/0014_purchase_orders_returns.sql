-- Purchasing: purchase orders received in one or more receptions (each reception is a purchase),
-- returns of received goods to the supplier, and refunds the supplier pays back.

CREATE TABLE vega.purchase_order (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  supplier_id text NOT NULL,
  date text NOT NULL,
  expected_date text NOT NULL,
  state text NOT NULL DEFAULT 'Abierta',
  note text NOT NULL DEFAULT '',
  close_reason text NOT NULL DEFAULT '',
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT purchase_order_state CHECK (state IN ('Abierta', 'Parcial', 'Recibida', 'Cerrada', 'Anulada')),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, supplier_id) REFERENCES vega.supplier(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);

CREATE TABLE vega.purchase_order_line (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  order_id text NOT NULL,
  product_id text NOT NULL,
  quantity numeric NOT NULL,
  price_cents bigint NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT purchase_order_line_positive CHECK (quantity > 0 AND price_cents >= 0),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, order_id) REFERENCES vega.purchase_order(company_id, id),
  FOREIGN KEY (company_id, product_id) REFERENCES vega.product(company_id, id)
);

ALTER TABLE vega.purchase ADD COLUMN order_id text;
ALTER TABLE vega.purchase ADD FOREIGN KEY (company_id, order_id) REFERENCES vega.purchase_order(company_id, id);
ALTER TABLE vega.purchase_line ADD COLUMN order_line_id text;
ALTER TABLE vega.purchase_line ADD FOREIGN KEY (company_id, order_line_id) REFERENCES vega.purchase_order_line(company_id, id);

CREATE TABLE vega.purchase_return (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  purchase_id text NOT NULL,
  date text NOT NULL,
  reason text NOT NULL,
  total_cents bigint NOT NULL,
  created_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT purchase_return_positive CHECK (total_cents > 0),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, purchase_id) REFERENCES vega.purchase(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);

CREATE TABLE vega.purchase_return_line (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  return_id text NOT NULL,
  purchase_line_id text NOT NULL,
  quantity numeric NOT NULL,
  total_cents bigint NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT purchase_return_line_positive CHECK (quantity > 0 AND total_cents >= 0),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, return_id) REFERENCES vega.purchase_return(company_id, id),
  FOREIGN KEY (company_id, purchase_line_id) REFERENCES vega.purchase_line(company_id, id)
);

CREATE TABLE vega.supplier_refund (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  purchase_id text NOT NULL,
  amount_cents bigint NOT NULL,
  date text NOT NULL,
  method text NOT NULL,
  reference text NOT NULL DEFAULT '',
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT supplier_refund_positive CHECK (amount_cents > 0),
  CONSTRAINT supplier_refund_method CHECK (method IN ('Efectivo','Transferencia','Tarjeta','Yape/Plin')),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, purchase_id) REFERENCES vega.purchase(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['purchase_order', 'purchase_order_line', 'purchase_return', 'purchase_return_line', 'supplier_refund'] LOOP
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

-- Order lines, returns and refunds are history: never edited or deleted.
CREATE FUNCTION vega.purchasing_history_immutable_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 RAISE EXCEPTION 'purchase_history_immutable';
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['purchase_order_line', 'purchase_return', 'purchase_return_line', 'supplier_refund'] LOOP
  EXECUTE format('CREATE TRIGGER %1$s_immutable BEFORE UPDATE OR DELETE ON vega.%1$I FOR EACH ROW EXECUTE FUNCTION vega.purchasing_history_immutable_fn()', t);
 END LOOP;
END $$;
CREATE TRIGGER purchase_order_no_delete BEFORE DELETE ON vega.purchase_order
 FOR EACH ROW EXECUTE FUNCTION vega.purchasing_history_immutable_fn();

-- A received line cannot be returned beyond what was received (minus earlier returns).
CREATE FUNCTION vega.purchase_return_line_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 IF NEW.quantity + COALESCE((SELECT SUM(quantity) FROM vega.purchase_return_line WHERE company_id=NEW.company_id AND purchase_line_id=NEW.purchase_line_id), 0)
    > (SELECT quantity FROM vega.purchase_line WHERE company_id=NEW.company_id AND id=NEW.purchase_line_id)
 THEN RAISE EXCEPTION 'purchase_return_exceeds'; END IF;
 IF NOT EXISTS (SELECT 1 FROM vega.purchase_return r JOIN vega.purchase_line l ON l.company_id=r.company_id AND l.purchase_id=r.purchase_id
     JOIN vega.purchase p ON p.company_id=r.company_id AND p.id=r.purchase_id
     WHERE r.company_id=NEW.company_id AND r.id=NEW.return_id AND l.id=NEW.purchase_line_id AND p.state='Registrada')
 THEN RAISE EXCEPTION 'purchase_return_invalid'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER purchase_return_line_guard BEFORE INSERT ON vega.purchase_return_line
 FOR EACH ROW EXECUTE FUNCTION vega.purchase_return_line_guard_fn();

-- Payments: as before, but returned goods reduce what can be paid.
CREATE OR REPLACE FUNCTION vega.purchase_payment_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 IF NOT EXISTS(SELECT 1 FROM (SELECT * FROM vega.purchase WHERE company_id=NEW.company_id) AS purchase WHERE id=NEW.purchase_id AND state='Registrada' AND date<=NEW.date) OR NEW.date>to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD') THEN RAISE EXCEPTION 'purchase_payment_invalid'; END IF;
 IF NEW.amount_cents
    + COALESCE((SELECT SUM(amount_cents) FROM vega.purchase_payment WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0)
    - COALESCE((SELECT SUM(amount_cents) FROM vega.supplier_refund WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0)
    > (SELECT total_cents FROM vega.purchase WHERE company_id=NEW.company_id AND id=NEW.purchase_id)
      - COALESCE((SELECT SUM(total_cents) FROM vega.purchase_return WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0)
 THEN RAISE EXCEPTION 'payment_exceeds'; END IF;
 RETURN NEW;
END $$;

-- Refunds: only the supplier's credit (paid beyond the total after returns) can be refunded.
CREATE FUNCTION vega.supplier_refund_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 IF NEW.date > to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD') THEN RAISE EXCEPTION 'supplier_refund_invalid'; END IF;
 IF NEW.amount_cents
    + COALESCE((SELECT SUM(amount_cents) FROM vega.supplier_refund WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0)
    > COALESCE((SELECT SUM(amount_cents) FROM vega.purchase_payment WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0)
      - ((SELECT total_cents FROM vega.purchase WHERE company_id=NEW.company_id AND id=NEW.purchase_id)
         - COALESCE((SELECT SUM(total_cents) FROM vega.purchase_return WHERE company_id=NEW.company_id AND purchase_id=NEW.purchase_id),0))
 THEN RAISE EXCEPTION 'supplier_refund_exceeds'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER supplier_refund_guard BEFORE INSERT ON vega.supplier_refund
 FOR EACH ROW EXECUTE FUNCTION vega.supplier_refund_guard_fn();

-- A cash refund enters today's open cash register, like cash payments leave it.
CREATE FUNCTION vega.supplier_refund_cash_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 PERFORM vega.lock_company(NEW.company_id);
 INSERT INTO vega.cash_entry(company_id,id,session_id,amount_cents,kind,source_id,note,created_at)
 SELECT NEW.company_id,'cash-'||NEW.id,id,NEW.amount_cents,'Reembolso de proveedor',NEW.id,'Reembolso de la compra '||NEW.purchase_id,to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 FROM vega.cash_session WHERE company_id=NEW.company_id AND closed_at IS NULL AND date=NEW.date AND date=to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD');
 IF NOT FOUND THEN RAISE EXCEPTION 'cash_open_required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER supplier_refund_cash AFTER INSERT ON vega.supplier_refund
 FOR EACH ROW WHEN (NEW.method='Efectivo') EXECUTE FUNCTION vega.supplier_refund_cash_fn();
