import { Module } from "@nestjs/common"

import { ScopeModule } from "@/common/scope/scope.module"
import { StorageModule } from "@/common/storage/storage.module"

import { FormSubmissionService } from "./form-submissions.service"
import { FORM_SUBMISSIONS, FORM_UPLOADS } from "./form-submissions.token"
import { FormUploadService } from "./form-uploads.service"
import { FormsController } from "./forms.controller"
import { FormsService } from "./forms.service"
import { PendingUploadsCleanupService } from "./pending-uploads-cleanup.service"

/**
 * FRM-1: Form Templates (the questionnaire a client answers for a Service).
 * FRM-2: answers and file answers, checked against the active version.
 * FRM-2b: pending uploads, confirmed when saved, and the daily cleanup.
 */
@Module({
	imports: [ScopeModule, StorageModule],
	controllers: [FormsController],
	providers: [
		FormsService,
		FormUploadService,
		FormSubmissionService,
		PendingUploadsCleanupService,
		{ provide: FORM_SUBMISSIONS, useExisting: FormSubmissionService },
		// BKG-6: the expedite request's travel document.
		{ provide: FORM_UPLOADS, useExisting: FormUploadService },
	],
	// FRM-2: the booking module reads questionnaires and checks answers through these.
	exports: [FormsService, FormUploadService, FormSubmissionService, FORM_SUBMISSIONS, FORM_UPLOADS],
})
export class FormsModule {}
