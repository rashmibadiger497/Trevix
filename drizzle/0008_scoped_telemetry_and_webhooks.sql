ALTER TABLE `issues` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
ALTER TABLE `recommendations` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
ALTER TABLE `spans` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
ALTER TABLE `traces` ADD `deploymentTag` varchar(120);--> statement-breakpoint
ALTER TABLE `alertRules` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
ALTER TABLE `alertRules` ADD `active` int NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE `alertRules` MODIFY `ruleType` enum('slow_endpoint','n_plus_one','error_spike','regression','blocking_io','middleware_latency') NOT NULL;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `eventType` enum('triggered','resolved','test') NOT NULL DEFAULT 'triggered';--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `attemptCount` int NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `responseStatus` int;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `responseMs` int;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `webhookId` varchar(40);--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD `environment` varchar(32) NOT NULL DEFAULT 'production';--> statement-breakpoint
CREATE TABLE `projectApiKeys` (
  `id` varchar(40) NOT NULL,
  `projectId` int NOT NULL,
  `environment` varchar(32) NOT NULL,
  `name` varchar(120) NOT NULL,
  `keyPrefix` varchar(48) NOT NULL,
  `keyHash` varchar(64) NOT NULL,
  `version` int NOT NULL DEFAULT 1,
  `usageCount` int NOT NULL DEFAULT 0,
  `lastUsedAt` timestamp,
  `validUntil` timestamp,
  `revokedAt` timestamp,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `project_api_keys_pk` PRIMARY KEY(`id`),
  CONSTRAINT `project_api_keys_hash_unique` UNIQUE(`keyHash`),
  CONSTRAINT `project_api_keys_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);--> statement-breakpoint
CREATE INDEX `project_api_keys_project_env_idx` ON `projectApiKeys` (`projectId`,`environment`,`createdAt`);--> statement-breakpoint
INSERT INTO `projectApiKeys` (`id`,`projectId`,`environment`,`name`,`keyPrefix`,`keyHash`,`version`,`createdAt`)
SELECT CONCAT('legacy-', `id`), `id`, `environment`, 'Legacy project key', `apiKeyPrefix`, `apiKeyHash`, `apiKeyVersion`, `apiKeyLastRotatedAt` FROM `projects` WHERE `apiKeyRevokedAt` IS NULL;--> statement-breakpoint
CREATE TABLE `projectWebhooks` (
  `id` varchar(40) NOT NULL,
  `projectId` int NOT NULL,
  `environment` varchar(32) NOT NULL,
  `name` varchar(120) NOT NULL,
  `url` varchar(2048) NOT NULL,
  `signingKeyHash` varchar(64) NOT NULL,
  `enabled` int NOT NULL DEFAULT 1,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `project_webhooks_pk` PRIMARY KEY(`id`),
  CONSTRAINT `project_webhooks_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);--> statement-breakpoint
CREATE INDEX `project_webhooks_project_env_idx` ON `projectWebhooks` (`projectId`,`environment`,`enabled`);--> statement-breakpoint
CREATE TABLE `retentionPolicies` (
  `id` varchar(40) NOT NULL,
  `projectId` int NOT NULL,
  `environment` varchar(32) NOT NULL,
  `tracesDays` int NOT NULL,
  `metricsDays` int NOT NULL,
  `logsDays` int NOT NULL,
  `updatedAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `retention_policies_pk` PRIMARY KEY(`id`),
  CONSTRAINT `retention_project_environment_unique` UNIQUE(`projectId`,`environment`),
  CONSTRAINT `retention_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);--> statement-breakpoint
CREATE TABLE `telemetryLogs` (
  `id` varchar(64) NOT NULL,
  `projectId` int NOT NULL,
  `environment` varchar(32) NOT NULL,
  `timestamp` timestamp NOT NULL,
  `severity` varchar(32) NOT NULL DEFAULT 'INFO',
  `body` text NOT NULL,
  `traceId` varchar(64),
  `spanId` varchar(32),
  `attributesJson` text NOT NULL,
  `capturedAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `telemetry_logs_pk` PRIMARY KEY(`id`),
  CONSTRAINT `telemetry_logs_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);--> statement-breakpoint
CREATE INDEX `telemetry_logs_project_env_captured_idx` ON `telemetryLogs` (`projectId`,`environment`,`capturedAt`);
--> statement-breakpoint
CREATE TABLE `telemetryMetrics` (
  `id` varchar(64) NOT NULL,
  `projectId` int NOT NULL,
  `environment` varchar(32) NOT NULL,
  `metricName` varchar(180) NOT NULL,
  `value` double NOT NULL,
  `timestamp` timestamp NOT NULL,
  `traceId` varchar(64),
  `spanId` varchar(32),
  `attributesJson` text NOT NULL,
  `capturedAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `telemetry_metrics_pk` PRIMARY KEY(`id`),
  CONSTRAINT `telemetry_metrics_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);--> statement-breakpoint
CREATE INDEX `telemetry_metrics_project_env_captured_idx` ON `telemetryMetrics` (`projectId`,`environment`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `telemetry_metrics_project_metric_captured_idx` ON `telemetryMetrics` (`projectId`,`metricName`,`capturedAt`);
--> statement-breakpoint
CREATE INDEX `telemetry_metrics_project_trace_idx` ON `telemetryMetrics` (`projectId`,`environment`,`traceId`);
