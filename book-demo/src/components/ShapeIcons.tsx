/**
 * Isometric Blue-and-Slate Vector Shape Icons (`56×44` clean SVG) for the Asset Library grid.
 */
import React from 'react';

export function ShapeThumbSvg({ iconKey }: { iconKey: string }): React.ReactElement {
  switch (iconKey) {
    case 'paperback-standing':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="20,6 42,16 42,46 20,36" fill="#4f95d6" />
          <polygon points="16,8 20,6 20,36 16,38" fill="#89bce8" />
          <polygon points="20,6 24,4 46,14 42,16" fill="#dce6f0" />
          <polygon points="42,16 46,14 46,44 42,46" fill="#c7d4e2" />
          <line x1="20" y1="6" x2="20" y2="36" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="0.8" />
        </svg>
      );
    case 'paperback-spread':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="10,24 31,13 54,24 33,39" fill="#4f95d6" />
          <polygon points="13,23 31,14 41,20 23,30" fill="#eef3f8" stroke="#9eb2c7" strokeWidth="0.7" />
          <polygon points="31,14 51,23 33,35 23,30" fill="#dce6f0" stroke="#9eb2c7" strokeWidth="0.7" />
          <line x1="31" y1="14" x2="23" y2="30" stroke="#4f95d6" strokeWidth="1.2" />
        </svg>
      );
    case 'magazine-standing':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="20,5 44,16 44,47 20,36" fill="#4f95d6" />
          <polygon points="44,16 46,15 46,46 44,47" fill="#c8d6e5" />
          <text
            x="24"
            y="24"
            fill="#f7d358"
            fontSize="8.5"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
            transform="skewY(24)"
          >
            MAG
          </text>
        </svg>
      );
    case 'magazine-spread':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="10,25 32,14 54,25 32,38" fill="#4f95d6" />
          <polygon points="14,25 32,16 40,21 22,30" fill="#f2f6fa" />
          <polygon points="32,16 50,25 32,35 22,30" fill="#e1eaf2" />
          <line x1="32" y1="16" x2="22" y2="30" stroke="#4f95d6" strokeWidth="1.3" />
        </svg>
      );
    case 'hardcover-standing':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="19,7 41,17 41,46 19,36" fill="#4f95d6" />
          <path d="M14,9 Q16,6 19,7 L19,36 Q16,35 14,38 Z" fill="#82b6e5" />
          <polygon points="19,7 24,5 46,15 41,17" fill="#e5edf5" />
          <polygon points="41,17 46,15 46,44 41,46" fill="#b9c8d8" />
          <polyline points="19,7 41,17 41,46" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.9" />
        </svg>
      );
    case 'tote-bag-flat':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <path d="M23,20 C23,8 41,8 41,20" fill="none" stroke="#8ab4f8" strokeWidth="3.0" strokeLinecap="round" />
          <rect x="17" y="19" width="30" height="28" rx="1.8" fill="#4f95d6" />
          <rect x="17" y="19" width="30" height="4.5" fill="#77b4ec" />
          <line x1="17" y1="45" x2="47" y2="45" stroke="#d9ebff" strokeWidth="1.4" strokeDasharray="3 2" />
          <rect x="25" y="28" width="14" height="10" rx="2" fill="#e8eef6" fillOpacity="0.88" />
        </svg>
      );
    case 'tote-bag':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <path d="M23,20 C23,8 41,8 41,20" fill="none" stroke="#8ab4f8" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M16,19 L48,19 L50,45 Q50,47 47,47 L17,47 Q14,47 14,45 Z" fill="#4f95d6" />
          <path d="M16,19 L48,19 L48.4,24 L15.6,24 Z" fill="#77b4ec" />
          <rect x="24" y="29" width="16" height="11" rx="2" fill="#e8eef6" fillOpacity="0.88" />
        </svg>
      );
    case 'device-phone':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="21" y="5" width="22" height="42" rx="4.5" fill="#94a3b8" />
          <rect x="22.8" y="6.8" width="18.4" height="38.4" rx="3.2" fill="#0f172a" />
          <rect x="24" y="8.2" width="16" height="35.6" rx="2.3" fill="#3b82f6" />
          <rect x="24" y="23" width="16" height="20.8" rx="2" fill="#1d4ed8" fillOpacity="0.65" />
          <rect x="28.6" y="9.8" width="6.8" height="2.3" rx="1.15" fill="#0b0f19" />
          <rect x="28.5" y="41.4" width="7" height="1.2" rx="0.6" fill="#e2e8f0" fillOpacity="0.8" />
        </svg>
      );
    case 'device-phone-star-ring':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="5" fill="#3b6e5c" stroke="#94a3b8" strokeWidth="1.2" />
          <circle cx="32" cy="18.5" r="8.2" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1" />
          <circle cx="32" cy="18.5" r="3.6" fill="#3b6e5c" />
          <circle cx="27.8" cy="14.6" r="1.4" fill="#93c5fd" />
          <circle cx="36.2" cy="14.6" r="1.4" fill="#93c5fd" />
          <circle cx="27.8" cy="22.4" r="1.4" fill="#93c5fd" />
          <circle cx="36.2" cy="22.4" r="1.4" fill="#93c5fd" />
          {/* Signature triple punch-hole hint dots */}
          <circle cx="29.5" cy="41.5" r="0.95" fill="#e2e8f0" fillOpacity="0.85" />
          <circle cx="32" cy="41.5" r="0.95" fill="#e2e8f0" fillOpacity="0.85" />
          <circle cx="34.5" cy="41.5" r="0.95" fill="#e2e8f0" fillOpacity="0.85" />
        </svg>
      );
    case 'device-phone-pura':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="5" fill="#4f95d6" stroke="#cbd5e1" strokeWidth="1.2" />
          <path d="M23.5,11 Q23.5,8.5 26.5,9.5 L35.5,14 Q38,15.5 35.5,17.2 L26.5,21.8 Q23.5,22.8 23.5,20 Z" fill="#0f172a" stroke="#e2e8f0" strokeWidth="0.9" />
          <circle cx="26.4" cy="12.5" r="1.9" fill="#60a5fa" />
          <circle cx="26.4" cy="18.5" r="1.8" fill="#60a5fa" />
          <circle cx="32.4" cy="15.5" r="1.8" fill="#93c5fd" />
        </svg>
      );
    case 'device-phone-octa':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="5" fill="#2b4570" stroke="#94a3b8" strokeWidth="1.2" />
          <polygon points="28.5,10 35.5,10 40,14.5 40,21.5 35.5,26 28.5,26 24,21.5 24,14.5" fill="#0f172a" stroke="#d8be8c" strokeWidth="1" />
          <circle cx="29" cy="15" r="1.8" fill="#60a5fa" />
          <circle cx="35" cy="15" r="1.8" fill="#60a5fa" />
          <circle cx="29" cy="21" r="1.8" fill="#60a5fa" />
          <circle cx="35" cy="21" r="1.8" fill="#60a5fa" />
        </svg>
      );
    case 'device-phone-plateau':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="4.8" fill="#d97736" stroke="#f3c49d" strokeWidth="1.1" />
          <rect x="21.8" y="6.5" width="20.4" height="10.2" rx="2.6" fill="#9c4218" stroke="#f5b382" strokeWidth="0.8" />
          <circle cx="25.5" cy="9.4" r="1.8" fill="#0f172a" />
          <circle cx="25.5" cy="13.8" r="1.8" fill="#0f172a" />
          <circle cx="29.4" cy="11.6" r="1.8" fill="#0f172a" />
          <circle cx="38.5" cy="9.4" r="1.1" fill="#fef3c7" />
          <circle cx="38.5" cy="13.8" r="1.1" fill="#0f172a" />
        </svg>
      );
    case 'device-phone-ultra':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="1.6" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="1.1" />
          <circle cx="25.8" cy="10.5" r="2.1" fill="#0f172a" stroke="#e2e8f0" strokeWidth="0.7" />
          <circle cx="25.8" cy="16.2" r="2.1" fill="#0f172a" stroke="#e2e8f0" strokeWidth="0.7" />
          <circle cx="25.8" cy="21.9" r="2.1" fill="#0f172a" stroke="#e2e8f0" strokeWidth="0.7" />
          <circle cx="31.2" cy="10.5" r="1.4" fill="#0f172a" />
          <circle cx="31.2" cy="16.2" r="0.9" fill="#fef3c7" />
          <circle cx="31.2" cy="21.9" r="1.4" fill="#0f172a" />
        </svg>
      );
    case 'device-phone-quad':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="4.5" fill="#334155" stroke="#94a3b8" strokeWidth="1.1" />
          <rect x="22" y="6.8" width="12.6" height="12.6" rx="3" fill="#0f172a" stroke="#d8be8c" strokeWidth="0.8" />
          <circle cx="25.6" cy="10.4" r="1.8" fill="#60a5fa" />
          <circle cx="31" cy="10.4" r="1.8" fill="#60a5fa" />
          <circle cx="25.6" cy="15.8" r="1.8" fill="#60a5fa" />
          <circle cx="31" cy="15.8" r="1.8" fill="#60a5fa" />
          <rect x="36.2" y="10.8" width="1.4" height="3.2" rx="0.7" fill="#fef3c7" />
        </svg>
      );
    case 'device-phone-circle':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="20" y="4.5" width="24" height="43" rx="4.5" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.1" />
          <circle cx="32" cy="18.2" r="8.2" fill="#0f172a" stroke="#d8be8c" strokeWidth="1.1" />
          <circle cx="28.6" cy="15.2" r="1.8" fill="#60a5fa" />
          <circle cx="35.4" cy="15.2" r="1.8" fill="#60a5fa" />
          <circle cx="28.6" cy="21.2" r="1.8" fill="#60a5fa" />
          <circle cx="35.4" cy="21.2" r="1.8" fill="#60a5fa" />
          <circle cx="32" cy="18.2" r="0.8" fill="#ef4444" />
        </svg>
      );
    case 'device-tablet':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="11" y="9" width="42" height="30" rx="3.8" fill="#94a3b8" />
          <rect x="12.6" y="10.6" width="38.8" height="26.8" rx="2.6" fill="#0f172a" />
          <rect x="14.2" y="12.2" width="35.6" height="23.6" rx="1.6" fill="#4f95d6" />
          <rect x="17" y="16" width="13" height="14" rx="1.5" fill="#e2e8f0" fillOpacity="0.88" />
          <rect x="33" y="16" width="14" height="6" rx="1.2" fill="#93c5fd" />
          <rect x="33" y="24" width="14" height="6" rx="1.2" fill="#2563eb" />
          <rect x="24" y="40.5" width="16" height="3.2" rx="1.2" fill="#cbd5e1" />
        </svg>
      );
    case 'device-laptop':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="14" y="9" width="36" height="24" rx="2.6" fill="#cbd5e1" />
          <rect x="15.5" y="10.5" width="33" height="21" rx="1.6" fill="#0f172a" />
          <rect x="17" y="12" width="30" height="18" rx="1" fill="#4f95d6" />
          <rect x="29" y="12" width="6" height="1.6" rx="0.6" fill="#0b0f19" />
          <polygon points="8,34 56,34 52,41 12,41" fill="#94a3b8" />
          <polygon points="10,34 54,34 52.5,38.5 11.5,38.5" fill="#e2e8f0" />
          <rect x="27" y="39.2" width="10" height="1.2" rx="0.6" fill="#64748b" />
        </svg>
      );
    case 'device-monitor':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="8" y="7" width="48" height="29" rx="2.4" fill="#cbd5e1" />
          <rect x="9.6" y="8.6" width="44.8" height="25.8" rx="1.4" fill="#0f172a" />
          <rect x="11.2" y="10.2" width="41.6" height="22.6" rx="0.8" fill="#4f95d6" />
          <rect x="15" y="14" width="16" height="15" rx="1.4" fill="#eff6ff" fillOpacity="0.88" />
          <rect x="34" y="14" width="15" height="6.5" rx="1.2" fill="#93c5fd" />
          <rect x="34" y="22.5" width="15" height="6.5" rx="1.2" fill="#2563eb" />
          <rect x="28.5" y="36" width="7" height="7.5" fill="#94a3b8" />
          <rect x="20" y="43" width="24" height="3" rx="1.2" fill="#cbd5e1" />
        </svg>
      );
    case 'pin-badge':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <ellipse cx="32" cy="45" rx="13" ry="2.6" fill="#1e293b" fillOpacity="0.35" />
          <circle cx="32" cy="25" r="16" fill="#cbd5e1" />
          <circle cx="32" cy="25" r="13.2" fill="#2b5bb8" />
          <path d="M23,19 A11,11 0 0 1 39,17" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32" cy="25" r="4.5" fill="#e7c47a" />
        </svg>
      );
    case 'paper-sheet':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          {/* Flat sheet body with gently lifted bottom-right curled corner */}
          <path
            d="M14,22 L38,11 L54,23 C49,28 45,32 41,37 L29,42 L14,22 Z"
            fill="#eef3f8"
            stroke="#89a6c4"
            strokeWidth="1"
          />
          {/* Subtle printed graphic bars on front face */}
          <polygon points="21,23 36,16 44,22 29,29" fill="#4f95d6" fillOpacity="0.88" />
          {/* Curled-up corner revealing clean blank matte underside */}
          <path
            d="M41,37 C43,31 46,26 53,23 C49,29 45,35 37,39 Z"
            fill="#dce6f0"
            stroke="#5a88bc"
            strokeWidth="0.9"
          />
        </svg>
      );
    case 'hardcover-spread':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="9,25 31,13 55,25 33,40" fill="#3d7fbf" />
          <polygon points="13,24 31,14 40,20 22,31" fill="#f3f6fa" stroke="#99adc2" strokeWidth="0.7" />
          <polygon points="31,14 51,24 33,36 22,31" fill="#dde6f0" stroke="#99adc2" strokeWidth="0.7" />
          <path d="M22,31 L22,34 L33,39 L51,27 L51,24" fill="none" stroke="#94a8bd" strokeWidth="1.2" />
        </svg>
      );
    case 'box':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="32,8 50,17 32,26 14,17" fill="#89bce8" />
          <polygon points="14,17 32,26 32,45 14,36" fill="#4f95d6" />
          <polygon points="32,26 50,17 50,36 32,45" fill="#3a7ab8" />
        </svg>
      );
    case 'bag':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <path d="M24,14 C24,6 40,6 40,14" fill="none" stroke="#8b95a5" strokeWidth="2" />
          <polygon points="18,14 46,14 48,44 16,44" fill="#4f95d6" rx="2" />
          <polygon points="46,14 51,17 51,42 48,44" fill="#3a7ab8" />
          <line x1="18" y1="20" x2="46" y2="20" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1" />
        </svg>
      );
    case 'pharma':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="25" y="7" width="14" height="6" rx="1.5" fill="#94a3b8" />
          <path d="M26,13 L38,13 L42,19 L42,43 C42,45 22,45 22,43 L22,19 Z" fill="#4f95d6" />
          <rect x="22" y="23" width="20" height="13" fill="#eaf1f8" />
        </svg>
      );
    case 'food':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <ellipse cx="32" cy="12" rx="13" ry="4.5" fill="#cbd5e1" />
          <path d="M19,12 L19,40 A13,4.5 0 0,0 45,40 L45,12 Z" fill="#4f95d6" />
          <ellipse cx="32" cy="12" rx="10" ry="3" fill="#94a3b8" />
        </svg>
      );
    case 'light':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <circle cx="32" cy="23" r="11" fill="#f59e0b" fillOpacity="0.22" stroke="#e67012" strokeWidth="2" />
          <rect x="28" y="34" width="8" height="6" rx="2" fill="#8b95a5" />
          <line x1="32" y1="6" x2="32" y2="9" stroke="#e67012" strokeWidth="2" strokeLinecap="round" />
          <line x1="17" y1="23" x2="14" y2="23" stroke="#e67012" strokeWidth="2" strokeLinecap="round" />
          <line x1="47" y1="23" x2="50" y2="23" stroke="#e67012" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'import3d':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="32,7 49,16 49,36 32,45 15,36 15,16" fill="#e8eef6" stroke="#4f95d6" strokeWidth="2" />
          <polyline points="15,16 32,25 49,16" fill="none" stroke="#4f95d6" strokeWidth="1.6" />
          <line x1="32" y1="25" x2="32" y2="45" stroke="#4f95d6" strokeWidth="1.6" />
        </svg>
      );
    case 'cad':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <path d="M16,38 C16,18 48,18 48,38 Z" fill="#4f95d6" />
          <ellipse cx="32" cy="38" rx="16" ry="5" fill="#89bce8" />
          <circle cx="32" cy="18" r="3" fill="#e67012" />
        </svg>
      );
    case 'stationery':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <polygon points="18,10 46,14 46,42 18,38" fill="#4f95d6" />
          <polygon points="22,14 42,17 42,38 22,35" fill="#eef4fa" />
        </svg>
      );
    case 'media':
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <rect x="17" y="10" width="30" height="32" rx="3" fill="#4f95d6" />
          <circle cx="32" cy="26" r="10" fill="#e5edf5" />
          <circle cx="32" cy="26" r="3.5" fill="#4f95d6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 52" className="bx-shape-svg" aria-hidden="true">
          <circle cx="32" cy="26" r="15" fill="url(#bxSphere)" />
          <defs>
            <radialGradient id="bxSphere" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#9ecaf2" />
              <stop offset="100%" stopColor="#3a7ab8" />
            </radialGradient>
          </defs>
        </svg>
      );
  }
}

export function iconKeyForModel(modelId: string, category: string): string {
  if (modelId === 'tote-bag-flat') return 'tote-bag-flat';
  if (modelId === 'tote-bag') return 'tote-bag';
  if (modelId === 'device-phone') return 'device-phone';
  if (modelId === 'device-tablet') return 'device-tablet';
  if (modelId === 'device-laptop') return 'device-laptop';
  if (modelId === 'device-monitor') return 'device-monitor';
  if (modelId === 'pin-badge') return 'pin-badge';
  if (modelId === 'paper-sheet') return 'paper-sheet';
  if (modelId === 'embedded-model') return 'import3d';
  if (modelId.startsWith('light-')) return 'light';
  if (modelId === 'book-paperback' || modelId === 'book-paperback-round' || modelId === 'book-stepback') {
    return 'paperback-standing';
  }
  if (modelId === 'book-hardcover') return 'hardcover-standing';
  if (modelId === 'book-magazine') return 'magazine-standing';
  if (category === 'boxes') return 'box';
  if (category === 'flexibles') return 'bag';
  if (category === 'pharma') return 'pharma';
  if (category === 'food') return 'food';
  if (category === 'cad') return 'cad';
  if (category === 'stationery') return 'stationery';
  if (category === 'media') return 'media';
  return 'primitive';
}
