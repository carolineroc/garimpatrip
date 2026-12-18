import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    // R6a: no Windows, a 1a conta com fuso horário carrega a tabela de fusos e pode levar alguns segundos.
    testTimeout: 20000,
  },
});
