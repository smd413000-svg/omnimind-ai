type IconProps = {
  className?: string;
};

export function LinkedInIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z" />
    </svg>
  );
}

export function XIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

export function BrandMark({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 32 32"
    >
      <rect
        fill="url(#omnimind-mark-gradient)"
        height="32"
        rx="9"
        width="32"
      />
      <path
        d="M9.15 20.7c2.72-1.2 4.6-3.12 5.66-5.8.52-1.3.87-2.56 1.05-3.78M18.04 10.2c.28 3.42 1.54 5.75 3.8 6.99.83.46 1.64.76 2.44.9"
        stroke="white"
        strokeLinecap="round"
        strokeWidth="1.75"
      />
      <path
        d="m21.43 8.3.74 2.08 2.08.74-2.08.74-.74 2.08-.74-2.08-2.08-.74 2.08-.74.74-2.08Z"
        fill="white"
      />
      <circle cx="10.03" cy="22.9" fill="white" r="1.35" />
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id="omnimind-mark-gradient"
          x1="3"
          x2="29"
          y1="1"
          y2="31"
        >
          <stop stopColor="#6366F1" />
          <stop offset=".55" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#D946EF" />
        </linearGradient>
      </defs>
    </svg>
  );
}
