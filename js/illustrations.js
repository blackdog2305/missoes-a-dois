// Ilustrações e ícones originais em SVG (zero emojis, zero logos de jogos existentes).

export const icons = {
  target: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  archive: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v12H4z"/><path d="M2 4h20v3H2zM9 12h6"/></svg>`,
  couple: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3"/><circle cx="16" cy="9" r="2.5"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M15 14c2.8 0 5 1.8 5 4.5"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>`
};

export function crestEmblemSvg() {
  return `<svg viewBox="0 0 120 120" width="68" height="68" aria-hidden="true">
    <path d="M60 10 L106 34 L106 86 L60 110 L14 86 L14 34 Z" fill="#1D161D" stroke="#F4B942" stroke-width="3" stroke-linejoin="round"/>
    <path d="M60 22 L92 60 L60 98 L28 60 Z" fill="none" stroke="#FF5A36" stroke-width="2.5"/>
    <path d="M60 76 C46 66 42 52 51 47 C56 44 60 50 60 50 C60 50 64 44 69 47 C78 52 74 66 60 76 Z" fill="#FF5A36" stroke="#F6F0E4" stroke-width="2"/>
    <circle cx="60" cy="17" r="2.8" fill="#2AD18B"/>
  </svg>`;
}

export function missionCompleteStampSvg() {
  return `<svg viewBox="0 0 220 120" width="210" height="114" aria-hidden="true">
    <path d="M12 24 L208 24 L198 96 L22 96 Z" fill="#14231D" stroke="#2AD18B" stroke-width="4" stroke-linejoin="round"/>
    <path d="M22 34 L196 34 L189 86 L29 86 Z" fill="none" stroke="#F4B942" stroke-width="1.8" stroke-dasharray="6 4"/>
    <path d="M98 52 L106 60 L122 44" fill="none" stroke="#2AD18B" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="110" cy="52" r="24" fill="none" stroke="#2AD18B" stroke-width="2.2" opacity="0.55"/>
    <path d="M40 76 H180" stroke="#F4B942" stroke-width="1.5" opacity="0.6"/>
  </svg>`;
}

export function impactBannerIconSvg() {
  return `<svg viewBox="0 0 80 80" width="54" height="54" aria-hidden="true">
    <path d="M40 6 L72 40 L40 74 L8 40 Z" fill="#281612" stroke="#FF5A36" stroke-width="3"/>
    <path d="M40 20 L58 40 L40 60 L22 40 Z" fill="none" stroke="#F4B942" stroke-width="2"/>
    <path d="M40 28 V44" stroke="#F6F0E4" stroke-width="4" stroke-linecap="round"/>
    <circle cx="40" cy="52" r="2.8" fill="#F4B942"/>
  </svg>`;
}
