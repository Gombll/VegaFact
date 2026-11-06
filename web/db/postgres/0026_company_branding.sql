-- What each company prints on its documents: brand colour, contact data, payment accounts,
-- quotation terms, a free note and the logo (stored as a file; the row keeps its key).
ALTER TABLE vega.company_settings
 ADD COLUMN brand_color text NOT NULL DEFAULT '#1f3a5f' CHECK (brand_color ~ '^#[0-9a-f]{6}$'),
 ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 60),
 ADD COLUMN email text NOT NULL DEFAULT '' CHECK (length(email) <= 254),
 ADD COLUMN website text NOT NULL DEFAULT '' CHECK (length(website) <= 200),
 ADD COLUMN bank_accounts text NOT NULL DEFAULT '' CHECK (length(bank_accounts) <= 600),
 ADD COLUMN quote_validity_days integer NOT NULL DEFAULT 15 CHECK (quote_validity_days BETWEEN 1 AND 365),
 ADD COLUMN quote_terms text NOT NULL DEFAULT '' CHECK (length(quote_terms) <= 1000),
 ADD COLUMN document_note text NOT NULL DEFAULT '' CHECK (length(document_note) <= 500),
 ADD COLUMN logo_key text CHECK (logo_key ~ '^branding/logo-[0-9a-f-]{36}\.(png|jpg)$'),
 ADD COLUMN logo_type text CHECK (logo_type IN ('image/png','image/jpeg')),
 ADD CONSTRAINT company_logo_complete CHECK ((logo_key IS NULL) = (logo_type IS NULL));
