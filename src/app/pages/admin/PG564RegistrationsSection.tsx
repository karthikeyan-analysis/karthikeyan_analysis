import { useEffect, useRef, useState } from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "../../../config/firebase";
import {
  PG564_COLLECTION,
  PG564_TEST_NAME,
  type PG564Student,
} from "../../features/pgMock564/pgMock564";
import {
  PG564HallTicket,
  PG564ScheduleTable,
  downloadElementAsPdf,
} from "../../features/pgMock564/PG564Components";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import {
  Search,
  Download,
  RefreshCw,
  Users,
  Eye,
  EyeOff,
  FileText,
  Printer,
  Loader2,
} from "lucide-react";

/** Separate list of everyone who registered through the PG Paper-II (564) link. */
export default function PG564RegistrationsSection() {
  const [rows, setRows] = useState<PG564Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [revealId, setRevealId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PG564Student | null>(null);
  const [downloading, setDownloading] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const snap = await getDocs(
        query(collection(db, PG564_COLLECTION), orderBy("registeredAt", "desc")),
      );
      setRows(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PG564Student, "id">),
        })),
      );
    } catch (e: any) {
      console.error(e);
      setLoadError(e?.message || "Could not load registrations.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = rows.filter((r) => {
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.username.toLowerCase().includes(q) ||
      r.phone.includes(q) ||
      r.nativeDistrict.toLowerCase().includes(q) ||
      r.subjects.some((s) => s.toLowerCase().includes(q))
    );
  });

  const handleDownload = async (s: PG564Student) => {
    if (!printRef.current) return;
    setDownloading(true);
    try {
      await downloadElementAsPdf(
        printRef.current,
        `hall-ticket-${s.username}-${s.name.replace(/\s+/g, "_")}.pdf`,
      );
    } catch (e) {
      console.error(e);
      window.print();
    } finally {
      setDownloading(false);
    }
  };

  const exportCSV = () => {
    const headers = [
      "Username",
      "Name",
      "Father's Name",
      "DOB",
      "Phone",
      "District",
      "Gender",
      "Qualification",
      "Subjects",
      "KA Student",
      "KA Year",
      "Passcode",
      "Registered At",
    ];
    const cell = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    // Force text so Excel doesn't mangle dates / long numbers.
    const textCell = (v: string) =>
      v ? `="${String(v).replace(/"/g, '""')}"` : '""';
    const formatDob = (v: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v.split("-").reverse().join("-") : v;
    const lines = filtered.map((r) =>
      [
        cell(r.username),
        cell(r.name),
        cell(r.fatherName),
        textCell(formatDob(r.dob)),
        textCell(r.phone),
        cell(r.nativeDistrict),
        cell(r.gender),
        cell(r.educationalQualification),
        cell(r.subjects.join("; ")),
        cell(r.isKarthikeyanStudent ? "Yes" : "No"),
        cell(r.karthikeyanYear || ""),
        cell(r.passcode),
        cell(r.registeredAt),
      ].join(","),
    );
    const blob = new Blob(["﻿" + [headers.join(","), ...lines].join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kasc-pg564-registrations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            PG Paper-II (564) Registrations
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Students registered through the second link — {PG564_TEST_NAME}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={load} disabled={loading}>
            <RefreshCw
              className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          <Button
            onClick={exportCSV}
            disabled={filtered.length === 0}
            className="bg-green-600 hover:bg-green-700"
          >
            <Download className="w-4 h-4 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <p className="text-sm font-semibold text-slate-800 mb-3">Time Table</p>
        <PG564ScheduleTable />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Stat label="Total" value={rows.length} cls="bg-indigo-50 text-indigo-700 border-indigo-200" />
        <Stat
          label="UG"
          value={rows.filter((r) => r.educationalQualification === "UG").length}
          cls="bg-sky-50 text-sky-700 border-sky-200"
        />
        <Stat
          label="PG"
          value={rows.filter((r) => r.educationalQualification === "PG").length}
          cls="bg-purple-50 text-purple-700 border-purple-200"
        />
        <Stat
          label="KA Students"
          value={rows.filter((r) => r.isKarthikeyanStudent).length}
          cls="bg-green-50 text-green-700 border-green-200"
        />
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          placeholder="Search by name, username, phone, district, or subject…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <Card>
        <CardHeader className="border-b border-slate-100 py-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            {filtered.length} student{filtered.length !== 1 ? "s" : ""}
            {search && (
              <span className="text-slate-400 font-normal">(filtered)</span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center text-slate-500 text-sm">Loading…</p>
          ) : loadError ? (
            <p className="p-8 text-center text-red-600 text-sm">{loadError}</p>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-slate-500 text-sm">
              No registrations found.
            </p>
          ) : (
            <table className="w-full text-sm min-w-[1000px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {[
                    "#",
                    "Username",
                    "Name",
                    "Phone",
                    "District",
                    "Qual.",
                    "Subjects",
                    "KA?",
                    "Registered",
                    "Passcode",
                    "Hall Ticket",
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-left px-4 py-2.5 font-semibold text-slate-600 whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50 transition">
                    <td className="px-4 py-3 text-slate-400 tabular-nums">
                      {i + 1}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                      {r.username}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-xs text-slate-400">{r.fatherName}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.phone}</td>
                    <td className="px-4 py-3">{r.nativeDistrict}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.educationalQualification === "PG"
                            ? "default"
                            : "secondary"
                        }
                      >
                        {r.educationalQualification}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {r.subjects.map((s) => (
                          <span
                            key={s}
                            className="bg-indigo-50 text-indigo-700 text-xs px-1.5 py-0.5 rounded font-medium"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {r.isKarthikeyanStudent ? (
                        <span className="text-green-700 font-semibold">
                          Yes {r.karthikeyanYear && `(${r.karthikeyanYear})`}
                        </span>
                      ) : (
                        <span className="text-slate-400">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {r.registeredAt
                        ? new Date(r.registeredAt).toLocaleDateString("en-IN")
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono text-sm ${revealId === r.id ? "text-slate-900 font-semibold" : "text-transparent bg-slate-200 rounded select-none"}`}
                        >
                          {r.passcode}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealId(revealId === r.id ? null : r.id)
                          }
                          className="text-slate-400 hover:text-slate-600"
                          title={revealId === r.id ? "Hide" : "Show passcode"}
                        >
                          {revealId === r.id ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Button
                        size="sm"
                        onClick={() => setSelected(r)}
                        className="h-8 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center gap-1.5 px-3"
                      >
                        <FileText className="w-3.5 h-3.5 text-indigo-200" />
                        Hall Ticket
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {selected && (
        <Dialog open onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 bg-slate-100">
            <DialogHeader className="no-print flex flex-row items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                  Hall Ticket — {selected.name}
                </DialogTitle>
                <p className="text-xs text-slate-500 font-mono">
                  Username: {selected.username} · Passcode: {selected.passcode}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.print()}
                  className="h-8 text-xs font-semibold bg-white border-slate-300"
                >
                  <Printer className="w-3.5 h-3.5 mr-1" />
                  Print
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleDownload(selected)}
                  disabled={downloading}
                  className="h-8 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  {downloading ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 mr-1" />
                  )}
                  {downloading ? "Generating PDF…" : "Download PDF"}
                </Button>
              </div>
            </DialogHeader>
            <div className="pt-3">
              <PG564HallTicket ref={printRef} student={selected} />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

function Stat({ label, value, cls }: { label: string; value: number; cls: string }) {
  return (
    <div className={`rounded-xl border p-4 ${cls}`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs font-semibold mt-0.5 opacity-80">{label}</p>
    </div>
  );
}
