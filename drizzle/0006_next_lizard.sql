ALTER TABLE `verificationRuns` ADD `baselineP50` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `baselineP99` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `afterP50` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `afterP99` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `baselineErrorRateBps` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `afterErrorRateBps` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `baselineRps` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `afterRps` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `baselineSamples` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD `afterSamples` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_api_key_prefix_unique` UNIQUE(`apiKeyPrefix`);--> statement-breakpoint
ALTER TABLE `aiInvestigations` ADD CONSTRAINT `ai_investigations_issue_fk` FOREIGN KEY (`issueId`) REFERENCES `issues`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `aiInvestigations` ADD CONSTRAINT `ai_investigations_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD CONSTRAINT `alert_deliveries_rule_fk` FOREIGN KEY (`alertRuleId`) REFERENCES `alertRules`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `alertDeliveries` ADD CONSTRAINT `alert_deliveries_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `alertRules` ADD CONSTRAINT `alert_rules_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `issues` ADD CONSTRAINT `issues_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recommendations` ADD CONSTRAINT `recommendations_issue_fk` FOREIGN KEY (`issueId`) REFERENCES `issues`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recommendations` ADD CONSTRAINT `recommendations_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `spans` ADD CONSTRAINT `spans_trace_fk` FOREIGN KEY (`traceId`) REFERENCES `traces`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `spans` ADD CONSTRAINT `spans_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telemetrySnapshots` ADD CONSTRAINT `telemetry_snapshots_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `traces` ADD CONSTRAINT `traces_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `verificationRuns` ADD CONSTRAINT `verification_runs_project_fk` FOREIGN KEY (`projectId`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ai_investigations_project_issue_created_idx` ON `aiInvestigations` (`projectId`,`issueId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `alert_deliveries_project_rule_created_idx` ON `alertDeliveries` (`projectId`,`alertRuleId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `alert_rules_project_type_enabled_idx` ON `alertRules` (`projectId`,`ruleType`,`enabled`);--> statement-breakpoint
CREATE INDEX `issues_project_type_endpoint_created_idx` ON `issues` (`projectId`,`type`,`endpoint`,`createdAt`);--> statement-breakpoint
CREATE INDEX `spans_project_trace_kind_captured_idx` ON `spans` (`projectId`,`traceId`,`kind`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `traces_project_endpoint_captured_idx` ON `traces` (`projectId`,`endpoint`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `verification_project_endpoint_created_idx` ON `verificationRuns` (`projectId`,`endpoint`,`createdAt`);