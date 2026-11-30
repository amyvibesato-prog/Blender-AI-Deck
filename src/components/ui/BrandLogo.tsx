import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-6 h-6' }) => {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Isometric geometric cube */}
      <path
        d="M13 5.5L4.5 10.2V19.6L13 24.3L21.5 19.6V10.2L13 5.5Z"
        stroke="#F5792A"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 10.2L13 14.9L21.5 10.2"
        stroke="#F5792A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M13 14.9V24.3"
        stroke="#F5792A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Crisp 4-point spark at top-right */}
      <path
        d="M22.5 1.8L23.45 4.55L26.2 5.5L23.45 6.45L22.5 9.2L21.55 6.45L18.8 5.5L21.55 4.55L22.5 1.8Z"
        fill="#F5792A"
      />
    </svg>
  );
};
