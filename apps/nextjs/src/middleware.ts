import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

const PUBLIC_EXACT = new Set([
  '/',
  '/api/openapi',
  '/api/health',
  '/api/stripe',
  '/terms-of-service',
  '/privacy-policy',
]);

const PUBLIC_PREFIXES = [
  '/sign-in',
  '/sign-up',
  '/learn',
  '/roadmap',
  '/pricing',
  '/api/auth',
  '/maturity-assessment',
];

const isPublicRoute = (pathname: string) =>
  PUBLIC_EXACT.has(pathname) ||
  PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

const isTrpcRoute = (pathname: string) =>
  pathname === '/api/trpc' || pathname.startsWith('/api/trpc/');

// @acme/auth ADR 0001
export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    isPublicRoute(pathname) ||
    isTrpcRoute(pathname) ||
    getSessionCookie(request)
  ) {
    return NextResponse.next();
  }

  const signInUrl = new URL('/sign-in', request.url);
  signInUrl.searchParams.set(
    'redirect',
    `${pathname}${request.nextUrl.search}`,
  );

  return NextResponse.redirect(signInUrl);
}

export const config = {
  matcher: [
    `/((?!_next|[^?]*.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)`,
    '/(api|trpc)(.*)',
  ],
};
