import { ImageResponse } from "next/og";
import { FACE } from "./faceArt";

/** The app icon: a friendly baby face on a pastel field. The face stays inside the maskable safe zone. */
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#cfd3f8"/>
  <circle cx="118" cy="408" r="190" fill="#f4d6d2"/>
  <circle cx="432" cy="104" r="138" fill="#cde8e0"/>${FACE}
</svg>`;

const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`;

/**
 * iOS launch image: the first frame of the in-app splash (see Splash.tsx), so the hand-over is seamless.
 * Everything is sized from the width, and must match the splash's CSS.
 */
export function renderLaunchImage(w: number, h: number) {
  const fw = 0.48 * w; // width of the face artwork (320 grid units)
  const k = fw / 320;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#cfd3f8"/>
  <circle cx="${0.12 * w}" cy="${0.92 * h}" r="${0.6 * w}" fill="#f4d6d2"/>
  <circle cx="${0.9 * w}" cy="${0.1 * h}" r="${0.45 * w}" fill="#cde8e0"/>
  <g transform="translate(${w / 2} ${0.42 * h}) scale(${k}) translate(-256 -256)">${FACE}</g>
</svg>`;
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} width={w} height={h} alt="" style={{ width: w, height: h }} />
    ),
    { width: w, height: h },
  );
}

export function renderIcon(size: number) {
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={dataUri} width={size} height={size} alt="" style={{ width: size, height: size }} />
    ),
    { width: size, height: size },
  );
}
