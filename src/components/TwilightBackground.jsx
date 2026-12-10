/*
 * Purely decorative background: gradient, window with skyline and rain,
 * plant, coffee mug and a scanline overlay.
 * The mood (colours for gradient and illustration) comes from src/constants/moods.js.
 *
 * Both fixed layers are as tall as the LARGEST viewport (100lvh, browser bar hidden), not
 * inset-0: on phones the address bar hides while scrolling and the screen gets taller, and an
 * inset-0 layer kept its old height for a moment, leaving a dark band with a hard edge at the bottom.
 */

// 100lvh, wo unterstützt; sonst greift h-screen (100vh ist am Handy ebenfalls die große Höhe)
const FULL_HEIGHT = { height: '100lvh' };

import React from 'react';

const RAIN_STREAKS = [
  { x1: 66, y1: 18, x2: 58, y2: 52, delay: '0s', dur: '1.9s' },
  { x1: 94, y1: 12, x2: 86, y2: 46, delay: '0.6s', dur: '2.2s' },
  { x1: 122, y1: 28, x2: 114, y2: 64, delay: '1.1s', dur: '1.8s' },
  { x1: 148, y1: 14, x2: 140, y2: 48, delay: '0.3s', dur: '2.4s' },
  { x1: 174, y1: 24, x2: 166, y2: 60, delay: '0.9s', dur: '2.0s' },
  { x1: 80, y1: 72, x2: 72, y2: 108, delay: '1.4s', dur: '2.1s' },
  { x1: 112, y1: 80, x2: 104, y2: 116, delay: '0.2s', dur: '1.7s' },
  { x1: 158, y1: 68, x2: 150, y2: 104, delay: '1.6s', dur: '2.3s' },
];

export default function TwilightBackground({ mood }) {
  const sc = mood.scene;
  return (
    <>
      {/* Full-Viewport Cozy Twilight Background */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 h-screen -z-10 overflow-hidden pointer-events-none transition-colors duration-700"
        style={{ ...FULL_HEIGHT, background: sc.page }}
      >
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{ background: sc.glow }}
        />

        <svg
          viewBox="0 0 260 220"
          className="absolute right-2 sm:right-8 lg:right-16 top-14 sm:top-16 w-[250px] sm:w-[320px] lg:w-[380px] h-auto opacity-25 sm:opacity-85"
        >
          <defs>
            <linearGradient id="lofiWindowSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={sc.sky[0]} />
              <stop offset="65%" stopColor={sc.sky[1]} />
              <stop offset="100%" stopColor={sc.sky[2]} />
            </linearGradient>
            <clipPath id="windowGlassClip">
              <rect x="44" y="16" width="164" height="148" rx="3" />
            </clipPath>
          </defs>

          <rect x="38" y="10" width="176" height="160" rx="5" fill={sc.frame} opacity="0.85" />
          <rect x="44" y="16" width="164" height="148" rx="3" fill="url(#lofiWindowSky)" />

          <g clipPath="url(#windowGlassClip)">
            <circle
              cx="176"
              cy="42"
              r="11"
              fill={sc.moon}
              opacity={sc.moonOpacity}
            />
            <circle cx="181" cy="39" r="9.5" fill={sc.moonCut} />
            <rect x="68" y="34" width="2" height="2" fill="#EDE8DF" opacity="0.35" />
            <rect x="114" y="28" width="2" height="2" fill="#EDE8DF" opacity="0.25" />
            <rect x="142" y="48" width="1.5" height="1.5" fill="#FDE68A" opacity="0.3" />
            <path
              d="M44 164 L44 128 L66 128 L66 116 L92 116 L92 132 L120 132 L120 110 L152 110 L152 126 L180 126 L180 118 L208 118 L208 164 Z"
              fill={sc.skyline}
              opacity="0.72"
            />
            <rect x="74" y="124" width="3" height="4" fill="#F59E0B" opacity="0.35" />
            <rect x="128" y="119" width="3" height="4" fill="#F59E0B" opacity="0.28" />
            <rect x="135" y="119" width="3" height="4" fill="#F59E0B" opacity="0.22" />
            <rect x="188" y="126" width="3" height="4" fill="#F59E0B" opacity="0.32" />

            {RAIN_STREAKS.map((streak, i) => (
              <line
                key={i}
                x1={streak.x1}
                y1={streak.y1}
                x2={streak.x2}
                y2={streak.y2}
                stroke={sc.rain}
                strokeWidth="1"
                strokeLinecap="round"
                className="lofi-rain-streak"
                style={{ animationDelay: streak.delay, animationDuration: streak.dur }}
              />
            ))}
          </g>

          <rect x="124" y="16" width="4" height="148" fill={sc.frame} />
          <rect x="44" y="88" width="164" height="4" fill={sc.frame} />
          <rect x="30" y="168" width="192" height="8" rx="2" fill={sc.desk} />
          <rect x="30" y="168" width="192" height="1.5" fill="#F59E0B" opacity="0.16" />

          <path d="M58 168 L62 154 L76 154 L80 168 Z" fill={sc.prop} />
          <path d="M69 154 C65 144, 56 143, 55 148 C61 148, 66 151, 69 154 Z" fill="#131A18" />
          <path d="M69 154 C72 142, 82 141, 84 147 C78 147, 72 150, 69 154 Z" fill="#16211E" />
          <path d="M69 154 C68 141, 70 135, 73 136 C73 142, 71 149, 69 154 Z" fill="#192622" />

          <rect x="166" y="156" width="14" height="12" rx="2" fill={sc.prop} />
          <path d="M180 158 C185 158, 185 165, 180 165" fill="none" stroke="#0A0910" strokeWidth="2" />
          <path
            d="M170 153 Q168 149 171 145"
            fill="none"
            stroke="#EDE8DF"
            strokeWidth="1.2"
            strokeLinecap="round"
            className="lofi-steam"
          />
          <path
            d="M175 153 Q177 148 174 144"
            fill="none"
            stroke="#EDE8DF"
            strokeWidth="1.2"
            strokeLinecap="round"
            className="lofi-steam"
            style={{ animationDelay: '1.4s' }}
          />
        </svg>
      </div>

      {/* CRT Scanline & Vignette Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-screen z-50"
        style={{
          ...FULL_HEIGHT,
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(237, 232, 223, 0.03) 0px, rgba(237, 232, 223, 0.03) 1px, transparent 1px, transparent 3px)',
          boxShadow: `inset 0 0 110px ${sc.vignette}`,
        }}
      />
    </>
  );
}
