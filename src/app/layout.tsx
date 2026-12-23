import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { SessionProvider } from "@/components/SessionProvider";
import { AppLayout } from "@/components/AppLayout";
import { ThemeSync } from "@/components/theme/ThemeToggle";
import { themeInitScript } from "@/components/theme/theme";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "MyPocket - Suas finanças sob controle",
  description: "Aplicativo de controle de finanças pessoais. Organize suas despesas, receitas e orçamentos de forma simples e inteligente.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className={inter.className}>
        <ThemeSync />
        <SessionProvider>
          <AppLayout>{children}</AppLayout>
          <Toaster />
        </SessionProvider>
      </body>
    </html>
  );
}
