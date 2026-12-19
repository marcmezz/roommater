import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth';

/**
 * Solo per utenti loggati. Gli altri: dalla home vanno alla pagina di
 * presentazione, da un link interno (es. una chat) dritti al login.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router); // prima dell'await!
  await auth.ready;
  if (auth.user()) return true;
  return router.createUrlTree([state.url === '/' ? '/benvenuto' : '/login']);
};

/** Solo per chi NON è loggato: se lo sei, vai alla home */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router); // prima dell'await!
  await auth.ready;
  return auth.user() ? router.createUrlTree(['/']) : true;
};