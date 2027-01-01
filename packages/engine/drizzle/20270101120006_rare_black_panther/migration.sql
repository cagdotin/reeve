ALTER TABLE `receipt_photos` ADD `upload_sha256` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `receipt_photos` SET `upload_sha256` = `sha256`;--> statement-breakpoint
-- Undoing a deletion from before this column puts the row back without it, so that step fills it in.
UPDATE `undo_log` SET `statement` = `statement` || '; UPDATE "receipt_photos" SET "upload_sha256" = "sha256" WHERE "upload_sha256" = '''''
WHERE `statement` LIKE 'INSERT INTO "receipt_photos" %';
