export function redirectToSignIn(href: string) {
  return { to: '/sign-in', search: { redirect: href } } as const;
}
