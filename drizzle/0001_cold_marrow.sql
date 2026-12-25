CREATE TABLE `issues` (
	`id` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`type` varchar(80) NOT NULL,
	`severity` enum('critical','high','medium','low') NOT NULL,
	`status` enum('open','investigating','investigated','resolved','ignored') NOT NULL DEFAULT 'open',
	`endpoint` varchar(180) NOT NULL,
	`title` varchar(240) NOT NULL,
	`ageLabel` varchar(80) NOT NULL,
	`impact` varchar(80) NOT NULL,
	`evidence` varchar(180) NOT NULL,
	`owner` varchar(120) NOT NULL,
	`summary` text NOT NULL,
	`rootCause` text NOT NULL,
	`confidence` int NOT NULL DEFAULT 80,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `issues_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`slug` varchar(120) NOT NULL,
	`framework` varchar(120) NOT NULL,
	`environment` varchar(32) NOT NULL DEFAULT 'production',
	`requestCount` int NOT NULL DEFAULT 0,
	`status` enum('healthy','attention') NOT NULL DEFAULT 'healthy',
	`apiKeyPrefix` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `projects_id` PRIMARY KEY(`id`),
	CONSTRAINT `projects_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `recommendations` (
	`id` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`issueId` varchar(40) NOT NULL,
	`issueType` varchar(80) NOT NULL,
	`title` varchar(240) NOT NULL,
	`detail` text NOT NULL,
	`impact` varchar(40) NOT NULL,
	`effort` varchar(80) NOT NULL,
	`risk` varchar(40) NOT NULL,
	`status` enum('recommended','applied','ignored','needs investigation') NOT NULL DEFAULT 'recommended',
	`verification` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recommendations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `telemetrySnapshots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`projectId` int NOT NULL,
	`environment` varchar(32) NOT NULL DEFAULT 'production',
	`requests` int NOT NULL,
	`rps` int NOT NULL,
	`averageLatency` int NOT NULL,
	`p50` int NOT NULL,
	`p95` int NOT NULL,
	`p99` int NOT NULL,
	`errorRateBps` int NOT NULL,
	`successRateBps` int NOT NULL,
	`databaseTime` int NOT NULL,
	`externalTime` int NOT NULL,
	`cpu` int NOT NULL,
	`memory` int NOT NULL,
	`capturedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telemetrySnapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `verificationRuns` (
	`id` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`endpoint` varchar(180) NOT NULL,
	`createdLabel` varchar(80) NOT NULL,
	`status` enum('Improved','Unchanged','Regression') NOT NULL,
	`baselineP95` int NOT NULL,
	`afterP95` int NOT NULL,
	`delta` varchar(40) NOT NULL,
	`script` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `verificationRuns_id` PRIMARY KEY(`id`)
);
