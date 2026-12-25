CREATE TABLE `aiInvestigations` (
	`id` varchar(40) NOT NULL,
	`issueId` varchar(40) NOT NULL,
	`projectId` int NOT NULL,
	`status` enum('completed','failed','running') NOT NULL DEFAULT 'running',
	`likelyRootCause` text NOT NULL,
	`confidence` int NOT NULL,
	`reasoning` text NOT NULL,
	`evidenceUsedJson` text NOT NULL,
	`alternativeHypothesesJson` text NOT NULL,
	`recommendedActionsJson` text NOT NULL,
	`additionalDataNeededJson` text NOT NULL,
	`limitationsJson` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `aiInvestigations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `spans` (
	`id` varchar(64) NOT NULL,
	`traceId` varchar(64) NOT NULL,
	`projectId` int NOT NULL,
	`parentSpanId` varchar(64),
	`serviceName` varchar(120) NOT NULL,
	`name` varchar(180) NOT NULL,
	`kind` enum('application','database','external','cache') NOT NULL DEFAULT 'application',
	`startOffsetMs` int NOT NULL DEFAULT 0,
	`durationMs` int NOT NULL,
	`statusCode` int NOT NULL DEFAULT 200,
	`attributesJson` text NOT NULL,
	`capturedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `spans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `traces` (
	`id` varchar(64) NOT NULL,
	`projectId` int NOT NULL,
	`environment` varchar(32) NOT NULL DEFAULT 'production',
	`serviceName` varchar(120) NOT NULL,
	`operationName` varchar(180) NOT NULL,
	`endpoint` varchar(180) NOT NULL,
	`durationMs` int NOT NULL,
	`statusCode` int NOT NULL DEFAULT 200,
	`spanCount` int NOT NULL DEFAULT 0,
	`capturedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `traces_id` PRIMARY KEY(`id`)
);
