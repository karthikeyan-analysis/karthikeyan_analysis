import * as XLSX from "xlsx";
import { FEE_STATUS_LABEL, type EnrollmentForm } from "./enrollment-types";
import { formatDegreeName } from "./enrollment-form-components";
import { Timestamp } from "firebase/firestore";

/**
 * Convert enrollment forms to flat structure for Excel export
 */
function flattenEnrollmentForm(form: EnrollmentForm): Record<string, any> {
  const formatDate = (date: any): string => {
    if (!date) return "";
    if (date instanceof Timestamp)
      return date.toDate().toISOString().split("T")[0];
    if (date instanceof Date) return date.toISOString().split("T")[0];
    return String(date);
  };

  return {
    // Metadata
    "Form ID": form.id,
    Status: form.status,
    "Submitted By": form.submittedBy,
    "Batch ID": form.batchId,
    "Created At": formatDate(form.createdAt),
    "Updated At": formatDate(form.updatedAt),

    // Personal Details
    "Student Name": form.personalDetails.studentName,
    "Father's Name": form.personalDetails.fatherName,
    "Date of Birth":
      form.demographicDetails?.dateOfBirth ||
      (form.personalDetails as any).dateOfBirth ||
      "",
    Gender: form.personalDetails.gender,
    "Mobile No": form.personalDetails.mobileNo,
    "WhatsApp No": form.personalDetails.whatsappNo,
    "Telegram No": form.personalDetails.telegramNo || "",
    Email: form.personalDetails.email,
    "Photo URL": form.personalDetails.photoURL || "",

    // Address Details
    "Door No": form.addressDetails.doorNo,
    "Street/Nagar":
      form.addressDetails.streetName || form.addressDetails.streetNagar,
    City: form.addressDetails.city || form.addressDetails.taluk || "",
    Taluk: form.addressDetails.taluk || "",
    District: form.addressDetails.district,
    State: form.addressDetails.state || "Tamil Nadu",
    Pincode: form.addressDetails.pincode,

    // Educational Details (PDF 4-block + legacy summary)
    "UG Degree": form.educationalDetails?.qualifications?.ug?.degree || "",
    "UG Passing Year": form.educationalDetails?.qualifications?.ug?.passingYear || "",
    "UG Percentage": form.educationalDetails?.qualifications?.ug?.percentage || "",
    "PG Degree": form.educationalDetails?.qualifications?.pg?.degree || "",
    "PG Passing Year": form.educationalDetails?.qualifications?.pg?.passingYear || "",
    "PG Percentage": form.educationalDetails?.qualifications?.pg?.percentage || "",
    "B.Ed": form.educationalDetails?.qualifications?.bEd?.degree || "",
    "B.Ed Passing Year": form.educationalDetails?.qualifications?.bEd?.passingYear || "",
    "B.Ed Percentage": form.educationalDetails?.qualifications?.bEd?.percentage || "",
    "M.Phil Subject": form.educationalDetails?.qualifications?.mPhil?.subject || "",
    "M.Phil Passing Year": form.educationalDetails?.qualifications?.mPhil?.passingYear || "",
    "M.Phil Percentage": form.educationalDetails?.qualifications?.mPhil?.percentage || "",
    "Ph.D Subject": form.educationalDetails?.qualifications?.phd?.subject || "",
    "Ph.D Passing Year": form.educationalDetails?.qualifications?.phd?.passingYear || "",
    "Ph.D Percentage": form.educationalDetails?.qualifications?.phd?.percentage || "",
    "M.Phil / Ph.D": form.educationalDetails?.qualifications?.mPhilPhd?.degree || "",
    "M.Phil / Ph.D Passing Year": form.educationalDetails?.qualifications?.mPhilPhd?.passingYear || "",
    "M.Phil / Ph.D Percentage": form.educationalDetails?.qualifications?.mPhilPhd?.percentage || "",
    Education: (form.educationalDetails?.records || [])
      .map(
        (r) =>
          `${formatDegreeName(r.degree || r.tier) || "Degree"} (${r.major === "Other" ? r.otherMajor : r.major || r.majorStream || "Major"}: ${r.percentage || r.percentageOfMarks}% | PSTM: ${r.pstm || "No"} | Passing Year: ${r.passingYear || r.yearOfPassing || "—"})`,
      )
      .join("; "),

    // Other / Demographic Details
    "Marital Status":
      form.demographicDetails?.maritalStatus ||
      form.otherDetails?.maritalStatus ||
      "—",
    "Work Status":
      form.demographicDetails?.workStatus ||
      form.otherDetails?.workStatus ||
      "—",
    "Post Name": form.demographicDetails?.postName || "",
    "Department Name":
      form.demographicDetails?.departmentName ||
      form.otherDetails?.natureOfWork ||
      "",
    "TNPSC Experience": form.demographicDetails?.previousTnpscExperience || "—",

    // Portal Credentials & Status (never export plaintext passwords)
    "Student ID": form.studentId || "",
    "Portal Username": form.portalUsername || "",
    "Password Status": form.portalPasswordHash
      ? "Hashed (hidden)"
      : form.portalPassword
        ? "Legacy (reset required)"
        : "Not set",
    "Approval Status":
      form.approvalStatus ||
      (form.status === "approved" ? "approved" : "pending"),

    // Batch & Payment Details
    "Batch Name": form.batchDetails?.batchName || form.batchName || "",
    "Course Name": form.courseName || form.batchDetails?.courseName || "",
    "Former Student": form.batchDetails?.formerStudent || "",
    "Former Enrollment Year": form.batchDetails?.formerEnrollmentYear || "",
    "Former Batch Enrolled": form.batchDetails?.formerBatchType || "",
    "Date of Admission": form.batchDetails?.dateOfAdmission || "",
    "Fee Status": FEE_STATUS_LABEL[form.batchDetails?.feeStatus || ""] || "",
    "Balance Due Date": form.batchDetails?.balanceDueDate || "",
    "Date of Payment": form.batchDetails?.dateOfPayment || "",
    "Mode of Transaction": form.batchDetails?.modeOfTransaction || "",
    "Transaction ID": form.batchDetails?.transactionId || "",
    "Batch Start Date": form.batchDetails?.batchDurationStart || "",
    "Batch End Date": form.batchDetails?.batchDurationEnd || "",

    // Terms & Conditions
    "Terms Version": form.termsAndConditions.version || "",
    "All Terms Agreed": form.termsAndConditions.agreedAllTerms ? "Yes" : "No",
  };
}

/**
 * Export enrollment forms to Excel by badge/batch
 */
export async function exportEnrollmentFormsToExcel(
  forms: EnrollmentForm[],
  batchName?: string,
): Promise<void> {
  if (forms.length === 0) {
    alert("No enrollment forms to export");
    return;
  }

  // Group forms by batch
  const groupedByBatch = new Map<string, EnrollmentForm[]>();
  forms.forEach((form) => {
    const key = form.batchId || "Unknown";
    if (!groupedByBatch.has(key)) {
      groupedByBatch.set(key, []);
    }
    groupedByBatch.get(key)!.push(form);
  });

  // Create workbook
  const workbook = XLSX.utils.book_new();

  // Add a sheet for each batch
  groupedByBatch.forEach((batchForms, batchId) => {
    const flatData = batchForms.map((form) => flattenEnrollmentForm(form));
    const worksheet = XLSX.utils.json_to_sheet(flatData);

    // Auto-fit column widths
    const maxWidth = 30;
    const colWidths = Object.keys(flatData[0] || {}).map((key) => ({
      wch: Math.min(maxWidth, key.length + 2),
    }));
    worksheet["!cols"] = colWidths;

    // Add sheet to workbook
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      batchName || batchId.substring(0, 31), // Sheet name limit is 31 chars
    );
  });

  // Generate and download file
  const fileName = `Enrollment_Forms_${new Date().toISOString().split("T")[0]}.xlsx`;
  XLSX.writeFile(workbook, fileName);
}

/**
 * Export single batch enrollment forms
 */
export async function exportBatchEnrollmentForms(
  forms: EnrollmentForm[],
  batchName: string,
): Promise<void> {
  if (forms.length === 0) {
    alert(`No enrollment forms found for batch: ${batchName}`);
    return;
  }

  const flatData = forms.map((form) => flattenEnrollmentForm(form));
  const worksheet = XLSX.utils.json_to_sheet(flatData);

  // Auto-fit column widths
  const maxWidth = 30;
  const colWidths = Object.keys(flatData[0] || {}).map((key) => ({
    wch: Math.min(maxWidth, key.length + 2),
  }));
  worksheet["!cols"] = colWidths;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, batchName.substring(0, 31));

  const fileName = `${batchName}_Enrollments_${new Date().toISOString().split("T")[0]}.xlsx`;
  XLSX.writeFile(workbook, fileName);
}

/**
 * Export to CSV format
 */
export async function exportEnrollmentFormsToCSV(
  forms: EnrollmentForm[],
  fileName: string = "enrollment_forms.csv",
): Promise<void> {
  if (forms.length === 0) {
    alert("No enrollment forms to export");
    return;
  }

  const flatData = forms.map((form) => flattenEnrollmentForm(form));
  const worksheet = XLSX.utils.json_to_sheet(flatData);
  const csv = XLSX.utils.sheet_to_csv(worksheet);

  // Download CSV
  const element = document.createElement("a");
  element.setAttribute(
    "href",
    "data:text/csv;charset=utf-8," + encodeURIComponent(csv),
  );
  element.setAttribute("download", fileName);
  element.style.display = "none";
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
}
