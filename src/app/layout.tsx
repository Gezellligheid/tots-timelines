import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { Providers } from "@/providers/Providers";
import { Splash } from "@/components/Splash";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });

// iPhone screens: [width, height] in CSS px and the pixel ratio. iOS only uses a launch image whose media query matches exactly.
const PHONES = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [320, 568, 2],
] as const;

export const metadata: Metadata = {
  title: { default: "Tots & Timelines", template: "%s · Tots & Timelines" },
  description: "Track your newborn's feeding, sleep, diapers and growth, beautifully.",
  applicationName: "Tots & Timelines",
  appleWebApp: {
    capable: true,
    title: "Tots & Timelines",
    statusBarStyle: "default",
    startupImage: PHONES.map(([w, h, r]) => ({
      url: `/splash/${w * r}x${h * r}`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
    })),
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ee" },
    { media: "(prefers-color-scheme: dark)", color: "#16131d" },
  ],
};

const themeScript = `try{var h=new Date().getHours(),t=localStorage.getItem('theme');if(localStorage.getItem('tt-autonight')!=='0'&&(h>=22||h<6)){t='night'}else if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}`;

// The splash plays once per launch, and never on shared pages that other people open
const splashScript = `try{if(sessionStorage.getItem('tt-splash')||/^\\/(family|report|yearbook|wrapped|offline)/.test(location.pathname))document.documentElement.dataset.splash='skip'}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  return (
    <html lang={locale} className={jakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: splashScript }} />
      </head>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            {children}
            <Splash />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
