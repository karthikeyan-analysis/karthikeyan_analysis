import { useEffect, useState } from "react";
import { Download, RefreshCw, Star, Trash2 } from "lucide-react";
import {
  deleteFeedback,
  getFeedbackSettings,
  listFeedback,
  setFeedbackEnabled,
  type TestFeedback,
} from "../../features/feedback/testFeedback";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Switch } from "../../components/ui/switch";

export default function TestFeedbackPage() {
  const [rows, setRows] = useState<TestFeedback[]>([]);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [testId, setTestId] = useState("");
  const [search, setSearch] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [settings, list] = await Promise.all([
        getFeedbackSettings(),
        listFeedback(),
      ]);
      setEnabled(settings.enabled);
      setRows(list);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || "Could not load feedback.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async (value: boolean) => {
    setSaving(true);
    setError("");
    try {
      await setFeedbackEnabled(value);
      setEnabled(value);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || "Could not save the setting.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this feedback?")) return;
    try {
      await deleteFeedback(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (e: any) {
      setError(e?.message || "Delete failed.");
    }
  };

  const tests = [...new Map(rows.map((r) => [r.testId, r.testTitle])).entries()];
  const q = search.toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (!testId || r.testId === testId) &&
      [r.studentName, r.studentId, r.email, r.comment].some((v) =>
        (v || "").toLowerCase().includes(q),
      ),
  );
  // Written-only feedback (rating 0) is left out of the average.
  const rated = filtered.filter((r) => r.rating > 0);
  const average = rated.length
    ? (rated.reduce((s, r) => s + r.rating, 0) / rated.length).toFixed(1)
    : "—";

  const exportCSV = () => {
    // A leading = + - @ would be run as a formula by Excel.
    const cell = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^([=+\-@])/, "'$1")
        .replace(/"/g, '""')}"`;
    const lines = filtered.map((r) =>
      [
        r.testTitle,
        r.studentName,
        r.studentId,
        r.email,
        r.isGuest ? "Guest" : "Student",
        r.rating,
        r.difficulty,
        r.comment,
        new Date(r.submittedAt).toLocaleString("en-IN"),
      ]
        .map(cell)
        .join(","),
    );
    const header =
      "Test,Name,Student ID,Email,Type,Rating,Difficulty,Comment,Submitted";
    const url = URL.createObjectURL(
      new Blob(["﻿" + [header, ...lines].join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `test-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Test Feedback</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            What students said after completing tests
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
            disabled={!filtered.length}
            className="bg-green-600 hover:bg-green-700"
          >
            <Download className="w-4 h-4 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
        <div>
          <p className="text-sm font-semibold text-indigo-900">
            Ask students for feedback after each test
          </p>
          <p className="text-xs text-indigo-700 mt-0.5">
            {enabled === null
              ? "Loading…"
              : enabled
                ? "ON — students see the feedback form when they complete a test."
                : "OFF — students don't see the feedback form."}
          </p>
        </div>
        <Switch
          aria-label="Show feedback form to students"
          checked={enabled === true}
          disabled={enabled === null || saving}
          onCheckedChange={toggle}
        />
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <select
          value={testId}
          onChange={(e) => setTestId(e.target.value)}
          className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
          aria-label="Filter by test"
        >
          <option value="">All tests</option>
          {tests.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <Input
          placeholder="Search name, ID, email or comment…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-[220px]"
        />
      </div>

      <p className="text-sm text-slate-600">
        <strong>{filtered.length}</strong> responses · average rating{" "}
        <strong>{average}</strong> / 5
      </p>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center text-sm text-slate-500">Loading…</p>
          ) : !filtered.length ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No feedback yet.
            </p>
          ) : (
            <table className="w-full text-sm min-w-[800px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {["Student", "Test", "Rating", "Difficulty", "Comment", "Date", ""].map(
                    (h) => (
                      <th
                        key={h}
                        className="text-left px-4 py-2.5 font-semibold text-slate-600"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {r.studentName}
                      </div>
                      <div className="text-xs text-slate-400">
                        {r.isGuest ? r.email || "Guest" : r.studentId}
                      </div>
                    </td>
                    <td className="px-4 py-3">{r.testTitle}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.rating > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          {r.rating}
                          <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">{r.difficulty || "—"}</td>
                    <td className="px-4 py-3 max-w-sm whitespace-pre-wrap break-words">
                      {r.comment || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(r.submittedAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => remove(r.id)}
                        className="text-slate-400 hover:text-red-600"
                        aria-label="Delete feedback"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
