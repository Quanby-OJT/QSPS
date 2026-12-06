/**
 * Central contract registry
 * Re-exports version routers
 */

// V1 contracts (routers)
export { v1Contract } from "./modules/v1/v1.contract.js"
export type { V1Contract } from "./modules/v1/v1.contract.js"

// Service catalog contracts + schemas
export { servicesContract } from "./modules/v1/services/services.contract.js"
export {
	ServiceCategorySchema,
	ServiceSchema,
	CreateServiceSchema,
	ServiceIdParamSchema,
	UpdateServiceRequestSchema,
	SetServiceActiveRequestSchema,
} from "./modules/v1/services/services.schema.js"
export type {
	ServiceCategory,
	Service,
	CreateServiceInput,
	UpdateServiceRequest,
} from "./modules/v1/services/services.schema.js"

// Booking contracts + schemas (BKG-1, BKG-3, BKG-4: several services in one checkout & My Transactions)
export { bookingsContract, createBookingErrors } from "./modules/v1/bookings/bookings.contract.js"
export {
	ACTIVE_BOOKING_EXISTS,
	ACTIVE_BOOKING_REASONS,
	ActiveBookingReasonSchema,
	ActiveBookingErrorDataSchema,
	BOOKING_STATUSES,
	CLIENT_BOOKING_STATUSES,
	BOOKING_KINDS,
	BOOKING_ITEM_STATUSES,
	MAX_BOOKING_ITEMS,
	REFERENCE_NUMBER_PATTERN,
	LEGACY_REFERENCE_NUMBER_PATTERN,
	isBookingReference,
	BookingStatusSchema,
	ClientBookingStatusSchema,
	BookingKindSchema,
	BookingItemStatusSchema,
	ReferenceNumberSchema,
	BookingItemSchema,
	BookingSchema,
	BookingSummarySchema,
	MyBookingsResponseSchema,
	BookingPaymentDetailSchema,
	BookingReceiptDetailSchema,
	BookingIssuedDocumentSchema,
	BookingDetailSchema,
	BookingRefundDetailSchema,
	BookingClientCancelRefundSchema,
	CancelAndRequestRefundSchema,
	CreateBookingItemSchema,
	CreateBookingSchema,
} from "./modules/v1/bookings/bookings.schema.js"
export type {
	BookingStatus,
	ClientBookingStatus,
	BookingKind,
	BookingItemStatus,
	BookingItem,
	Booking,
	BookingSummary,
	MyBookingsResponse,
	BookingPaymentDetail,
	BookingReceiptDetail,
	BookingIssuedDocument,
	BookingDetail,
	BookingRefundDetail,
	BookingClientCancelRefund,
	CancelAndRequestRefundInput,
	CreateBookingItemInput,
	CreateBookingInput,
	ActiveBookingReason,
	ActiveBookingErrorData,
} from "./modules/v1/bookings/bookings.schema.js"

// Form Template contracts + schemas (FRM-1)
export { formsContract } from "./modules/v1/forms/forms.contract.js"
export {
	FORM_FIELD_TYPES,
	FormFieldTypeSchema,
	CHOICE_FIELD_TYPES,
	FORM_TEMPLATE_STATUSES,
	FormTemplateStatusSchema,
	MAX_FORM_FIELDS,
	MAX_FIELD_OPTIONS,
	FormFieldInputSchema,
	FormFieldsInputSchema,
	FormFieldSchema,
	FormTemplateSummarySchema,
	FormTemplateSchema,
	FormServiceSummarySchema,
	FormServiceIdParamSchema,
	FormTemplateIdParamSchema,
	SaveFormFieldsSchema,
	SetFormTemplateActiveSchema,
	DeleteFormTemplateResultSchema,
} from "./modules/v1/forms/forms.schema.js"
export type {
	FormFieldType,
	FormTemplateStatus,
	FormFieldInput,
	FormField,
	FormTemplateSummary,
	FormTemplate,
	FormServiceSummary,
	SaveFormFieldsInput,
	SetFormTemplateActiveInput,
} from "./modules/v1/forms/forms.schema.js"

// Payment contracts + schemas
export {
	paymentChannelsContract,
	paymentsContract,
} from "./modules/v1/payments/payments.contract.js"
export {
	PAYMENT_STATUSES,
	PaymentStatusSchema,
	PaymentCodeSchema,
	CreatePaymentSchema,
	PaymentCheckoutSchema,
	PaymentIdParamSchema,
	PaymentStatusResponseSchema,
	ReceiptTokenSchema,
	ReceiptTokenParamSchema,
	ReceiptVerificationSchema,
	MAX_CONVENIENCE_FEE_CENTAVOS,
	PaymentChannelSchema,
	PaymentChannelSettingsSchema,
	UpdatePaymentChannelSchema,
	CheckoutChannelsParamSchema,
	CheckoutChannelSchema,
	CheckoutChannelsSchema,
} from "./modules/v1/payments/payments.schema.js"
export type {
	PaymentStatus,
	CreatePaymentInput,
	PaymentCheckout,
	PaymentStatusResponse,
	ReceiptVerification,
	PaymentChannel,
	PaymentChannelSettings,
	UpdatePaymentChannelInput,
	CheckoutChannel,
	CheckoutChannels,
} from "./modules/v1/payments/payments.schema.js"

// Payment exceptions contracts + schemas (PAY-6)
export { paymentExceptionsContract } from "./modules/v1/payments/payment-exceptions.contract.js"
export {
	PAYMENT_REVIEW_REASONS,
	PaymentReviewReasonSchema,
	PAYMENT_REVIEW_RESOLUTIONS,
	PaymentReviewResolutionSchema,
	PaymentExceptionSchema,
	PaymentExceptionListSchema,
	ResolvePaymentReviewSchema,
	ResolvePaymentReviewResultSchema,
} from "./modules/v1/payments/payment-exceptions.schema.js"
export type {
	PaymentReviewReason,
	PaymentReviewResolution,
	PaymentException,
	PaymentExceptionList,
	ResolvePaymentReviewInput,
	ResolvePaymentReviewResult,
} from "./modules/v1/payments/payment-exceptions.schema.js"

// Collection report contracts + schemas (PAY-10)
export {
	myCollectionsContract,
	collectionReportsContract,
} from "./modules/v1/payments/collection-reports.contract.js"
export {
	COLLECTION_REPORT_STATUSES,
	CollectionReportStatusSchema,
	CollectionDateSchema,
	CollectionTotalsSchema,
	OpenCollectionDaySchema,
	OpenCollectionDayListSchema,
	CollectionReportSummarySchema,
	CollectionReceiptSchema,
	DepositSchema,
	CollectionReportDetailSchema,
	CollectionReportListSchema,
	CollectionOverviewSchema,
	CloseCollectionDaySchema,
	UploadDepositSlipSchema,
	DEPOSIT_SLIP_KEY_PATTERN,
	DepositSlipUploadSchema,
	RecordDepositSchema,
	CollectionReportIdSchema,
	ListCollectionReportsSchema,
	CollectionReportExportSchema,
} from "./modules/v1/payments/collection-reports.schema.js"
export type {
	CollectionReportStatus,
	CollectionTotals,
	OpenCollectionDay,
	OpenCollectionDayList,
	CollectionReportSummary,
	CollectionReceipt,
	Deposit,
	CollectionReportDetail,
	CollectionReportList,
	CollectionOverview,
	CloseCollectionDayInput,
	DepositSlipUpload,
	RecordDepositInput,
	ListCollectionReportsInput,
	CollectionReportExportInput,
} from "./modules/v1/payments/collection-reports.schema.js"

// Kiosk contracts + schemas (PAY-9)
export { kioskContract, kioskDevicesContract } from "./modules/v1/payments/kiosks.contract.js"
export {
	KioskTokenSchema,
	KioskBirthDateSchema,
	KioskBookingProofSchema,
	KioskDeviceInputSchema,
	KioskDeviceSchema,
	KioskBookingSchema,
	KioskPayInputSchema,
	KioskCheckoutSchema,
	KioskPaymentStatusInputSchema,
	KioskPaymentStatusSchema,
	KioskDeviceRowSchema,
	KioskDeviceListSchema,
	RegisterKioskSchema,
	RegisteredKioskSchema,
	KioskIdParamSchema,
} from "./modules/v1/payments/kiosks.schema.js"
export type {
	KioskBookingProof,
	KioskDeviceInput,
	KioskDevice,
	KioskBooking,
	KioskPayInput,
	KioskCheckout,
	KioskPaymentStatusInput,
	KioskPaymentStatus,
	KioskDeviceRow,
	KioskDeviceList,
	RegisterKioskInput,
	RegisteredKiosk,
} from "./modules/v1/payments/kiosks.schema.js"

// Refund and forfeiture request contracts + schemas (PAY-7)
export { refundRequestsContract } from "./modules/v1/payments/refund-requests.contract.js"
export {
	REFUND_REQUEST_KINDS,
	RefundRequestKindSchema,
	REFUND_REQUEST_STATUSES,
	RefundRequestStatusSchema,
	RefundRequestSchema,
	RefundRequestListSchema,
	ListRefundRequestsSchema,
	FileRefundRequestSchema,
	DecideRefundRequestSchema,
	SettleRefundRequestSchema,
	RefundRequestActionResultSchema,
} from "./modules/v1/payments/refund-requests.schema.js"
export type {
	RefundRequestKind,
	RefundRequestStatus,
	RefundRequest,
	RefundRequestList,
	ListRefundRequestsInput,
	FileRefundRequestInput,
	DecideRefundRequestInput,
	SettleRefundRequestInput,
	RefundRequestActionResult,
} from "./modules/v1/payments/refund-requests.schema.js"

// Cashier contracts + schemas (PAY-4)
export { cashierContract } from "./modules/v1/payments/cashier.contract.js"
export {
	TENDER_TYPES,
	TenderTypeSchema,
	MAX_AMOUNT_RECEIVED_CENTAVOS,
	CashierSearchSchema,
	isReferenceNumber,
	CashierBookingIdParamSchema,
	CashierBookingItemSchema,
	CashierBookingSchema,
	CashierSearchResultSchema,
	CashierOfflineQueueEntrySchema,
	CashierOfflineQueueSchema,
	CashierSessionSchema,
	CashierSessionStateSchema,
	CashierSessionSummarySchema,
	CollectOnsiteSchema,
	CollectOnsiteResultSchema,
	OfflineOnsitePaymentResultSchema,
} from "./modules/v1/payments/cashier.schema.js"
export type {
	TenderType,
	CashierSearchInput,
	CashierBookingItem,
	CashierBooking,
	CashierSearchResult,
	CashierOfflineQueueEntry,
	CashierOfflineQueue,
	CashierSession,
	CashierSessionState,
	CashierSessionSummary,
	CollectOnsiteInput,
	CollectOnsiteResult,
	OfflineOnsitePaymentResult,
} from "./modules/v1/payments/cashier.schema.js"

// Walk-in contracts + schemas (PRC-2)
export { walkInContract } from "./modules/v1/bookings/walk-in.contract.js"
export {
	MIN_WALK_IN_LOOKUP_LENGTH,
	MAX_WALK_IN_LOOKUP_RESULTS,
	WalkInClientLookupSchema,
	WalkInClientSchema,
	CreateWalkInClientSchema,
	AddWalkInClientEmailSchema,
	WalkInSlotsRequestSchema,
	WalkInSlotSchema,
	WalkInSlotsSchema,
	CreateWalkInBookingSchema,
} from "./modules/v1/bookings/walk-in.schema.js"
export type {
	WalkInClientLookup,
	WalkInClient,
	CreateWalkInClientInput,
	AddWalkInClientEmailInput,
	WalkInSlotsRequest,
	WalkInSlot,
	WalkInSlots,
	CreateWalkInBookingInput,
} from "./modules/v1/bookings/walk-in.schema.js"

// Staff reschedule and override contracts + schemas (BKG-8)
export { staffBookingsContract } from "./modules/v1/bookings/staff-bookings.contract.js"
export {
	MIN_STAFF_REASON_LENGTH,
	MAX_STAFF_REASON_LENGTH,
	StaffBookingLookupSchema,
	StaffBookingItemSchema,
	StaffBookingSchema,
	StaffBookingIdSchema,
	StaffRescheduleSlotsRequestSchema,
	StaffSlotSchema,
	StaffRescheduleSchema,
	StaffOverrideSchema,
} from "./modules/v1/bookings/staff-bookings.schema.js"
export type {
	StaffBookingLookup,
	StaffBookingItem,
	StaffBooking,
	StaffRescheduleSlotsRequest,
	StaffSlot,
	StaffRescheduleInput,
	StaffOverrideInput,
} from "./modules/v1/bookings/staff-bookings.schema.js"

// VIP booking contracts + schemas (BKG-7)
export { vipContract } from "./modules/v1/bookings/vip.contract.js"
export {
	MIN_VIP_JUSTIFICATION_LENGTH,
	MAX_VIP_JUSTIFICATION_LENGTH,
	VipSlotsRequestSchema,
	VipSlotSchema,
	VipSlotsSchema,
	VipLocationOptionSchema,
	VipOptionsSchema,
	CreateVipBookingSchema,
} from "./modules/v1/bookings/vip.schema.js"
export type {
	VipSlotsRequest,
	VipSlot,
	VipSlots,
	VipLocationOption,
	VipOptions,
	CreateVipBookingInput,
} from "./modules/v1/bookings/vip.schema.js"

// Expedite booking contracts + schemas (BKG-6)
export { expediteContract } from "./modules/v1/bookings/expedite.contract.js"
export {
	MIN_EXPEDITE_REASON_LENGTH,
	MAX_EXPEDITE_REASON_LENGTH,
	MIN_EXPEDITE_REJECTION_LENGTH,
	MAX_EXPEDITE_REJECTION_LENGTH,
	EXPEDITE_QUEUE_FILTERS,
	ExpediteSettingsSchema,
	ExpediteTravelDocumentInputSchema,
	RequestExpediteSchema,
	ExpediteAssignedSlotSchema,
	ExpediteRequestSchema,
	StaffExpediteRequestSchema,
	ExpediteQueueRequestSchema,
	ExpediteBookingIdSchema,
	ExpediteSlotsRequestSchema,
	ExpediteSlotSchema,
	ApproveExpediteSchema,
	RejectExpediteSchema,
	ExpediteDatesRequestSchema,
	ExpediteDateStatusSchema,
	ExpediteDateSchema,
	ExpediteDatesSchema,
} from "./modules/v1/bookings/expedite.schema.js"
// RON-297: the one rule for which dates can be expedited.
export {
	EXPEDITE_DATE_STATUSES,
	UNAVAILABLE_EXPEDITE_DATE_STATUSES,
	EXPEDITE_DATE_STATUS_LABELS,
	classifyExpediteDate,
	daysBetweenDates,
	expediteShortNoticeCutoff,
	isSlotOpenForBooking,
} from "./modules/v1/bookings/expedite-dates.js"
export type {
	ExpediteDateStatus,
	ExpediteDateRules,
	ExpediteDateSlot,
	ExpediteDateVerdict,
} from "./modules/v1/bookings/expedite-dates.js"
export type {
	ExpediteDatesRequest,
	ExpediteDate,
	ExpediteDates,
	ExpediteSettings,
	ExpediteTravelDocumentInput,
	RequestExpediteInput,
	ExpediteAssignedSlot,
	ExpediteRequest,
	StaffExpediteRequest,
	ExpediteQueueFilter,
	ExpediteQueueRequest,
	ExpediteSlotsRequest,
	ExpediteSlot,
	ApproveExpediteInput,
	RejectExpediteInput,
} from "./modules/v1/bookings/expedite.schema.js"

// Processing contracts + schemas (PRC-1)
export { processingContract } from "./modules/v1/processing/processing.contract.js"
export {
	ASSESSMENT_OUTCOMES,
	MAX_ASSESSMENT_NOTES_LENGTH,
	MAX_CORRECTIONS,
	AssessmentOutcomeSchema,
	QueuePaymentStatusSchema,
	ProcessingQueueRequestSchema,
	QueueItemSchema,
	ProcessingQueueSchema,
	CheckInSchema,
	BookingItemIdParamSchema,
	RecordAssessmentSchema,
	AssessmentSchema,
	ProcessingItemSchema,
	CheckInResponseSchema,
	CheckInRefusedItemSchema,
	CheckInPaymentRequiredDataSchema,
	ASSESSMENT_KINDS,
	AssessmentKindSchema,
	MIN_OVERRIDE_REASON_LENGTH,
	APPROVAL_QUEUE_VIEWS,
	ApprovalQueueViewSchema,
	ApprovalQueueRequestSchema,
	SyncOperationSchema,
	SyncOperationResultSchema,
	ResolveSyncOperationSchema,
	SyncMonitorResponseSchema,
	ApprovalQueueItemSchema,
	ApprovalQueueSchema,
	APPROVAL_DECISIONS,
	ApprovalDecisionSchema,
	DecideApprovalSchema,
	OverrideItemSchema,
} from "./modules/v1/processing/processing.schema.js"
export type {
	AssessmentOutcome,
	QueuePaymentStatus,
	ProcessingQueueRequest,
	QueueItem,
	ProcessingQueue,
	CheckInInput,
	BookingItemIdParam,
	RecordAssessmentInput,
	Assessment,
	ProcessingItem,
	CheckInResponse,
	CheckInRefusedItem,
	CheckInPaymentRequiredData,
	AssessmentKind,
	ApprovalQueueView,
	ApprovalQueueRequest,
	SyncOperationInput,
	SyncOperationResult,
	ResolveSyncOperationInput,
	SyncMonitorResponse,
	ApprovalQueueItem,
	ApprovalQueue,
	ApprovalDecision,
	DecideApprovalInput,
	OverrideItemInput,
} from "./modules/v1/processing/processing.schema.js"
export {
	FORM_TEMPLATE_PURPOSES,
	FormTemplatePurposeSchema,
	MAX_SERVICE_STEPS,
	MAX_STEP_NAME_LENGTH,
	StepFieldsInputSchema,
	ServiceStepInputSchema,
	ServiceStepsParamSchema,
	SaveServiceStepsSchema,
	ServiceStepSchema,
	ServiceStepsSchema,
	StepResultSchema,
	ITEM_STEP_STATUSES,
	ItemStepStatusSchema,
	ItemStepSchema,
	RecordStepResultSchema,
} from "./modules/v1/processing/steps.schema.js"
export type {
	FormTemplatePurpose,
	ServiceStepInput,
	ServiceStepsParam,
	SaveServiceStepsInput,
	ServiceStep,
	ServiceSteps,
	StepResult,
	ItemStepStatus,
	ItemStep,
	RecordStepResultInput,
} from "./modules/v1/processing/steps.schema.js"

// Certificates contracts + schemas (CRT-1, CRT-2, CRT-3, CRT-5, CRT-6)
export { certificatesContract } from "./modules/v1/certificates/certificates.contract.js"
export {
	DOCUMENT_TYPES,
	SERVICE_DOCUMENT_TYPES,
	VACCINATION_DOCUMENT_TYPES,
	MAX_EXEMPTION_REASON_LENGTH,
	VERIFICATION_CODE_LENGTH,
	DocumentTypeSchema,
	DocumentStatusSchema,
	IcvIssueDetailsSchema,
	MedicalExemptionDetailsSchema,
	SanitaryPermitDetailsSchema,
	ShipSanitationDetailsSchema,
	HaccpDetailsSchema,
	HumanRemainsDetailsSchema,
	BiologicalCertificationDetailsSchema,
	BiologicalPermitDetailsSchema,
	MAX_SHIP_FINDINGS_LENGTH,
	IssueDocumentSchema,
	ReissueDocumentSchema,
	RevokeDocumentSchema,
	DocumentSummarySchema,
	MyDocumentsSchema,
	DocumentTokenSchema,
	DocumentTokenParamSchema,
	ManualVerificationSchema,
	LEGACY_QR_MAX_LENGTH,
	LegacyQrVerificationSchema,
	LegacyManualVerificationSchema,
	DocumentVerificationSchema,
} from "./modules/v1/certificates/certificates.schema.js"
export type {
	DocumentType,
	DocumentStatus,
	IcvIssueDetails,
	MedicalExemptionDetails,
	SanitaryPermitDetails,
	ShipSanitationDetails,
	HaccpDetails,
	HumanRemainsDetails,
	BiologicalCertificationDetails,
	BiologicalPermitDetails,
	IssueDocumentInput,
	ReissueDocumentInput,
	RevokeDocumentInput,
	DocumentSummary,
	MyDocuments,
	ManualVerificationInput,
	LegacyQrVerificationInput,
	LegacyManualVerificationInput,
	DocumentVerification,
} from "./modules/v1/certificates/certificates.schema.js"

// Seminar sessions: roster, bulk attendance and bulk issue (CRT-6)
export {
	MAX_SEMINAR_ATTENDEES_PER_REQUEST,
	SEMINAR_ATTENDANCE_OUTCOMES,
	SEMINAR_ISSUE_OUTCOMES,
	SeminarSessionsRequestSchema,
	SeminarSessionSchema,
	SeminarSessionsSchema,
	SeminarSessionParamSchema,
	SeminarAttendeeSchema,
	SeminarRosterSchema,
	SeminarAttendanceSchema,
	SeminarAttendanceResultSchema,
	SeminarIssueSchema,
	SeminarIssueResultSchema,
} from "./modules/v1/certificates/seminar.schema.js"
export type {
	SeminarSessionsRequest,
	SeminarSession,
	SeminarSessions,
	SeminarSessionParam,
	SeminarAttendee,
	SeminarRoster,
	SeminarAttendanceInput,
	SeminarAttendanceResult,
	SeminarIssueInput,
	SeminarIssueResult,
} from "./modules/v1/certificates/seminar.schema.js"

// Schedule slot contracts + schemas (SCH-1, SCH-2)
export { schedulesContract } from "./modules/v1/schedules/schedules.contract.js"
export {
	MAX_GENERATE_DAYS,
	BusinessDateSchema,
	BusinessMonthSchema,
	TimeWindowSchema,
	ScheduleSlotSchema,
	GenerateSlotsSchema,
	GenerateSlotsResponseSchema,
	ListSlotsRequestSchema,
	SlotIdParamSchema,
	UpdateSlotCapacityRequestSchema,
	SetSlotDisabledRequestSchema,
	BulkUpdateCapacityRequestSchema,
	BulkUpdateCapacityResponseSchema,
	BlockScheduleDateRequestSchema,
	BlockScheduleDateResponseSchema,
	UnblockScheduleDateRequestSchema,
	UnblockScheduleDateResponseSchema,
	DeleteSlotResponseSchema,
	SlotAvailabilitySchema,
} from "./modules/v1/schedules/schedules.schema.js"
export type {
	TimeWindow,
	ScheduleSlot,
	GenerateSlotsInput,
	GenerateSlotsResponse,
	ListSlotsRequest,
	UpdateSlotCapacityRequest,
	SetSlotDisabledRequest,
	BulkUpdateCapacityRequest,
	BulkUpdateCapacityResponse,
	BlockScheduleDateRequest,
	BlockScheduleDateResponse,
	UnblockScheduleDateRequest,
	UnblockScheduleDateResponse,
	SlotAvailability,
} from "./modules/v1/schedules/schedules.schema.js"

// RBAC catalog (shared constants, enums, types)
export * from "./modules/v1/rbac/rbac.catalog.js"

// Location management contracts + schemas
export { locationsContract } from "./modules/v1/locations/locations.contract.js"
export {
	MAX_CARD_OFFSET_MM,
	LocationSchema,
	CreateLocationSchema,
	LocationCodeParamSchema,
	UpdateLocationRequestSchema,
	SetLocationActiveRequestSchema,
	DeleteLocationResponseSchema,
} from "./modules/v1/locations/locations.schema.js"
export type {
	Location,
	CreateLocationInput,
	UpdateLocationRequest,
} from "./modules/v1/locations/locations.schema.js"

// Policy management contracts + registry + schemas (ADM-6, ADM-8)
export { policiesContract } from "./modules/v1/policies/policies.contract.js"
export {
	POLICY_AREAS,
	POLICY_AREA_LABELS,
	POLICY_DEFINITIONS,
	POLICY_KEYS,
	POLICY_TEXT_FORMATS,
	getPolicyDefinition,
	isPolicyKey,
	policyValueSchema,
	validatePolicyValue,
} from "./modules/v1/policies/policies.registry.js"
export type {
	AnyPolicyValue,
	PolicyArea,
	PolicyDefinition,
	PolicyKey,
	PolicyTextFormat,
	PolicyType,
	PolicyValidation,
	PolicyValue,
	IntegerPolicyDefinition,
	BooleanPolicyDefinition,
	TextPolicyDefinition,
} from "./modules/v1/policies/policies.registry.js"
export {
	PolicyKeySchema,
	PolicyValueSchema,
	PolicySchema,
	UpdatePolicyRequestSchema,
} from "./modules/v1/policies/policies.schema.js"
export type { Policy, UpdatePolicyRequest } from "./modules/v1/policies/policies.schema.js"

// Written policies accepted at booking (ADM-9)
export { policyDocumentsContract } from "./modules/v1/policies/policy-documents.contract.js"
export {
	MAX_POLICY_TITLE_LENGTH,
	MAX_POLICY_BODY_LENGTH,
	MAX_POLICY_SERVICES,
	POLICY_DOCUMENT_STATES,
	PolicyEffectiveDateSchema,
	PolicyDocumentKeySchema,
	PolicyDocumentStateSchema,
	PolicyDocumentSummarySchema,
	PolicyDocumentSchema,
	CreatePolicyDocumentSchema,
	UpdatePolicyDocumentSchema,
	PolicyDocumentKeyParamSchema,
	ApplicablePoliciesRequestSchema,
} from "./modules/v1/policies/policy-documents.schema.js"
export type {
	PolicyDocumentState,
	PolicyDocumentSummary,
	PolicyDocument,
	CreatePolicyDocumentInput,
	UpdatePolicyDocumentInput,
	ApplicablePoliciesRequest,
} from "./modules/v1/policies/policy-documents.schema.js"

// Help desk contacts contract + schema (ADM-8)
export { supportContract } from "./modules/v1/support/support.contract.js"
export { mobileContract } from "./modules/v1/mobile/mobile.contract.js"
export {
	MobileMinVersionSchema,
	PlatformMinVersionSchema,
} from "./modules/v1/mobile/mobile.schema.js"
export type { MobileMinVersion, PlatformMinVersion } from "./modules/v1/mobile/mobile.schema.js"
export { SupportContactsSchema } from "./modules/v1/support/support.schema.js"
export type { SupportContacts } from "./modules/v1/support/support.schema.js"

// RBAC administration contract + schemas
export { rbacContract } from "./modules/v1/rbac/rbac.contract.js"
export {
	RoleSchema,
	CreateRoleSchema,
	UpdateRoleRequestSchema,
	SetRolePermissionsRequestSchema,
	RoleIdSchema,
	DeleteRoleResponseSchema,
	PermissionSchema,
	UserWithRolesSchema,
	AssignRoleRequestSchema,
	RemoveRoleRequestSchema,
	UserRoleMutationResponseSchema,
	AuditOutcomeSchema,
	AuditLogEntrySchema,
	AuditLogEntryDetailSchema,
	AuditLogFilterSchema,
	AuditExportFormatSchema,
	AuditLogIdParamSchema,
	ListAuditLogRequestSchema,
	ListAuditLogResponseSchema,
	ExportAuditLogRequestSchema,
	ExportAuditLogResponseSchema,
	ArchivedAuditLogEntrySchema,
	ArchivedAuditLogResponseSchema,
} from "./modules/v1/rbac/rbac.schema.js"
export type {
	Role,
	CreateRoleInput,
	UpdateRoleRequest,
	SetRolePermissionsRequest,
	PermissionCatalogEntry,
	UserWithRoles,
	AssignRoleRequest,
	RemoveRoleRequest,
	AuditOutcome,
	AuditLogEntry,
	AuditLogEntryDetail,
	AuditLogFilter,
	AuditExportFormat,
	ListAuditLogRequest,
	ListAuditLogResponse,
	ExportAuditLogRequest,
	ExportAuditLogResponse,
	ArchivedAuditLogEntry,
	ArchivedAuditLogResponse,
} from "./modules/v1/rbac/rbac.schema.js"

// Current-user access, profile, SMS settings and push token schemas (AUTH-1, NTF-2, MOB-5)
export { meContract } from "./modules/v1/me/me.contract.js"
export {
	cleanMobileInput,
	GENDER_OTHER,
	NATIONALITY_OPTIONS,
} from "./modules/v1/me/profile-options.js"
export {
	MePermissionsSchema,
	ClientProfileSchema,
	ClientProfileDetailsSchema,
	CompleteClientProfileSchema,
	UpdateClientProfileSchema,
	AcceptPrivacyNoticeSchema,
	GENDER_OPTIONS,
	SmsChannelSchema,
	SmsSettingsSchema,
	RequestSmsCodeSchema,
	VerifySmsCodeSchema,
	UpdateSmsPreferencesSchema,
	SmsCodeSentSchema,
	DEVICE_PLATFORMS,
	DevicePlatformSchema,
	RegisterDeviceTokenSchema,
	RemoveDeviceTokenSchema,
	DeviceTokenResultSchema,
	DeleteAccountSchema,
	DeleteAccountResultSchema,
	AccountDeletionInfoSchema,
} from "./modules/v1/me/me.schema.js"
export type {
	MePermissions,
	ClientProfile,
	ClientProfileDetails,
	UpdateClientProfileInput,
	AcceptPrivacyNoticeInput,
	SmsChannel,
	SmsSettings,
	RequestSmsCodeInput,
	VerifySmsCodeInput,
	UpdateSmsPreferencesInput,
	DevicePlatform,
	RegisterDeviceTokenInput,
	RemoveDeviceTokenInput,
	DeleteAccountInput,
	DeleteAccountResult,
	AccountDeletionInfo,
} from "./modules/v1/me/me.schema.js"

// Gender and Development flash screen (AUTH-4)
export { announcementsContract } from "./modules/v1/announcements/announcements.contract.js"
export {
	MAX_ANNOUNCEMENT_TITLE_LENGTH,
	ANNOUNCEMENT_MEDIA_TYPES,
	ANNOUNCEMENT_CONTENT_TYPES,
	ANNOUNCEMENT_MEDIA_KINDS,
	ANNOUNCEMENT_MEDIA_KEY_PATTERN,
	ANNOUNCEMENT_STATES,
	AnnouncementMediaKindSchema,
	AnnouncementMediaKeySchema,
	AnnouncementStateSchema,
	UploadAnnouncementMediaSchema,
	AnnouncementMediaUploadSchema,
	CreateAnnouncementSchema,
	UpdateAnnouncementSchema,
	SetAnnouncementActiveSchema,
	AnnouncementSchema,
	ActiveAnnouncementSchema,
} from "./modules/v1/announcements/announcements.schema.js"
export type {
	AnnouncementContentType,
	AnnouncementMediaKind,
	AnnouncementState,
	AnnouncementMediaUpload,
	CreateAnnouncementInput,
	UpdateAnnouncementInput,
	SetAnnouncementActiveInput,
	Announcement,
	ActiveAnnouncement,
} from "./modules/v1/announcements/announcements.schema.js"
// Future versions:
// export { v2Contract, type V2Contract } from "./modules/v2/v2.contract.js"
// export const v2 = { ... }
// export type { Todo as V2Todo, ... } from "./modules/v2/..."

// Business timezone (PRD: schedules, cutoffs, and reports use Asia/Manila)
export { BUSINESS_TIMEZONE } from "./common/business-time.js"
export type { BusinessTimezone } from "./common/business-time.js"
export * from "./common/privacy-notice.js"
// RON-290: the one DEMO_MODE rule and the simulated-provider rule, shared by backend, auth and seed.
export {
	DEMO_MODE_RULE_CASES,
	isDemoModeValue,
	isSimulatedProviderCode,
} from "./common/demo-mode.js"

// FRM-2: answering a Service's questionnaire while booking.
export {
	checkFormAnswers,
	FORM_UPLOAD_CONTENT_TYPES,
	FORM_UPLOAD_KEY_PATTERN,
	FORM_UPLOAD_MAX_BYTES,
	FORM_UPLOAD_TYPES,
	FormAnswersSchema,
	FormAnswerValueSchema,
	MAX_TEXT_ANSWER_LENGTH,
	type AnswerCheck,
	type CheckedField,
	type FormAnswers,
	type FormAnswerValue,
	type FormUploadContentType,
} from "./modules/v1/forms/form-answers.js"
export {
	BookingFormRequestSchema,
	BookingFormSchema,
	BookingItemFormInputSchema,
	FormSubmissionSchema,
	FormUploadInputSchema,
	FormUploadSchema,
	RescheduleBookingItemSchema,
	UpdateBookingItemFormSchema,
	type BookingForm,
	type BookingItemFormInput,
	type FormSubmission,
	type FormUpload,
	type RescheduleBookingItemInput,
	type UpdateBookingItemFormInput,
} from "./modules/v1/bookings/bookings.schema.js"

export {
	SalesReportExportSchema,
	SalesReportQuerySchema,
	type SalesReport,
	type SalesReportExport,
	type SalesReportFilters,
	type SalesReportQuery,
	type SalesReportRow,
	type SalesReportTotals,
} from "./modules/v1/reports/sales-report.schema.js"

export * from "./modules/v1/reports/custom-reports.schema.js"

// RPT-3: operations reports.
export type {
	OperationsReport,
	OperationsReportExport,
	OperationsReportQuery,
} from "./modules/v1/reports/reports.contract.js"

// RPT-6: dashboard layout components.
export {
	DASHBOARD_COMPONENT_IDS,
	DEFAULT_DASHBOARD_COMPONENTS,
	DashboardComponentsSchema,
	type DashboardComponentId,
	type DashboardWidgetQuery,
	type DashboardWidgetResponse,
} from "./modules/v1/reports/reports.contract.js"

// RPT-5: staff activity.
export type {
	StaffActivityDetail,
	StaffActivityDetailQuery,
	StaffActivityExportQuery,
	StaffActivityFilters,
	StaffActivitySummary,
} from "./modules/v1/reports/reports.contract.js"

// MIG-1: legacy import batches.
export {
	CreateImportBatchSchema,
	IMPORT_ENTITIES,
	IMPORT_MAX_BYTES,
	IMPORT_MAX_ROWS,
	IMPORT_ROWS_PAGE_SIZE,
	ImportBatchIdParamSchema,
	ImportBatchSchema,
	ImportBatchStatusSchema,
	ImportEntitySchema,
	ImportRowSchema,
	ImportRowsPageSchema,
	ImportRowStatusSchema,
	ListImportRowsRequestSchema,
	type ImportBatch,
	type ImportBatchStatus,
	type ImportEntity,
	type ImportRow,
	type ImportRowsPage,
	type ImportRowStatus,
	type ListImportRowsRequest,
} from "./modules/v1/migration/imports.schema.js"

// MIG-6: turnover exports.
export {
	TURNOVER_LINK_DAYS,
	TurnoverComponentNameSchema,
	TurnoverComponentSchema,
	TurnoverComponentStatusSchema,
	TurnoverExportListSchema,
	TurnoverExportSchema,
	TurnoverExportStatusSchema,
	TurnoverManifestFileSchema,
	TurnoverManifestSchema,
	type TurnoverComponent,
	type TurnoverComponentName,
	type TurnoverComponentStatus,
	type TurnoverExport,
	type TurnoverExportList,
	type TurnoverExportStatus,
	type TurnoverManifest,
	type TurnoverManifestFile,
} from "./modules/v1/migration/turnover.schema.js"

// ADM-10: major configuration changes held for Super Admin approval.
export { changeRequestsContract } from "./modules/v1/change-requests/change-requests.contract.js"
export {
	APPROVAL_SETTING_CHANGE_TYPE,
	CHANGE_REQUEST_STATUSES,
	CHANGE_REQUEST_TYPES,
	CHANGE_REQUEST_TYPE_LABELS,
	HELD_CHANGE_REQUEST_TYPES,
	HeldChangeRequestTypeSchema,
	MAX_CHANGE_REJECTION_REASON_LENGTH,
	MIN_CHANGE_APPROVERS,
	ChangeApprovalSettingSchema,
	ChangeApproversSchema,
	ChangeRequestIdParamSchema,
	ChangeRequestSchema,
	ChangeRequestStatusSchema,
	ChangeRequestTypeSchema,
	ListChangeRequestsRequestSchema,
	RejectChangeRequestSchema,
	SetChangeApprovalSettingSchema,
	pendingChangeRequestField,
	type ChangeApprovalSetting,
	type ChangeApprovers,
	type ChangeRequest,
	type ChangeRequestStatus,
	type ChangeRequestType,
	type HeldChangeRequestType,
	type ListChangeRequestsRequest,
	type RejectChangeRequest,
	type SetChangeApprovalSetting,
} from "./modules/v1/change-requests/change-requests.schema.js"

// RON-290: demo mode (WT-A block)
export { DemoModeStatusSchema, type DemoModeStatus } from "./modules/v1/mobile/mobile.schema.js"
export {
	SIMULATED_FILTERS,
	SimulatedFilterSchema,
	type SimulatedFilter,
} from "./modules/v1/reports/sales-report.schema.js"
export { demoCheckoutContract } from "./modules/v1/payments/demo-checkout.contract.js"
export * from "./modules/v1/payments/demo-checkout.schema.js"
export {
	PAYMENT_TIMEOUT_DAYS,
	PaymentTimeoutSchema,
	type PaymentTimeout,
} from "./modules/v1/payments/payment-exceptions.schema.js"
export { settlementContract } from "./modules/v1/payments/settlement.contract.js"
export * from "./modules/v1/payments/settlement.schema.js"

// RON-244: archived notification and payment event retrieval.
export { archiveContract } from "./modules/v1/archive/archive.contract.js"
export {
	ARCHIVE_RETRIEVAL_CLASSES,
	MAX_ARCHIVE_RETRIEVAL_RESULTS,
	ArchivedNotificationSchema,
	ArchivedNotificationsResponseSchema,
	ArchivedPaymentEventSchema,
	ArchivedPaymentEventsResponseSchema,
	ArchiveExportRequestSchema,
	ArchiveExportResponseSchema,
	ArchiveRetrievalClassSchema,
	ArchiveSearchRequestSchema,
	type ArchivedNotification,
	type ArchivedNotificationsResponse,
	type ArchivedPaymentEvent,
	type ArchivedPaymentEventsResponse,
	type ArchiveExportRequest,
	type ArchiveExportResponse,
	type ArchiveRetrievalClass,
	type ArchiveSearchRequest,
} from "./modules/v1/archive/archive.schema.js"

// RON-289: Demo SMS inbox (DEMO_MODE only).
export { demoSmsContract } from "./modules/v1/demo-sms/demo-sms.contract.js"
export {
	DEMO_SMS_LABEL,
	MAX_DEMO_SMS_MESSAGES,
	DemoSmsInboxSchema,
	DemoSmsMessageSchema,
	ListDemoSmsRequestSchema,
	type DemoSmsInbox,
	type DemoSmsMessage,
	type ListDemoSmsRequest,
} from "./modules/v1/demo-sms/demo-sms.schema.js"
