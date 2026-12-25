CREATE TABLE `alertDeliveries` (
	`id` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`alertRuleId` varchar(40) NOT NULL,
	`channel` varchar(40) NOT NULL,
	`status` enum('queued','sent','failed') NOT NULL DEFAULT 'queued',
	`payloadJson` text NOT NULL,
	`errorMessage` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`deliveredAt` timestamp,
	CONSTRAINT `alertDeliveries_id` PRIMARY KEY(`id`)
);
