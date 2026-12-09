'use client';

import { ToastContainer } from 'react-toastify';

import { useTheme } from './theme-provider';

export function ToastThemeClient() {
  const { resolvedTheme } = useTheme();

  return <ToastContainer theme={resolvedTheme} position="top-left" />;
}
