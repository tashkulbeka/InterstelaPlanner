import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'InterstelaPlanner — Analytics Studio',
  description:
    'Interactive Supply Chain Analytics, Data Quality, Visual Filter Mapping, and Custom View Builder.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-canvas text-ink antialiased min-h-screen">
        {children}
      </body>
    </html>
  );
}
