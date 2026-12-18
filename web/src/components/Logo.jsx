import React from 'react';

export default function Logo({ size = 36 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="FolioPDF Logo"
    >
      <defs>
        <linearGradient id="fp-bg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
        <linearGradient id="fp-sheet-back" x1="14" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#c7d2fe" stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id="fp-fold" x1="27" y1="9" x2="35" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#a5b4fc" />
        </linearGradient>
      </defs>

      {/* Rounded App Badge */}
      <rect width="48" height="48" rx="12" fill="url(#fp-bg)" />

      {/* Back Folio Leaf */}
      <rect
        x="11.5"
        y="12.5"
        width="21"
        height="27.5"
        rx="2.5"
        fill="url(#fp-sheet-back)"
        fillOpacity="0.45"
      />

      {/* Main Front Folio Page */}
      <path
        d="M15.5 9.5C15.5 8.67157 16.1716 8 17 8H28L36.5 16.5V36.5C36.5 37.3284 35.8284 38 35 38H17C16.1716 38 15.5 37.3284 15.5 36.5V9.5Z"
        fill="#FFFFFF"
      />

      {/* Folded Corner */}
      <path
        d="M28 8L36.5 16.5H29.5C28.6716 16.5 28 15.8284 28 15V8Z"
        fill="url(#fp-fold)"
      />

      {/* Clean Page Content Lines */}
      <rect x="20" y="19.5" width="12" height="2.4" rx="1.2" fill="url(#fp-bg)" />
      <rect x="20" y="25" width="12" height="2.2" rx="1.1" fill="#CBD5E1" />
      <rect x="20" y="30" width="8.5" height="2.2" rx="1.1" fill="#CBD5E1" />
    </svg>
  );
}
