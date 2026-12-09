import { forwardRef } from "react";
import bannerImage from "../../../banner.jpeg";
import {
  PG564_SCHEDULE,
  PG564_TEST_NAME,
  type PG564Student,
} from "./pgMock564";

/** Time table in the same blue style as the supplied schedule image. */
export function PG564ScheduleTable() {
  const th =
    "border border-[#9bbbd9] px-3 py-1.5 text-center font-semibold text-slate-800";
  const td = "border border-[#9bbbd9] px-3 py-2 text-center text-slate-800";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="bg-[#c9dcf0]">
            <th className={th}>Date</th>
            <th className={th}>Mock Test</th>
            <th className={th}>Test Time</th>
            <th className={th}>Total Qus.</th>
          </tr>
        </thead>
        <tbody>
          {PG564_SCHEDULE.map((row) => (
            <tr key={row.date} className="bg-[#dde8f5]">
              <td className={`${td} whitespace-nowrap`}>{row.date}</td>
              <td className={td}>{row.mockTest}</td>
              <td className={`${td} whitespace-nowrap`}>{row.time}</td>
              <td className={td}>{row.questions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td className="py-1.5 pr-3 font-semibold text-slate-600 whitespace-nowrap w-36">
        {label}
      </td>
      <td className="py-1.5 text-slate-400 w-2">:</td>
      <td className="py-1.5 pl-2 text-slate-900">{value}</td>
    </tr>
  );
}

/** Printable hall ticket (same layout as the main one, new time table). */
export const PG564HallTicket = forwardRef<
  HTMLDivElement,
  { student: PG564Student }
>(function PG564HallTicket({ student }, ref) {
  return (
    <div
      ref={ref}
      className="hall-ticket-print max-w-3xl mx-auto bg-white shadow-lg border border-slate-300 overflow-hidden"
    >
      <div className="border-b-4 border-double border-slate-800 bg-white">
        <img
          src={bannerImage}
          alt="Karthikeyan Analysis Study Circle"
          className="block w-full h-auto px-3 pt-3"
        />
        <div className="text-center border-t border-slate-200 mt-3 py-3 px-6">
          <h1 className="text-2xl font-extrabold text-slate-900">HALL TICKET</h1>
          <p className="text-sm font-semibold text-indigo-700 mt-0.5">
            {PG564_TEST_NAME}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row border-b border-slate-300 bg-white">
        <div className="flex-1 p-5">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              <InfoRow label="Name" value={student.name} />
              <InfoRow label="Father's Name" value={student.fatherName} />
              <InfoRow label="Date of Birth" value={student.dob} />
              <InfoRow label="Phone" value={student.phone} />
              <InfoRow label="Native District" value={student.nativeDistrict} />
              <InfoRow label="Gender" value={student.gender} />
              <InfoRow
                label="Qualification"
                value={`${student.educationalQualification === "Both" ? "UG & PG" : student.educationalQualification} – ${student.subjects.join(", ")}`}
              />
              <InfoRow
                label="KA Student"
                value={
                  student.isKarthikeyanStudent
                    ? `Yes${student.karthikeyanYear ? ` (${student.karthikeyanYear})` : ""}`
                    : "No"
                }
              />
            </tbody>
          </table>
        </div>
        <div className="shrink-0 flex items-center justify-center p-5 sm:border-l border-t sm:border-t-0 border-slate-200">
          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={student.name}
              className="w-28 h-36 object-cover border border-slate-300 rounded"
            />
          ) : (
            <div className="w-28 h-36 border border-dashed border-slate-400 flex items-center justify-center text-slate-400 text-xs rounded bg-slate-50">
              Photo
            </div>
          )}
        </div>
      </div>

      <div className="bg-indigo-50 border-b border-slate-300 px-5 py-3 flex flex-wrap items-center gap-6">
        <div>
          <p className="text-xs text-indigo-500 font-semibold uppercase tracking-wide">
            Username
          </p>
          <p className="text-xl font-extrabold text-indigo-900 tracking-widest mt-0.5 font-mono">
            {student.username}
          </p>
        </div>
        <div>
          <p className="text-xs text-indigo-500 font-semibold uppercase tracking-wide">
            Passcode
          </p>
          <p className="text-xl font-extrabold text-indigo-900 tracking-widest mt-0.5 font-mono">
            {student.passcode}
          </p>
        </div>
        <div className="text-xs text-indigo-700 ml-auto italic">
          Keep these credentials safe. Do not share.
        </div>
      </div>

      <div className="p-5 bg-white">
        <h2 className="text-sm font-bold text-slate-900 mb-3">
          Mock Test Time Table
        </h2>
        <PG564ScheduleTable />
      </div>

      <div className="border-t border-slate-200 px-5 pb-5 pt-3 bg-white">
        <p className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
          Instructions
        </p>
        <ol className="list-decimal list-inside text-xs text-slate-600 space-y-1">
          <li>
            Take this CBT test on <strong>Laptop / Desktop</strong> only.
          </li>
          <li>Tests are conducted in Live mode only — no retakes allowed.</li>
          <li>
            All questions will be in <strong>English and Tamil</strong>.
          </li>
          <li>
            Attend the <strong>discussion session</strong> after the exam.
          </li>
          <li>
            Test links will be shared on the <strong>Telegram channel</strong>{" "}
            only.
          </li>
          <li>This Hall Ticket must be kept safe until the programme ends.</li>
        </ol>
      </div>

      <div className="flex justify-between items-end px-8 py-5 border-t border-slate-200 bg-white">
        <div className="text-xs text-slate-500 text-center">
          <div className="w-32 border-t border-slate-400 pt-1">
            Student Signature
          </div>
        </div>
        <div className="text-xs text-slate-400">
          Issued on{" "}
          {new Date(student.registeredAt || Date.now()).toLocaleDateString(
            "en-IN",
          )}
        </div>
        <div className="text-xs text-slate-500 text-center">
          <div className="w-32 border-t border-slate-400 pt-1">
            Authorised Signatory
          </div>
        </div>
      </div>
    </div>
  );
});

/** Render an element to an A4 PDF and save it. */
export async function downloadElementAsPdf(el: HTMLElement, fileName: string) {
  const html2canvas = (await import("html2canvas")).default;
  const { jsPDF } = await import("jspdf");
  const canvas = await html2canvas(el, {
    scale: 2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: "#ffffff",
  });
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgH = (canvas.height * pageW) / canvas.width;
  const imgData = canvas.toDataURL("image/jpeg", 0.95);
  if (imgH <= pageH) {
    pdf.addImage(imgData, "JPEG", 0, 0, pageW, imgH);
  } else {
    let y = 0;
    while (y < imgH) {
      if (y > 0) pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, -y, pageW, imgH);
      y += pageH;
    }
  }
  pdf.save(fileName);
}
