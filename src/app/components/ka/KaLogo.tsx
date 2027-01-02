/** The institute's emblem, on a white disc so it reads on the navy bars. */
export default function KaLogo({ size = 44, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src="/icons/android-icon-192x192.png"
      alt="Karthikeyan Analysis Study Circle"
      width={size}
      height={size}
      className={`shrink-0 rounded-full bg-white object-contain p-0.5 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
