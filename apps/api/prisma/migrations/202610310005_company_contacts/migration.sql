ALTER TABLE "Developer" ADD COLUMN "phone" VARCHAR(16), ADD COLUMN "whatsapp" VARCHAR(16);
ALTER TABLE "Developer" ADD CONSTRAINT "Developer_phone_format" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$'), ADD CONSTRAINT "Developer_whatsapp_format" CHECK ("whatsapp" IS NULL OR "whatsapp" ~ '^\+[1-9][0-9]{7,14}$');
