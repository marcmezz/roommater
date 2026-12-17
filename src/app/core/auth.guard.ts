import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth';

/** Solo per utenti loggati: gli altri vanno al login */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router); // prima dell'await!
  await auth.ready;
  return auth.user() ? true : router.createUrlTree(['/login']);
};

/** Solo per chi NON è loggato: se lo sei, vai alla home */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router); // prima dell'await!
  await auth.ready;
  return auth.user() ? router.createUrlTree(['/']) : true;
};