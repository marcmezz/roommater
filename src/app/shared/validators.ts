import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Roommater è solo per maggiorenni */
export function adultValidator(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value) return null;
  const birth = new Date(control.value);
  if (Number.isNaN(birth.getTime())) return { date: true };
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age--;
  if (age < 18) return { underage: true };
  if (age > 100) return { date: true };
  return null;
}
