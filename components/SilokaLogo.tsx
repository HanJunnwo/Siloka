export function SilokaLogo({ className = "h-6 w-6" }: { className?: string }) {
  const halfRibbonPath =
    "M12 2.2 L16.8 5.0 L8.8 8.8 Q8.1 9.2 8.1 10.0 L8.1 10.6 Q8.1 11.3 8.8 11.7 L13.8 14.6 L8.5 18.2 L4.2 18.2 L10.0 14.3 L5.3 11.5 Q4.5 11.0 4.5 10.1 L4.5 7.4 Q4.5 6.5 5.3 6.0 Z";

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`text-black dark:text-white ${className}`}
    >
      <path d={halfRibbonPath} fill="currentColor" />
      <path
        d={halfRibbonPath}
        fill="currentColor"
        transform="rotate(180 12 12)"
      />
    </svg>
  );
}
