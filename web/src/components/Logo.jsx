import React from 'react';

export default function Logo({ size = 36 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="DocScan Logo"
    >
      <defs>
        <linearGradient id="ds-bg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id="ds-beam" x1="8" y1="24" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.15" />
          <stop offset="50%" stopColor="#34D399" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#34D399" stopOpacity="0.15" />
        </linearGradient>
      </defs>

      <rect width="48" height="48" rx="12" fill="url(#ds-bg)" />

      {/* Document Sheet */}
      <path
        d="M15 10.5C15 9.67157 15.6716 9 16.5 9H27.5L35 16.5V37.5C35 38.3284 34.3284 39 33.5 39H16.5C15.6716 39 15 38.3284 15 37.5V10.5Z"
        fill="#FFFFFF"
      />
      {/* Folded Corner */}
      <path d="M27.5 9L35 16.5H29C28.1716 16.5 27.5 15.8284 27.5 15V9Z" fill="#BAE6FD" />

      {/* Document Lines */}
      <rect x="19" y="18" width="9" height="2.2" rx="1.1" fill="#CBD5E1" />
      <rect x="19" y="29" width="12" height="2.2" rx="1.1" fill="#CBD5E1" />
      <rect x="19" y="33.5" width="8" height="2.2" rx="1.1" fill="#CBD5E1" />

      {/* Active Scan Beam */}
      <rect x="9" y="23.5" width="30" height="3" rx="1.5" fill="url(#ds-beam)" />
      <rect x="11" y="24.5" width="26" height="1.2" rx="0.6" fill="#A7F3D0" />

      {/* Viewfinder Brackets */}
      <path d="M9 14V11C9 9.89543 9.89543 9 11 9H14" stroke="#E0F2FE" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M39 34V37C39 38.1046 38.1046 39 37 39H34" stroke="#E0F2FE" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
