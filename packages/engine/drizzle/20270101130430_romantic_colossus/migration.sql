CREATE TABLE `receipt_refusals` (
	`receipt_id` text NOT NULL,
	`transaction_id` text NOT NULL,
	CONSTRAINT `receipt_refusals_pk` PRIMARY KEY(`receipt_id`, `transaction_id`),
	CONSTRAINT `fk_receipt_refusals_receipt_id_receipts_id_fk` FOREIGN KEY (`receipt_id`) REFERENCES `receipts`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_receipt_refusals_transaction_id_transactions_id_fk` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `receipts` ADD `auto_applied_split` text;--> statement-breakpoint
CREATE INDEX `receipt_refusals_transaction` ON `receipt_refusals` (`transaction_id`);