import React, { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "../../../config/firebase";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  CheckCheck,
  KeyRound,
  Loader2,
  Camera,
  Trash2,
  Download,
  Smartphone,
  Upload,
} from "lucide-react";
import {
  BALANCE_FEE_DAYS,
  FEE_STATUS_LABEL,
  ADMISSION_TERMS_VERSION,
  ADMISSION_TERMS_URL,
  UG_DEGREES,
  PG_DEGREES,
  PASSING_YEARS,
  FORMER_STUDENT_YEARS,
  FORMER_BATCH_TYPES,
  PDF_WORK_STATUS_OPTIONS,
  balanceDueDateFor,
  longDate,
} from "../../features/enrollment/enrollment-types";
import { ADMISSION_TERMS_2027 } from "../../features/enrollment/admission-terms-2027";
import type {
  EnrollmentFormDTO,
  QualificationBlock,
} from "../../features/enrollment/enrollment-types";
import {
  getBatchById,
  getBatchEnrollmentConfig,
  getScheduledEnrollmentFormById,
  computeScheduledFormStatus,
  validateEnrollmentLink,
  submitBatchEnrollment,
} from "../../features/enrollment/enrollment-utils";
import { downloadEnrollmentPDF } from "../../features/enrollment/enrollment-pdf";

const INPUT_CLS =
  "w-full px-4 py-2.5 bg-white border border-slate-300 rounded-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 transition-all";
const SELECT_CLS =
  `${INPUT_CLS} appearance-none pr-10 bg-no-repeat bg-[position:right_1rem_center] bg-[length:1rem_1rem] bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%2364748b' stroke-width='2'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M19 9l-7 7-7-7'/%3E%3C/svg%3E")]`;
const LABEL_CLS = "block text-xs font-semibold text-slate-700 mb-1.5";
const SECTION_HEAD_CLS = "text-base font-bold text-slate-900";
const BADGE_CLS =
  "inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 tracking-wide";

function RequiredMark() {
  return <span className="text-slate-700 ml-0.5">*</span>;
}

const ACADEMIC_FIELDS = [
  { key: "ug", label: "UG Degree", degrees: UG_DEGREES },
  { key: "pg", label: "PG Degree", degrees: PG_DEGREES },
  { key: "bEd", label: "Bachelor of Education (B.Ed)", degree: "B.Ed" },
  { key: "mPhil", label: "M.Phil", degree: "M.Phil", hasSubject: true },
  { key: "phd", label: "Ph.D", degree: "Ph.D", hasSubject: true },
] as const;

type AcademicKey = (typeof ACADEMIC_FIELDS)[number]["key"];
type OptionalQualification = Exclude<AcademicKey, "ug" | "pg">;
type YesNo = "" | "yes" | "no";

function YesNoOptions({ name, value, onChange }: {
  name: string;
  value: YesNo;
  onChange: (value: YesNo) => void;
}) {
  return <div className="flex gap-4">
    {(["yes", "no"] as const).map((option) => (
      <label key={option} className="flex items-center gap-2 text-sm">
        <input type="radio" name={name} value={option} checked={value === option}
          onChange={() => onChange(option)} />
        {option === "yes" ? "Yes" : "No"}
      </label>
    ))}
  </div>;
}

// Every box has to be ticked: the 16 numbered terms, then the applicant's own two declarations.
const DECLARATIONS = [
  ...ADMISSION_TERMS_2027,
  { title: "", titleTa: "", text: "I confirm that all information provided in this application is accurate.", textTa: "" },
  { title: "", titleTa: "", text: "I agree to follow all institute rules, regulations and instructions.", textTa: "" },
];

export default function PublicEnrollmentForm() {
  const params = useParams<{ token?: string; batchId?: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Resolved link / batch context
  const [inviteToken, setInviteToken] = useState<string>("");
  const [inviteExpiresAtMs, setInviteExpiresAtMs] = useState<number | null>(null);
  const [scheduledFormId, setScheduledFormId] = useState<string>("");
  const [scheduledFormTitle, setScheduledFormTitle] = useState<string>("");
  const [courseName, setCourseName] = useState<string>("");
  const [selectedBatchName, setSelectedBatchName] = useState("");

  // Success screen state
  const [submittedResult, setSubmittedResult] = useState<{
    formId: string;
    username: string;
    password: string;
    studentId: string;
    fullPayload: EnrollmentFormDTO;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [appNotice, setAppNotice] = useState(false);

  // Photo state (optional per PDF)
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // 01 — Personal Information
  const [studentName, setStudentName] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">("Male");
  const [mobileNo, setMobileNo] = useState("");
  const [whatsappNo, setWhatsappNo] = useState("");
  const [email, setEmail] = useState("");

  // Residential Address
  const [doorNo, setDoorNo] = useState("");
  const [streetName, setStreetName] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [pincode, setPincode] = useState("");

  // 02 — Educational Information
  const [qualifications, setQualifications] = useState<Record<AcademicKey, QualificationBlock>>({
    ug: { degree: "", passingYear: "", percentage: "" },
    pg: { degree: "", passingYear: "", percentage: "" },
    bEd: { degree: "", passingYear: "", percentage: "" },
    mPhil: { degree: "", subject: "", passingYear: "", percentage: "" },
    phd: { degree: "", subject: "", passingYear: "", percentage: "" },
  });

  const [completed, setCompleted] = useState<Record<OptionalQualification, YesNo>>({
    bEd: "", mPhil: "", phd: "",
  });

  // Employment / Work Status
  const [workStatus, setWorkStatus] = useState<string>("");
  const [postName, setPostName] = useState("");
  const [departmentName, setDepartmentName] = useState("");

  // 03 — Course & Batch Selection
  const [formerStudent, setFormerStudent] = useState<"" | "yes" | "no">("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [formerEnrollmentYear, setFormerEnrollmentYear] = useState("");
  const [formerBatchType, setFormerBatchType] = useState("");
  const [dateOfAdmission, setDateOfAdmission] = useState(
    () => new Date().toLocaleDateString("en-CA"),
  );
  const [feeStatus, setFeeStatus] = useState<"" | "full" | "half">("");

  // Existing payment fields kept optional until client confirms sections 04 & 05
  const [dateOfPayment, setDateOfPayment] = useState("");
  const [modeOfTransaction, setModeOfTransaction] = useState("");
  const [transactionId, setTransactionId] = useState("");

  // 06 — Declaration & Confirmation
  const [ticked, setTicked] = useState<boolean[]>(() => DECLARATIONS.map(() => false));
  const tickedCount = ticked.filter(Boolean).length;
  const acceptedTerms = tickedCount === DECLARATIONS.length;
  const balanceDueDate = useMemo(
    () => balanceDueDateFor(dateOfAdmission, feeStatus),
    [dateOfAdmission, feeStatus],
  );

  // Resolve route (:token for per-student one-time invite, :batchId for batch / scheduled form)
  useEffect(() => {
    let cancelled = false;

    const resolve = async () => {
      setLoading(true);
      setError(null);
      try {
        if (params.token) {
          const check = await validateEnrollmentLink(params.token);
          if (cancelled) return;
          if (!check.valid) {
            setError(
              check.message ||
                "This application link is invalid, expired, or has already been used.",
            );
            setLoading(false);
            return;
          }
          setInviteToken(params.token);
          setInviteExpiresAtMs(check.expiresAtMs || null);

          if (check.scheduledFormId) {
            const sf = await getScheduledEnrollmentFormById(check.scheduledFormId);
            if (sf && !cancelled) {
              setScheduledFormId(sf.id);
              setScheduledFormTitle(sf.formTitle);
              setCourseName(sf.courseName || "");
              setSelectedBatchId(sf.batchId);
              setSelectedBatchName(sf.batchName || "");
              setLoading(false);
              return;
            }
          }
          setLoading(false);
          return;
        }

        const lookupId = params.batchId || "";
        if (!lookupId) {
          setError("No enrollment form or batch specified. Please check the link.");
          setLoading(false);
          return;
        }

        // 1. Check Scheduled Enrollment Form ID
        const scheduledForm = await getScheduledEnrollmentFormById(lookupId);
        if (scheduledForm && !cancelled) {
          const statusCheck = computeScheduledFormStatus(scheduledForm);
          if (statusCheck.status !== "active") {
            setError(
              statusCheck.message ||
                "Admissions for this form are currently closed.",
            );
            setLoading(false);
            return;
          }
          setScheduledFormId(scheduledForm.id);
          setScheduledFormTitle(scheduledForm.formTitle);
          setCourseName(scheduledForm.courseName || "");
          setSelectedBatchId(scheduledForm.batchId);
          setSelectedBatchName(scheduledForm.batchName || "");
          setLoading(false);
          return;
        }

        // 2. Direct Batch Link (/enroll/:batchId)
        const [batch, cfg] = await Promise.all([
          getBatchById(lookupId),
          getBatchEnrollmentConfig(lookupId),
        ]);
        if (cancelled) return;
        if (!batch) {
          setError(
            "The requested batch was not found. Please contact the administrator.",
          );
          setLoading(false);
          return;
        }
        if (cfg && cfg.isOpen === false) {
          setError(
            "Enrollment for this batch is currently closed by the administrator.",
          );
          setLoading(false);
          return;
        }
        setSelectedBatchId(batch.id);
        setCourseName(cfg?.courseName || batch.name);
        setSelectedBatchName(batch.name);
      } catch (err: any) {
        console.error("Failed to load enrollment form:", err);
        if (!cancelled) {
          setError("Failed to load enrollment form. Please try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void resolve();
    return () => {
      cancelled = true;
    };
  }, [params.batchId, params.token]);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoError("Please select a valid image file (JPG, PNG, or WEBP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError("Image file size exceeds 5MB limit.");
      return;
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setPhotoError(null);
  };

  const updateQual = (
    key: AcademicKey,
    field: keyof QualificationBlock,
    value: string,
  ) => {
    setQualifications((prev) => ({
      ...prev,
      [key]: { ...prev[key], [field]: value },
    }));
  };

  const validate = (): string[] => {
    const errs: string[] = [];

    // 01 Personal Information
    if (!studentName.trim()) errs.push("Student Name is required.");
    if (!fatherName.trim()) errs.push("Father's Name is required.");
    if (!/^\d{10}$/.test(mobileNo)) errs.push("Mobile Number must be exactly 10 digits.");
    if (whatsappNo && !/^\d{10}$/.test(whatsappNo)) errs.push("WhatsApp Number must be exactly 10 digits.");
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.push("A valid Email Address is required.");
    }
    if (!doorNo.trim()) errs.push("Door No. is required.");
    if (!streetName.trim()) errs.push("Street Name is required.");
    if (!city.trim()) errs.push("City is required.");
    if (!district.trim()) errs.push("District is required.");
    if (!/^\d{6}$/.test(pincode.trim())) {
      errs.push("PIN Code must be exactly 6 digits.");
    }

    for (const item of ACADEMIC_FIELDS) {
      const detail = qualifications[item.key];
      if (item.key === "pg" && !detail.degree) continue;
      if ("degree" in item) {
        const answer = completed[item.key as OptionalQualification];
        if (!answer) errs.push(`Select Yes or No for ${item.label}.`);
        if (answer !== "yes") continue;
        if ("hasSubject" in item && !detail.subject?.trim()) {
          errs.push(`${item.label} subject is required.`);
        }
      } else if (!item.degrees.includes(detail.degree)) {
        errs.push(`Select a valid ${item.label}.`);
        continue;
      }
      if (!PASSING_YEARS.includes(detail.passingYear)) {
        errs.push(`${item.label} passing year must be between 1990 and 2026.`);
      }
      const marks = Number(detail.percentage);
      if (!detail.percentage.trim() || !Number.isFinite(marks) || marks < 0 || marks > 100) {
        errs.push(`${item.label} marks must be between 0 and 100.`);
      }
    }

    // Employment / Work Status
    if (!workStatus) errs.push("Current Work Status is required.");
    if (workStatus === "Government Employee") {
      if (!postName.trim()) errs.push("Post Name is required for Government Employee.");
      if (!departmentName.trim()) {
        errs.push("Department is required for Government Employee.");
      }
    }

    // 03 Course & Batch Selection
    if (!formerStudent) {
      errs.push("Are you a former student of Karthikeyan Analysis Study Circle? is required.");
    }
    if (formerStudent === "yes" && (!FORMER_STUDENT_YEARS.includes(formerEnrollmentYear) ||
        !FORMER_BATCH_TYPES.includes(formerBatchType))) {
      errs.push("Select the year and batch type of your previous enrollment.");
    }
    if (!dateOfAdmission) errs.push("Date of Admission is required.");
    if (!acceptedTerms) errs.push("Please tick every box in Declaration & Confirmation.");

    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors([]);

    const errs = validate();
    if (errs.length > 0) {
      setFormErrors(errs);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    try {
      let uploadedPhotoUrl = "";
      if (photoFile) {
        const ext = photoFile.name.split(".").pop() || "jpg";
        const safeName = `passport_${Date.now()}_${Math.random().toString(36).slice(2, 9)}.${ext}`;
        const fileRef = ref(storage, `enrollmentPhotos/${safeName}`);
        await uploadBytes(fileRef, photoFile, {
          contentType: photoFile.type || "image/jpeg",
          cacheControl: "public,max-age=31536000",
        });
        uploadedPhotoUrl = await getDownloadURL(fileRef);
      }

      const submittedQualifications = { ...qualifications };
      for (const item of ACADEMIC_FIELDS) {
        if ("degree" in item) {
          const key = item.key as OptionalQualification;
          submittedQualifications[key] = completed[key] === "yes"
            ? { ...qualifications[key], degree: item.degree, completed: "yes" }
            : { degree: "", passingYear: "", percentage: "", completed: "no" };
        }
      }
      if (!qualifications.pg.degree) submittedQualifications.pg = { degree: "", passingYear: "", percentage: "" };
      const eduRecords = ACADEMIC_FIELDS.flatMap(({ key, label }) => {
        const detail = submittedQualifications[key];
        return detail.degree ? [{
          tier: key === "ug" ? "UG" : key === "pg" ? "PG" : label,
          degree: detail.degree,
          major: detail.subject?.trim() || "",
          percentage: detail.percentage,
          percentageOfMarks: detail.percentage,
          passingYear: detail.passingYear,
          yearOfPassing: detail.passingYear,
          pstm: "No",
        }] : [];
      });

      const payload: EnrollmentFormDTO = {
        batchId: selectedBatchId,
        batchName: selectedBatchName,
        courseName: courseName || selectedBatchName,
        scheduledFormId: scheduledFormId || undefined,
        scheduledFormTitle: scheduledFormTitle || undefined,
        inviteToken: inviteToken || undefined,
        personalDetails: {
          studentName: studentName.trim(),
          candidateName: studentName.trim(),
          initials: "",
          fatherName: fatherName.trim(),
          dateOfBirth,
          gender,
          mobileNo: mobileNo.trim(),
          whatsappNo: whatsappNo.trim(),
          email: email.trim().toLowerCase(),
          photoURL: uploadedPhotoUrl,
        },
        addressDetails: {
          doorNo: doorNo.trim(),
          streetName: streetName.trim(),
          streetNagar: streetName.trim(),
          city: city.trim(),
          taluk: city.trim(),
          district: district.trim(),
          pincode: pincode.trim(),
          state: "Tamil Nadu",
        },
        educationalDetails: {
          qualifications: submittedQualifications,
          records: eduRecords,
        },
        demographicDetails: {
          dateOfBirth,
          maritalStatus: "",
          workStatus,
          postName: workStatus === "Government Employee" ? postName.trim() : "",
          departmentName:
            workStatus === "Government Employee" ? departmentName.trim() : "",
          previousTnpscExperience: "",
        },
        batchDetails: {
          batchName: selectedBatchName,
          courseName: courseName || selectedBatchName,
          formerStudent,
          formerEnrollmentYear: formerStudent === "yes" ? formerEnrollmentYear : "",
          formerBatchType: formerStudent === "yes" ? formerBatchType : "",
          dateOfAdmission,
          feeStatus,
          balanceDueDate,
          dateOfPayment: dateOfPayment.trim(),
          modeOfTransaction: modeOfTransaction.trim(),
          transactionId: transactionId.trim(),
        },
        termsAndConditions: { agreedAllTerms: acceptedTerms, version: ADMISSION_TERMS_VERSION },
      };

      const res = await submitBatchEnrollment(payload);
      setSubmittedResult({
        formId: res.formId,
        username: res.username,
        password: res.password,
        studentId: res.studentId,
        fullPayload: {
          ...payload,
          batchDetails: {
            ...payload.batchDetails!,
            balanceDueDate: res.balanceDueDate ?? payload.batchDetails?.balanceDueDate,
          },
        },
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      console.error("Enrollment submission error:", err);
      const msg =
        err?.message ||
        "Failed to submit application form. Please check your details and try again.";
      setFormErrors([msg]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCreds = () => {
    if (!submittedResult) return;
    const text = `Karthikeyan Analysis Study Circle\nStudent ID: ${submittedResult.studentId}\nUsername: ${submittedResult.username}\nPassword: ${submittedResult.password}\nStatus: Pending Admin Approval`;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 2500);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-9 h-9 animate-spin mx-auto text-emerald-700" />
          <p className="text-sm font-medium text-slate-600">
            Loading admission form...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            Application Link Unavailable
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => navigate("/login")}
            className="w-full py-2.5 rounded-full bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition"
          >
            Go to Student Login
          </button>
        </div>
      </div>
    );
  }

  // SUCCESS SCREEN (PDF page 5 bottom)
  if (submittedResult) {
    return (
      <div className="min-h-screen bg-slate-100 py-8 px-4">
        <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-10 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-emerald-50 border-2 border-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Application Successfully Submitted
            </h1>
            <p className="text-sm text-slate-500">
              Welcome to Karthikeyan Analysis Study Circle!
            </p>
          </div>

          {/* Credentials (shown once; stored hashed on server) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <KeyRound className="w-4 h-4 text-emerald-700" />
                <span>Your Login Credentials</span>
              </div>
              <button
                type="button"
                onClick={handleCopyCreds}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
              >
                {copiedCreds ? (
                  <>
                    <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                <span className="text-slate-500 block">Student ID</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {submittedResult.studentId}
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                <span className="text-slate-500 block">Username</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {submittedResult.username}
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                <span className="text-slate-500 block">Password</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {submittedResult.password}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Please save this password now — for security it is stored hashed
              and cannot be viewed again. Your account status is{" "}
              <strong>Pending Admin Approval</strong>; login will be enabled
              once approved.
            </p>
          </div>

          {/* Download Your Documents */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Download Your Documents
            </h2>
            <button
              type="button"
              onClick={() => {
                downloadEnrollmentPDF({
                  id: submittedResult.formId,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                  status: "submitted",
                  approvalStatus: "pending",
                  submittedBy: submittedResult.fullPayload.personalDetails.email,
                  formVersion: "pdf-2027",
                  portalUsername: submittedResult.username,
                  studentId: submittedResult.studentId,
                  otherDetails: submittedResult.fullPayload.demographicDetails,
                  ...submittedResult.fullPayload,
                } as any);
              }}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold tracking-wide transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              DOWNLOAD YOUR APPLICATION FORM (PDF)
            </button>
          </div>

          {/* Install Karthikeyan Analysis App Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-center space-y-3">
            <Smartphone className="w-7 h-7 text-emerald-700 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                Install Karthikeyan Analysis App
              </h3>
              <p className="text-xs text-slate-500">
                Install our student app for easy access to classes, CBT tests,
                results and study materials.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAppNotice(true)}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold tracking-wide transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              INSTALL STUDENT APP
            </button>
            <p className="text-[11px] text-slate-500">Android • iPhone</p>
            {appNotice && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                The hosted app download link will be shared by the institute
                shortly.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-6 sm:py-10 px-3 sm:px-6">
      <div className="max-w-2xl mx-auto">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 sm:px-8 pt-6 pb-4 border-b border-slate-200 text-center">
            <h1 className="text-xl sm:text-2xl font-bold tracking-wide text-slate-800 uppercase">
              STUDENT ADMISSION FORM
            </h1>
            {inviteExpiresAtMs && (
              <p className="text-[11px] text-amber-700 font-medium mt-1">
                One-time application link · expires at{" "}
                {new Date(inviteExpiresAtMs).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>

          <div className="p-5 sm:p-8 space-y-8">
            {/* Validation Errors */}
            {formErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 flex items-start gap-2.5"
              >
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold">Please fix the following errors:</p>
                  <ul className="list-disc list-inside space-y-0.5">
                    {formErrors.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* ── 01 — Personal Information ── */}
            <section className="space-y-4">
              <h2 className={SECTION_HEAD_CLS}>01 — Personal Information</h2>

              <div>
                <label htmlFor="studentName" className={LABEL_CLS}>
                  Student Name <RequiredMark />
                </label>
                <input
                  id="studentName"
                  type="text"
                  className={INPUT_CLS}
                  placeholder="Enter full name"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value.toUpperCase())}
                />
              </div>

              <div>
                <label htmlFor="fatherName" className={LABEL_CLS}>
                  Father&apos;s Name <RequiredMark />
                </label>
                <input
                  id="fatherName"
                  type="text"
                  className={INPUT_CLS}
                  placeholder="Enter father's name"
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value.toUpperCase())}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="dateOfBirth" className={LABEL_CLS}>
                    Date of Birth
                  </label>
                  <input
                    id="dateOfBirth"
                    type="date"
                    className={INPUT_CLS}
                    placeholder="Select date..."
                    aria-label="Date of Birth"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="gender" className={LABEL_CLS}>
                    Gender
                  </label>
                  <select
                    id="gender"
                    className={SELECT_CLS}
                    value={gender}
                    onChange={(e) =>
                      setGender(e.target.value as "Male" | "Female" | "Other")
                    }
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="mobileNo" className={LABEL_CLS}>
                  Mobile Number <RequiredMark />
                </label>
                <input
                  id="mobileNo"
                  type="tel"
                  inputMode="numeric"
                  className={INPUT_CLS}
                  placeholder="Enter mobile number"
                  value={mobileNo}
                  onChange={(e) => setMobileNo(e.target.value.replace(/\D/g, "").slice(0, 10))}
                />
              </div>

              <div>
                <label htmlFor="whatsappNo" className={LABEL_CLS}>
                  WhatsApp Number
                </label>
                <input
                  id="whatsappNo"
                  type="tel"
                  inputMode="numeric"
                  className={INPUT_CLS}
                  placeholder="Enter WhatsApp number"
                  value={whatsappNo}
                  onChange={(e) => setWhatsappNo(e.target.value.replace(/\D/g, "").slice(0, 10))}
                />
              </div>

              <div>
                <label htmlFor="email" className={LABEL_CLS}>
                  Email Address <RequiredMark />
                </label>
                <input
                  id="email"
                  type="email"
                  className={INPUT_CLS}
                  placeholder="Enter email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {/* Residential Address */}
              <div className="pt-2 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Residential Address
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="doorNo" className={LABEL_CLS}>
                      Door No. <RequiredMark />
                    </label>
                    <input
                      id="doorNo"
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Door number"
                      value={doorNo}
                      onChange={(e) => setDoorNo(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="streetName" className={LABEL_CLS}>
                      Street Name <RequiredMark />
                    </label>
                    <input
                      id="streetName"
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Street name"
                      value={streetName}
                      onChange={(e) => setStreetName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="city" className={LABEL_CLS}>
                      City <RequiredMark />
                    </label>
                    <input
                      id="city"
                      type="text"
                      className={INPUT_CLS}
                      placeholder="City"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="district" className={LABEL_CLS}>
                      District <RequiredMark />
                    </label>
                    <input
                      id="district"
                      type="text"
                      className={INPUT_CLS}
                      placeholder="District"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="pincode" className={LABEL_CLS}>
                    PIN Code <RequiredMark />
                  </label>
                  <input
                    id="pincode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className={INPUT_CLS}
                    placeholder="6-digit PIN code"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </div>
              </div>

              {/* Passport Size Photo Upload */}
              <div className="pt-2">
                <label className={LABEL_CLS}>Upload Passport Size Photo</label>
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-20 h-24 rounded-lg border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                    {photoPreview ? (
                      <img
                        src={photoPreview}
                        alt="Passport photo preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 text-center sm:text-left space-y-2">
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                      <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{photoPreview ? "Change Photo" : "Choose Photo"}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/jpg"
                          className="hidden"
                          onChange={handlePhotoSelect}
                        />
                      </label>
                      {photoPreview && (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-full border border-slate-300 bg-white text-rose-600 text-xs font-medium hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      JPG, PNG or WEBP · Max 5MB
                    </p>
                    {photoError && (
                      <p className="text-xs text-rose-600 font-medium">{photoError}</p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <hr className="border-slate-200" />

            {/* ── 02 — Educational Information ── */}
            <section className="space-y-6">
              <div>
                <h2 className={SECTION_HEAD_CLS}>02 — Educational Information</h2>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-1">
                  ACADEMIC QUALIFICATION DETAILS
                </p>
              </div>

              {ACADEMIC_FIELDS.map((item) => {
                const detail = qualifications[item.key];
                const optional = "degree" in item;
                const answer = optional ? completed[item.key as OptionalQualification] : "";
                const showDetails = optional ? answer === "yes" : item.key === "ug" || !!detail.degree;
                return (
                  <fieldset key={item.key} className="space-y-3 border-b border-slate-100 pb-5 last:border-b-0">
                    <legend className={LABEL_CLS}>{item.label}{item.key !== "pg" && <RequiredMark />}</legend>
                    {optional ? (
                      <YesNoOptions name={item.key} value={answer} onChange={(value) =>
                        setCompleted((previous) => ({ ...previous, [item.key]: value }))} />
                    ) : (
                      <select aria-label={item.label} id={`${item.key}-degree`} className={SELECT_CLS}
                        value={detail.degree} onChange={(e) => updateQual(item.key, "degree", e.target.value)}>
                        <option value="">Select {item.label}</option>
                        {item.degrees.map((degree) => <option key={degree}>{degree}</option>)}
                      </select>
                    )}
                    {showDetails && (
                      <>
                        {"hasSubject" in item && <div>
                          <label htmlFor={`${item.key}-subject`} className={LABEL_CLS}>Subject <RequiredMark /></label>
                          <input id={`${item.key}-subject`} className={INPUT_CLS} value={detail.subject}
                            onChange={(e) => updateQual(item.key, "subject", e.target.value)} />
                        </div>}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div>
                            <label htmlFor={`${item.key}-year`} className={LABEL_CLS}>Passing Year <RequiredMark /></label>
                            <select id={`${item.key}-year`} className={SELECT_CLS} value={detail.passingYear}
                              onChange={(e) => updateQual(item.key, "passingYear", e.target.value)}>
                              <option value="">Select year</option>
                              {PASSING_YEARS.map((year) => <option key={year}>{year}</option>)}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`${item.key}-pct`} className={LABEL_CLS}>Percentage of Marks <RequiredMark /></label>
                            <input id={`${item.key}-pct`} type="number" step="any" min={0} max={100}
                              className={INPUT_CLS} placeholder="Enter percentage" value={detail.percentage}
                              onChange={(e) => updateQual(item.key, "percentage", e.target.value)} />
                          </div>
                        </div>
                      </>
                    )}
                  </fieldset>
                );
              })}
            </section>

            <hr className="border-slate-200" />

            {/* ── Employment / Work Status ── */}
            <section className="space-y-4">
              <h2 className={SECTION_HEAD_CLS}>Employment / Work Status</h2>

              <div className="rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <fieldset className="space-y-2.5">
                  <legend className={LABEL_CLS}>
                    Current Work Status <RequiredMark />
                  </legend>
                  <div className="space-y-2.5">
                    {PDF_WORK_STATUS_OPTIONS.map((opt) => (
                      <label
                        key={opt}
                        className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer select-none"
                      >
                        <input
                          type="radio"
                          name="workStatus"
                          value={opt}
                          checked={workStatus === opt}
                          onChange={() => setWorkStatus(opt)}
                          className="w-4 h-4 accent-slate-900"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {workStatus === "Government Employee" && (
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <span className={BADGE_CLS}>Additional Details Required</span>
                    <div>
                      <label htmlFor="postName" className={LABEL_CLS}>
                        Post Name <RequiredMark />
                      </label>
                      <input
                        id="postName"
                        type="text"
                        className={INPUT_CLS}
                        placeholder="Enter your government post name"
                        value={postName}
                        onChange={(e) => setPostName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="departmentName" className={LABEL_CLS}>
                        Department <RequiredMark />
                      </label>
                      <input
                        id="departmentName"
                        type="text"
                        className={INPUT_CLS}
                        placeholder="Enter department name"
                        value={departmentName}
                        onChange={(e) => setDepartmentName(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            <hr className="border-slate-200" />

            {/* ── 03 — Course & Batch Selection ── */}
            <section className="space-y-4">
              <div className="space-y-2">
                <h2 className={SECTION_HEAD_CLS}>03 — Course Enrollment</h2>
                <span className={BADGE_CLS}>COURSE ENROLLMENT</span>
              </div>

              <fieldset className="space-y-2">
                <legend className={LABEL_CLS}>
                  Are you a former student of Karthikeyan Analysis Study Circle?{" "}
                  <RequiredMark />
                </legend>
                <div className="flex items-center gap-6 text-sm text-slate-800">
                  {(["yes", "no"] as const).map((v) => (
                    <label
                      key={v}
                      className="flex items-center gap-2 cursor-pointer select-none"
                    >
                      <input
                        type="radio"
                        name="formerStudent"
                        value={v}
                        checked={formerStudent === v}
                        onChange={() => setFormerStudent(v)}
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span>{v === "yes" ? "Yes" : "No"}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {formerStudent === "yes" && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="formerEnrollmentYear" className={LABEL_CLS}>Previous enrollment year <RequiredMark /></label>
                    <select id="formerEnrollmentYear" className={SELECT_CLS} value={formerEnrollmentYear}
                      onChange={(e) => setFormerEnrollmentYear(e.target.value)}>
                      <option value="">Select year</option>
                      {FORMER_STUDENT_YEARS.map((year) => <option key={year}>{year}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="formerBatchType" className={LABEL_CLS}>Batch Enrolled <RequiredMark /></label>
                    <select id="formerBatchType" className={SELECT_CLS} value={formerBatchType}
                      onChange={(e) => setFormerBatchType(e.target.value)}>
                      <option value="">Select previous batch type</option>
                      {FORMER_BATCH_TYPES.map((type) => <option key={type}>{type}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="dateOfAdmission" className={LABEL_CLS}>
                  Date of Admission <RequiredMark />
                </label>
                <input
                  id="dateOfAdmission"
                  type="date"
                  className={INPUT_CLS}
                  value={dateOfAdmission}
                  onChange={(e) => setDateOfAdmission(e.target.value)}
                />
              </div>

              <fieldset className="space-y-2.5 pt-1">
                <legend className={LABEL_CLS}>Fee Payment Status</legend>
                <div className="space-y-2 text-sm text-slate-800">
                  {(["full", "half"] as const).map((v) => (
                    <label
                      key={v}
                      className="flex items-center gap-3 cursor-pointer select-none"
                    >
                      <input
                        type="radio"
                        name="feeStatus"
                        value={v}
                        checked={feeStatus === v}
                        onChange={() => setFeeStatus(v)}
                        className="w-4 h-4 accent-slate-900"
                      />
                      <span>{FEE_STATUS_LABEL[v]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {balanceDueDate && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">
                    Balance Fee Payment Deadline
                  </p>
                  <p className="text-lg font-bold text-emerald-700">
                    {longDate(balanceDueDate)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {BALANCE_FEE_DAYS} days from the date of admission.
                  </p>
                </div>
              )}

              {/* Existing optional payment fields retained pending client clarification on missing sections 04 & 05 */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <p className="text-xs font-semibold text-slate-500">
                  Payment Details (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="dateOfPayment" className={LABEL_CLS}>
                      Date of Payment
                    </label>
                    <input
                      id="dateOfPayment"
                      type="date"
                      className={INPUT_CLS}
                      value={dateOfPayment}
                      onChange={(e) => setDateOfPayment(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="modeOfTransaction" className={LABEL_CLS}>
                      Mode of Transaction
                    </label>
                    <select
                      id="modeOfTransaction"
                      className={SELECT_CLS}
                      value={modeOfTransaction}
                      onChange={(e) => setModeOfTransaction(e.target.value)}
                    >
                      <option value="">Select mode...</option>
                      <option value="UPI">UPI</option>
                      <option value="Online Payment">Online Payment</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="Debit Card">Debit Card</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="transactionId" className={LABEL_CLS}>
                    Transaction ID / UTR No.
                  </label>
                  <input
                    id="transactionId"
                    type="text"
                    className={INPUT_CLS}
                    placeholder="Enter transaction ID / UTR"
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                  />
                </div>
              </div>
            </section>

            <hr className="border-slate-200" />

            {/* ── 06 — Declaration & Confirmation ── */}
            <section className="space-y-4">
              <h2 className={SECTION_HEAD_CLS}>06 — Declaration &amp; Confirmation</h2>
              <a href={ADMISSION_TERMS_URL} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 underline">
                <Download className="h-4 w-4" /> Open the original Terms &amp; Conditions PDF
              </a>
              <p className="text-xs text-slate-600">Please read and accept each term individually:</p>
              <div className="divide-y divide-slate-100 border-b border-slate-100">
                {DECLARATIONS.map((term, i) => (
                  <label key={i} className="flex cursor-pointer items-start gap-3 py-3 text-sm text-slate-700">
                    <input type="checkbox" checked={ticked[i]}
                      onChange={(e) => {
                        const { checked } = e.target;
                        setTicked((prev) => prev.map((v, j) => (j === i ? checked : v)));
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700" />
                    <span className="space-y-1">
                      {term.title && (
                        <span className="block font-semibold text-slate-900">
                          {i + 1}. {term.title} / {term.titleTa}
                        </span>
                      )}
                      <span className="block">{term.title ? "" : `${i + 1}. `}{term.text}</span>
                      {term.textTa && <span className="block" lang="ta">{term.textTa}</span>}
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-xs font-semibold text-slate-600" aria-live="polite">
                {tickedCount} / {DECLARATIONS.length} accepted
              </p>

              <div className="pt-2 space-y-2.5">
                <p className="text-xs font-bold text-slate-800">Final Submission</p>
                <button
                  type="submit"
                  disabled={submitting || !acceptedTerms}
                  className={`w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-full text-sm font-bold tracking-wide text-white transition ${
                    acceptedTerms && !submitting
                      ? "bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                      : "bg-emerald-700/50 cursor-not-allowed"
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      SUBMIT THE APPLICATION FORM
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>
        </form>
      </div>
    </div>
  );
}
