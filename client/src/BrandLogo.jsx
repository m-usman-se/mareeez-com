import React from 'react';

export function BrandLogo({ size = 36 }) {
  return (
    <img
      src="/mareeez-logo.png"
      width={size}
      height={size}
      style={{ objectFit: 'contain' }}
      alt=""
      aria-hidden="true"
    />
  );
}
