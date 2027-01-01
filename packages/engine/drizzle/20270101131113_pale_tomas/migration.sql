ALTER TABLE `receipts` ADD `printed_store` text;--> statement-breakpoint
UPDATE `receipts` SET `printed_store` = (SELECT `name` FROM `payees` WHERE `id` = `receipts`.`payee_id`);--> statement-breakpoint
-- Undoing a step from before this column brings back a store or its name without it, so that step fills it in.
UPDATE `undo_log` SET `statement` = `statement` || '; UPDATE "receipts" SET "printed_store" = (SELECT "name" FROM "payees" WHERE "id" = "receipts"."payee_id") WHERE "printed_store" IS NOT (SELECT "name" FROM "payees" WHERE "id" = "receipts"."payee_id")'
WHERE `statement` LIKE 'INSERT INTO "receipts" %' OR `statement` LIKE 'UPDATE "receipts" %' OR `statement` LIKE 'UPDATE "payees" %';
