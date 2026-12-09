import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../../config/firebase";
import {
  PG564_COLLECTION,
  type PG564Student,
} from "../../features/pgMock564/pgMock564";
import {
  PG564HallTicket,
  downloadElementAsPdf,
} from "../../features/pgMock564/PG564Components";
import { Button } from "../../components/ui/button";
import { Download, Loader2, Send } from "lucide-react";

export default function PublicHallTicketPG564() {
  const { id } = useParams();
  const printRef = useRef<HTMLDivElement>(null);
  const [student, setStudent] = useState<PG564Student | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    getDoc(doc(db, PG564_COLLECTION, id))
      .then((snap) => {
        if (snap.exists())
          setStudent({ id: snap.id, ...(snap.data() as Omit<PG564Student, "id">) });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  const handleDownload = async () => {
    if (!printRef.current || !student) return;
    setDownloading(true);
    try {
      await downloadElementAsPdf(
        printRef.current,
        `hall-ticket-${student.username}.pdf`,
      );
    } catch (e) {
      console.error(e);
      window.print();
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Loading…
      </div>
    );
  }

  if (!student) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <p className="text-slate-600 text-sm">Hall ticket not found.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-8">
      <div className="no-print bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shadow-sm mb-4">
        <p className="text-sm font-semibold text-green-700">
          Registration successful
        </p>
        <Button
          onClick={handleDownload}
          disabled={downloading}
          className="bg-indigo-600 hover:bg-indigo-700"
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          {downloading ? "Generating…" : "Download Hall Ticket"}
        </Button>
      </div>

      <div className="no-print max-w-3xl mx-auto px-4 mb-4">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
          <Send className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800">
            <p className="font-semibold">Join our Telegram Channel</p>
            <p className="mt-0.5">
              Test access links and schedule updates will be shared only on
              Telegram. Download this hall ticket and keep it safe.
            </p>
          </div>
        </div>
      </div>

      <PG564HallTicket ref={printRef} student={student} />

      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .hall-ticket-print { box-shadow: none !important; border: none !important; max-width: 100% !important; margin: 0 !important; }
        }
      `}</style>
    </div>
  );
}
