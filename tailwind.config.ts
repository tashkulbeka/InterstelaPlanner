import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#f5f7fa',
        surface: '#ffffff',
        subtle: '#f8fafc',
        ink: '#111827',
        muted: '#4b5563',
        border: '#e2e8f0',
        'border-strong': '#cbd5e1',
        accent: {
          DEFAULT: '#1b64be',
          hover: '#15519a',
          soft: '#eff6ff',
          line: '#bfdbfe',
        },
        semantic: {
          success: '#15803d',
          'success-bg': '#dcfce7',
          warn: '#b45309',
          'warn-bg': '#fef3c7',
          danger: '#dc2626',
          'danger-bg': '#fee2e2',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        panel: '0 1px 3px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03)',
        card: '0 4px 12px -2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.04)',
        modal: '0 20px 44px -12px rgba(15, 23, 42, 0.18), 0 4px 12px -2px rgba(15, 23, 42, 0.06)',
      },
    },
  },
  plugins: [],
};

export default config;
