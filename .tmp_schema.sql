CREATE TYPE "public"."app_module" AS ENUM('dashboard', 'leads', 'clients', 'deals', 'renewals', 'accounts', 'operations', 'reports', 'admin', 'settings');
CREATE TYPE "public"."app_role" AS ENUM('admin', 'management', 'team_lead', 'do');
CREATE TYPE "public"."deal_type" AS ENUM('fresh', 'renewal');
CREATE TYPE "public"."installment_status" AS ENUM('pending', 'partial', 'paid', 'overdue');
CREATE TYPE "public"."invoice_status" AS ENUM('draft', 'pending_approval', 'approved', 'rejected', 'sent');
CREATE TYPE "public"."line_of_business" AS ENUM('group_health', 'motor', 'marine', 'travel', 'fire', 'misc');
CREATE TYPE "public"."payable_category" AS ENUM('commission', 'b2b_commission', 'tax', 'expense', 'other');
CREATE TYPE "public"."policy_type_kind" AS ENUM('single', 'bulk');
CREATE TYPE "public"."referral_lead_status" AS ENUM('unassigned', 'assigned_to_team', 'assigned_to_do', 'converted', 'discarded');
CREATE TABLE "employee_dependents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"relationship" text NOT NULL,
	"cnic_number" text,
	"date_of_birth" date,
	"phone" text,
	"is_nominee" boolean DEFAULT false NOT NULL,
	"nominee_share_percentage" numeric(5, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "employee_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"doc_type" text NOT NULL,
	"file_name" text NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"storage_path" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clerk_user_id" text,
	"email" text NOT NULL,
	"full_name" text DEFAULT '' NOT NULL,
	"phone" text,
	"department" text,
	"designation" text,
	"team_id" uuid,
	"commission_share_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"monthly_salary" numeric(14, 2),
	"default_allowances" numeric(14, 2),
	"default_deductions" numeric(14, 2),
	"salary_tax_percentage" numeric(7, 4),
	"employment_status" text,
	"joining_date" date,
	"cnic_number" text,
	"cnic_expiry_date" date,
	"date_of_birth" date,
	"address" text,
	"emergency_contact" text,
	"profile_picture_url" text,
	"bank_name" text,
	"account_title" text,
	"iban" text,
	"is_locked" boolean DEFAULT false NOT NULL,
	"must_reset_password" boolean DEFAULT false NOT NULL,
	"cnic_reminder_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"lead_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "app_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"period_month" date NOT NULL,
	"target_amount" numeric(14, 2) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "deal_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_won" boolean DEFAULT false NOT NULL,
	"is_lost" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "insurance_companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "insurance_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "lead_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_code" text,
	"client_type" text DEFAULT 'corporate' NOT NULL,
	"company_name" text NOT NULL,
	"full_name" text,
	"cnic" text,
	"ntn" text,
	"phone" text,
	"email" text,
	"address" text,
	"city" text,
	"industry" text,
	"date_of_birth" date,
	"existing_insurance_company" text,
	"poc_name" text,
	"poc_number" text,
	"poc_email" text,
	"poc_designation" text,
	"poc_department" text,
	"poc_address" text,
	"notes" text,
	"renewal_date" date,
	"do_id" uuid,
	"team_lead_id" uuid,
	"team_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "deal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"client_id" uuid,
	"file_name" text NOT NULL,
	"storage_path" text NOT NULL,
	"doc_type" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"storage_provider" text,
	"r2_bucket" text,
	"r2_key" text
);

CREATE TABLE "deal_installments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"installment_number" integer NOT NULL,
	"label" text,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"gross_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"underwritten_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"loading" numeric(14, 2) DEFAULT '0' NOT NULL,
	"commission" numeric(14, 2) DEFAULT '0' NOT NULL,
	"commission_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"marketing_budget" numeric(14, 2) DEFAULT '0' NOT NULL,
	"b2b_commission" numeric(14, 2) DEFAULT '0' NOT NULL,
	"b2b_taker_name" text,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"payment_status" text DEFAULT 'pending' NOT NULL,
	"due_date" date,
	"paid_date" date,
	"payment_receive_date" date,
	"payment_mode" text,
	"payment_remarks" text,
	"transaction_reference" text,
	"tagged_month" integer,
	"tagged_year" integer,
	"collection_status" text DEFAULT 'due' NOT NULL,
	"payment_reference" text,
	"marketing_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"b2b_commission_type" text DEFAULT 'fixed' NOT NULL,
	"b2b_commission_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"receipt_url" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "deal_stage_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"from_stage_id" uuid,
	"to_stage_id" uuid NOT NULL,
	"changed_by" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "deal_stage_remarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"stage_id" uuid,
	"remark" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_number" text NOT NULL,
	"submission_key" text,
	"deal_type" "deal_type" DEFAULT 'fresh' NOT NULL,
	"policy_type" "policy_type_kind" DEFAULT 'single' NOT NULL,
	"policy_number" text,
	"cover_note_number" text,
	"client_id" uuid,
	"stage_id" uuid,
	"source_id" uuid,
	"insurance_company_id" uuid,
	"insurance_company_id_payment" uuid,
	"insurance_type_id" uuid,
	"assigned_do_id" uuid,
	"team_lead_id" uuid,
	"team_id" uuid,
	"gross_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"underwritten_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"loading" numeric(14, 2) DEFAULT '0' NOT NULL,
	"base_percentage" numeric(7, 4),
	"base_premium" numeric(14, 2),
	"tagged_premium_percentage" numeric(7, 4),
	"tagged_premium" numeric(14, 2),
	"commission_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"commission_before_tax" numeric(14, 2),
	"commission_tax" numeric(14, 2),
	"commission_after_tax" numeric(14, 2),
	"marketing_budget_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"marketing_before_tax" numeric(14, 2),
	"marketing_tax" numeric(14, 2),
	"marketing_after_tax" numeric(14, 2),
	"b2b_commission" numeric(14, 2) DEFAULT '0' NOT NULL,
	"b2b_commission_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"b2b_commission_type" text DEFAULT 'fixed' NOT NULL,
	"b2b_taker_id" uuid,
	"b2b_taker_name" text,
	"b2b_tax_deduct" boolean DEFAULT false NOT NULL,
	"b2b_tax_rate" numeric(7, 4) DEFAULT '0' NOT NULL,
	"b2b_tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"b2b_net_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"b2b_transfer_status" text DEFAULT 'pending' NOT NULL,
	"b2b_transfer_date" date,
	"income_percentage" numeric(7, 4),
	"total_income" numeric(14, 2),
	"policy_start_date" date,
	"policy_end_date" date,
	"renewal_date" date,
	"payment_destination" text DEFAULT 'company' NOT NULL,
	"payment_mode" text,
	"payment_schedule" text,
	"payment_year" integer,
	"payment_receive_date" date,
	"payment_proof_url" text,
	"payment_remarks" text,
	"posting_status" text DEFAULT 'pending' NOT NULL,
	"received_by" text,
	"transaction_reference" text,
	"won_date" date,
	"lost_reason" text,
	"city" text,
	"notes" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "lead_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_number" varchar(64) NOT NULL,
	"uploaded_by" text NOT NULL,
	"total_records" integer DEFAULT 0 NOT NULL,
	"valid_records" integer DEFAULT 0 NOT NULL,
	"failed_records" integer DEFAULT 0 NOT NULL,
	"file_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_batches_batch_number_unique" UNIQUE("batch_number")
);

CREATE TABLE "referral_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid,
	"referral_partner_name" varchar(255) NOT NULL,
	"referral_partner_id" uuid,
	"referral_commission_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"client_name" varchar(255) NOT NULL,
	"phone" varchar(50) NOT NULL,
	"email" varchar(255),
	"national_id_cnic" varchar(50),
	"insurance_type_id" uuid,
	"estimated_premium" numeric(14, 2),
	"notes" text,
	"status" "referral_lead_status" DEFAULT 'unassigned' NOT NULL,
	"assigned_team_id" uuid,
	"assigned_team_lead_id" uuid,
	"assigned_do_id" uuid,
	"assigned_by_admin_id" text,
	"assigned_by_tl_id" text,
	"assigned_at" timestamp with time zone,
	"converted_client_id" uuid,
	"converted_deal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" text NOT NULL,
	"receivable_id" uuid NOT NULL,
	"deal_id" uuid NOT NULL,
	"client_id" uuid,
	"issue_date" date NOT NULL,
	"due_date" date,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"status" "invoice_status" DEFAULT 'draft',
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"rejected_by" uuid,
	"rejected_at" timestamp with time zone,
	"rejection_reason" text,
	"sent_by" uuid,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "payables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" "payable_category" NOT NULL,
	"payee_profile_id" uuid,
	"payee_name" text,
	"deal_id" uuid,
	"expense_id" uuid,
	"tax_record_id" uuid,
	"commission_payable_id" uuid,
	"description" text,
	"original_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"outstanding_amount" numeric(14, 2),
	"due_date" date,
	"payment_date" date,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receivable_id" uuid NOT NULL,
	"installment_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"payment_date" date NOT NULL,
	"payment_method" text DEFAULT 'bank_transfer' NOT NULL,
	"transaction_reference" text,
	"receiving_bank" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "receivables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receivable_number" text NOT NULL,
	"deal_id" uuid NOT NULL,
	"client_id" uuid,
	"team_id" uuid,
	"assigned_do_id" uuid,
	"team_lead_id" uuid,
	"gross_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"outstanding_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"installment_count" integer DEFAULT 1 NOT NULL,
	"first_due_date" date,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "tax_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tax_type" text NOT NULL,
	"deal_id" uuid,
	"client_id" uuid,
	"team_id" uuid,
	"source_type" text DEFAULT 'deal' NOT NULL,
	"base_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"rate" numeric(6, 3) DEFAULT '0' NOT NULL,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'unpaid' NOT NULL,
	"period_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "dispatch_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_kind" text DEFAULT 'dispatched' NOT NULL,
	"client_id" uuid,
	"client_name" text,
	"dispatch_date" date NOT NULL,
	"tracking_number" text,
	"document_status" text DEFAULT 'dispatched' NOT NULL,
	"document_type" text NOT NULL,
	"dispatcher_name" text,
	"receiver_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_code" text NOT NULL,
	"category_id" uuid,
	"subcategory_id" uuid,
	"employee_expense_id" uuid,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"vendor" text,
	"invoice_number" text,
	"payment_method" text,
	"payment_date" date,
	"expense_date" date NOT NULL,
	"attachment_url" text,
	"approval_status" text DEFAULT 'approved' NOT NULL,
	"approved_by" uuid,
	"created_by" uuid,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"period_year" integer NOT NULL,
	"period_month" integer NOT NULL,
	"gross_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"deductions" numeric(14, 2) DEFAULT '0' NOT NULL,
	"bonuses" numeric(14, 2) DEFAULT '0' NOT NULL,
	"allowances" numeric(14, 2) DEFAULT '0' NOT NULL,
	"commission_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"reimbursement_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"advance_deduction" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"payment_mode" text,
	"transaction_reference" text,
	"notes" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sr_no" bigint,
	"name" text NOT NULL,
	"policy_no" text NOT NULL,
	"agent_name" text,
	"premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"do_name" text,
	"do_user_id" uuid,
	"refunded" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'not_paid' NOT NULL,
	"refund_process_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "reimbursements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_code" text NOT NULL,
	"employee_id" uuid NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"expense_date" date NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "salary_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"monthly_deduction" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remaining_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"reason" text,
	"issued_date" date NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "salary_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"previous_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"new_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text,
	"changed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "underwriting_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_no" text,
	"client_id" uuid,
	"insurance_class" text DEFAULT 'other' NOT NULL,
	"product" text,
	"agent_id" uuid NOT NULL,
	"team_id" uuid,
	"request_date" date NOT NULL,
	"estimated_premium" numeric(14, 2) DEFAULT '0',
	"status" text DEFAULT 'draft' NOT NULL,
	"payment_received" boolean DEFAULT false NOT NULL,
	"policy_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "permission_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_user_id" uuid NOT NULL,
	"changed_by" uuid,
	"change_type" text NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"start_date" date,
	"due_date" date,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"deal_id" uuid,
	"client_id" uuid,
	"assigned_to" uuid,
	"created_by" uuid NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "ticket_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"message" text NOT NULL,
	"attachment_url" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "ticket_sla_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"priority" text NOT NULL,
	"category_id" uuid,
	"hours" numeric(6, 2) DEFAULT '8' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_sla_settings_priority_unique" UNIQUE("priority")
);

CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_number" text NOT NULL,
	"title" text,
	"subject" text NOT NULL,
	"description" text,
	"category" text,
	"department" text DEFAULT 'operations' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"assigned_to" uuid,
	"assigned_team_id" uuid,
	"due_date" date,
	"sla_due_at" timestamp with time zone,
	"sla_breached" boolean DEFAULT false NOT NULL,
	"first_response_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"resolution_minutes" integer,
	"closed_at" timestamp with time zone,
	"client_id" uuid,
	"deal_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "user_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"perm_key" text NOT NULL,
	"level" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "deal_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"row_number" numeric,
	"cover_note_number" text,
	"policy_number" text,
	"gross_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "travel_posting_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"posting_id" uuid NOT NULL,
	"sr_no" numeric,
	"travel_agent" text,
	"date_issued" date,
	"policy_number" text,
	"premium" numeric(14, 2) DEFAULT '0' NOT NULL,
	"commission_percentage" numeric(7, 4) DEFAULT '0' NOT NULL,
	"payable_company" numeric(14, 2),
	"agent_name" text,
	"company_id" uuid,
	"remarks" text,
	"payable_own" numeric(14, 2),
	"payable_insurance" numeric(14, 2),
	"commission_approval" boolean DEFAULT false NOT NULL,
	"commission_approval_by" uuid,
	"commission_approval_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "travel_postings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"total_policy_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_posting_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"posting_from" date,
	"posting_to" date,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "travel_postings_deal_id_unique" UNIQUE("deal_id")
);

CREATE TABLE "travel_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"transfer_date" date NOT NULL,
	"transfer_mode" text NOT NULL,
	"transfer_ref" text,
	"amount" numeric(15, 2) NOT NULL,
	"remarks" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"delete_reason" text
);

CREATE TABLE "asset_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"asset_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"assigned_by" uuid,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"returned_at" timestamp with time zone,
	"return_condition" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "asset_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"asset_category" text NOT NULL,
	"asset_code" text,
	"serial_number" text,
	"imei_number" text,
	"chassis_number" text,
	"registration_number" text,
	"justification" text NOT NULL,
	"urgency" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"approved_by" uuid,
	"admin_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"asset_code" text,
	"serial_number" text,
	"imei_number" text,
	"chassis_number" text,
	"registration_number" text,
	"assigned_to" uuid,
	"location" text,
	"purchase_date" date DEFAULT now() NOT NULL,
	"purchase_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
	"salvage_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"useful_life_years" integer DEFAULT 5 NOT NULL,
	"depreciation_method" text DEFAULT 'straight_line' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "employee_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"attendance_date" date NOT NULL,
	"check_in_time" time,
	"status" text DEFAULT 'present' NOT NULL,
	"notes" text,
	"marked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "employee_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"expense_type" text NOT NULL,
	"project_tag" text NOT NULL,
	"expense_category_id" uuid,
	"deal_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"description" text,
	"receipt_url" text,
	"receipt_name" text,
	"status" text DEFAULT 'submitted' NOT NULL,
	"rejection_reason" text,
	"line_manager_approved_by" uuid,
	"line_manager_approved_at" timestamp with time zone,
	"admin_ops_approved_by" uuid,
	"admin_ops_approved_at" timestamp with time zone,
	"accounts_settled_by" uuid,
	"accounts_settled_at" timestamp with time zone,
	"accounts_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "employee_loans_perks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"entry_type" text NOT NULL,
	"title" text NOT NULL,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"monthly_deduction" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remaining_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "employee_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"employee_code" text,
	"department" text,
	"joining_date" date,
	"cnic_number" text,
	"cnic_expiry_date" date,
	"emergency_contact_name" text,
	"emergency_contact_phone" text,
	"base_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"bank_name" text,
	"bank_account_number" text,
	"probation_end_date" date,
	"confirmation_date" date,
	"exit_date" date,
	"exit_reason" text,
	"clearance_status" text DEFAULT 'not_required' NOT NULL,
	"line_manager_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employee_profiles_profile_id_unique" UNIQUE("profile_id")
);

CREATE TABLE "hrms_payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" integer NOT NULL,
	"year" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "hrms_payslips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"base_salary" numeric(14, 2) DEFAULT '0' NOT NULL,
	"allowances" numeric(14, 2) DEFAULT '0' NOT NULL,
	"working_days" integer DEFAULT 0 NOT NULL,
	"absent_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"per_day_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
	"absent_deduction" numeric(14, 2) DEFAULT '0' NOT NULL,
	"loan_deduction" numeric(14, 2) DEFAULT '0' NOT NULL,
	"other_deductions" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_pay" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "performance_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"quarter" text NOT NULL,
	"review_year" integer NOT NULL,
	"kpis" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"okrs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"overall_score" numeric(5, 2) DEFAULT '0' NOT NULL,
	"self_score" numeric(5, 2) DEFAULT '0' NOT NULL,
	"cycle_status" text DEFAULT 'draft' NOT NULL,
	"reviewer_notes" text,
	"reviewed_by" uuid,
	"finalized_by" uuid,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "query_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid,
	"subject" text NOT NULL,
	"category" text DEFAULT 'general' NOT NULL,
	"department" text DEFAULT 'operations' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"assigned_to" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_response_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"resolution_notes" text,
	"resolution_category" text,
	"reopened_count" integer DEFAULT 0 NOT NULL
);

CREATE TABLE "referral_partners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"default_commission_type" text DEFAULT 'fixed' NOT NULL,
	"default_commission_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "employee_dependents" ADD CONSTRAINT "employee_dependents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_uploaded_by_profiles_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_targets" ADD CONSTRAINT "user_targets_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "clients" ADD CONSTRAINT "clients_do_id_profiles_id_fk" FOREIGN KEY ("do_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "clients" ADD CONSTRAINT "clients_team_lead_id_profiles_id_fk" FOREIGN KEY ("team_lead_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "clients" ADD CONSTRAINT "clients_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deal_documents" ADD CONSTRAINT "deal_documents_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "deal_installments" ADD CONSTRAINT "deal_installments_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "deal_stage_history_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "deal_stage_remarks" ADD CONSTRAINT "deal_stage_remarks_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "deal_stage_remarks" ADD CONSTRAINT "deal_stage_remarks_stage_id_deal_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."deal_stages"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deal_stage_remarks" ADD CONSTRAINT "deal_stage_remarks_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_stage_id_deal_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."deal_stages"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_insurance_company_id_insurance_companies_id_fk" FOREIGN KEY ("insurance_company_id") REFERENCES "public"."insurance_companies"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_insurance_company_id_payment_insurance_companies_id_fk" FOREIGN KEY ("insurance_company_id_payment") REFERENCES "public"."insurance_companies"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_insurance_type_id_insurance_types_id_fk" FOREIGN KEY ("insurance_type_id") REFERENCES "public"."insurance_types"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_assigned_do_id_profiles_id_fk" FOREIGN KEY ("assigned_do_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_team_lead_id_profiles_id_fk" FOREIGN KEY ("team_lead_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "deals" ADD CONSTRAINT "deals_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_batch_id_lead_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."lead_batches"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_referral_partner_id_referral_partners_id_fk" FOREIGN KEY ("referral_partner_id") REFERENCES "public"."referral_partners"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_insurance_type_id_insurance_types_id_fk" FOREIGN KEY ("insurance_type_id") REFERENCES "public"."insurance_types"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_assigned_team_id_teams_id_fk" FOREIGN KEY ("assigned_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_assigned_team_lead_id_profiles_id_fk" FOREIGN KEY ("assigned_team_lead_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_assigned_do_id_profiles_id_fk" FOREIGN KEY ("assigned_do_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_converted_client_id_clients_id_fk" FOREIGN KEY ("converted_client_id") REFERENCES "public"."clients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "referral_leads" ADD CONSTRAINT "referral_leads_converted_deal_id_deals_id_fk" FOREIGN KEY ("converted_deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_approved_by_profiles_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_rejected_by_profiles_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_sent_by_profiles_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "payables" ADD CONSTRAINT "payables_payee_profile_id_profiles_id_fk" FOREIGN KEY ("payee_profile_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "payables" ADD CONSTRAINT "payables_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_team_lead_id_profiles_id_fk" FOREIGN KEY ("team_lead_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tax_records" ADD CONSTRAINT "tax_records_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tax_records" ADD CONSTRAINT "tax_records_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tax_records" ADD CONSTRAINT "tax_records_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "dispatch_records" ADD CONSTRAINT "dispatch_records_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_approved_by_profiles_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approved_by_profiles_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "reimbursements" ADD CONSTRAINT "reimbursements_employee_id_profiles_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_changed_by_profiles_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "underwriting_requests" ADD CONSTRAINT "underwriting_requests_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_deleted_by_profiles_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assigned_to_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assigned_team_id_teams_id_fk" FOREIGN KEY ("assigned_team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_deleted_by_profiles_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "deal_policies" ADD CONSTRAINT "deal_policies_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "travel_posting_rows" ADD CONSTRAINT "travel_posting_rows_posting_id_travel_postings_id_fk" FOREIGN KEY ("posting_id") REFERENCES "public"."travel_postings"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "travel_posting_rows" ADD CONSTRAINT "travel_posting_rows_commission_approval_by_profiles_id_fk" FOREIGN KEY ("commission_approval_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "travel_postings" ADD CONSTRAINT "travel_postings_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "travel_transfers" ADD CONSTRAINT "travel_transfers_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "travel_transfers" ADD CONSTRAINT "travel_transfers_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "asset_assignments" ADD CONSTRAINT "asset_assignments_assigned_by_profiles_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "asset_requests" ADD CONSTRAINT "asset_requests_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "assets" ADD CONSTRAINT "assets_assigned_to_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "assets" ADD CONSTRAINT "assets_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "employee_attendance" ADD CONSTRAINT "employee_attendance_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_expenses" ADD CONSTRAINT "employee_expenses_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_expenses" ADD CONSTRAINT "employee_expenses_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "employee_loans_perks" ADD CONSTRAINT "employee_loans_perks_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_profiles" ADD CONSTRAINT "employee_profiles_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "employee_profiles" ADD CONSTRAINT "employee_profiles_line_manager_id_profiles_id_fk" FOREIGN KEY ("line_manager_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "hrms_payslips" ADD CONSTRAINT "hrms_payslips_run_id_hrms_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."hrms_payroll_runs"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "hrms_payslips" ADD CONSTRAINT "hrms_payslips_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "query_logs" ADD CONSTRAINT "query_logs_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "query_logs" ADD CONSTRAINT "query_logs_assigned_to_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
CREATE UNIQUE INDEX "idx_profiles_clerk_user_id" ON "profiles" USING btree ("clerk_user_id");
CREATE INDEX "idx_profiles_team_id" ON "profiles" USING btree ("team_id");
CREATE INDEX "idx_user_roles_user_id" ON "user_roles" USING btree ("user_id");
CREATE INDEX "idx_user_targets_user_period" ON "user_targets" USING btree ("user_id","period_month");
CREATE INDEX "idx_clients_do_id" ON "clients" USING btree ("do_id");
CREATE INDEX "idx_clients_team_id" ON "clients" USING btree ("team_id");
CREATE INDEX "idx_clients_phone" ON "clients" USING btree ("phone");
CREATE INDEX "idx_clients_cnic" ON "clients" USING btree ("cnic");
CREATE INDEX "idx_deal_documents_deal" ON "deal_documents" USING btree ("deal_id");
CREATE INDEX "idx_deal_installments_deal_status_due" ON "deal_installments" USING btree ("deal_id","payment_status","due_date");
CREATE INDEX "idx_deal_stage_history_deal" ON "deal_stage_history" USING btree ("deal_id");
CREATE UNIQUE INDEX "idx_deals_submission_key" ON "deals" USING btree ("submission_key");
CREATE INDEX "idx_deals_team_created" ON "deals" USING btree ("team_id","created_at");
CREATE INDEX "idx_deals_assigned_do_created" ON "deals" USING btree ("assigned_do_id","created_at");
CREATE INDEX "idx_deals_team_lead_created" ON "deals" USING btree ("team_lead_id","created_at");
CREATE INDEX "idx_deals_client_stage" ON "deals" USING btree ("client_id","stage_id");
CREATE INDEX "idx_deals_lead_source" ON "deals" USING btree ("source_id");
CREATE INDEX "idx_deals_insurance_company" ON "deals" USING btree ("insurance_company_id");
CREATE INDEX "idx_deals_insurance_type" ON "deals" USING btree ("insurance_type_id");
CREATE INDEX "idx_referral_leads_partner_status" ON "referral_leads" USING btree ("referral_partner_name","status");
CREATE INDEX "idx_referral_leads_team_lead" ON "referral_leads" USING btree ("assigned_team_lead_id","status");
CREATE INDEX "idx_referral_leads_assigned_do" ON "referral_leads" USING btree ("assigned_do_id","status");
CREATE INDEX "idx_referral_leads_phone" ON "referral_leads" USING btree ("phone");
CREATE INDEX "idx_referral_leads_cnic" ON "referral_leads" USING btree ("national_id_cnic");
CREATE INDEX "idx_referral_leads_batch" ON "referral_leads" USING btree ("batch_id");
CREATE INDEX "idx_travel_transfers_deal" ON "travel_transfers" USING btree ("deal_id");
CREATE INDEX "idx_travel_transfers_date" ON "travel_transfers" USING btree ("transfer_date");
CREATE UNIQUE INDEX "uq_employee_attendance_profile_date" ON "employee_attendance" USING btree ("profile_id","attendance_date");
CREATE UNIQUE INDEX "uq_hrms_payroll_runs_month_year" ON "hrms_payroll_runs" USING btree ("month","year");
CREATE UNIQUE INDEX "uq_payslips_run_profile" ON "hrms_payslips" USING btree ("run_id","profile_id");
CREATE UNIQUE INDEX "uq_performance_reviews_profile_period" ON "performance_reviews" USING btree ("profile_id","quarter","review_year");
