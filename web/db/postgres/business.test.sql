BEGIN;
CREATE FUNCTION pg_temp.expect_error(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE caught text;
BEGIN
 BEGIN EXECUTE statement;
 EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS caught=MESSAGE_TEXT; END;
 IF caught IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Expected %, received % for %',expected,caught,statement; END IF;
END $$;
CREATE FUNCTION pg_temp.assert(ok boolean, message text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION '%',message; END IF; END $$;

INSERT INTO vega.company_registry(id,name) VALUES ('guard-a','Guard A'),('guard-b','Guard B');
INSERT INTO vega.company_settings(company_id,id,name,warehouse) SELECT id,'main',name,'Principal' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.app_user(company_id,id,name,email,role) SELECT id,'owner','Owner','owner@example.invalid','Administrador' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.client(company_id,id,doc,name) SELECT id,'client','12345678','Cliente' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.warehouse(company_id,id,name) SELECT id,'main','Principal' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.warehouse(company_id,id,name) SELECT id,'secondary','Secundario' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.product(company_id,id,name,unit,stock,kind) VALUES ('guard-a','product','Producto','UND',10,'Accesorio'),('guard-b','product','Producto','UND',25,'Accesorio');
INSERT INTO vega.sale(company_id,id,client_id,concept,total_cents,subtotal_cents,tax_cents,date) SELECT id,'sale','client','Venta',1000,1000,0,to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD') FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.cash_session(company_id,id,date,opened_at,opening_cents,actor_id) SELECT id,'cash',to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD'),'now',50,'owner' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.payment(company_id,id,date,sale_id,client_id,amount_cents,method) SELECT id,'payment',to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD'),'sale','client',100,'Efectivo' FROM vega.company_registry WHERE id LIKE 'guard-%';
SELECT pg_temp.assert((SELECT sum(amount_cents)=100 FROM vega.cash_entry WHERE company_id='guard-a'),'Cash entry company A');
SELECT pg_temp.assert((SELECT sum(amount_cents)=100 FROM vega.cash_entry WHERE company_id='guard-b'),'Cash entry company B');
SELECT pg_temp.expect_error($q$INSERT INTO vega.payment(company_id,id,date,sale_id,client_id,amount_cents,method) VALUES ('guard-a','excess','2026-09-22','sale','client',901,'Transferencia')$q$,'payment_exceeds_balance');
SELECT pg_temp.expect_error($q$DELETE FROM vega.payment WHERE company_id='guard-a' AND id='payment'$q$,'payments_are_immutable');
SELECT pg_temp.expect_error($q$UPDATE vega.cash_entry SET amount_cents=1 WHERE company_id='guard-a'$q$,'cash_immutable');

INSERT INTO vega.stock_transfer(company_id,id,origin_id,destination_id,product_id,quantity,date,note,actor_id) VALUES ('guard-a','transfer','main','secondary','product',4,'2026-09-22','Traslado','owner');
SELECT pg_temp.assert((SELECT quantity=6 FROM vega.warehouse_stock WHERE company_id='guard-a' AND warehouse_id='main' AND product_id='product'),'Origin must decrease');
SELECT pg_temp.assert((SELECT quantity=4 FROM vega.warehouse_stock WHERE company_id='guard-a' AND warehouse_id='secondary' AND product_id='product'),'Destination must increase');
SELECT pg_temp.assert((SELECT quantity=25 FROM vega.warehouse_stock WHERE company_id='guard-b' AND warehouse_id='main' AND product_id='product'),'Other company stock changed');
SELECT pg_temp.expect_error($q$INSERT INTO vega.stock_transfer(company_id,id,origin_id,destination_id,product_id,quantity,date,note,actor_id) VALUES ('guard-a','excess','main','secondary','product',7,'2026-09-22','','owner')$q$,'warehouse_insufficient');
SELECT pg_temp.assert((SELECT count(*)=1 FROM vega.stock_transfer WHERE company_id='guard-a'),'Failed transfer must roll back');
UPDATE vega.product SET stock=8 WHERE company_id='guard-a' AND id='product';
SELECT pg_temp.assert((SELECT quantity=4 FROM vega.warehouse_stock WHERE company_id='guard-a' AND warehouse_id='main' AND product_id='product'),'Product delta must affect main warehouse only');
SELECT pg_temp.expect_error($q$DELETE FROM vega.stock_transfer WHERE company_id='guard-a'$q$,'transfer_immutable');

INSERT INTO vega.supplier(company_id,id,doc,name) VALUES ('guard-a','supplier','20123456789','Proveedor');
INSERT INTO vega.purchase(company_id,id,supplier_id,reference,date,due_date,subtotal_cents,tax_cents,total_cents,actor_id) VALUES ('guard-a','purchase','supplier','P001','2000-01-01','2099-01-01',1000,0,1000,'owner');
SELECT pg_temp.expect_error(format($q$INSERT INTO vega.purchase_payment(company_id,id,purchase_id,amount_cents,date,method,reference,actor_id) VALUES ('guard-a','cash-fail','purchase',151,%L,'Efectivo','','owner')$q$,to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD')),'cash_insufficient');
SELECT pg_temp.assert((SELECT count(*)=0 FROM vega.purchase_payment WHERE company_id='guard-a'),'Failed expense left a payable payment');
INSERT INTO vega.purchase_payment(company_id,id,purchase_id,amount_cents,date,method,reference,actor_id) VALUES ('guard-a','supplier-pay','purchase',75,to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD'),'Efectivo','','owner');
SELECT pg_temp.assert((SELECT sum(amount_cents)=25 FROM vega.cash_entry WHERE company_id='guard-a'),'Cash expense sign incorrect');
SELECT pg_temp.expect_error($q$UPDATE vega.purchase SET state='Anulada',cancel_reason='Test',cancelled_at='now',cancelled_by='owner' WHERE company_id='guard-a' AND id='purchase'$q$,'purchase_history_immutable');

UPDATE vega.sale SET state='Anulado' WHERE company_id='guard-a' AND id='sale';
INSERT INTO vega.sale_cancellation(company_id,id,sale_id,reason,date,restore_stock,actor_id) VALUES ('guard-a','cancel','sale','Prueba','2026-09-22',0,'owner');
SELECT pg_temp.expect_error($q$INSERT INTO vega.payment(company_id,id,date,sale_id,client_id,amount_cents,method) VALUES ('guard-a','cancel-pay','2026-09-22','sale','client',1,'Transferencia')$q$,'payment_sale_invalid');
INSERT INTO vega.refund(company_id,id,sale_id,amount_cents,date,method,reference,actor_id) VALUES ('guard-a','refund','sale',40,'2026-09-22','Transferencia','','owner');
SELECT pg_temp.expect_error($q$INSERT INTO vega.refund(company_id,id,sale_id,amount_cents,date,method,reference,actor_id) VALUES ('guard-a','excess-refund','sale',61,'2026-09-22','Transferencia','','owner')$q$,'refund_exceeds_balance');
SELECT pg_temp.expect_error($q$INSERT INTO vega.refund(company_id,id,sale_id,amount_cents,date,method,reference,actor_id) VALUES ('guard-b','no-cancel','sale',1,'2026-09-22','Transferencia','','owner')$q$,'refund_requires_cancellation');
SELECT pg_temp.expect_error($q$UPDATE vega.client SET company_id='guard-b' WHERE company_id='guard-a' AND id='client'$q$,'company_is_immutable');
SELECT pg_temp.expect_error($q$INSERT INTO vega.command_log(company_id,id,actor_id,action,payload_hash,expected_revision,created_at) VALUES ('guard-a','cmd','owner','Test','hash',999,'now')$q$,'stale_revision');

INSERT INTO vega.bottle(company_id,id,gas,symbol,capacity,state,location,date) SELECT id,'bottle','Oxígeno','O2','10','Disponible','Principal','2026-09-22' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.rental(company_id,id,client_id,bottle_id,contract_id,start_date,end_date,state,rate_cents,period,address)
 SELECT id,'rental','client','bottle','contract','2026-09-01','2026-10-01','Activo',100,'Día','Dirección' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.guarantee(company_id,id,rental_id,client_id,amount_cents,state,date,method)
 SELECT id,'guarantee','rental','client',200,'Retenida',to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD'),'Efectivo' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.guarantee_transaction(company_id,id,guarantee_id,kind,amount_cents,method,date,note,actor_id)
 VALUES ('guard-a','return','guarantee','Devolución',80,'Efectivo',to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD'),'Devolución','owner');
SELECT pg_temp.expect_error($q$INSERT INTO vega.guarantee_transaction(company_id,id,guarantee_id,kind,amount_cents,method,date,note,actor_id) VALUES ('guard-a','over','guarantee','Devolución',121,'Transferencia','2026-09-22','','owner')$q$,'guarantee_exceeds_balance');
SELECT pg_temp.assert((SELECT sum(amount_cents)=300 FROM vega.cash_entry WHERE company_id='guard-b'),'Guarantee altered another company cash');

INSERT INTO vega.sale(company_id,id,client_id,concept,total_cents,subtotal_cents,tax_cents,date)
 SELECT id,'rental-sale','client','Alquiler',1000,1000,0,'2026-09-22' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.rental_charge(company_id,id,rental_id,sale_id,from_date,through_date,rate_cents,period,partial_policy,subtotal_cents,tax_cents)
 SELECT id,'charge','rental','rental-sale','2026-09-01','2026-09-11',100,'Día','Prorrateo',1000,0 FROM vega.company_registry WHERE id LIKE 'guard-%';
SELECT pg_temp.expect_error($q$INSERT INTO vega.rental_charge(company_id,id,rental_id,sale_id,from_date,through_date,rate_cents,period,partial_policy,subtotal_cents,tax_cents) VALUES ('guard-a','overlap','rental','rental-sale','2026-09-05','2026-09-15',100,'Día','Prorrateo',1000,0)$q$,'rental_charge_overlap');
SELECT pg_temp.expect_error($q$DELETE FROM vega.rental_charge WHERE company_id='guard-a'$q$,'rental_charge_immutable');

INSERT INTO vega.delivery(company_id,id,rental_id,bottle_id,client_id,address,responsible,date,state,condition)
 SELECT id,'delivery','rental','bottle','client','Dirección','Owner','2026-09-22','Programada','Bien' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.driver(company_id,id,name,doc) SELECT id,'driver','Conductor','12345678' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.dispatch_route(company_id,id,driver_id,date,vehicle,actor_id) SELECT id,'route','driver','2026-09-22','ABC-123','owner' FROM vega.company_registry WHERE id LIKE 'guard-%';
INSERT INTO vega.dispatch_stop(company_id,id,route_id,delivery_id,position) SELECT id,'stop','route','delivery',1 FROM vega.company_registry WHERE id LIKE 'guard-%';
SELECT pg_temp.expect_error($q$INSERT INTO vega.dispatch_stop(company_id,id,route_id,delivery_id,position) VALUES ('guard-a','duplicate','route','delivery',2)$q$,'dispatch_assignment_invalid');
UPDATE vega.dispatch_route SET state='En reparto' WHERE company_id='guard-a' AND id='route';
SELECT pg_temp.expect_error($q$UPDATE vega.dispatch_route SET state='Finalizada' WHERE company_id='guard-a' AND id='route'$q$,'dispatch_incomplete');
UPDATE vega.delivery SET state='Entregada' WHERE company_id='guard-a' AND id='delivery';
UPDATE vega.dispatch_route SET state='Finalizada' WHERE company_id='guard-a' AND id='route';
SELECT pg_temp.assert((SELECT state='Planificada' FROM vega.dispatch_route WHERE company_id='guard-b' AND id='route'),'Route altered another company');
SELECT pg_temp.expect_error($q$DELETE FROM vega.dispatch_stop WHERE company_id='guard-a'$q$,'dispatch_history_immutable');

UPDATE vega.cash_session SET closed_at='now' WHERE company_id='guard-a';
SELECT pg_temp.expect_error($q$UPDATE vega.cash_session SET opening_cents=0 WHERE company_id='guard-a'$q$,'cash_immutable');
SELECT pg_temp.assert((SELECT closed_at IS NULL FROM vega.cash_session WHERE company_id='guard-b'),'Closing A closed B');
ROLLBACK;
SELECT 'PASS: company-scoped cash, payments, purchases, refunds, stock, rollback and immutability' AS result;
