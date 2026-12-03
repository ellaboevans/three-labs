import { ImageResponse } from "next/og";

/** The home-screen icon: the same mark as `icon.svg` (viewfinder corners round a brass dot), on Noir. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 64 64" fill="none">
        <rect width="64" height="64" fill="#0e0d0d" />
        <path d="M13 26V13h13M38 13h13v13M51 38v13H38M26 51H13V38" stroke="#d9be75" strokeWidth="4.6" strokeLinecap="square" />
        <circle cx="32" cy="32" r="7" fill="#d9be75" />
      </svg>
    ),
    size,
  );
}
