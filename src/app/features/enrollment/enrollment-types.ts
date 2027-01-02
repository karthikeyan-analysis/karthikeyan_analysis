import { Timestamp } from "firebase/firestore";

export const ADMISSION_TERMS_VERSION = "2027";
export const ADMISSION_TERMS_URL = "/admission-terms/2027/terms-and-conditions.pdf";
export const UG_DEGREES = ["B.Sc Mathematics", "B.Sc Statistics", "B.A Economics"];
export const PG_DEGREES = ["M.Sc Mathematics", "M.Sc Statistics", "M.A Economics"];
export const PASSING_YEARS = Array.from({ length: 37 }, (_, index) => String(2026 - index));
export const FORMER_STUDENT_YEARS = ["2021", "2022", "2023", "2024", "2025", "2026"];
export const FORMER_BATCH_TYPES = ["Online Course", "Test Batch"];


// ─────────────────────────────────────────────────────────────
// PDF SPECIFICATION CONSTANTS
// ─────────────────────────────────────────────────────────────
export const PDF_WORK_STATUS_OPTIONS = [
  "Government Employee",
  "Private Employee",
  "Homemaker",
  "Full Time Aspirant",
] as const;

export const PDF_DECLARATION_TERMS: string[] = [
  "I confirm that all information provided in this application is accurate.",
  "I understand that fees once paid are non-refundable.",
  "I agree to attend all live classes according to the prescribed schedule.",
  "I understand that if I miss a live CBT test, no second chance or PDF question paper will be provided.",
  "I agree not to share study materials, notes, books or worksheets externally.",
  "I agree to follow all institute rules, regulations and instructions.",
];

export const PDF_FINAL_DECLARATION_TEXT =
  "I have read and accepted all the mentioned Terms and Conditions. I am joining this batch with my full commitment and dedication.";

// ─────────────────────────────────────────────────────────────
// BATCH ENROLLMENT CONFIGURATION (Admin / Editable Box)
// ─────────────────────────────────────────────────────────────
export interface BatchEnrollmentConfig {
  batchId: string;
  courseName: string; // Online Live Crash Course Name
  startingDate: string;
  batchStartDate?: string;
  batchEndDate?: string;
  duration: string;
  note?: string;
  declarationTerms?: string[];
  declarationText?: string;
  isOpen: boolean;
  updatedAt?: Timestamp | Date | string;
}

// ─────────────────────────────────────────────────────────────
// SCHEDULED ENROLLMENT FORMS (Multiple forms under any batch)
// ─────────────────────────────────────────────────────────────
export interface ScheduledEnrollmentForm {
  id: string;
  formTitle: string;
  batchId: string;
  batchName?: string;
  courseName: string;
  startingDate: string;
  batchStartDate?: string;
  batchEndDate?: string;
  duration: string;
  note?: string;
  declarationTerms?: string[];
  declarationText?: string;
  scheduleStart?: string;
  scheduleEnd?: string;
  status: "active" | "scheduled" | "closed";
  isOpen: boolean;
  createdAt: Timestamp | Date | any;
  updatedAt?: Timestamp | Date | any;
}

// ─────────────────────────────────────────────────────────────
// SECTION 01: PERSONAL INFORMATION
// ─────────────────────────────────────────────────────────────
export interface PersonalDetails {
  gender: "Male" | "Female" | "Other" | "male" | "female" | "other" | string;
  candidateName: string;
  initials: string;
  studentName: string;
  fatherName: string;
  email: string;
  mobileNo: string;
  whatsappNo: string;
  dateOfBirth?: string;
  isWhatsappSameAsMobile?: boolean;
  caste?: string;
  community?: string;
  telegramNo?: string;
  photoURL?: string;
  signatureURL?: string;
}

// ─────────────────────────────────────────────────────────────
// RESIDENTIAL ADDRESS
// ─────────────────────────────────────────────────────────────
export interface AddressDetails {
  doorNo: string;
  streetName: string;
  streetNagar?: string; // backward compat alias
  city?: string; // PDF field
  taluk: string; // legacy compat alias
  district: string;
  pincode: string;
  state?: string;
}

// ─────────────────────────────────────────────────────────────
// SECTION 02: EDUCATIONAL INFORMATION
// ─────────────────────────────────────────────────────────────
export type AllowedDegree = "BSc" | "BA" | "MSc" | "MA" | "MPhil" | "PhD";

export interface QualificationBlock {
  subject?: string;
  completed?: "yes" | "no";
  pstm?: "Yes" | "No" | ""; // UG and PG only
  degree: string;
  passingYear: string;
  percentage: string;
}

export interface QualificationBlocks {
  ug: QualificationBlock;
  pg: QualificationBlock;
  bEd: QualificationBlock;
  mPhilPhd?: QualificationBlock;
  mPhil?: QualificationBlock;
  phd?: QualificationBlock;
}

export interface EducationRecord {
  degree: AllowedDegree | string;
  major: "Mathematics" | "Statistics" | "Economics" | "Other" | string;
  otherMajor?: string;
  percentage: string;
  pstm: "Yes" | "No" | string;
  passingYear?: string;
  // Legacy / export compatibility aliases:
  tier?: "UG" | "PG" | "Other" | string;
  majorStream?: "Maths" | "Statistics" | "Economics" | string;
  percentageOfMarks?: string;
  yearOfPassing?: string;
}

export interface EducationalDetails {
  records: EducationRecord[];
  qualifications?: QualificationBlocks;
}

// ─────────────────────────────────────────────────────────────
// EMPLOYMENT / WORK STATUS (AND LEGACY DEMOGRAPHICS)
// ─────────────────────────────────────────────────────────────
export type WorkStatusOption =
  | "Government Employee"
  | "Private Employee"
  | "Homemaker"
  | "Full Time Aspirant"
  | "Full-time Aspirant"
  | "Home Maker"
  | string;

export interface DemographicDetails {
  dateOfBirth: string; // YYYY-MM-DD
  maritalStatus: "Married" | "Unmarried" | string;
  workStatus: WorkStatusOption;
  departmentName?: string; // Conditional when Government Employee
  postName?: string; // Conditional when Government Employee
  previousTnpscExperience: "First Attempt" | "Already Appeared" | string;
  natureOfWork?: string;
}

export type OtherDetails = DemographicDetails;

// ─────────────────────────────────────────────────────────────
// SECTION 03: COURSE & BATCH SELECTION (AND PAYMENT DETAILS)
// ─────────────────────────────────────────────────────────────
export interface BatchDetails {
  batchName: string;
  courseName?: string;
  batchStartDate?: string;
  batchEndDate?: string;
  batchDurationStart?: string;
  batchDurationEnd?: string;
  dateOfPayment?: string;
  modeOfTransaction?:
    | "UPI"
    | "Online Payment"
    | "Credit Card"
    | "Debit Card"
    | string;
  transactionId?: string;
  formerStudent?: "yes" | "no" | "";
  formerEnrollmentYear?: string;
  formerBatchType?: string;
  dateOfAdmission?: string; // YYYY-MM-DD
  feeStatus?: "full" | "half" | "";
  balanceDueDate?: string; // YYYY-MM-DD, only when feeStatus === "half"
}

/** Days a student who paid half the fee has to pay the rest. */
export const BALANCE_FEE_DAYS = 30;

export const COMMUNITY_OPTIONS = ["General", "BC", "BC(M)", "MBC", "SC", "ST"];
export const MARITAL_STATUS_OPTIONS = ["Married", "Unmarried"];
export const TN_DISTRICTS = [
  "Ariyalur", "Chengalpattu", "Chennai", "Coimbatore", "Cuddalore",
  "Dharmapuri", "Dindigul", "Erode", "Kallakurichi", "Kancheepuram",
  "Kanniyakumari", "Karur", "Krishnagiri", "Madurai", "Mayiladuthurai",
  "Nagapattinam", "Namakkal", "Nilgiris", "Perambalur", "Pudukkottai",
  "Ramanathapuram", "Ranipet", "Salem", "Sivaganga", "Tenkasi",
  "Thanjavur", "Theni", "Thoothukudi", "Tiruchirappalli", "Tirunelveli",
  "Tirupathur", "Tiruppur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur",
  "Vellore", "Viluppuram", "Virudhunagar",
];

export const FEE_STATUS_LABEL: Record<string, string> = {
  full: "Full Fees Paid",
  half: "Half Fees Paid",
};

/** Balance deadline for an admission date (UTC math, no timezone drift). */
export function balanceDueDateFor(dateOfAdmission?: string, feeStatus?: string): string {
  const [y, m, d] = (dateOfAdmission || "").split("-").map(Number);
  if (feeStatus !== "half" || !y || !m || !d) return "";
  return new Date(Date.UTC(y, m - 1, d + BALANCE_FEE_DAYS)).toISOString().slice(0, 10);
}

/** "2027-01-12" → "12 January 2027" (UTC, no timezone drift). */
export function longDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// ─────────────────────────────────────────────────────────────
// SECTION 06: DECLARATION & CONFIRMATION
// ─────────────────────────────────────────────────────────────
export interface TermsAndConditions {
  version?: string;
  agreedAllTerms: boolean;
  term1?: boolean;
  term2?: boolean;
  term3?: boolean;
  term4?: boolean;
  term5?: boolean;
  term6?: boolean;
  term7?: boolean;
  term8?: boolean;
  term9?: boolean;
  term10?: boolean;
}

// ─────────────────────────────────────────────────────────────
// COMBINED ENROLLMENT FORM & APPLICATION
// ─────────────────────────────────────────────────────────────
export interface EnrollmentForm {
  id: string;
  createdAt: Timestamp | Date | any;
  updatedAt: Timestamp | Date | any;
  status: "submitted" | "approved" | "rejected" | "draft" | "completed";
  approvalStatus: "pending" | "approved" | "rejected";
  approvedAt?: string;
  approvedBy?: string;
  rejectionReason?: string;
  submittedBy: string;
  submittedAt?: Timestamp | Date | any;
  submittedAtIso?: string;
  batchId: string;
  batchName?: string;
  courseName?: string;
  scheduledFormId?: string;
  scheduledFormTitle?: string;
  formVersion?: string;
  inviteToken?: string;

  // Login credentials of older records. New enrollments have none.
  portalUsername?: string;
  portalPassword?: string; // Legacy only — never stored on new records
  portalPasswordHash?: string;
  studentId?: string;
  studentDocId?: string;

  // Form Sections
  personalDetails: PersonalDetails;
  addressDetails: AddressDetails;
  educationalDetails: EducationalDetails;
  demographicDetails: DemographicDetails;
  otherDetails: DemographicDetails;
  batchDetails: BatchDetails;
  termsAndConditions: TermsAndConditions;
  declarationTerms?: string[];
  declarationText?: string;

  // Shareable link info
  shareableLink?: string;
  shareableTokenExpiry?: Timestamp | Date;
}

// ─────────────────────────────────────────────────────────────
// FORM SUBMISSION DTO
// ─────────────────────────────────────────────────────────────
export interface EnrollmentFormDTO {
  batchId: string;
  batchName?: string;
  courseName?: string;
  scheduledFormId?: string;
  scheduledFormTitle?: string;
  inviteToken?: string;
  preferredUsername?: string;
  personalDetails: PersonalDetails;
  addressDetails: AddressDetails;
  educationalDetails: EducationalDetails;
  demographicDetails: DemographicDetails;
  otherDetails?: DemographicDetails;
  batchDetails?: BatchDetails;
  termsAndConditions: TermsAndConditions;
  declarationTerms?: string[];
  declarationText?: string;
}

// ─────────────────────────────────────────────────────────────
// SHAREABLE LINK DTO
// ─────────────────────────────────────────────────────────────
export interface ShareableFormLink {
  id: string;
  formId: string;
  batchId: string;
  batchName?: string;
  scheduledFormId?: string;
  label?: string;
  token: string;
  oneTime?: boolean;
  used?: boolean;
  usedByFormId?: string;
  createdAt: Timestamp | Date;
  createdAtMs?: number;
  expiresAt?: Timestamp | Date;
  expiresAtMs?: number;
  clickCount: number;
  lastClickedAt?: Timestamp | Date;
  status: "active" | "used" | "expired" | "revoked";
}

// ─────────────────────────────────────────────────────────────
// EXPORT OPTIONS
// ─────────────────────────────────────────────────────────────
export interface ExportOptions {
  batchIds: string[];
  dateRange?: {
    start: Date;
    end: Date;
  };
  includeFields: (keyof EnrollmentForm)[];
  format: "xlsx" | "csv" | "json";
}
