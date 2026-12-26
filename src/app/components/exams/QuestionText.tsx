import { parseRichText } from "../../features/exams/richText";
import { cn } from "../ui/utils";

/** Question wording with the editor's bold / italic / underline applied. */
export default function QuestionText({ text, className }: { text: string; className?: string }) {
  return (
    <span className="contents">
      {parseRichText(text).map((s, i) => (
        <span key={i} className={cn(s.b && "font-bold", s.i && "italic", s.u && "underline", className)}>
          {s.text}
        </span>
      ))}
    </span>
  );
}
