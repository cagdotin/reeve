CREATE TABLE `left_out_lines` (
	`account_id` text NOT NULL,
	`line` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	CONSTRAINT `left_out_lines_pk` PRIMARY KEY(`account_id`, `line`),
	CONSTRAINT `fk_left_out_lines_account_id_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
);
