import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `base` must match the GitHub Pages repository path. Data files are fetched
// relative to import.meta.env.BASE_URL so they resolve under this prefix too.
export default defineConfig({
  base: '/fhir-patient-timeline/',
  plugins: [react()],
  test: {
    // Vitest owns *.test.*; Playwright (phase 7) owns *.spec.* in the same folder.
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
