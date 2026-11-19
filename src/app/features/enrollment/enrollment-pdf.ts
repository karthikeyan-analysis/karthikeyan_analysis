import type { EnrollmentForm } from "./enrollment-types";
import { formatDegreeName } from "./enrollment-form-components";
import bannerImage from "../../../banner.jpeg";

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

  const activeTerms: string[] =
    (form as any).declarationTerms && (form as any).declarationTerms.length > 0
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

  const educationRows = (ed?.records || [])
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

  /* ── Single-page sheet ──
     #sheet is exactly one A4 printable area. #flow holds all content and is
     scaled by the script below so it always fills the page (never overflows
     to a 2nd page, never leaves a big blank area). */
  html, body { width: 190mm; height: 283mm; overflow: hidden; }
  #sheet {
    width: 190mm;
    height: 283mm;
    overflow: hidden;
    position: relative;
    break-after: avoid;
    page-break-after: avoid;
  }
  #flow {
    transform-origin: top left;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  #flow > .section { margin-bottom: 0; }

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
<div id="sheet">
<div id="flow">

<div class="banner-wrap">
  <img src="${bannerUrl}" alt="Karthikeyan Analysis Study Circle" class="banner-img" />
</div>

<div class="header-row">
  <div class="header-left">
    <div class="doc-badge">Official Admission Application</div>
    <div class="header-title">${fmt(p.studentName)}</div>
    <div class="header-sub">Course: <strong>${fmt(b.batchName || form.batchName || form.courseName || "TNPSC Course")}</strong></div>
    <div class="meta-pills">
      <span class="meta-pill"><strong>App ID:</strong> ${fmt(form.id ? form.id.slice(-8).toUpperCase() : form.studentId || "PENDING")}</span>
      <span class="meta-pill"><strong>User ID:</strong> ${fmt(form.portalUsername || "—")}</span>
      <span class="meta-pill"><strong>Status:</strong> ${fmt((form.approvalStatus || form.status || "Submitted").toUpperCase())}</span>
    </div>
  </div>
  <div class="photo-box">${photoBlock}</div>
</div>

<!-- I. Personal Details -->
<div class="section">
  <div class="section-title">I. Personal Details</div>
  <div class="fields">
    ${row("Candidate's Name", fmt(p.candidateName || p.studentName))}
    ${row("Initials", fmt(p.initials))}
    ${row("Father's Name", fmt(p.fatherName))}
    ${row("Gender", fmt(p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : undefined))}
    ${row("Date of Birth", fmtDate((p as any).dateOfBirth || o.dateOfBirth))}
    ${row("Mobile No.", fmt(p.mobileNo))}
    ${row("WhatsApp No.", fmt(p.whatsappNo))}
    ${row("Telegram No.", fmt(p.telegramNo))}
    <div class="field">
      <div class="field-label">E-Mail ID</div>
      <div class="field-value">${fmt(p.email)}</div>
    </div>
  </div>
</div>

<!-- II. Address Details -->
<div class="section">
  <div class="section-title">II. Address Breakdown Details</div>
  <div class="fields">
    ${row("Door No.", fmt(a.doorNo))}
    ${row("Street / Nagar", fmt(a.streetName || (a as any).streetNagar))}
    ${(a as any).taluk ? row("Taluk", fmt((a as any).taluk)) : ""}
    ${row("District", fmt(a.district))}
    ${row("State", fmt(a.state || "Tamil Nadu"))}
    ${row("Pincode", fmt(a.pincode))}
  </div>
</div>

<!-- III. Batch & Payment Details -->
<div class="section">
  <div class="section-title">III. Batch & Payment Details</div>
  <div class="fields">
    ${row("Batch Name", fmt(b.batchName || form.batchName))}
    ${row("Date of Payment", fmtDate(b.dateOfPayment))}
    ${row("Mode of Transaction", fmt(modeLabel[b.modeOfTransaction] || b.modeOfTransaction))}
    ${b.transactionId ? row("Transaction ID / UTR", fmt(b.transactionId)) : ""}
    ${row("Batch Start Date", fmt(b.batchStartDate || b.batchDurationStart || form.courseName))}
    ${row("Batch End Date", fmt(b.batchEndDate || b.batchDurationEnd || "As scheduled"))}
  </div>
</div>

<!-- IV. Educational Details -->
<div class="section">
  <div class="section-title">IV. Educational Qualifications</div>
  ${
    ed.records.length === 0
      ? `<p style="font-size:7.5pt;color:#94a3b8;padding:2px 0;">No education records provided.</p>`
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

<!-- V. Demographic & Background Details -->
<div class="section">
  <div class="section-title">V. Demographic & Background Details</div>
  <div class="fields">
    ${row("Marital Status", fmt(o.maritalStatus ? o.maritalStatus.charAt(0).toUpperCase() + o.maritalStatus.slice(1) : undefined))}
    ${row("Work Status", fmt(workStatusLabel[o.workStatus] || o.workStatus))}
    ${
      (o as any).departmentName
        ? row("Department Name", fmt((o as any).departmentName))
        : ""
    }
    ${
      (o as any).previousTnpscExperience
        ? row("Previous TNPSC Exam", fmt((o as any).previousTnpscExperience))
        : ""
    }
    ${
      o.natureOfWork
        ? `<div class="field full"><div class="field-label">Nature of Work</div><div class="field-value">${fmt(o.natureOfWork)}</div></div>`
        : ""
    }
  </div>
</div>

<!-- VI. Terms & Conditions -->
<div class="section">
  <div class="section-title">VI. Declaration & Terms & Conditions</div>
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
</div>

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

</div><!-- /#flow -->
</div><!-- /#sheet -->

<script>
  // Fit all content onto exactly ONE A4 page and stretch it to fill the page.
  // 1) find the largest scale (0.4x – 1.35x) at which the content still fits,
  // 2) then give #flow the full page height so the sections are spaced evenly
  //    (flex space-between) and the signature block sits at the page bottom.
  function fitToOnePage() {
    var sheet = document.getElementById("sheet");
    var flow = document.getElementById("flow");
    if (!sheet || !flow) return;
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
  window.addEventListener("load", function () {
    fitToOnePage();
    setTimeout(function () {
      fitToOnePage();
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
  // and the layout has been fitted to a single page).
}
