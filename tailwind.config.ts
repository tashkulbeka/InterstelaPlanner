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
        canvas: '#f4f6f9',
        surface: '#ffffff',
        subtle: '#f8fafd',
        ink: '#14213d',
        muted: '#526075',
        border: '#e3e7ee',
        'border-strong': '#cbd3e1',
        accent: {
          DEFAULT: '#1b64be',
          hover: '#15519a',
          soft: '#eef4fd',
          line: '#bfd7f6',
        },
        semantic: {
          success: '#008a17',
          'success-bg': '#ecf8ee',
          warn: '#b45309',
          'warn-bg': '#fef6e7',
          danger: '#d92d20',
          'danger-bg': '#fef2f2',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 2px rgba(20, 33, 61, 0.04)',
        modal: '0 20px 44px -12px rgba(20, 33, 61, 0.18), 0 4px 12px -2px rgba(20, 33, 61, 0.06)',
      },
    },
  },
  plugins: [],
};

export default config;
