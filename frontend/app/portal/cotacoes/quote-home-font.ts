import { Inter, Space_Grotesk } from 'next/font/google';

/**
 * Fontes da Visão geral de Minhas Cotações, desenho "A3 · Resolver na home"
 * (09/12/2026): Inter no texto, Space Grotesk nos títulos. ESCOPADAS à classe
 * `.quote-home` (`styles/globals.css`), aplicada só ao cabeçalho de Minhas
 * Cotações e à aba Visão geral; o resto do portal continua Source Sans 3 e New
 * Black. Módulo próprio pela mesma razão de `app/portal/portal-font.ts`: o
 * loader do `next/font` roda em tempo de build, fora de Client Component, e os
 * arquivos são servidos pelo próprio site (nenhuma chamada externa em uso).
 */
export const quoteHomeText = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-qh-text',
  display: 'swap',
});

export const quoteHomeTitle = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-qh-title',
  display: 'swap',
});

export const quoteHomeFontClass = `${quoteHomeText.variable} ${quoteHomeTitle.variable} quote-home`;
