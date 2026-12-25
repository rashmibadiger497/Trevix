CREATE TABLE `alertRules` (
	`id` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`ruleType` enum('slow_endpoint','n_plus_one','error_spike','regression') NOT NULL,
	`threshold` int NOT NULL,
	`windowMinutes` int NOT NULL DEFAULT 5,
	`severity` enum('critical','high','medium','low') NOT NULL DEFAULT 'high',
	`enabled` int NOT NULL DEFAULT 1,
	`notifyChannels` varchar(180) NOT NULL DEFAULT 'in-app',
	`lastTriggeredAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `alertRules_id` PRIMARY KEY(`id`)
);
