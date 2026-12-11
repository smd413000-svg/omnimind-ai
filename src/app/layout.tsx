import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const explicitSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const vercelSiteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
const siteUrl =
  explicitSiteUrl ||
  (vercelSiteUrl ? `https://${vercelSiteUrl}` : undefined);

export const metadata: Metadata = {
  title: "OmniMind — All-in-One AI Workspace & 4-Agent AI Team",
  description:
    "Chat, compare AI models, debate in the AI Boardroom, generate images, videos, voices, and run a 4-agent AI team in one private workspace.",
  applicationName: "OmniMind",
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  keywords: [
    "OmniMind",
    "AI workspace",
    "multi-model AI",
    "AI assistant",
    "AI Boardroom",
    "AI debate",
    "4-agent AI team",
    "AI image generator",
    "AI video generator",
    "AI voice generator",
    "AI prompt enhancer",
    "bring your own key",
    "private AI workspace",
  ],
  authors: [{ name: "OmniMind" }],
  creator: "OmniMind",
  category: "technology",
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "OmniMind — All-in-One AI Workspace & 4-Agent AI Team",
    description:
      "Chat, compare AI models, debate in the AI Boardroom, generate images, videos, voices, and run a 4-agent AI team in one private workspace.",
    url: "/",
    siteName: "OmniMind",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "OmniMind — All-in-One AI Workspace & 4-Agent AI Team",
    description:
      "Chat, compare AI models, debate in the AI Boardroom, generate images, videos, voices, and run a 4-agent AI team in one private workspace.",
  },
};

const themeScript = `(function(){try{var stored=localStorage.getItem("hookcraft-theme");var dark=stored?stored==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",dark);document.documentElement.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;

/**
 * Some privacy/tracker extensions (for example Bitdefender's `bis_` payload)
 * stamp `bis_skin_checked` onto arbitrary elements while the page is loading.
 * React sees those extra attributes during hydration and reports an attribute
 * mismatch even though the app markup is identical. Drop them on sight so the
 * hydrated DOM matches what the server rendered.
 */
const extensionAttributeCleanupScript = `(function(){try{var attribute="bis_skin_checked";var purge=function(root){if(!root||!root.querySelectorAll)return;var nodes=root.querySelectorAll("["+attribute+"]");for(var i=0;i<nodes.length;i+=1){nodes[i].removeAttribute(attribute);}};purge(document);var observer=new MutationObserver(function(records){for(var i=0;i<records.length;i+=1){var target=records[i].target;if(target&&target.nodeType===1&&target.hasAttribute&&target.hasAttribute(attribute)){target.removeAttribute(attribute);}}});observer.observe(document.documentElement,{attributes:true,attributeFilter:[attribute],subtree:true});}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: extensionAttributeCleanupScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
