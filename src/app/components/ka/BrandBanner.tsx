import bannerImage from "../../../banner.jpeg";

/** The institute's official banner, shown at the top of the admin and mentor panels. */
export default function BrandBanner() {
  return (
    <div className="rounded-2xl border border-[#E6E2F6] bg-white px-3 py-2 shadow-sm print:hidden">
      <img
        src={bannerImage}
        alt="Karthikeyan Analysis Study Circle & Learning Resources"
        className="mx-auto h-auto max-h-24 w-full object-contain"
      />
    </div>
  );
}
