/** The public site's ball mark. Decorative. */
export function BallMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#fff" />
      <path d="M12 7.2l4.2 3-1.6 4.9H9.4L7.8 10.2z" fill="#0b3d24" />
      <path
        d="M12 1v6.2M16.2 10.2l6.2-1.8M14.6 15.1l3.6 5.6M9.4 15.1l-3.6 5.6M7.8 10.2L1.6 8.4"
        stroke="#0b3d24"
        strokeWidth="1.3"
        fill="none"
      />
    </svg>
  );
}
