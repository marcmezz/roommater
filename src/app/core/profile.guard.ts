import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ProfileService } from './profile';

/** Per le pagine dell'app: chi non ha finito l'onboarding ci viene rimandato */
export const profileCompleteGuard: CanActivateFn = async () => {
  const profiles = inject(ProfileService);
  const router = inject(Router); // sempre prima dell'await!
  const profile = await profiles.load();
  return profile?.onboarding_completed ? true : router.createUrlTree(['/onboarding']);
};

/** Per la pagina di onboarding: chi l'ha già finito va alla home */
export const onboardingGuard: CanActivateFn = async () => {
  const profiles = inject(ProfileService);
  const router = inject(Router);
  const profile = await profiles.load();
  return profile?.onboarding_completed ? router.createUrlTree(['/']) : true;
};

/** Solo per chi offre una stanza */
export const offererGuard: CanActivateFn = async () => {
  const profiles = inject(ProfileService);
  const router = inject(Router);
  const profile = await profiles.load();
  return profile?.role === 'offerer' ? true : router.createUrlTree(['/']);
};
