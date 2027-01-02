import {
  FEE_STATUS_LABEL,
  ADMISSION_TERMS_URL,
  ADMISSION_TERMS_VERSION,
  PDF_DECLARATION_TERMS,
  PDF_FINAL_DECLARATION_TEXT,
  longDate,
  type EnrollmentForm,
} from "./enrollment-types";
import { formatDegreeName } from "./enrollment-form-components";
import bannerImage from "../../../banner.jpeg";
import { ADMISSION_TERMS_2027 } from "./admission-terms-2027";

function fmt(val?: string) {
  return val?.trim() || "—";
}

function fmtDate(val?: string) {
  if (!val) return "—";
  try {
    return new Date(val).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return val;
  }
}

function row(label: string, value: string, half = false) {
  return `
    <div class="field${half ? " half" : ""}">
      <div class="field-label">${label}</div>
      <div class="field-value">${value}</div>
    </div>`;
}

export function downloadEnrollmentPDF(form: EnrollmentForm): void {
  const p = form.personalDetails || ({} as any);
  const a = form.addressDetails || ({} as any);
  const ed = form.educationalDetails || { records: [] };
  const o = form.demographicDetails || form.otherDetails || ({} as any);
  const b = form.batchDetails || ({} as any);
  const t = form.termsAndConditions || ({} as any);

  const bannerUrl =
    typeof bannerImage === "string" &&
    (bannerImage.startsWith("data:") || bannerImage.startsWith("http"))
      ? bannerImage
      : new URL(bannerImage, window.location.origin).href;

  const is2027 = t.version === ADMISSION_TERMS_VERSION;
  const isPdfV2 = form.formVersion === "pdf-v2" || is2027;
  const termsUrl = new URL(ADMISSION_TERMS_URL, window.location.origin).href;
  const activeTerms: string[] = isPdfV2
    ? PDF_DECLARATION_TERMS
    : (form as any).declarationTerms && (form as any).declarationTerms.length > 0
      ? (form as any).declarationTerms
      : (form as any).declarationText
        ? (form as any).declarationText
            .split("\n")
            .map((s: string) => s.trim())
            .filter(Boolean)
        : [
            "Fees once paid are strictly non-refundable under any circumstances.",
            "This batch consists entirely of LIVE Online Classes. If I miss any live class, daily recordings will be accessible only until the completion of the respective batch.",
            "All Class Tests and Mock Tests will be conducted exclusively in LIVE CBT Mode. No second attempt or question paper in PDF format will be provided.",
            "Since classes and tests are conducted in a LIVE monitored environment, I am required to keep my video ON throughout the test until completion.",
            "Test-related doubts, discussions, and clarifications will be addressed only during the designated time slots.",
            "Any misconduct, inappropriate behaviour, or disturbance during LIVE classes or tests may result in immediate removal/termination from the batch.",
            "I agree not to share, distribute, reproduce, or circulate any study materials provided by the institute with any other person.",
            "Class schedules and test schedules are subject to change depending on official examination dates or academic requirements.",
            "I will strictly adhere to the academic schedule, attendance requirements, and test rules prescribed by the institute for this batch.",
            "I confirm that I have read, understood, and agreed to all the terms and conditions and undertake to follow the rules of the institute throughout the course.",
          ];

  const termsAgreed = t.agreedAllTerms
    ? activeTerms.length
    : Object.values(t).filter(Boolean).length;

  const quals = (ed as any)?.qualifications;
  const educationRows = quals
    ? [
        ["UG Degree", quals.ug],
        ["PG Degree", quals.pg],
        ["Bachelor of Education (B.Ed)", quals.bEd],
        ["M.Phil / Ph.D", quals.mPhilPhd],
        ["M.Phil", quals.mPhil],
        ["Ph.D", quals.phd],
      ]
        .filter(([, q]: any) => q && (q.degree || q.passingYear || q.percentage))
        .map(
          ([label, q]: any) => `
      <tr>
        <td>${label}</td>
        <td>${fmt(q.subject ? `${q.degree} - ${q.subject}` : q.degree)}</td>
        <td>${q.percentage ? `${q.percentage}%` : "—"}</td>
        <td>${q.pstm || "—"}</td>
        <td>${fmt(q.passingYear)}</td>
      </tr>`,
        )
        .join("")
    : (ed?.records || [])
        .map(
          (r) => `
      <tr>
        <td>${formatDegreeName(r.degree || r.tier)}</td>
        <td>${r.major === "Other" ? r.otherMajor || "Other" : r.major || r.majorStream || "—"}</td>
        <td>${r.percentage || r.percentageOfMarks || "—"}%</td>
        <td>${r.pstm || "No"}</td>
        <td>${r.passingYear || r.yearOfPassing || "—"}</td>
      </tr>`,
        )
        .join("");

  const workStatusLabel: Record<string, string> = {
    private_emp: "Private Employee",
    govt_emp: "Government Employee",
    housewife: "Housewife",
    aspirant: "Aspirant / Student",
    "Government Employee": "Government Employee",
    "Private Employee": "Private Employee",
    "Full-time Aspirant": "Full-time Aspirant",
    "Home Maker": "Home Maker",
  };

  const modeLabel: Record<string, string> = {
    upi: "UPI",
    UPI: "UPI",
    "Online Payment": "Online Payment",
    online_payment: "Online Payment",
    credit_card: "Credit Card",
    "Credit Card": "Credit Card",
    debit_card: "Debit Card",
    "Debit Card": "Debit Card",
    bank_transfer: "Bank Transfer",
    cash: "Cash",
  };

  const photoBlock = p.photoURL
    ? `<img src="${p.photoURL}" style="width:100%;height:100%;object-fit:cover;border-radius:2px;" alt="Student Photo" />`
    : `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#94a3b8;font-size:8pt;background:#f8fafc;">
         <div style="font-size:20pt;margin-bottom:2px;">📷</div>
         <div>Affix Photo</div>
       </div>`;

  const signatureBlock = p.signatureURL
    ? `<img src="${p.signatureURL}" style="max-height:38px;max-width:140px;object-fit:contain;" alt="Signature" />`
    : `<div style="height:36px;"></div>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<base href="${window.location.origin}/" />
<title>Enrollment Form — ${p.studentName || form.id}</title>
<style>
  @page {
    size: A4;
    margin: 6mm 10mm 6mm 10mm;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    font-size: 8.5pt;
    color: #0f172a;
    background: #fff;
    line-height: 1.25;
  }

  /* ── Banner Container ── */
  .banner-wrap {
    text-align: center;
    border-bottom: 2px solid #1e3a8a;
    padding-bottom: 4px;
    margin-bottom: 6px;
    background: #ffffff;
  }
  .banner-img {
    max-width: 100%;
    max-height: 48px;
    width: auto;
    object-fit: contain;
    display: block;
    margin: 0 auto;
  }

  /* ── Header Row ── */
  .header-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 6px;
    margin-bottom: 6px;
    gap: 10px;
  }
  .header-left {
    flex: 1;
  }
  .doc-badge {
    display: inline-block;
    font-size: 6.5pt;
    font-weight: 700;
    color: #1e3a8a;
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    padding: 1.5px 6px;
    border-radius: 3px;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .header-title {
    font-size: 12pt;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.15;
  }
  .header-sub {
    font-size: 8pt;
    color: #475569;
    margin-top: 2px;
  }
  .meta-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 4px;
  }
  .meta-pill {
    font-size: 7pt;
    color: #334155;
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    padding: 1.5px 5px;
    border-radius: 3px;
  }

  .photo-box {
    width: 72px;
    height: 88px;
    border: 1.5px solid #94a3b8;
    border-radius: 3px;
    overflow: hidden;
    flex-shrink: 0;
    background: #f8fafc;
  }

  /* ── Sections ── */
  .section {
    margin-bottom: 6px;
    break-inside: avoid;
  }
  .section-title {
    background: #1e3a8a;
    color: #fff;
    font-size: 7.5pt;
    font-weight: 700;
    padding: 2.5px 7px;
    border-radius: 2px;
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 8px;
  }
  .field {
    width: calc(50% - 4px);
  }
  .field.full { width: 100%; }
  .field.third { width: calc(33.33% - 6px); }
  .field-label {
    font-size: 6.5pt;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    margin-bottom: 1px;
    font-weight: 600;
  }
  .field-value {
    font-size: 8pt;
    font-weight: 600;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 1px;
    min-height: 14px;
    color: #0f172a;
    word-break: break-word;
  }

  /* ── Education table ── */
  .edu-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 7.5pt;
  }
  .edu-table th {
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    padding: 3px 5px;
    text-align: left;
    font-size: 6.5pt;
    color: #334155;
    text-transform: uppercase;
    font-weight: 700;
  }
  .edu-table td {
    border: 1px solid #e2e8f0;
    padding: 3px 5px;
  }

  /* ── Two A4 sheets: details on page 1, terms and signature on page 2 ──
     Each .sheet is exactly one printable area. Its .flow is scaled by the
     script below so it fills that page without spilling onto another. */
  html, body { width: 190mm; }
  .sheet {
    width: 190mm;
    height: 283mm;
    overflow: hidden;
    position: relative;
  }
  .sheet + .sheet {
    break-before: page;
    page-break-before: always;
  }
  .flow {
    transform-origin: top left;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .flow > .section { margin-bottom: 0; }

  .terms-2027 { list-style: none; font-size: 7pt; color: #1e293b; margin-top: 4px; }
  .terms-2027 li { padding: 2.5px 0; border-bottom: 1px solid #e2e8f0; line-height: 1.3; }

  /* ── Terms ── */
  .terms-list {
    padding-left: 14px;
    font-size: 7pt;
    color: #475569;
  }
  .terms-list li {
    margin-bottom: 2px;
    line-height: 1.25;
  }

  /* ── Signature row ── */
  .sig-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-top: 10px;
    gap: 10px;
    break-inside: avoid;
  }
  .sig-box {
    flex: 1;
    text-align: center;
  }
  .sig-line {
    border-bottom: 1.5px solid #334155;
    min-height: 36px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 2px;
    margin-bottom: 3px;
  }
  .sig-label {
    font-size: 6.5pt;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    font-weight: 600;
  }

  .office-box {
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 5px 8px;
    font-size: 7pt;
    color: #475569;
    background: #f8fafc;
  }
  .office-label {
    font-size: 6.5pt;
    text-transform: uppercase;
    color: #64748b;
    letter-spacing: 0.3px;
    margin-bottom: 2px;
    font-weight: 700;
  }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="sheet">
<div class="flow">

<div class="banner-wrap">
  <img src="${bannerUrl}" alt="Karthikeyan Analysis Study Circle" class="banner-img" />
</div>

<div class="header-row">
  <div class="header-left">
    <div class="doc-badge">Student Admission Form</div>
    <div class="header-title">${fmt(p.studentName)}</div>
    <div class="header-sub">Batch: <strong>${fmt(b.batchName || form.batchName || form.courseName || "TNPSC Course")}</strong></div>
    <div class="meta-pills">
      <span class="meta-pill"><strong>Status:</strong> ${fmt((form.approvalStatus || form.status || "Pending").toUpperCase())}</span>
    </div>
  </div>
  <div class="photo-box">${photoBlock}</div>
</div>

<!-- 01. Personal Information -->
<div class="section">
  <div class="section-title">01 — Personal Information</div>
  <div class="fields">
    ${row("Student Name", fmt(p.studentName || p.candidateName))}
    ${p.initials ? row("Initials", fmt(p.initials)) : ""}
    ${row("Father's Name", fmt(p.fatherName))}
    ${row("Date of Birth", fmt((p as any).dateOfBirth || o.dateOfBirth ? longDate((p as any).dateOfBirth || o.dateOfBirth) : undefined))}
    ${row("Gender", fmt(p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : "Male"))}
    ${(p as any).community ? row("Community", fmt((p as any).community)) : ""}
    ${row("Mobile Number", fmt(p.mobileNo))}
    ${row("WhatsApp Number", fmt(p.whatsappNo))}
    ${p.telegramNo ? row("Telegram No.", fmt(p.telegramNo)) : ""}
    ${row("Email Address", fmt(p.email))}
  </div>
</div>

<!-- Residential Address -->
<div class="section">
  <div class="section-title">Residential Address</div>
  <div class="fields">
    ${row("Door No.", fmt(a.doorNo))}
    ${row("Street Name", fmt(a.streetName || (a as any).streetNagar))}
    ${a.taluk ? row("Taluk", fmt(a.taluk)) : ""}
    ${row("City", fmt((a as any).city || (a as any).taluk))}
    ${row("District", fmt(a.district))}
    ${row("PIN Code", fmt(a.pincode))}
  </div>
</div>

<!-- 02. Educational Information -->
<div class="section">
  <div class="section-title">02 — Educational Information</div>
  ${
    !educationRows
      ? `<p style="font-size:7.5pt;color:#94a3b8;padding:2px 0;">No education records provided.</p>`
      : quals
        ? `<table class="edu-table">
             <thead>
               <tr>
                 <th>Qualification</th>
                 <th>Degree / Details</th>
                 <th>Percentage of Marks</th>
                 <th>PSTM</th>
                 <th>Passing Year</th>
               </tr>
             </thead>
             <tbody>${educationRows}</tbody>
           </table>`
        : `<table class="edu-table">
             <thead>
               <tr>
                 <th>Degree</th>
                 <th>Major / Subject</th>
                 <th>% of Marks</th>
                 <th>PSTM Applicable</th>
                 <th>Passing Year</th>
               </tr>
             </thead>
             <tbody>${educationRows}</tbody>
           </table>`
  }
</div>

<!-- Employment / Work Status -->
<div class="section">
  <div class="section-title">Employment &amp; Marital Status</div>
  <div class="fields">
    ${row("Current Work Status", fmt(workStatusLabel[o.workStatus] || o.workStatus))}
    ${o.postName ? row("Post Name", fmt(o.postName)) : ""}
    ${(o as any).departmentName ? row("Department", fmt((o as any).departmentName)) : ""}
    ${o.maritalStatus ? row("Marital Status", fmt(o.maritalStatus)) : ""}
    ${!isPdfV2 && (o as any).previousTnpscExperience ? row("Previous TNPSC Exam", fmt((o as any).previousTnpscExperience)) : ""}
  </div>
</div>

<!-- 03. Course & Batch Selection -->
<div class="section">
  <div class="section-title">03 — Course &amp; Batch Selection</div>
  <div class="fields">
    ${row("Former Student of Karthikeyan Analysis Study Circle?", b.formerStudent ? (b.formerStudent === "yes" ? "Yes" : "No") : "—")}
    ${b.formerEnrollmentYear ? row("Former Enrollment Year", fmt(b.formerEnrollmentYear)) : ""}
    ${b.formerBatchType ? row("Former Batch Enrolled", fmt(b.formerBatchType)) : ""}
    ${b.batchName || form.batchName ? row("Assigned Batch", fmt(b.batchName || form.batchName)) : ""}
    ${row("Date of Admission", b.dateOfAdmission ? longDate(b.dateOfAdmission) : "—")}
    ${row("Fee Payment Status", b.feeStatus ? FEE_STATUS_LABEL[b.feeStatus] || b.feeStatus : "—")}
    ${b.balanceDueDate ? row("Balance Fee Payment Deadline", longDate(b.balanceDueDate)) : ""}
    ${b.dateOfPayment ? row("Date of Payment", fmtDate(b.dateOfPayment)) : ""}
    ${b.modeOfTransaction ? row("Mode of Transaction", fmt(modeLabel[b.modeOfTransaction] || b.modeOfTransaction)) : ""}
    ${b.transactionId ? row("Transaction ID / UTR", fmt(b.transactionId)) : ""}
  </div>
</div>

</div><!-- /.flow -->
</div><!-- /page 1 -->

<div class="sheet">
<div class="flow">

<!-- 04. Terms & Conditions (page 2) -->
${is2027 ? `
<div class="section">
  <div class="section-title">04 — Terms &amp; Conditions 2027</div>
  <p>${t.agreedAllTerms ? "Accepted" : "Not accepted"} &mdash; <a href="${termsUrl}">Open the original Terms &amp; Conditions PDF</a></p>
  <ol class="terms-2027">
    ${ADMISSION_TERMS_2027.map(
      (term, i) => `<li>
      <strong>${t.agreedAllTerms ? "☑" : "☐"} ${i + 1}. ${term.title} / ${term.titleTa}</strong>
      <div>${term.text}</div>
      <div lang="ta">${term.textTa}</div>
    </li>`,
    ).join("")}
  </ol>
</div>` : `
<div class="section">
  <div class="section-title">04 — Terms &amp; Conditions</div>
  <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
    <span style="font-size:8.5pt;font-weight:600;color:${termsAgreed >= activeTerms.length || t.agreedAllTerms ? "#16a34a" : "#dc2626"};">
      ${termsAgreed >= activeTerms.length || t.agreedAllTerms ? `${activeTerms.length} / ${activeTerms.length} terms agreed` : `${termsAgreed} / ${activeTerms.length} terms agreed`}
    </span>
    ${termsAgreed >= activeTerms.length || t.agreedAllTerms ? '<span style="color:#16a34a;font-size:8pt;">✓ All declarations accepted</span>' : ""}
  </div>
  <ol class="terms-list">
    ${activeTerms
      .map(
        (text, i) =>
          `<li style="color:${t.agreedAllTerms || t[`term${i + 1}` as keyof typeof t] ? "#1e293b" : "#94a3b8"};">${
            t.agreedAllTerms || t[`term${i + 1}` as keyof typeof t] ? "☑" : "☐"
          } ${text}</li>`,
      )
      .join("")}
  </ol>
  ${isPdfV2 ? `<p style="margin-top:5px;font-size:7pt;font-weight:600;color:#0f172a;">${t.agreedAllTerms ? "☑" : "☐"} ${PDF_FINAL_DECLARATION_TEXT}</p>` : ""}
</div>`}

<!-- Signature Section -->
<div class="sig-row">
  <div class="sig-box">
    <div class="sig-line">${signatureBlock}</div>
    <div class="sig-label">Student Signature</div>
  </div>
  <div class="sig-box">
    <div class="sig-line"></div>
    <div class="sig-label">Date</div>
  </div>
  <div style="flex:1.4;">
    <div class="office-label">For Office Verification Only</div>
    <div class="office-box">
      <div style="margin-bottom:4px;">Enrollment No: _____________________</div>
      <div style="margin-bottom:4px;">Verified by: _________________________</div>
      <div>Date: ____________________________</div>
    </div>
  </div>
</div>

</div><!-- /.flow -->
</div><!-- /page 2 -->

<script>
  // Fit each sheet's content onto its own A4 page and stretch it to fill it.
  // 1) find the largest scale (0.4x – 1.35x) at which the content still fits,
  // 2) then give .flow the full page height so the sections are spaced evenly
  //    (flex space-between) and the signature block sits at the bottom of page 2.
  function fitSheet(sheet) {
    var flow = sheet.querySelector(".flow");
    if (!flow) return;
    var W = sheet.clientWidth;
    var H = sheet.clientHeight;
    function fits(z) {
      flow.style.height = "auto";
      flow.style.width = W / z + "px";
      flow.style.transform = "scale(" + z + ")";
      return flow.offsetHeight * z <= H;
    }
    var lo = 0.4, hi = 1.35;
    if (fits(hi)) {
      lo = hi;
    } else {
      for (var i = 0; i < 14; i++) {
        var mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid; else hi = mid;
      }
    }
    fits(lo);
    flow.style.height = H / lo + "px";
  }
  function fitPages() {
    document.querySelectorAll(".sheet").forEach(fitSheet);
  }
  window.addEventListener("load", function () {
    fitPages();
    setTimeout(function () {
      fitPages();
      window.focus();
      window.print();
    }, 250);
  });
</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=900,height=750");
  if (!win) {
    alert("Please allow pop-ups for this site to generate PDFs.");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  // Printing is triggered from the page's own load handler (after images load
  // and the layout has been fitted to its two pages).
}
