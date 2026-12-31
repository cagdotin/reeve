-- A report widget owns its settings: it takes a copy of the report it linked, and the name it
-- showed as its title. The undo history's reverse SQL names the column this drops, so it goes.
DELETE FROM undo_log;--> statement-breakpoint
ALTER TABLE `widgets` ADD `definition` text;--> statement-breakpoint
UPDATE `widgets` SET
  `definition` = (SELECT r.`definition` FROM `custom_reports` r WHERE r.`id` = `widgets`.`report_id`),
  `config` = CASE
    WHEN json_valid(`config`) AND (json_type(`config`, '$.title') = 'null' OR json_extract(`config`, '$.title') = '')
    THEN json_set(`config`, '$.title', (SELECT r.`name` FROM `custom_reports` r WHERE r.`id` = `widgets`.`report_id`))
    ELSE `config`
  END
WHERE `report_id` IS NOT NULL;--> statement-breakpoint
-- Adding a widget used to save a report under its type's name, or an old widget's title, and
-- "(2)" after a name in use. Nobody named those, and the widgets now hold what they said.
CREATE TABLE `__saved_by_widgets` AS
  SELECT DISTINCT made.`id`
  FROM (
    SELECT r.`id`, r.`name`, json_extract(r.`definition`, '$.type') AS `type`, old.`value` AS `title`
    FROM `custom_reports` r
    JOIN `widgets` w ON w.`report_id` = r.`id`
    LEFT JOIN json_each(CASE WHEN json_valid(w.`meta`) THEN w.`meta` END) old ON old.`key` = 'name'
    WHERE json_valid(r.`definition`)
  ) made
  JOIN (
    SELECT 'net-worth' AS `type`, 'Net Worth' AS `name`
    UNION ALL SELECT 'cash-flow', 'Cash Flow'
    UNION ALL SELECT 'spending', 'Monthly Spending'
    UNION ALL SELECT 'spending', 'Spending'
    UNION ALL SELECT 'summary', 'Summary'
    UNION ALL SELECT 'calendar', 'Calendar'
    UNION ALL SELECT 'crossover', 'Crossover Point'
    UNION ALL SELECT 'budget-analysis', 'Budget Analysis'
    UNION ALL SELECT 'sankey', 'Sankey'
    UNION ALL SELECT 'age-of-money', 'Age of Money'
    UNION ALL SELECT 'balance-forecast', 'Balance Forecast'
    UNION ALL SELECT 'formula', 'Formula'
    UNION ALL SELECT 'monte-carlo', 'Monte Carlo Analysis'
  ) usual ON usual.`type` = made.`type`
  WHERE made.`name` IN (usual.`name`, made.`title`)
    OR (substr(made.`name`, 1, length(usual.`name`) + 2) = usual.`name` || ' ('
      AND ltrim(substr(made.`name`, length(usual.`name`) + 3), '0123456789') = ')')
    OR (substr(made.`name`, 1, length(made.`title`) + 2) = made.`title` || ' ('
      AND ltrim(substr(made.`name`, length(made.`title`) + 3), '0123456789') = ')');--> statement-breakpoint
DROP INDEX `widgets_report`;--> statement-breakpoint
ALTER TABLE `widgets` DROP COLUMN `report_id`;--> statement-breakpoint
DELETE FROM `custom_reports` WHERE `id` IN (SELECT `id` FROM `__saved_by_widgets`);--> statement-breakpoint
DROP TABLE `__saved_by_widgets`;
