import { Global, Module } from "@nestjs/common"

import { ExportModule } from "@/common/export/export.module"
import { StorageModule } from "@/common/storage/storage.module"

import { ArchiveRetrievalController } from "./archive-retrieval.controller"
import { ArchiveRetrievalService } from "./archive-retrieval.service"
import { AuditArchiveService } from "./audit-archive.service"

/**
 * OPS-4: archived audit entries stay searchable. Global so the audit log
 * route can read them. RON-244: archived notifications and payment events
 * can be searched and exported too.
 */
@Global()
@Module({
	imports: [StorageModule, ExportModule],
	controllers: [ArchiveRetrievalController],
	providers: [AuditArchiveService, ArchiveRetrievalService],
	exports: [AuditArchiveService],
})
export class ArchiveModule {}
