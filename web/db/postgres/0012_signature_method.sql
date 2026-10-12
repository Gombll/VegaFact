-- How the receiver's signature was obtained. Evidence rows are immutable (evidence_no_update),
-- so existing rows keep '' and are read as an attached image when they have a signature.
ALTER TABLE vega.delivery_evidence
  ADD COLUMN signature_method text NOT NULL DEFAULT '',
  ADD CONSTRAINT delivery_evidence_signature_method CHECK (
    (signature_key IS NULL AND signature_method = '')
    OR (signature_key IS NOT NULL AND signature_method IN ('', 'Trazada en pantalla', 'Imagen adjunta'))
  );
