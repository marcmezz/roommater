import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';
import { offererGuard, onboardingGuard, profileCompleteGuard } from './core/profile.guard';

export const routes: Routes = [
  {
    path: 'privacy',
    loadComponent: () => import('./features/legal/privacy').then((m) => m.Privacy),
  },
  {
    path: 'benvenuto',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    // Il link d'invito: funziona anche da non loggati (la pagina guida a login/registrazione)
    path: 'invito/:code',
    loadComponent: () => import('./features/invite/invite').then((m) => m.Invite),
  },
  {
    path: 'onboarding',
    canActivate: [authGuard, onboardingGuard],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
  },
  {
    path: 'casa/nuova',
    canActivate: [authGuard, profileCompleteGuard, offererGuard],
    loadComponent: () => import('./features/house/create-house').then((m) => m.CreateHouse),
  },
  {
    path: 'casa/:id/modifica',
    canActivate: [authGuard, profileCompleteGuard, offererGuard],
    loadComponent: () => import('./features/house/create-house').then((m) => m.CreateHouse),
  },
  {
    path: 'match',
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./features/matches/matches').then((m) => m.Matches),
  },
  {
    path: 'profilo',
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./features/profile/profile').then((m) => m.ProfilePage),
  },
  {
    path: 'chat/:id',
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./features/chat/chat').then((m) => m.Chat),
  },
  {
    path: '',
    canActivate: [authGuard, profileCompleteGuard],
    loadComponent: () => import('./features/discover/discover').then((m) => m.Discover),
  },
  { path: '**', redirectTo: '' },
];
