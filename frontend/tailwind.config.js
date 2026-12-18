/** @type {import('tailwindcss').Config} */
// Swasth design system — modern clinic look: Sora type, royal-blue accent (#345BD6),
// soft grey surfaces, pill buttons and generously rounded cards.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef2fd',
          100: '#dde5fb',
          200: '#bccbf6',
          300: '#90a8ef',
          400: '#5f80e4',
          500: '#4569dc',
          600: '#345bd6',
          700: '#2a49b4',
          800: '#243d8f',
          900: '#1f3470',
          950: '#142645',
        },
        ink: {
          DEFAULT: '#1a1a1a',
          soft: '#605f5f',
          black: '#0b0b0c',
        },
        surface: {
          DEFAULT: '#f3f3f3',
          2: '#f4f4f4',
          3: '#e6e6e6',
        },
        // Neutral greys from the design (replaces Tailwind's cool slate everywhere).
        slate: {
          50: '#f7f7f7',
          100: '#f0f0f0',
          200: '#e6e6e6',
          300: '#dadada',
          400: '#aeaeae',
          500: '#7a7979',
          600: '#605f5f',
          700: '#3d3c3c',
          800: '#262626',
          900: '#1a1a1a',
          950: '#0b0b0c',
        },
      },
      fontFamily: {
        sans: ['Sora', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Noto Sans', 'Noto Sans Devanagari', 'sans-serif'],
        display: ['Jura', 'Sora', 'sans-serif'],
      },
      borderRadius: {
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.375rem',
        '3xl': '1.75rem',
        '4xl': '2rem',
        '5xl': '2.5rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px -12px rgba(16,24,40,0.12)',
        lift: '0 24px 48px -24px rgba(20,38,69,0.35)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(180deg, #345bd6 20%, rgba(51,89,214,0.56) 95%)',
        'hero-vignette': 'radial-gradient(60% 75% at 52% 43%, rgba(0,0,0,0) 0%, rgba(9,51,77,0.87) 98%)',
        'card-grey': 'linear-gradient(135deg, #e6e6e6 0%, #f3f3f3 100%)',
        'fade-grey': 'linear-gradient(180deg, #ffffff 0%, #f3f3f3 100%)',
      },
      keyframes: {
        marquee: { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(16px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pulseRing: { '0%': { transform: 'scale(0.9)', opacity: '0.7' }, '100%': { transform: 'scale(1.6)', opacity: '0' } },
      },
      animation: {
        marquee: 'marquee 40s linear infinite',
        'fade-up': 'fade-up 0.6s ease-out both',
        'pulse-ring': 'pulseRing 1.8s ease-out infinite',
      },
    },
  },
  plugins: [],
};
