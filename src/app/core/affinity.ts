import type { House, HouseRules } from './house';
import type { Habits, Profile } from './profile';

/**
 * Affinità 2.0 tra un cercatore e una casa (con i suoi coinquilini).
 *
 * Ogni aspetto dà un punteggio da 0 a 1 e ha un peso: più conta per la
 * convivenza, più pesa. Oltre al numero restituisce il "perché" in parole
 * semplici (punti a favore e possibili attriti), scritto dal punto di vista
 * di chi guarda la card.
 *
 * I "deal breaker" (fumo e animali dove non sono ammessi) abbassano molto il
 * punteggio: meglio scoprirlo prima del match che dopo.
 */

export type Viewer = 'seeker' | 'house';

export interface AffinityMate {
  birth_date: string | null;
  interests: string[];
  habits: Partial<Habits>;
}

export interface AffinitySeeker {
  birth_date: string | null;
  interests: string[];
  habits: Partial<Habits>;
  budget_max: number | null;
  move_in_from: string | null;
}

export type AffinityHouse = Pick<House, 'house_rules' | 'rent_monthly' | 'available_from'>;

export interface Affinity {
  /** Da 1 a 99 */
  affinity: number;
  sharedInterests: string[];
  /** Punti a favore, i più importanti prima */
  reasons: string[];
  /** Possibili attriti */
  warnings: string[];
}

interface Part {
  weight: number;
  score: number; // 0..1
  reason?: string;
  warning?: string;
  /** Penalità forte (es. fuma dove non si può) */
  dealBreaker?: boolean;
}

export function computeAffinity(
  seeker: AffinitySeeker,
  house: AffinityHouse,
  mates: AffinityMate[],
  viewer: Viewer,
): Affinity {
  const you = viewer === 'seeker';
  const h: Partial<Habits> = seeker.habits ?? {};
  const rules: Partial<HouseRules> = house.house_rules ?? {};
  const parts: Part[] = [];

  // ---------- Fumo ----------
  if (h.fumo !== undefined && rules.fumo !== undefined) {
    if (h.fumo && !rules.fumo) {
      parts.push({ weight: 3, score: 0, dealBreaker: true, warning: you ? 'Tu fumi, qui non si fuma' : 'Fuma, ma da voi non si fuma' });
    } else if (!h.fumo && !rules.fumo) {
      parts.push({ weight: 1.5, score: 1, reason: you ? 'Casa di non fumatori, come te' : 'Non fuma, come piace a voi' });
    } else {
      parts.push({ weight: 1.5, score: 1 });
    }
  }

  // ---------- Animali ----------
  if (h.animali !== undefined && rules.animali !== undefined) {
    if (h.animali && !rules.animali) {
      parts.push({ weight: 3, score: 0, dealBreaker: true, warning: you ? 'Hai animali, qui non sono ammessi' : 'Ha animali, da voi non sono ammessi' });
    } else if (h.animali && rules.animali) {
      parts.push({ weight: 1.5, score: 1, reason: you ? 'Il tuo animale è il benvenuto' : 'Ha un animale e da voi sono ok' });
    } else {
      parts.push({ weight: 1.5, score: 1 });
    }
  }

  // ---------- Ordine: confronto con la media dei coinquilini ----------
  const pulizie = mates.map((m) => m.habits?.pulizia).filter((p): p is number => typeof p === 'number');
  if (h.pulizia !== undefined && pulizie.length > 0) {
    const avg = pulizie.reduce((a, b) => a + b, 0) / pulizie.length;
    const diff = Math.abs(avg - h.pulizia);
    parts.push({
      weight: 2.5,
      score: Math.max(0, 1 - diff / 3),
      reason: diff <= 0.75 ? 'Sull\'ordine la pensate allo stesso modo' : undefined,
      warning: diff >= 2.5 ? 'Sull\'ordine avete idee molto diverse' : undefined,
    });
  }

  // ---------- Orari ----------
  const orari = mates.map((m) => m.habits?.orari).filter((o): o is Habits['orari'] => !!o);
  if (h.orari && orari.length > 0) {
    const scores: number[] = orari.map((o) =>
      o === h.orari ? 1 : o === 'flessibile' || h.orari === 'flessibile' ? 0.7 : 0,
    );
    const score = scores.reduce((a, b) => a + b, 0) / scores.length;
    const clash = orari.some(
      (o) => (o === 'mattiniero' && h.orari === 'notturno') || (o === 'notturno' && h.orari === 'mattiniero'),
    );
    parts.push({
      weight: 2,
      score,
      reason: score >= 0.95 ? (h.orari === 'mattiniero' ? 'Tutti mattinieri' : h.orari === 'notturno' ? 'Tutti nottambuli' : 'Orari che si incastrano') : undefined,
      warning: clash ? 'Orari opposti: chi si alza presto e chi fa tardi' : undefined,
    });
  }

  // ---------- Ospiti ----------
  if (h.ospiti && rules.ospiti) {
    const scale = { raramente: 0, 'a volte': 1, spesso: 2 } as const;
    const diff = Math.abs(scale[h.ospiti] - scale[rules.ospiti]);
    parts.push({
      weight: 1.5,
      score: 1 - diff / 2,
      reason: diff === 0 ? 'Stessa idea sugli ospiti' : undefined,
      warning:
        diff === 2
          ? h.ospiti === 'spesso'
            ? you ? 'Ami avere ospiti, qui ne vengono pochi' : 'Ama avere ospiti, da voi ne vengono pochi'
            : you ? 'Qui gli ospiti sono di casa, tu preferisci tranquillità' : 'Da voi gli ospiti sono di casa, preferisce tranquillità'
          : undefined,
    });
  }

  // ---------- Interessi in comune ----------
  const theirs = new Set(mates.flatMap((m) => (m.interests ?? []).map((i) => i.toLowerCase())));
  const sharedInterests = (seeker.interests ?? []).filter((i) => theirs.has(i.toLowerCase()));
  if ((seeker.interests?.length ?? 0) > 0 && theirs.size > 0) {
    const n = sharedInterests.length;
    parts.push({
      weight: 2.5,
      score: Math.min(n, 3) / 3,
      reason: n >= 2 ? `${n} interessi in comune` : n === 1 ? `Entrambi: ${sharedInterests[0].toLowerCase()}` : undefined,
    });
  }

  // ---------- Età ----------
  const myAge = ageFrom(seeker.birth_date);
  const ages = mates.map((m) => ageFrom(m.birth_date)).filter((a): a is number => a !== null);
  if (myAge !== null && ages.length > 0) {
    const avg = ages.reduce((a, b) => a + b, 0) / ages.length;
    const diff = Math.abs(avg - myAge);
    parts.push({
      weight: 1,
      score: Math.max(0, 1 - Math.max(0, diff - 3) / 12),
      reason: diff <= 4 ? 'Età simili' : undefined,
    });
  }

  // ---------- Budget ----------
  if (seeker.budget_max) {
    const ratio = house.rent_monthly / seeker.budget_max;
    parts.push({
      weight: 1,
      score: ratio <= 1 ? 1 : Math.max(0, 1 - (ratio - 1) * 4),
      reason: ratio <= 0.85 ? (you ? 'Ben sotto il tuo budget' : 'L\'affitto rientra bene nel suo budget') : undefined,
    });
  }

  // ---------- Date di ingresso ----------
  if (seeker.move_in_from && house.available_from) {
    const days = (new Date(house.available_from).getTime() - new Date(seeker.move_in_from).getTime()) / 86_400_000;
    parts.push({
      weight: 1,
      score: days <= 15 ? 1 : Math.max(0, 1 - (days - 15) / 75),
      reason: Math.abs(days) <= 31 ? 'Date di ingresso compatibili' : undefined,
      warning: days > 60 ? (you ? 'La stanza si libera dopo quando cerchi tu' : 'Cerca casa prima che la stanza si liberi') : undefined,
    });
  }

  // ---------- Punteggio finale ----------
  const max = parts.reduce((a, p) => a + p.weight, 0);
  const got = parts.reduce((a, p) => a + p.weight * p.score, 0);
  const ratio = max > 0 ? got / max : 0.5;
  // Più dati abbiamo, più ci fidiamo del numero: con pochi dati restiamo verso il centro
  const confidence = Math.min(1, max / 8);
  let affinity = Math.round(50 + (ratio - 0.5) * 98 * confidence);
  if (parts.some((p) => p.dealBreaker)) affinity = Math.min(affinity, 45);
  affinity = Math.max(1, Math.min(99, affinity));

  // I motivi più pesanti per primi
  const sorted = [...parts].sort((a, b) => b.weight - a.weight);
  return {
    affinity,
    sharedInterests,
    reasons: sorted.flatMap((p) => (p.reason ? [p.reason] : [])).slice(0, 4),
    warnings: sorted.flatMap((p) => (p.warning ? [p.warning] : [])).slice(0, 2),
  };
}

function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age;
}

/** Comodo per i test e per i tipi: da un profilo completo al minimo che serve */
export function asSeeker(p: Pick<Profile, 'birth_date' | 'interests' | 'habits' | 'budget_max' | 'move_in_from'>): AffinitySeeker {
  return p;
}
