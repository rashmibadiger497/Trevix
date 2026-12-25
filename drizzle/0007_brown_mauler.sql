ALTER TABLE `projects` ADD `apiKeyHash` varchar(64) NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE `projects` ADD `apiKeyVersion` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `apiKeyLastRotatedAt` timestamp DEFAULT (now()) NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `apiKeyRevokedAt` timestamp;--> statement-breakpoint
UPDATE `projects` SET `apiKeyHash` = SHA2(`apiKeyPrefix`, 256);--> statement-breakpoint
ALTER TABLE `projects` ALTER COLUMN `apiKeyHash` DROP DEFAULT;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_api_key_hash_unique` UNIQUE(`apiKeyHash`);