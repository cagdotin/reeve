CREATE TABLE `imported_rows` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`transaction_id` text NOT NULL,
	`account_id` text NOT NULL,
	`date` integer NOT NULL,
	`amount` integer NOT NULL,
	`payee` text,
	`notes` text,
	`imported_id` text,
	CONSTRAINT `fk_imported_rows_transaction_id_transactions_id_fk` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_imported_rows_account_id_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `imported_rows_transaction` ON `imported_rows` (`transaction_id`);--> statement-breakpoint
CREATE INDEX `imported_rows_account` ON `imported_rows` (`account_id`);