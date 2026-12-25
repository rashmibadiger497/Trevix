CREATE INDEX `ai_investigations_issue_created_idx` ON `aiInvestigations` (`issueId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `alert_deliveries_project_created_idx` ON `alertDeliveries` (`projectId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `alert_deliveries_status_channel_idx` ON `alertDeliveries` (`status`,`channel`,`createdAt`);--> statement-breakpoint
CREATE INDEX `alert_rules_project_updated_idx` ON `alertRules` (`projectId`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `issues_project_created_idx` ON `issues` (`projectId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `issues_project_endpoint_created_idx` ON `issues` (`projectId`,`endpoint`,`createdAt`);--> statement-breakpoint
CREATE INDEX `projects_project_updated_at_idx` ON `projects` (`updatedAt`);--> statement-breakpoint
CREATE INDEX `recommendations_project_created_idx` ON `recommendations` (`projectId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `spans_trace_start_idx` ON `spans` (`traceId`,`startOffsetMs`);--> statement-breakpoint
CREATE INDEX `spans_project_captured_idx` ON `spans` (`projectId`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `telemetry_snapshots_project_captured_idx` ON `telemetrySnapshots` (`projectId`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `traces_project_captured_idx` ON `traces` (`projectId`,`capturedAt`);--> statement-breakpoint
CREATE INDEX `verification_project_created_idx` ON `verificationRuns` (`projectId`,`createdAt`);