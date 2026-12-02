import { renderLaunchImage } from "@/lib/iconArt";

// iOS launch images (apple-touch-startup-image), one per screen size: /splash/1179x2556
export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const m = /^(\d{3,4})x(\d{3,4})$/.exec((await params).size);
  const w = m ? Number(m[1]) : 0;
  const h = m ? Number(m[2]) : 0;
  if (w < 320 || w > 1500 || h < 480 || h > 3200) return new Response("Not found", { status: 404 });
  const res = renderLaunchImage(w, h);
  res.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return res;
}
